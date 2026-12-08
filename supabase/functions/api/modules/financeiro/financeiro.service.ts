import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { AppError } from '../../_shared/errors.ts'
import type { AuthUser } from '../../_shared/types.ts'
import {
  VENCIMENTO_PADRAO_DIAS,
  abrirDistrato,
  decidirDistratoDaRescisao,
} from '../solicitacoes/solicitacoes.service.ts'
import { rhIrrestrito } from '../../_shared/rhIrrestrito.ts'

/**
 * Service do módulo Financeiro (adiantamentos + folha de pagamentos).
 *
 * ATENÇÃO: o client supabaseAdmin usa a service_role key e IGNORA o RLS.
 * As rotas de escrita passam por requireRole; a folha é COMPUTADA aqui
 * (não existe tabela de folha) a partir de fichas.valor_mensal,
 * minimo_garantido, adiantamentos agendados e folha_ajustes.
 */

/** Erro de domínio com status HTTP — o controller traduz em `{ error }`. */
export class FinanceiroError extends AppError {
  constructor(status: number, message: string) {
    super(status, message)
    this.name = 'FinanceiroError'
  }
}

export const MOTIVOS_ADIANTAMENTO = [
  'despesa_emergencial',
  'saude',
  'educacao',
  'moradia',
  'dividas',
  'compra_bem',
  'despesa_familiar',
  'imprevisto',
  'outro',
] as const
export type MotivoAdiantamento = (typeof MOTIVOS_ADIANTAMENTO)[number]

/**
 * Todo status que a coluna aceita (0127).
 *
 * `solicitado` e `agendado` são LEGADO, e ficam por motivos diferentes: o
 * primeiro porque o deploy roda migrations ANTES das edge functions, e nessa
 * janela a função antiga ainda o grava; o segundo porque carrega data de
 * pagamento e competência — é dinheiro já liberado, que a folha desconta.
 */
export const STATUS_ADIANTAMENTO = [
  'aguardando_cfo',
  'aprovado_para_pagamento',
  'paga',
  'recusado',
  // Legado: `aguardando_cro` (0127, a mesa do CRO que a 0129 tirou do fluxo)
  // e `solicitado` (de antes das etapas). Os dois são lidos como a mesa do
  // CFO, e ficam no catálogo pela janela de deploy.
  'aguardando_cro',
  'solicitado',
  'agendado',
] as const
export type StatusAdiantamento = (typeof STATUS_ADIANTAMENTO)[number]

export interface Adiantamento {
  id: string
  user_id: string
  valor: number
  salario_base: number | null
  percentual: number | null
  motivo: MotivoAdiantamento | null
  justificativa: string | null
  /** Texto livre e OPCIONAL de quem pede (0131). Não é a justificativa do "Outro". */
  motivacao: string | null
  recebimento_desejado: string | null
  status: StatusAdiantamento
  aprovado_cro_por: string | null
  aprovado_cro_em: string | null
  aprovado_cfo_por: string | null
  aprovado_cfo_em: string | null
  /** Quem registrou o pedido (0128). Diferente de `user_id` = o RH abriu por ela. */
  solicitado_por: string | null
  data_pagamento: string | null
  competencia_desconto: string | null
  justificativa_rh: string | null
  decidido_por: string | null
  created_at: string
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function parseDate(value: string): Date {
  const [y, m, d] = value.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** 'AAAA-MM-DD' → 'AAAA-MM-01' (primeiro dia do mês da data). */
function primeiroDiaDoMes(iso: string): string {
  return `${iso.slice(0, 7)}-01`
}

/**
 * EM QUE FOLHA O ADIANTAMENTO É DESCONTADO: a do mês em que o dinheiro saiu.
 *
 * ⚠️ A regra existe em TRÊS lugares: aqui, na edge function e em
 * `frontend/src/modules/financeiro/lib.ts` — que é onde ficam os testes, porque
 * o backend não tem suíte. Mudou uma, mude as outras.
 *
 * Era o mês SEGUINTE ao pagamento (`mesSeguinte`, removida com esta mudança).
 * Pago em 26/08, descontava em setembro, e a folha de agosto — a que o RH tem
 * aberta na tela — não mostrava nada. Ninguém escolheu isso: a tela do
 * agendamento só manda `data_pagamento`, então este padrão decidia sozinho e
 * não aparecia em lugar nenhum.
 *
 * Recorte em string, sem `Date`: é o mesmo cuidado com fuso que o resto do
 * módulo tem, e evita que um pagamento no dia 1º em fuso negativo caia no mês
 * anterior — que era, aliás, um defeito latente do `new Date(y, m, 1)` acima.
 */
function competenciaDoDesconto(dataPagamento: string): string {
  return `${dataPagamento.slice(0, 7)}-01`
}

/** Hoje à meia-noite (fuso local), para comparar com datas AAAA-MM-DD. */
function hoje(): Date {
  const agora = new Date()
  return new Date(agora.getFullYear(), agora.getMonth(), agora.getDate())
}

/** Arredonda para 2 casas (evita ruído de ponto flutuante nos somatórios). */
/** Dias no mês da competência ('AAAA-MM-01'). Fevereiro bissexto incluso. */
function diasNoMes(competencia: string): number {
  const ano = Number(competencia.slice(0, 4))
  const mes = Number(competencia.slice(5, 7))
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate()
}

/**
 * Quantos dias de uma ausência caem DENTRO da competência.
 *
 * Uma falta de 30/09 a 02/10 são quatro dias, mas dois deles são de setembro e
 * dois de outubro — e cada mês fecha a sua folha. Descontar os quatro no mês do
 * `data_inicio` cobraria de setembro dias em que a pessoa nem estava contratada
 * naquela competência.
 *
 * Comparação em string 'AAAA-MM-DD', que é lexicograficamente ordenável e não
 * passa por `Date` — o mesmo cuidado com fuso que o resto do módulo tem.
 */
export function diasNaCompetencia(
  competencia: string,
  dataInicio: string,
  dataFim: string,
): number {
  const primeiro = competencia
  const ultimo = `${competencia.slice(0, 7)}-${String(diasNoMes(competencia)).padStart(2, '0')}`
  const inicio = dataInicio > primeiro ? dataInicio : primeiro
  const fim = dataFim < ultimo ? dataFim : ultimo
  if (inicio > fim) return 0
  const ms = Date.parse(`${fim}T00:00:00Z`) - Date.parse(`${inicio}T00:00:00Z`)
  return Math.round(ms / 86_400_000) + 1
}

/**
 * O intervalo da ausência limitado às bordas da competência.
 *
 * Mesma aritmética de `diasNaCompetencia`, e de propósito: as duas respondem
 * sobre o mesmo recorte — uma diz quantos dias, a outra diz quais. Se
 * divergissem, a tela mostraria um período que não bate com o desconto.
 */
export function recortarNaCompetencia(
  competencia: string,
  dataInicio: string,
  dataFim: string,
): { inicio: string; fim: string } {
  const ultimo = `${competencia.slice(0, 7)}-${String(diasNoMes(competencia)).padStart(2, '0')}`
  return {
    inicio: dataInicio > competencia ? dataInicio : competencia,
    fim: dataFim < ultimo ? dataFim : ultimo,
  }
}

/**
 * O desconto de N dias de falta sobre a base do mês: `base ÷ 30 × dias`.
 *
 * Trinta dias corridos, sempre — não os dias úteis nem os dias do mês. É a
 * convenção do salário-dia, e a única que dá o mesmo valor de dia em fevereiro
 * e em julho.
 *
 * ⚠️ A MESMA regra vive em `frontend/src/modules/financeiro/lib.ts`, que é onde
 * ela tem teste (este backend não tem suíte) e de onde a tela tira o "N dias ×
 * R$ X/dia". Mudou aqui, mude lá — e é lá que o teste vai acusar.
 *
 * O arredondamento acontece UMA VEZ, no fim. Arredondar o valor do dia antes de
 * multiplicar erra: com base 5.000, o dia é 166,6667; dois dias são 333,33, e
 * não os 333,34 que sairiam de 166,67 × 2.
 */
export function descontoDeFaltas(base: number, dias: number): number {
  if (base <= 0 || dias <= 0) return 0
  return arred2((base / 30) * dias)
}

function arred2(n: number): number {
  return Math.round(n * 100) / 100
}

/** '' e undefined viram null; strings são aparadas. */
function textoOuNull(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const aparado = value.trim()
  return aparado === '' ? null : aparado
}

/* ────────────────────────────── Adiantamentos ────────────────────────────── */

export interface NovoAdiantamento {
  valor: unknown
  motivo: unknown
  justificativa?: unknown
  /** Contexto livre e opcional (0131). Vazio ou só espaço vira null. */
  motivacao?: unknown
  recebimento_desejado: unknown
  /**
   * Em nome de quem (0128). Ausente = de quem está logado, como sempre foi.
   * Outra pessoa, só o RH: é o pedido de emergência.
   */
  user_id?: unknown
}

/**
 * Quem pode receber um adiantamento aberto pelo RH: alguém do portal que não
 * foi desligado e que está na folha.
 *
 * O desligado fica de fora porque adiantamento é DESCONTO EM FOLHA, e quem saiu
 * não tem mais folha para descontar — o dinheiro sairia e não voltaria, sem erro
 * e sem log. Acerto com quem saiu é rescisão, que tem aba própria.
 *
 * A conta FORA DA FOLHA (`profiles.fora_da_folha`, 0100) fica de fora pelo
 * mesmo motivo: é a conta de TI que administra o portal, tem perfil e papel e
 * nunca entra em `computarFolha`. O seletor da tela já a esconde; aqui é a
 * tranca de verdade, para o pedido não entrar por uma chamada direta.
 */
async function conferirQuemRecebe(userId: string): Promise<void> {
  const [{ data: perfil, error: erroPerfil }, { data: saiu, error: erroSaiu }] = await Promise.all([
    supabaseAdmin.from('profiles').select('id, fora_da_folha').eq('id', userId).maybeSingle(),
    supabaseAdmin.from('desligamentos').select('user_id').eq('user_id', userId).maybeSingle(),
  ])
  if (erroPerfil) throw erroPerfil
  if (erroSaiu) throw erroSaiu
  if (!perfil) throw new FinanceiroError(404, 'Colaborador não encontrado.')
  if (saiu) {
    throw new FinanceiroError(
      400,
      'Esta pessoa foi desligada: adiantamento é descontado em folha, e ela não tem mais folha.',
    )
  }
  if ((perfil as { fora_da_folha?: boolean | null }).fora_da_folha === true) {
    throw new FinanceiroError(
      400,
      'Esta conta está fora da folha de pagamentos: não há folha onde descontar um adiantamento.',
    )
  }
}

/**
 * POST /api/financeiro/adiantamentos — o próprio usuário solicita um
 * adiantamento. O salário base vem de fichas.valor_mensal de quem RECEBE;
 * o percentual (valor/base) é gravado para o card do RH.
 *
 * O PEDIDO DE EMERGÊNCIA (0128). O RH abre em nome de qualquer pessoa ativa e
 * para QUALQUER data — hoje, ou já passada, quando o dinheiro saiu antes de o
 * pedido ser registrado. As quartas-feiras com 48h de antecedência são regra da
 * tela de quem pede para si; aqui o que vale para todo mundo é a data futura, e
 * só o RH passa sem ela. O que NÃO muda é o caminho: o pedido nasce na etapa
 * do CRO como qualquer outro. Emergência muda quem abre, não quem assina.
 *
 * `solicitado_por` grava quem registrou, sempre. É o que deixa a fila dizer
 * "aberto pelo RH" — sem isso o pedido pareceria feito pela própria pessoa.
 */
export async function solicitarAdiantamento(
  user: AuthUser,
  input: NovoAdiantamento,
): Promise<Adiantamento> {
  const valor = Number(input.valor)
  if (!Number.isFinite(valor) || valor <= 0) {
    throw new FinanceiroError(400, 'Valor do adiantamento inválido. Informe um número maior que zero.')
  }

  const motivo = textoOuNull(input.motivo)
  if (motivo == null || !(MOTIVOS_ADIANTAMENTO as readonly string[]).includes(motivo)) {
    throw new FinanceiroError(400, 'Motivo do adiantamento inválido.')
  }

  const justificativa = textoOuNull(input.justificativa)
  if (motivo === 'outro' && justificativa == null) {
    throw new FinanceiroError(400, 'Descreva a justificativa quando o motivo for "Outro".')
  }

  // A MOTIVAÇÃO (0131) nunca barra o pedido: é o que a pessoa quiser contar, em
  // qualquer motivo. Só se apara — '' e '   ' gravam NULL, para a fila do RH
  // não mostrar uma linha em branco como se fosse texto.
  const motivacao = textoOuNull(input.motivacao)

  const ehRh = user.papel === 'rh'

  const recebimento = textoOuNull(input.recebimento_desejado)
  if (recebimento == null || !DATE_RE.test(recebimento)) {
    throw new FinanceiroError(400, 'Data de recebimento inválida. Use o formato AAAA-MM-DD.')
  }
  if (!ehRh && parseDate(recebimento).getTime() <= hoje().getTime()) {
    throw new FinanceiroError(400, 'A data de recebimento desejada deve ser uma data futura.')
  }

  const quemRecebe = textoOuNull(input.user_id) ?? user.id
  if (quemRecebe !== user.id) {
    if (!ehRh && !rhIrrestrito(user)) {
      throw new FinanceiroError(403, 'Só o RH abre adiantamento em nome de outra pessoa.')
    }
    await conferirQuemRecebe(quemRecebe)
  }

  // Salário base de QUEM RECEBE (fichas.valor_mensal), lido via admin. No pedido
  // de emergência não é o do RH: o percentual tem de falar da folha que desconta.
  const { data: ficha, error: fichaError } = await supabaseAdmin
    .from('fichas')
    .select('valor_mensal')
    .eq('user_id', quemRecebe)
    .maybeSingle()
  if (fichaError) throw fichaError

  const salarioBase = ficha?.valor_mensal != null ? Number(ficha.valor_mensal) : null
  const percentual =
    salarioBase != null && salarioBase > 0 ? arred2((valor / salarioBase) * 100) : null

  const { data, error } = await supabaseAdmin
    .from('adiantamentos')
    .insert({
      user_id: quemRecebe,
      solicitado_por: user.id,
      valor,
      salario_base: salarioBase,
      percentual,
      motivo,
      justificativa,
      motivacao,
      recebimento_desejado: recebimento,
      // A primeira das duas etapas (0129): o pedido nasce na mesa do CFO. O
      // default da coluna diz o mesmo; explícito aqui porque é a linha que se
      // lê ao procurar onde o pedido nasce.
      status: 'aguardando_cfo',
    })
    .select('*')
    .single()
  if (error) throw error
  return data as Adiantamento
}

async function buscarAdiantamento(id: string): Promise<Adiantamento> {
  const { data, error } = await supabaseAdmin
    .from('adiantamentos')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new FinanceiroError(404, 'Solicitação de adiantamento não encontrada.')
  return data as Adiantamento
}

/* ──────────────── As três etapas do adiantamento (0127) ──────────────────── */

/**
 * AS TRÊS ETAPAS, na ordem em que o pedido as percorre.
 *
 * ⚠️ A ESPECIFICAÇÃO TESTÁVEL é `frontend/src/modules/financeiro/etapasDoAdiantamento.ts`,
 *    com `__tests__/etapas-do-adiantamento.test.ts`. Esta é uma das TRÊS cópias
 *    da regra (aqui, no edge e no frontend) — o mesmo arranjo do catálogo de
 *    prêmios e do relógio das 48h, e pelo mesmo motivo: o backend não tem
 *    suíte. Mudou aqui, mudou nas outras duas.
 */
const ETAPAS_DO_ADIANTAMENTO = ['aguardando_cfo', 'aprovado_para_pagamento'] as const
type EtapaDoAdiantamento = (typeof ETAPAS_DO_ADIANTAMENTO)[number]

/**
 * A etapa de um status, ou null se ele não espera decisão.
 *
 * `aguardando_cro` e `solicitado` (legado) são lidos como a mesa do CFO: é o
 * mesmo estado, "ninguém decidiu ainda". A 0129 converteu as linhas existentes,
 * mas o deploy roda as migrations ANTES das edge functions — nessa janela a
 * função antiga ainda grava 'aguardando_cro', e devolver null aqui deixaria
 * essa linha sem botão em tela nenhuma, parada para sempre.
 */
function etapaDoAdiantamento(status: string): EtapaDoAdiantamento | null {
  if (status === 'solicitado' || status === 'aguardando_cro') return 'aguardando_cfo'
  // O legado `agendado` lê "Pagar" e é a mesa do Financeiro (0130): "agendar"
  // era a liberação do CFO com a data, e a 0130 carimba essas linhas com a
  // assinatura dele. ⚠️ Na folha ele segue descontando — `classificarAdiantamento`
  // o trata ANTES de perguntar por etapa.
  if (status === 'agendado') return 'aprovado_para_pagamento'
  return (ETAPAS_DO_ADIANTAMENTO as readonly string[]).includes(status)
    ? (status as EtapaDoAdiantamento)
    : null
}

/** O status seguinte quando a etapa é aprovada. A última leva a `paga`. */
function aposAprovarEtapa(etapa: EtapaDoAdiantamento): EtapaDoAdiantamento | 'paga' {
  if (etapa === 'aguardando_cfo') return 'aprovado_para_pagamento'
  return 'paga'
}

/** A coluna de carimbo que a aprovação daquela etapa preenche. */
const CARIMBO_DA_ETAPA: Record<EtapaDoAdiantamento, 'cfo' | null> = {
  aguardando_cfo: 'cfo',
  // A última não carimba etapa: ela PAGA, e quem pagou fica em `decidido_por`.
  aprovado_para_pagamento: null,
}

/** De quem é cada etapa, para a mensagem do 403 dizer de quem se espera. */
const DONO_DA_ETAPA: Record<EtapaDoAdiantamento, string> = {
  aguardando_cfo: 'do CFO',
  aprovado_para_pagamento: 'do Financeiro',
}

/**
 * Esta pessoa pode decidir ESTA etapa?
 *
 * ⚠️ É AQUI QUE AS ETAPAS SE SEPARAM, e não na guarda de rota.
 *
 * A 0101 deu à função `financeiro` todos os acessos do CFO, e
 * `financeiro-com-acesso-do-cfo.test.ts` guarda isso como PROPRIEDADE: toda
 * guarda de rota aberta a `aprovador_financeiro` tem de abrir a `financeiro`
 * junto. Separar os dois na rota deixaria aquele teste vermelho e romperia uma
 * regra que vale no portal inteiro. Separar AQUI mantém as duas coisas de pé —
 * a rota admite os dois decisores, e esta função diz qual etapa é de quem. É o
 * mesmo arranjo do `podeDecidir` das requisições de vaga, que aquele teste
 * também inspeciona.
 *
 * Sem isto o Financeiro aprovaria a etapa do CFO e em seguida a própria,
 * levando um pedido de `aguardando_cfo` até `paga` sozinho — que é exatamente o
 * que duas etapas existem para impedir.
 *
 * O PAPEL `cfo` NÃO DECIDE: o decisor da primeira etapa é a FUNÇÃO
 * `aprovador_financeiro`. `cfo` é o papel do C-Level inteiro, e o C-Level
 * inteiro não assina pagamento (ver `types.ts`). O PAPEL `rh` também não, por
 * pedido do dono do sistema. E a função `aprovador_cro` saiu do fluxo em
 * 28/10/2026 (0129): o CRO lê a fila e não tem ação nenhuma nela.
 *
 * ⚠️ O RH FICA FORA DESTA FUNÇÃO, MAS NÃO DO SERVIDOR. Quem chama confere
 *    `rhIrrestrito` antes de recusar — é o padrão de todo 403 de service do
 *    portal, e `rh-irrestrito.test.ts` varre as duas árvores exigindo isso. Na
 *    prática: a TELA não oferece botão de etapa ao RH, e o SERVIDOR ainda o
 *    deixa passar, porque "o papel rh não recebe 403 de guarda nenhuma" é
 *    decisão do dono do sistema e vale no portal inteiro. Para valer também
 *    aqui, o adiantamento precisa virar a 5ª exceção documentada — o que exige
 *    escrever o motivo em `rhIrrestrito.ts`, em `public.rh_irrestrito_excecoes()`
 *    e em `FORA_DA_CONCESSAO`, naquele teste.
 */
function podeDecidirEtapa(etapa: EtapaDoAdiantamento, user: AuthUser): boolean {
  if (etapa === 'aguardando_cfo') return user.funcao === 'aprovador_financeiro'
  return user.funcao === 'financeiro'
}

/**
 * A etapa de onde a linha foi recusada — para onde `retroceder` a devolve.
 *
 * Sai do CARIMBO do CFO, e não de uma coluna `status_anterior`: ele existe de
 * qualquer forma, para a trilha de quem aprovou o quê, e derivar dele não tem
 * como divergir do que aconteceu. O carimbo do CRO não entra na conta: a mesa
 * dele não existe mais (0129), e uma linha com ele e sem o do CFO continua
 * esperando o CFO.
 */
function etapaAntesDaRecusa(a: Adiantamento): EtapaDoAdiantamento {
  if (a.aprovado_cfo_em != null) return 'aprovado_para_pagamento'
  return 'aguardando_cfo'
}

/**
 * Quem pode devolver uma linha recusada à etapa anterior: RH, CFO e
 * Financeiro. O mais permissivo de propósito — quem recusou pode estar de
 * férias, e uma fila que só o autor da recusa destrava fica parada esperando
 * uma pessoa. O CRO saiu da lista com o fluxo (0129).
 */
function podeRetrocederAdiantamento(user: AuthUser): boolean {
  if (user.papel === 'rh') return true
  return user.funcao === 'aprovador_financeiro' || user.funcao === 'financeiro'
}

/** Ninguém decide o próprio adiantamento, em etapa nenhuma. */
function recusarAutoDecisaoDoAdiantamento(user: AuthUser, a: Adiantamento): void {
  if (a.user_id === user.id) {
    // A concessão do RH alcança até aqui, como no `recusarAutoDecisao` das
    // solicitações: acima do RH não há quem decida o pedido dele.
    if (!rhIrrestrito(user)) {
      throw new FinanceiroError(403, 'Ninguém decide o próprio adiantamento.')
    }
  }
}

/**
 * POST /api/financeiro/adiantamentos/:id/aprovar — empurra o pedido uma etapa.
 *
 * UMA ROTA PARA AS TRÊS, e quem diz o que acontece é o STATUS da linha, não o
 * corpo da requisição: uma rota por etapa multiplicaria por três a chance de
 * alguém chamar a etapa errada, e o servidor teria de recusar de qualquer jeito.
 *
 * NA ÚLTIMA ETAPA a data de pagamento é OBRIGATÓRIA, e é a mesma regra que o
 * antigo "agendar" tinha: a competência do desconto sai dela, e é ela que faz a
 * folha descontar o adiantamento do salário. Sem data, o portal pagaria e nunca
 * descontaria — sem erro e sem log.
 */
export async function aprovarEtapaDoAdiantamento(
  user: AuthUser,
  id: string,
  body: Record<string, unknown>,
): Promise<Adiantamento> {
  const atual = await buscarAdiantamento(id)
  recusarAutoDecisaoDoAdiantamento(user, atual)

  const etapa = etapaDoAdiantamento(atual.status)
  if (etapa == null) {
    throw new FinanceiroError(409, 'Este adiantamento não está em etapa de aprovação.')
  }
  if (!podeDecidirEtapa(etapa, user) && !rhIrrestrito(user)) {
    throw new FinanceiroError(403, `Esta etapa é ${DONO_DA_ETAPA[etapa]}.`)
  }

  const novo = aposAprovarEtapa(etapa)
  const patch: Record<string, unknown> = { status: novo, decidido_por: user.id }

  // Só o CFO carimba (0129): a mesa do CRO não existe mais, e o carimbo dele
  // ficou como trilha histórica que nada novo preenche.
  if (CARIMBO_DA_ETAPA[etapa] === 'cfo') {
    patch.aprovado_cfo_por = user.id
    patch.aprovado_cfo_em = new Date().toISOString()
  }

  if (novo === 'paga') {
    const dataPagamento = textoOuNull(body.data_pagamento)
    if (dataPagamento == null || !DATE_RE.test(dataPagamento)) {
      throw new FinanceiroError(400, 'Data de pagamento inválida. Use o formato AAAA-MM-DD.')
    }
    const competenciaBruta = textoOuNull(body.competencia_desconto)
    if (competenciaBruta != null && !DATE_RE.test(competenciaBruta)) {
      throw new FinanceiroError(400, 'Competência de desconto inválida. Use o formato AAAA-MM-DD.')
    }
    patch.data_pagamento = dataPagamento
    patch.competencia_desconto =
      competenciaBruta != null
        ? primeiroDiaDoMes(competenciaBruta)
        : competenciaDoDesconto(dataPagamento)
  }

  const { data, error } = await supabaseAdmin
    .from('adiantamentos')
    .update(patch)
    .eq('id', id)
    // Só sai da etapa quem ainda está nela: fecha a corrida de dois cliques, e
    // com três etapas ela ficou mais provável — são três pessoas na mesma fila.
    .eq('status', atual.status)
    .select('*')
    .maybeSingle()
  if (error) throw error
  if (!data) {
    throw new FinanceiroError(409, 'Este adiantamento acabou de ser decidido por outra pessoa.')
  }
  return data as Adiantamento
}

/**
 * POST /api/financeiro/adiantamentos/:id/recusar — encerra em `recusado`, de
 * qualquer uma das três etapas. Justificativa obrigatória: quem pediu tem
 * direito a saber por quê, e quem for retroceder precisa ler o motivo.
 *
 * Os CARIMBOS das etapas já vencidas ficam como estão — é o que diz até onde o
 * pedido tinha subido, e é de onde `retroceder` deriva para onde devolvê-lo.
 */
export async function recusarAdiantamento(
  user: AuthUser,
  id: string,
  justificativaRh: string,
): Promise<Adiantamento> {
  const atual = await buscarAdiantamento(id)
  recusarAutoDecisaoDoAdiantamento(user, atual)

  const etapa = etapaDoAdiantamento(atual.status)
  if (etapa == null) {
    throw new FinanceiroError(409, 'Este adiantamento não está em etapa de aprovação.')
  }
  if (!podeDecidirEtapa(etapa, user) && !rhIrrestrito(user)) {
    throw new FinanceiroError(403, `Esta etapa é ${DONO_DA_ETAPA[etapa]}.`)
  }

  const { data, error } = await supabaseAdmin
    .from('adiantamentos')
    .update({ status: 'recusado', justificativa_rh: justificativaRh, decidido_por: user.id })
    .eq('id', id)
    .eq('status', atual.status)
    .select('*')
    .maybeSingle()
  if (error) throw error
  if (!data) {
    throw new FinanceiroError(409, 'Este adiantamento acabou de ser decidido por outra pessoa.')
  }
  return data as Adiantamento
}

/**
 * POST /api/financeiro/adiantamentos/:id/retroceder — devolve a linha recusada
 * à etapa de onde ela foi recusada.
 *
 * A JUSTIFICATIVA DA RECUSA FICA GRAVADA. Apagá-la perderia o único registro de
 * por que a linha parou — não há tabela de eventos para adiantamento —, e na
 * tela ela não atrapalha: "Resposta do RH" só aparece na linha recusada.
 *
 * A PAGA NÃO VOLTA: retroceder desfaz uma decisão que não tirou dinheiro de
 * lugar nenhum. Desfazer pagamento é outro assunto, e passaria pela folha.
 */
export async function retrocederAdiantamento(user: AuthUser, id: string): Promise<Adiantamento> {
  const atual = await buscarAdiantamento(id)
  if (atual.status !== 'recusado') {
    throw new FinanceiroError(409, 'Só um adiantamento recusado pode voltar para a etapa anterior.')
  }
  if (!podeRetrocederAdiantamento(user) && !rhIrrestrito(user)) {
    throw new FinanceiroError(403, 'Permissão insuficiente para retroceder este adiantamento.')
  }

  const { data, error } = await supabaseAdmin
    .from('adiantamentos')
    .update({ status: etapaAntesDaRecusa(atual) })
    .eq('id', id)
    .eq('status', 'recusado')
    .select('*')
    .maybeSingle()
  if (error) throw error
  if (!data) {
    throw new FinanceiroError(409, 'Este adiantamento acabou de ser alterado por outra pessoa.')
  }
  return data as Adiantamento
}

/* ───────── O status FINAL do adiantamento, que só o Financeiro alterna ────── */

/**
 * O Financeiro pode alternar o status FINAL desta linha entre pago e reprovado?
 *
 * ⚠️ ESPELHO de `podeAlternarStatusFinal` em
 *    `frontend/src/modules/financeiro/etapasDoAdiantamento.ts`, que é a
 *    especificação testável (`etapas-do-adiantamento.test.ts`). A regra existe
 *    em TRÊS lugares — lá, aqui e na outra cópia do backend. Mudou numa, mudou
 *    nas três.
 *
 * Pedido de 28/10/2026: "o financeiro pode mudar o estado do status mesmo após
 * aprovado", e a reprovada "pode mudar para aprovado quando quiser, somente
 * pelo perfil financeiro". Até a 0129 isso era do RH; agora é só da função
 * `financeiro`.
 *
 * ⚠️ É UMA TRAVA DE DINHEIRO, e o carimbo do CFO é ela. A linha reprovada pelo
 *    CFO não tem o carimbo dele: promovê-la a `paga` liberaria o adiantamento
 *    sem a assinatura que a primeira etapa existe para exigir. Só a reprovada
 *    DEPOIS do CFO — a do próprio Financeiro — tem a assinatura de cima já
 *    dada. O caminho de volta da outra é `retroceder`. A paga já passou pelo
 *    CFO por definição (o check do banco exige), então dela sempre se volta.
 */
function podeAlternarStatusFinalDoAdiantamento(a: Adiantamento, user: AuthUser): boolean {
  if (user.funcao !== 'financeiro') return false
  return porQueNaoAlterna(a) == null
}

/**
 * Por que ESTA linha não tem o fim alternado — ou null, se tem.
 *
 * É a metade de ESTADO de `podeAlternarStatusFinalDoAdiantamento`, separada
 * porque o 409 tem de dizer o motivo e porque ela vale para todo mundo: a
 * concessão do RH atravessa o 403 de quem pode, não o estado da linha.
 * Reprovada pelo CFO não vira paga nem pelo RH — faltaria a assinatura dele.
 */
function porQueNaoAlterna(a: Adiantamento): string | null {
  if (a.status === 'paga') return null
  if (etapaDoAdiantamento(a.status) != null) {
    return 'Este adiantamento ainda está em etapa de aprovação: quem decide é o dono da etapa.'
  }
  if (a.status !== 'recusado') return 'Só um adiantamento pago ou reprovado tem o fim alterado.'
  if (etapaAntesDaRecusa(a) !== 'aprovado_para_pagamento') {
    return 'Este adiantamento foi reprovado pelo CFO, não pelo Financeiro. Devolva-o à fila com retroceder.'
  }
  return null
}

/**
 * PATCH /api/financeiro/adiantamentos/:id/status — o Financeiro corrige o fim.
 *
 * SÓ OS DOIS STATUS FINAIS, e a rota não aceita etapa: empurrar etapa é
 * `/aprovar`, reprovar dentro de uma etapa é `/recusar`, e devolver a
 * reprovada à fila é `/retroceder`. Esta rota é a correção do FIM — "mudar o
 * estado do status mesmo após aprovado", e a reprovada que volta a paga.
 *
 * ⚠️ VIRAR `paga` EXIGE A DATA DE PAGAMENTO. É dela que sai a
 *    `competencia_desconto`, e é a competência que faz a folha descontar o
 *    adiantamento do salário. Sem ela o portal libera o dinheiro e NUNCA o
 *    desconta — sem erro e sem log. É a mesma regra da última etapa, e por isso
 *    a mesma validação.
 *
 * ⚠️ VIRAR `recusado` APAGA `data_pagamento` E `competencia_desconto`, na MESMA
 *    escrita. A folha desconta com base nos dois (`classificarAdiantamento`), e
 *    deixá-los preenchidos manteria o desconto de um adiantamento reprovado —
 *    dinheiro tirado do salário de quem não recebeu nada. O CARIMBO do CFO,
 *    não: ele é a trilha de quem assinou o quê, e é o que deixa a linha voltar
 *    a paga depois.
 */
export async function definirStatusFinalDoAdiantamento(
  user: AuthUser,
  id: string,
  body: Record<string, unknown>,
): Promise<Adiantamento> {
  const atual = await buscarAdiantamento(id)
  recusarAutoDecisaoDoAdiantamento(user, atual)

  // O RH manda em qualquer status (06/11/2026): antes da régua do fim.
  if (rhIrrestrito(user)) return definirStatusDoAdiantamentoComoRh(user, atual, body)

  // QUEM: a função `financeiro`. O RH atravessa, como em todo 403 do portal.
  if (!podeAlternarStatusFinalDoAdiantamento(atual, user) && user.funcao !== 'financeiro' && !rhIrrestrito(user)) {
    throw new FinanceiroError(403, 'Só o Financeiro altera o status final de um adiantamento.')
  }
  // O ESTADO: vale para todo mundo, RH inclusive — ver `porQueNaoAlterna`.
  const impedimento = porQueNaoAlterna(atual)
  if (impedimento != null) {
    throw new FinanceiroError(409, impedimento)
  }

  const alvo = textoOuNull(body.status)
  if (alvo !== 'paga' && alvo !== 'recusado') {
    throw new FinanceiroError(400, 'Status inválido. Aqui só se alterna entre pago e reprovado.')
  }
  if (alvo === atual.status) {
    throw new FinanceiroError(409, 'Este adiantamento já está nesse status.')
  }

  const patch: Record<string, unknown> = { status: alvo, decidido_por: user.id }

  if (alvo === 'paga') {
    const dataPagamento = textoOuNull(body.data_pagamento)
    if (dataPagamento == null || !DATE_RE.test(dataPagamento)) {
      throw new FinanceiroError(400, 'Data de pagamento inválida. Use o formato AAAA-MM-DD.')
    }
    const competenciaBruta = textoOuNull(body.competencia_desconto)
    if (competenciaBruta != null && !DATE_RE.test(competenciaBruta)) {
      throw new FinanceiroError(400, 'Competência de desconto inválida. Use o formato AAAA-MM-DD.')
    }
    patch.data_pagamento = dataPagamento
    patch.competencia_desconto =
      competenciaBruta != null
        ? primeiroDiaDoMes(competenciaBruta)
        : competenciaDoDesconto(dataPagamento)
  } else {
    // ⚠️ O RASTRO DO PAGAMENTO SAI JUNTO. Ver o aviso do cabeçalho: sem isto a
    //    folha segue descontando um adiantamento reprovado.
    patch.data_pagamento = null
    patch.competencia_desconto = null
  }

  const { data, error } = await supabaseAdmin
    .from('adiantamentos')
    .update(patch)
    .eq('id', id)
    // Só alterna quem ainda está no status que foi lido: fecha a corrida de
    // dois cliques, como nas etapas.
    .eq('status', atual.status)
    .select('*')
    .maybeSingle()
  if (error) throw error
  if (!data) {
    throw new FinanceiroError(409, 'Este adiantamento acabou de ser alterado por outra pessoa.')
  }
  return data as Adiantamento
}

/* ───────── O RH manda em qualquer status do adiantamento (06/11/2026) ───── */

/**
 * Os quatro estados canônicos — os que a tela oferece ao RH (`acoesDoRh`). O
 * legado (`solicitado`, `aguardando_cro`, `agendado`) é ORIGEM possível, nunca
 * destino: ninguém cria linha nova nesses nomes.
 */
const STATUS_DO_RH_NO_ADIANTAMENTO = [
  'aguardando_cfo',
  'aprovado_para_pagamento',
  'paga',
  'recusado',
] as const

/**
 * O RH MANDA EM QUALQUER STATUS, A QUALQUER MOMENTO — pedido do dono do
 * sistema (06/11/2026). A régua do fim (`porQueNaoAlterna`) e a das etapas
 * (`podeDecidirEtapa`) continuam para o CFO e o Financeiro; o RH entra por
 * aqui e grava o alvo com as colunas que cada etapa carrega:
 *
 *   · AGUARDANDO CFO: sem carimbo do CFO, sem data, sem competência — a linha
 *     volta ao começo.
 *   · PAGAR e PAGO: o carimbo do CFO entra se faltava, porque o check
 *     `adiantamentos_etapa_tem_carimbo` (0129) RECUSA essas duas etapas sem
 *     ele — e um RH sem o carimbo levaria um 500 do Postgres em vez de uma
 *     etapa. "Pago" ainda exige a data de pagamento, de onde sai a competência
 *     do desconto: é ela que a folha lê.
 *   · REPROVADO: sem data e sem competência; a justificativa do corpo, se vier.
 *
 * `decidido_por` é o RH em todas: quem mandou fica registrado na linha.
 */
async function definirStatusDoAdiantamentoComoRh(
  user: AuthUser,
  atual: Adiantamento,
  body: Record<string, unknown>,
): Promise<Adiantamento> {
  const alvo = textoOuNull(body.status)
  if (alvo == null || !(STATUS_DO_RH_NO_ADIANTAMENTO as readonly string[]).includes(alvo)) {
    throw new FinanceiroError(
      400,
      `Status inválido. Use ${STATUS_DO_RH_NO_ADIANTAMENTO.join(', ')}.`,
    )
  }
  if (alvo === atual.status) {
    throw new FinanceiroError(409, 'Este adiantamento já está nesse status.')
  }

  const agora = new Date().toISOString()
  const patch: Record<string, unknown> = { status: alvo, decidido_por: user.id }

  if (alvo === 'aguardando_cfo') {
    patch.aprovado_cfo_por = null
    patch.aprovado_cfo_em = null
  }
  if (alvo === 'aprovado_para_pagamento' || alvo === 'paga') {
    patch.aprovado_cfo_por = atual.aprovado_cfo_por ?? user.id
    patch.aprovado_cfo_em = atual.aprovado_cfo_em ?? agora
  }

  if (alvo === 'paga') {
    const dataPagamento = textoOuNull(body.data_pagamento)
    if (dataPagamento == null || !DATE_RE.test(dataPagamento)) {
      throw new FinanceiroError(400, 'Data de pagamento inválida. Use o formato AAAA-MM-DD.')
    }
    const competenciaBruta = textoOuNull(body.competencia_desconto)
    if (competenciaBruta != null && !DATE_RE.test(competenciaBruta)) {
      throw new FinanceiroError(400, 'Competência de desconto inválida. Use o formato AAAA-MM-DD.')
    }
    patch.data_pagamento = dataPagamento
    patch.competencia_desconto =
      competenciaBruta != null
        ? primeiroDiaDoMes(competenciaBruta)
        : competenciaDoDesconto(dataPagamento)
  } else {
    patch.data_pagamento = null
    patch.competencia_desconto = null
  }

  if (alvo === 'recusado') {
    const justificativaRh = textoOuNull(body.justificativa_rh)
    if (justificativaRh != null) patch.justificativa_rh = justificativaRh
  }

  const { data, error } = await supabaseAdmin
    .from('adiantamentos')
    .update(patch)
    .eq('id', atual.id)
    .eq('status', atual.status)
    .select('*')
    .maybeSingle()
  if (error) throw error
  if (!data) {
    throw new FinanceiroError(409, 'Este adiantamento acabou de ser alterado por outra pessoa.')
  }
  return data as Adiantamento
}

/* ────────────────────────── Folha de pagamentos ──────────────────────────── */

export interface FolhaAjuste {
  id: string
  user_id: string
  competencia: string
  va: number
  vt: number
  premio: number
  bonificacao: number
  comissao: number
  outros: number
  descontos_extra: number
  obs: string | null
  created_at: string | null
}

export interface FolhaLinha {
  user_id: string
  nome: string | null
  setor: string | null
  cargo: string | null
  base: number
  /**
   * O acordo de mínimo garantido/fixo em vigência, quando existe — mesmo quando
   * o salário o supera e é o salário que paga. A coluna diz QUAL é o acordo, e
   * não só quando ele pesou; `origem` é quem responde o que virou base.
   */
  minimo: number | null
  /**
   * De onde saiu a `base`. Existe porque o número sozinho não explica: o RH
   * editava o salário no Cadastro, a folha não mudava, e nada na tela dizia que
   * quem mandava ali era o mínimo garantido.
   *
   * 'sem_salario' é a pessoa que está ATIVA e não tem valor mensal cadastrado —
   * seja porque a ficha não existe, seja porque o campo ficou vazio. A base
   * dela é 0, e 0 sem aviso é indistinguível de um salário de R$ 0,00.
   */
  origem: OrigemDaBase
  /**
   * Presente SÓ no mês da contratação: a base veio proporcional aos dias
   * corridos desde `desde`. O RH que vê um salário menor que o da ficha precisa
   * da conta na tela, não de uma calculadora.
   */
  novato?: ProporcaoNovato
  /**
   * Os adiantamentos JÁ LIBERADOS que descontam nesta competência, com os
   * pedidos que formam o total.
   *
   * Era um número seco. Quem lia a folha via o desconto e não tinha como saber
   * QUAL pedido o gerou — mesma pergunta que `diarias` e `comissoes` já
   * respondem, e pelo mesmo motivo: é um número que o RH não lançou.
   */
  adiantamentos: LancamentoDerivado
  /**
   * Quantos pedidos ainda estão `solicitado` — fora da conta, de propósito.
   *
   * Ninguém decidiu aquilo, e descontar o que não foi aprovado erra a favor da
   * empresa. Mas quem vai fechar a folha precisa saber que existem: sem isto o
   * pedido some da tela até ser liberado, e "pedi e não aparece nada" não tem
   * resposta. É a mesma regra que a aba de Rescisões já aplica.
   */
  adiantamentos_pendentes: number
  beneficios: number
  /** Total descontado: o que o RH lançou à mão MAIS as faltas da competência. */
  descontos: number
  /**
   * A parte do desconto que veio de falta: quantos dias, quanto, e QUANDO.
   *
   * Vem separada porque `descontos` sozinho não explica de onde saiu o número —
   * e a primeira pergunta de quem abre a folha e vê um desconto que não lançou
   * é exatamente essa.
   *
   * `periodos` traz as datas já RECORTADAS na competência. Uma falta de 30/09 a
   * 02/10 aparece em outubro como 01/10–02/10, que são os dois dias que a folha
   * de outubro está cobrando — mostrar o intervalo inteiro exibiria quatro dias
   * ao lado de um desconto de dois.
   */
  faltas: { dias: number; valor: number; periodos: { inicio: string; fim: string }[] }
  /**
   * Diárias aprovadas que caem nesta competência.
   *
   * Coluna PRÓPRIA no líquido, fora de `beneficios` — que continua sendo só o
   * que o RH lançou à mão. Vêm com detalhe pelo mesmo motivo de `faltas`: um
   * número na folha que o RH não lançou precisa dizer de onde veio. `itens`
   * carrega o id de cada solicitação — é o que atende o §14 ("clicar no valor
   * e consultar a solicitação que gerou o lançamento") sem tabela de vínculo:
   * o vínculo é a própria leitura, refeita a cada abertura da tela.
   *
   * ⚠️ O REEMBOLSO SAIU DESTA CONTA, e não por limpeza: ele é pago POR FORA,
   * pelo Comprovante de pagamento. Não o traga de volta para "conferência" —
   * uma coluna de folha que ninguém paga pela folha é o convite a pagar duas
   * vezes. Quem credita reembolso é `computarRescisoes`, e só para quem sai.
   */
  diarias: LancamentoDerivado
  /**
   * Comissão IMPORTADA de planilha na competência (§5).
   *
   * Não confundir com `ajuste.comissao`, que é o lançamento MANUAL do RH e
   * continua existindo: uma é a planilha do Financeiro, a outra é a correção
   * pontual. As duas somam, e ficam separadas para que a segunda não pareça ter
   * apagado a primeira.
   */
  comissoes: LancamentoDerivado
  liquido: number
  /** Ajustes lançados pelo RH na competência (null = nenhum). */
  ajuste: FolhaAjuste | null
}

/** Um valor que a folha soma mas não guarda: total + as origens que o formam. */
export interface LancamentoDerivado {
  valor: number
  itens: {
    id: string
    valor: number
    motivo: string | null
    descricao: string | null
    /**
     * Só adiantamento (0138): o RH desconsiderou o desconto. O item continua
     * na lista — quem confere a folha precisa ver que ele existe e por que
     * não conta —, mas fica FORA de `valor`.
     */
    desconsiderado?: { justificativa: string; em: string } | null
    /**
     * Só adiantamento (0139): o RH editou o valor descontado. `valor` do item
     * já é o valor EDITADO (o que entra na soma); o do adiantamento vem aqui.
     */
    editado?: { valor_original: number; justificativa: string; em: string } | null
  }[]
}

export interface FolhaTotais {
  base: number
  adiantamentos: number
  beneficios: number
  descontos: number
  /** Só a parcela de falta, para o rodapé poder abrir o total. */
  faltas: number
  /**
   * As parcelas derivadas de solicitação aprovada. O REEMBOLSO NÃO ESTÁ entre
   * elas: é pago fora da folha (ver `diarias` em `FolhaLinha`).
   */
  diarias: number
  comissoes: number
  liquido: number
}

export interface Folha {
  competencia: string
  status: 'aberta' | 'fechada'
  linhas: FolhaLinha[]
  totais: FolhaTotais
}

interface MinimoGarantidoRow {
  user_id: string
  valor: number | null
  valido_ate: string | null
  fixo_apos: string | null
}

/**
 * QUAL ADIANTAMENTO DESCONTA DESTA FOLHA.
 *
 * ⚠️ A regra existe em TRÊS lugares: aqui, na edge function e em
 * `frontend/src/modules/financeiro/etapasDoAdiantamento.ts` — que é onde ficam
 * os testes, porque o backend não tem suíte. Mudou uma, mude as outras.
 *
 * - 'desconta': liberado (`paga`, ou o legado `agendado`) com a competência de
 *   desconto igual à da folha.
 * - 'pendente': ainda numa das três etapas. NÃO entra na conta — ninguém
 *   terminou de decidir, e descontar antes da decisão erra a favor da empresa.
 *   Mas aparece na linha, porque quem vai fechar a folha precisa saber que
 *   existe. Com três etapas a espera ficou mais longa, o que torna a distinção
 *   mais importante, não menos.
 * - 'fora': recusado, liberado para outro mês, liberado sem competência.
 *
 * ⚠️ STATUS DESCONHECIDO CAI EM 'fora' de propósito: se um estado novo nascer
 *    amanhã, o padrão seguro é não mexer no dinheiro de ninguém. Foi essa
 *    cláusula que quase transformou a 0127 num bug de dinheiro — `paga` é um
 *    estado NOVO, e sem entrar na lista abaixo à mão o portal pagaria o
 *    adiantamento e nunca mais o descontaria, sem erro e sem log.
 */
function classificarAdiantamento(
  a: { status: string; competencia_desconto: string | null },
  competencia: string,
): 'desconta' | 'pendente' | 'fora' {
  /*
   * ⚠️ `agendado` ANTES de `etapaDoAdiantamento`, e a ordem é a regra. Desde a
   *    0130 ele é a mesa do Financeiro (etapa), mas é dinheiro que JÁ SAIU, de
   *    antes das etapas, e a folha continua descontando. Deixá-lo cair em
   *    'pendente' pararia o desconto de todo adiantamento antigo, sem erro e
   *    sem log.
   */
  if (a.status === 'paga' || a.status === 'agendado') {
    return a.competencia_desconto === competencia ? 'desconta' : 'fora'
  }
  if (etapaDoAdiantamento(a.status) != null) return 'pendente'
  return 'fora'
}

/** De onde saiu a base — o que a folha mostra para não deixar dúvida. */
/** O que a folha anota quando o mês é o da contratação. */
export interface ProporcaoNovato {
  desde: string
  dias: number
  fracao: number
}

/**
 * O PRIMEIRO MÊS DO NOVATO É PROPORCIONAL, EM TRINTA AVOS.
 *
 * ⚠️ A regra existe em TRÊS lugares: aqui, na outra cópia do servidor e em
 * `frontend/src/modules/financeiro/lib.ts` — que é onde ficam os testes.
 *
 * Quem entra no meio do mês recebia o mês inteiro: a folha só olhava o valor
 * da ficha, nunca o `profiles.data_contrato`. O dia do novato vale salário ÷
 * 30 — o MESMO trinta do `descontoDeFaltas`, sempre 30, tenha o mês 28 ou 31
 * dias. Paga os dias corridos da entrada ao fim do mês, com dois limites que
 * fazem a régua fechar: o teto é o salário cheio (31 corridos não pagam
 * 31/30) e quem entrou no dia 1º trabalhou o mês inteiro e recebe cheio,
 * inclusive em fevereiro (28 ÷ 30 pagaria 93% de quem não perdeu um dia).
 * No mês seguinte a fração deixa de existir e o valor volta a ser cheio
 * sozinho — a regra compara meses, não precisa de virada manual.
 *
 * Devolve `null` quando não há o que proporcionar: contratação em mês
 * anterior (valor cheio) ou ficha SEM `data_contrato` — dado ausente não pode
 * zerar o salário de ninguém, e o cadastro antigo tem gente sem essa data.
 * Contratação em mês FUTURO devolve fração 0: a pessoa ainda não estava aqui.
 */
export function proporcaoDoNovato(
  competencia: string,
  dataContrato: string | null | undefined,
): ProporcaoNovato | null {
  const contrato = (dataContrato ?? '').slice(0, 10)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(contrato)) return null

  const mesCompetencia = competencia.slice(0, 7)
  if (contrato.slice(0, 7) < mesCompetencia) return null

  const [ano, mes] = competencia.split('-').map(Number)
  const diasDoMes = new Date(Date.UTC(ano, mes, 0)).getUTCDate()
  const diaDaEntrada = Number(contrato.slice(8, 10))
  const dias = contrato.slice(0, 7) > mesCompetencia ? 0 : diasDoMes - diaDaEntrada + 1
  const fracao = dias > 0 && diaDaEntrada === 1 ? 1 : Math.min(dias / 30, 1)
  return { desde: contrato, dias, fracao }
}

export type OrigemDaBase = 'salario' | 'minimo' | 'fixo' | 'sem_salario'

/**
 * A BASE SALARIAL DA COMPETÊNCIA: o MAIOR entre o salário do contrato e o
 * acordo de mínimo garantido em vigência.
 *
 * ⚠️ A regra existe em TRÊS lugares: aqui, na edge function e em
 * `frontend/src/modules/financeiro/lib.ts` — que é onde ficam os testes, porque
 * o backend não tem suíte. Mudou uma, mude as outras.
 *
 * O mínimo é PISO, e não substituto: a tela do Cadastro o chama de "valor
 * mínimo assegurado ao prestador". Ele entrava no LUGAR do salário enquanto
 * valesse, então quem tinha salário acima do mínimo recebia o mínimo — e
 * reajustar o contrato no Cadastro não mexia na folha, sem erro e sem
 * explicação na tela.
 *
 * - acordo em vigência (competência <= valido_ate; sem validade = sem fim)
 *   ⇒ o maior entre `fichas.valor_mensal` e `minimo_garantido.valor`;
 * - competência após a validade e `fixo_apos` numérico ⇒ o maior entre o
 *   salário e o fixo;
 * - senão ⇒ `fichas.valor_mensal`.
 *
 * `origem` acompanha a base porque o número sozinho não responde a pergunta que
 * o RH faz quando edita o salário e a folha não muda.
 */
function baseDaCompetencia(
  competencia: string,
  valorMensal: number | null,
  mg: MinimoGarantidoRow | undefined,
): { base: number; minimo: number | null; origem: OrigemDaBase } {
  const salario = valorMensal != null ? Number(valorMensal) : 0

  if (mg != null && mg.valor != null && (mg.valido_ate == null || competencia <= mg.valido_ate)) {
    const minimo = Number(mg.valor)
    return salario > minimo
      ? { base: salario, minimo, origem: 'salario' }
      : { base: minimo, minimo, origem: 'minimo' }
  }

  if (mg != null && mg.valido_ate != null && competencia > mg.valido_ate) {
    const fixo = mg.fixo_apos == null ? Number.NaN : Number(mg.fixo_apos)
    if (Number.isFinite(fixo)) {
      return salario > fixo
        ? { base: salario, minimo: fixo, origem: 'salario' }
        : { base: fixo, minimo: fixo, origem: 'fixo' }
    }
  }

  // Zero aqui não é "ganha zero": é "ninguém cadastrou o valor". Quem lê a
  // folha precisa distinguir os dois, e é a `origem` que faz isso.
  return {
    base: salario,
    minimo: null,
    origem: valorMensal == null ? 'sem_salario' : 'salario',
  }
}

/**
 * GET /api/financeiro/folha?competencia=AAAA-MM-01 (RH/C-Level) — folha DERIVADA:
 * ativos (têm ficha e não têm desligamento), base (mínimo garantido ou
 * valor mensal), adiantamentos agendados com desconto na competência e
 * ajustes manuais. líquido = base − adiantamentos − descontos + benefícios.
 */
export async function computarFolha(competenciaBruta: string): Promise<Folha> {
  if (!competenciaBruta || !DATE_RE.test(competenciaBruta)) {
    throw new FinanceiroError(400, 'Competência inválida. Use o formato AAAA-MM-01.')
  }
  const competencia = primeiroDiaDoMes(competenciaBruta)

  const ultimoDiaDaCompetencia = `${competencia.slice(0, 7)}-${String(
    diasNoMes(competencia),
  ).padStart(2, '0')}`

  const [
    perfisRes,
    fichasRes,
    desligRes,
    minimosRes,
    adiantRes,
    ajustesRes,
    faltasRes,
    statusRes,
    solicitacoesRes,
    comissoesRes,
  ] = await Promise.all([
      supabaseAdmin
        .from('profiles')
        .select('id, nome, setor, cargo, data_contrato, fora_da_folha'),
      supabaseAdmin.from('fichas').select('user_id, valor_mensal'),
      supabaseAdmin.from('desligamentos').select('user_id'),
      supabaseAdmin.from('minimo_garantido').select('user_id, valor, valido_ate, fixo_apos'),
      /*
       * Duas coisas numa consulta só: os LIBERADOS que descontam AQUI, e os que
       * ainda estão numa das três etapas, que não descontam em lugar nenhum e
       * por isso não têm competência para filtrar. O `.or` evita uma segunda ida
       * ao banco.
       *
       * ⚠️ ESTA LISTA TEM DE ACOMPANHAR `classificarAdiantamento`. Um status
       *    que ela não traga chega como ausente à função, e a folha deixa de
       *    descontar sem nenhum sinal — o jeito mais calado de perder dinheiro
       *    nesta tela. `paga` e `agendado` são os liberados; `solicitado` é o
       *    legado da etapa do CRO.
       */
      supabaseAdmin
        .from('adiantamentos')
        .select('id, user_id, valor, status, competencia_desconto, motivo, data_pagamento')
        .or(
          `status.in.(aguardando_cro,aguardando_cfo,aprovado_para_pagamento,solicitado),` +
            `and(status.in.(paga,agendado),competencia_desconto.eq.${competencia})`,
        ),
      supabaseAdmin.from('folha_ajustes').select('*').eq('competencia', competencia),
      /**
       * As faltas que TOCAM a competência. O filtro é por sobreposição de
       * intervalo (começa antes do fim do mês E termina depois do início), e
       * não por mês do `data_inicio` — senão uma falta que atravessa a virada
       * some da folha do mês seguinte.
       *
       * `status = 'aprovada'`: o lançamento do RH já nasce assim, mas o filtro
       * fica explícito para que uma falta cancelada pare de descontar.
       */
      supabaseAdmin
        .from('ausencias')
        .select('user_id, data_inicio, data_fim')
        .eq('tipo', 'falta')
        .eq('status', 'aprovada')
        .lte('data_inicio', ultimoDiaDaCompetencia)
        .gte('data_fim', competencia),
      supabaseAdmin.from('folha_status').select('status').eq('competencia', competencia).maybeSingle(),
      /**
       * Diárias e comissões APROVADAS cuja competência de folha é esta.
       *
       * Não se filtra por data de criação nem de aprovação: `competencia_folha`
       * é carimbada no momento em que o CFO aprova (ver a 0057), e é ela que
       * responde "em que folha isto cai". Buscar pela data da decisão daria o
       * mesmo resultado hoje e divergiria no dia em que alguém precisar mover
       * um lançamento de mês.
       *
       * `recebida` entra junto de `aprovada`: no caso da premiação aquele é o
       * estado final da entrega, e um tipo que ganhe o mesmo fluxo amanhã não
       * pode sumir da folha por ter avançado de status.
       */
      supabaseAdmin
        .from('solicitacoes_financeiras')
        .select('id, tipo, beneficiario_id, valor, motivo, motivo_outro, observacao')
        /*
         * A COMISSÃO (0108) entra aqui, e é o que faz o valor aprovado "cair
         * direto na folha": ela vira um lançamento derivado como a diária,
         * pela mesma coluna `competencia_folha` que a aprovação carimba. A
         * diferença é o destino — ela soma na coluna COMISSÃO, ao lado do que
         * a planilha importada trouxe (ver `comissaoPorUser`).
         *
         * ⚠️ O REEMBOLSO NÃO ENTRA, e tirá-lo daqui foi o pedido: ele é pago
         * por fora, pelo Comprovante de pagamento. Buscá-lo "só para exibir"
         * é o que esta linha deixou de fazer — ver `diarias` em `FolhaLinha`.
         */
        .in('tipo', ['diaria', 'comissao'])
        .in('status', ['aprovada', 'recebida'])
        // A EXCLUÍDA NÃO ENTRA NA FOLHA (0077). A policy que a esconde vale
        // para o cliente; aqui é service_role, que não passa por policy — sem
        // este filtro, excluir uma diária a tiraria da tela e a manteria no
        // pagamento, sem erro e sem log.
        .is('excluida_em', null)
        .eq('competencia_folha', competencia),
      /**
       * Comissões importadas para esta competência (§5).
       *
       * A competência mora na IMPORTAÇÃO, então o filtro vai pelo join
       * embutido — `!inner` faz o PostgREST descartar item cuja importação não
       * casa, em vez de trazê-lo com o pai nulo.
       */
      supabaseAdmin
        .from('comissao_itens')
        .select('id, user_id, valor, linha_planilha, comissao_importacoes!inner(competencia, arquivo_nome)')
        .eq('comissao_importacoes.competencia', competencia),
    ])
  for (const res of [perfisRes, fichasRes, desligRes, minimosRes, adiantRes, ajustesRes, statusRes]) {
    if (res.error) throw res.error
  }

  const valorMensalPorUser = new Map<string, number | null>()
  for (const f of fichasRes.data ?? []) {
    valorMensalPorUser.set(f.user_id as string, f.valor_mensal as number | null)
  }
  const desligados = new Set((desligRes.data ?? []).map((d) => d.user_id as string))
  const minimoPorUser = new Map<string, MinimoGarantidoRow>()
  for (const m of (minimosRes.data ?? []) as MinimoGarantidoRow[]) minimoPorUser.set(m.user_id, m)
  /*
   * O `agendado` entra na conta com o pedido que o formou; o `solicitado` só é
   * contado. A competência já foi filtrada na consulta, mas a classificação é
   * refeita aqui — a linha que separa "descontado" de "avisado" é cara demais
   * para depender de um filtro montado em string.
   */
  const adiantamentoPorUser = new Map<string, LancamentoDerivado>()
  const pendentesPorUser = new Map<string, number>()
  const decisoes = await decisoesDoDesconto((adiantRes.data ?? []).map((a) => a.id as string))
  for (const a of adiantRes.data ?? []) {
    const userId = a.user_id as string
    const classe = classificarAdiantamento(
      { status: a.status as string, competencia_desconto: a.competencia_desconto as string | null },
      competencia,
    )
    if (classe === 'pendente') {
      pendentesPorUser.set(userId, (pendentesPorUser.get(userId) ?? 0) + 1)
      continue
    }
    if (classe !== 'desconta') continue
    const atual = adiantamentoPorUser.get(userId) ?? { valor: 0, itens: [] }
    const valor = Number(a.valor ?? 0)
    // A decisão do RH sobre este desconto (0138/0139): desconsiderado aparece
    // na lista e NÃO entra na soma; editado entra com o valor novo.
    const decisao = decisoes.get(a.id as string) ?? null
    const desconsiderado =
      decisao != null && decisao.valor_desconto == null
        ? { justificativa: decisao.justificativa, em: decisao.em }
        : null
    const editado =
      decisao != null && decisao.valor_desconto != null
        ? { valor_original: arred2(valor), justificativa: decisao.justificativa, em: decisao.em }
        : null
    const descontado = editado != null ? (decisao?.valor_desconto as number) : valor
    if (desconsiderado == null) atual.valor = arred2(atual.valor + descontado)
    atual.itens.push({
      id: a.id as string,
      valor: arred2(descontado),
      motivo: a.motivo as string | null,
      // A data de pagamento responde a outra metade da pergunta: o desconto
      // desta folha corresponde ao dinheiro que saiu em qual dia.
      descricao: a.data_pagamento == null ? null : `pago em ${a.data_pagamento as string}`,
      desconsiderado,
      editado,
    })
    adiantamentoPorUser.set(userId, atual)
  }
  const ajustePorUser = new Map<string, FolhaAjuste>()
  for (const aj of (ajustesRes.data ?? []) as FolhaAjuste[]) ajustePorUser.set(aj.user_id, aj)

  /* Dias de falta por pessoa, contados só na parte que cai nesta competência.
     Somam-se os lançamentos: quem faltou sexta e segunda tem duas linhas. */
  const diasFaltaPorUser = new Map<string, number>()
  const periodosFaltaPorUser = new Map<string, { inicio: string; fim: string }[]>()
  for (const f of (faltasRes.data ?? []) as {
    user_id: string
    data_inicio: string
    data_fim: string
  }[]) {
    const dias = diasNaCompetencia(competencia, f.data_inicio, f.data_fim)
    if (dias <= 0) continue
    diasFaltaPorUser.set(f.user_id, (diasFaltaPorUser.get(f.user_id) ?? 0) + dias)
    const lista = periodosFaltaPorUser.get(f.user_id) ?? []
    lista.push(recortarNaCompetencia(competencia, f.data_inicio, f.data_fim))
    periodosFaltaPorUser.set(f.user_id, lista)
  }
  // Em ordem de data: a tela lista os períodos em sequência, e o RH lê isso
  // conferindo contra o registro em Folgas, que também está em ordem.
  for (const lista of periodosFaltaPorUser.values()) {
    lista.sort((a, b) => a.inicio.localeCompare(b.inicio))
  }

  /* Diárias e comissões aprovadas, agrupadas por pessoa e por tipo.
     `descricao` guarda o que a tela mostra ao abrir o valor: para a diária é a
     data em que ela ocorreu; para a comissão, a observação de quem a lançou. */
  const derivadoPorUser = new Map<
    string,
    { diaria: LancamentoDerivado; comissao: LancamentoDerivado }
  >()
  for (const s of (solicitacoesRes.data ?? []) as {
    id: string
    tipo: 'diaria' | 'comissao'
    beneficiario_id: string | null
    valor: number | null
    motivo: string | null
    motivo_outro: string | null
    observacao: string | null
  }[]) {
    // Sem beneficiário não há a quem pagar. Não acontece (a 0057 exige a coluna
    // na diária, e a 0108 na comissão), e o guard existe para o dia em que um
    // tipo novo relaxar.
    if (s.beneficiario_id == null) continue
    const atual =
      derivadoPorUser.get(s.beneficiario_id) ??
      {
        diaria: { valor: 0, itens: [] },
        comissao: { valor: 0, itens: [] },
      }
    const alvo = s.tipo === 'diaria' ? atual.diaria : atual.comissao
    const valor = Number(s.valor ?? 0)
    alvo.valor = arred2(alvo.valor + valor)
    alvo.itens.push({
      id: s.id,
      valor: arred2(valor),
      motivo: s.motivo_outro ?? s.motivo,
      descricao: s.observacao,
    })
    derivadoPorUser.set(s.beneficiario_id, atual)
  }

  /* Comissão importada, por pessoa. Uma pessoa pode aparecer em mais de uma
     importação da mesma competência (planilhas parciais), e por isso soma. */
  const comissaoPorUser = new Map<string, LancamentoDerivado>()
  for (const c of (comissoesRes.data ?? []) as {
    id: string
    user_id: string
    valor: number | null
    linha_planilha: number | null
    comissao_importacoes: { arquivo_nome: string } | { arquivo_nome: string }[] | null
  }[]) {
    const atual = comissaoPorUser.get(c.user_id) ?? { valor: 0, itens: [] }
    const valor = Number(c.valor ?? 0)
    atual.valor = arred2(atual.valor + valor)
    // O PostgREST devolve o relacionamento como objeto ou array conforme a
    // cardinalidade que ele infere; normaliza-se aqui em vez de confiar numa.
    const pai = Array.isArray(c.comissao_importacoes)
      ? c.comissao_importacoes[0]
      : c.comissao_importacoes
    atual.itens.push({
      id: c.id,
      valor: arred2(valor),
      motivo: pai?.arquivo_nome ?? 'planilha de comissão',
      descricao: c.linha_planilha != null ? `linha ${c.linha_planilha}` : null,
    })
    comissaoPorUser.set(c.user_id, atual)
  }

  const SEM_LANCAMENTO: LancamentoDerivado = { valor: 0, itens: [] }

  /*
   * ATIVO = sem linha em `desligamentos`. Só isso.
   *
   * Antes exigia também ter linha em `fichas`, e quem não tinha simplesmente
   * NÃO APARECIA na folha — nem com aviso, nem no total, nem como pendência.
   * Uma pessoa que trabalha e não é paga é o erro mais caro que esta tela pode
   * cometer, e ele era invisível: a folha fechava bonita, com uma linha a
   * menos. A pessoa sem salário agora aparece com `origem: 'sem_salario'`, base
   * 0, e a tela cobra o cadastro.
   */
  const linhas: FolhaLinha[] = (perfisRes.data ?? [])
    .filter((p) => !desligados.has(p.id as string))
    /*
     * A ÚNICA EXCEÇÃO à regra de cima: `profiles.fora_da_folha` (0100), a conta
     * que administra o portal e não é prestador. Ela tem perfil e não tem
     * desligamento, então caía aqui todo mês como uma linha que ninguém paga.
     *
     * `!== true` e não `!p.fora_da_folha`: se o valor chegar `undefined` — e
     * ele chega, se alguém mexer no `select` — o certo é MANTER a pessoa na
     * folha. Um nome sobrando o RH vê e questiona; um nome a menos é o bug que
     * esta tela já pagou uma vez, e que ninguém descobre olhando.
     *
     * Marcar a coluna exige migration, de propósito: pela tela, tirar quem
     * trabalha do pagamento seriam dois cliques sem rastro.
     */
    .filter((p) => (p.fora_da_folha as boolean | null | undefined) !== true)
    .map((p) => {
      const userId = p.id as string
      const { base: baseCheia, minimo, origem } = baseDaCompetencia(
        competencia,
        valorMensalPorUser.get(userId) ?? null,
        minimoPorUser.get(userId),
      )
      /*
       * O MÊS DA CONTRATAÇÃO É PROPORCIONAL. A fração corta a base ANTES de
       * tudo — inclusive do desconto de falta, que usa a base ÷ 30: a falta
       * de um novato desconta sobre o que ele de fato tem a receber.
       */
      const novato = proporcaoDoNovato(competencia, p.data_contrato as string | null)
      const base = novato != null ? arred2(baseCheia * novato.fracao) : baseCheia
      const ajuste = ajustePorUser.get(userId) ?? null
      const derivado = derivadoPorUser.get(userId)
      const diarias = derivado?.diaria ?? SEM_LANCAMENTO
      /*
       * A COMISSÃO SOMA DUAS FONTES (0108), numa coluna só.
       *
       *   1. a PLANILHA importada (`comissaoPorUser`) — o histórico. A tela de
       *      importar saiu do portal, mas o que já entrou continua na folha da
       *      competência dele: apagar isso mudaria folhas fechadas;
       *   2. as comissões APROVADAS, que chegam pela mesma via da diária —
       *      `competencia_folha` carimbada na aprovação.
       *
       * UMA COLUNA, e não duas: para quem lê a folha, comissão é comissão, e
       * separar por origem criaria uma coluna que só o Financeiro saberia ler. A
       * conferência não perde nada — os `itens` das duas vêm juntos, e cada um
       * diz de onde saiu (a planilha traz o nome do arquivo e a linha; o
       * lançamento manual, a observação de quem o criou).
       *
       * A importada vem PRIMEIRO na lista de propósito: é o passado, e quem
       * confere um mês antigo espera encontrar primeiro o que já estava lá.
       */
      const comissaoImportada = comissaoPorUser.get(userId) ?? SEM_LANCAMENTO
      const comissaoAprovada = derivado?.comissao ?? SEM_LANCAMENTO
      const comissoes: LancamentoDerivado = {
        valor: arred2(comissaoImportada.valor + comissaoAprovada.valor),
        itens: [...comissaoImportada.itens, ...comissaoAprovada.itens],
      }
      /*
       * `beneficios` continua sendo SÓ o que o RH lançou à mão, que é o que ele
       * sempre significou. Diária e comissão são colunas próprias no líquido.
       *
       * Somá-las aqui dentro deixaria a tabela sem fechar de olho: a tela
       * mostra Benefícios, Diárias e Comissão lado a lado, e somar tudo daria
       * mais do que o líquido — a pessoa contaria o mesmo dinheiro duas vezes
       * e não teria como saber qual das colunas está errada.
       */
      const beneficios =
        ajuste != null
          ? Number(ajuste.va) +
            Number(ajuste.vt) +
            Number(ajuste.premio) +
            Number(ajuste.bonificacao) +
            Number(ajuste.comissao) +
            Number(ajuste.outros)
          : 0
      const descontosManuais = ajuste != null ? Number(ajuste.descontos_extra) : 0
      const diasFaltados = diasFaltaPorUser.get(userId) ?? 0
      const descontoFalta = descontoDeFaltas(base, diasFaltados)
      const descontos = arred2(descontosManuais + descontoFalta)
      const adiantamentos = adiantamentoPorUser.get(userId) ?? SEM_LANCAMENTO
      return {
        user_id: userId,
        nome: (p.nome as string | null) ?? null,
        setor: (p.setor as string | null) ?? null,
        cargo: (p.cargo as string | null) ?? null,
        base: arred2(base),
        minimo,
        origem,
        ...(novato != null ? { novato } : {}),
        adiantamentos,
        adiantamentos_pendentes: pendentesPorUser.get(userId) ?? 0,
        beneficios: arred2(beneficios),
        descontos: arred2(descontos),
        faltas: {
          dias: diasFaltados,
          valor: descontoFalta,
          periodos: periodosFaltaPorUser.get(userId) ?? [],
        },
        diarias,
        comissoes,
        liquido: arred2(
          base - adiantamentos.valor - descontos + beneficios + diarias.valor + comissoes.valor,
        ),
        ajuste,
      }
    })
    .sort((a, b) => (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR'))

  const totais: FolhaTotais = {
    base: arred2(linhas.reduce((soma, l) => soma + l.base, 0)),
    adiantamentos: arred2(linhas.reduce((soma, l) => soma + l.adiantamentos.valor, 0)),
    beneficios: arred2(linhas.reduce((soma, l) => soma + l.beneficios, 0)),
    descontos: arred2(linhas.reduce((soma, l) => soma + l.descontos, 0)),
    faltas: arred2(linhas.reduce((soma, l) => soma + l.faltas.valor, 0)),
    diarias: arred2(linhas.reduce((soma, l) => soma + l.diarias.valor, 0)),
    comissoes: arred2(linhas.reduce((soma, l) => soma + l.comissoes.valor, 0)),
    liquido: arred2(linhas.reduce((soma, l) => soma + l.liquido, 0)),
  }

  return {
    competencia,
    status: (statusRes.data?.status as 'aberta' | 'fechada' | undefined) ?? 'aberta',
    linhas,
    totais,
  }
}

/**
 * O valor da NF que o PRÓPRIO usuário deve emitir: o líquido dele na folha
 * mais recente FECHADA.
 *
 * Antes do fechamento não há número de propósito — a folha aberta ainda muda
 * (ajuste do RH, aprovação do CFO, falta corrigida), e um valor que muda
 * depois de a nota ser emitida é retrabalho de cancelar e reemitir. Fechar a
 * folha é o ato que congela o número; é ele que libera a informação.
 *
 * Devolve SÓ a linha de quem pergunta. A folha inteira continua atrás de
 * `requireAcesso` no /folha — esta rota existe para o prestador ver o próprio
 * valor sem enxergar o de ninguém.
 *
 * AS TRÊS PARCELAS (salário, diárias, comissão) vêm junto desde que a aba
 * passou a dizer DE QUE o número é feito. Elas NÃO somam o líquido: VA, VT,
 * prêmio, desconto de falta e adiantamento também entram nele. São as três que
 * o prestador reconhece e confere sozinho, e é só o que esta rota abre.
 *
 * ⚠️ HOJE O FRONTEND LÊ SÓ `salario` DAQUI.
 *    As pílulas de Diárias e Comissão da aba Nota Fiscal passaram a sair da
 *    tabela "Aguardando pagamento" da aba Aprovações, que é a fila do CFO e já
 *    está no cliente — ver o cabeçalho de `composicaoDaNf.ts`. `lerMinhaNf` nem
 *    guarda mais os dois campos, de propósito: deixá-los à mão seria manter uma
 *    segunda fonte para o mesmo número.
 *
 *    Os dois continuam sendo devolvidos porque a rota é contrato e o custo é
 *    zero — e porque são a resposta certa para "o que ENTROU no líquido desta
 *    competência", que é outra pergunta que a fila não responde.
 *
 * ⚠️ `comissao` É A MESMA COLUNA "COMISSÃO" DA FOLHA — `linha.comissoes`, que é
 *    a planilha importada mais as comissões aprovadas. O lançamento manual do
 *    RH (`ajuste.comissao`) fica FORA, porque na folha ele cai em Benefícios, e
 *    a coluna Comissão da tela de Pagamentos também não o conta. Somá-lo aqui
 *    faria a aba do prestador e a folha do RH darem números diferentes para a
 *    comissão do mesmo mês — e quem recebe acreditaria na que viu primeiro.
 */
export async function valorDaMinhaNf(userId: string): Promise<{
  competencia: string | null
  valor: number | null
  salario: number | null
  diarias: number | null
  comissao: number | null
}> {
  const { data, error } = await supabaseAdmin
    .from('folha_status')
    .select('competencia')
    .eq('status', 'fechada')
    .order('competencia', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (error) throw error
  const vazio = { valor: null, salario: null, diarias: null, comissao: null }
  if (data == null) return { competencia: null, ...vazio }

  const competencia = data.competencia as string
  const folha = await computarFolha(competencia)
  const linha = folha.linhas.find((l) => l.user_id === userId)
  // Sem linha (desligado) ou sem salário registrado: sem número a emitir.
  if (linha == null || linha.origem === 'sem_salario') return { competencia, ...vazio }
  return {
    competencia,
    valor: linha.liquido,
    salario: linha.base,
    diarias: linha.diarias.valor,
    comissao: linha.comissoes.valor,
  }
}

/* ───────── Desconsiderar o desconto de um adiantamento na folha (0138) ───────── */

/** A decisão da folha sobre o desconto de um adiantamento (0138/0139). */
interface DecisaoDoDesconto {
  justificativa: string
  em: string
  /** null = desconsiderado (desconta zero); número = desconta este valor. */
  valor_desconto: number | null
}

/**
 * As decisões do RH sobre o desconto de cada adiantamento, por id.
 *
 * Tabela ausente (a 0138 ainda não rodou) é "nenhuma decisão", e não erro: a
 * folha não pode parar de abrir porque o banco está um passo atrás da função.
 */
async function decisoesDoDesconto(ids: string[]): Promise<Map<string, DecisaoDoDesconto>> {
  const mapa = new Map<string, DecisaoDoDesconto>()
  if (ids.length === 0) return mapa
  const { data, error } = await supabaseAdmin
    .from('adiantamento_desconsiderados')
    .select('adiantamento_id, justificativa, desconsiderado_em, valor_desconto')
    .in('adiantamento_id', ids)
  if (error) {
    if (error.code === '42P01' || error.code === 'PGRST205') return mapa
    throw error
  }
  for (const d of data ?? []) {
    mapa.set(d.adiantamento_id as string, {
      justificativa: d.justificativa as string,
      em: d.desconsiderado_em as string,
      valor_desconto: d.valor_desconto == null ? null : Number(d.valor_desconto),
    })
  }
  return mapa
}

/**
 * O adiantamento que a folha pode desconsiderar: liberado (paga, ou o legado
 * agendado) e com competência de desconto. E a folha dessa competência ABERTA —
 * mexer no desconto de uma folha fechada mudaria um pagamento já feito; para
 * isso, reabre-se a folha antes.
 */
async function adiantamentoDaFolhaAberta(
  id: string,
): Promise<{ id: string; competencia: string; valor: number }> {
  const { data, error } = await supabaseAdmin
    .from('adiantamentos')
    .select('id, status, competencia_desconto, valor')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new FinanceiroError(404, 'Adiantamento não encontrado.')
  const competencia = data.competencia_desconto as string | null
  if (!['paga', 'agendado'].includes(data.status as string) || competencia == null) {
    throw new FinanceiroError(409, 'Este adiantamento não está sendo descontado em nenhuma folha.')
  }
  const { data: status, error: statusError } = await supabaseAdmin
    .from('folha_status')
    .select('status')
    .eq('competencia', competencia)
    .maybeSingle()
  if (statusError) throw statusError
  if (status?.status === 'fechada') {
    throw new FinanceiroError(409, 'A folha desta competência está fechada. Reabra a folha para mudar o desconto.')
  }
  return { id: data.id as string, competencia, valor: Number(data.valor ?? 0) }
}

/** POST /api/financeiro/folha/adiantamentos/:id/desconsiderar (RH) */
export async function desconsiderarAdiantamento(
  user: AuthUser,
  id: string,
  body: Record<string, unknown>,
): Promise<{ adiantamento_id: string; justificativa: string; desconsiderado_em: string }> {
  const justificativa = textoOuNull(body.justificativa)
  if (justificativa == null) {
    throw new FinanceiroError(400, 'Informe a justificativa para desconsiderar o desconto.')
  }
  const alvo = await adiantamentoDaFolhaAberta(id)
  const { data, error } = await supabaseAdmin
    .from('adiantamento_desconsiderados')
    .upsert(
      {
        adiantamento_id: alvo.id,
        justificativa,
        // Vazio = desconsiderado. Desconsiderar um desconto já editado troca a
        // decisão, e o valor editado não pode sobrar.
        valor_desconto: null,
        desconsiderado_por: user.id,
        desconsiderado_em: new Date().toISOString(),
      },
      { onConflict: 'adiantamento_id' },
    )
    .select('adiantamento_id, justificativa, desconsiderado_em')
    .single()
  if (error) throw error
  return data as { adiantamento_id: string; justificativa: string; desconsiderado_em: string }
}

/**
 * PUT /api/financeiro/folha/adiantamentos/:id/desconto (RH) — desconta um valor
 * diferente do adiantamento (0139). Maior que zero e até o valor adiantado:
 * zero é desconsiderar, e mais que o adiantado cobraria o que não saiu.
 */
export async function editarDescontoAdiantamento(
  user: AuthUser,
  id: string,
  body: Record<string, unknown>,
): Promise<{ adiantamento_id: string; valor_desconto: number; justificativa: string }> {
  const justificativa = textoOuNull(body.justificativa)
  if (justificativa == null) {
    throw new FinanceiroError(400, 'Informe a justificativa para editar o valor do desconto.')
  }
  const valor = Number(body.valor)
  if (!Number.isFinite(valor) || valor <= 0) {
    throw new FinanceiroError(400, 'Informe um valor maior que zero. Para não descontar nada, use desconsiderar.')
  }
  const alvo = await adiantamentoDaFolhaAberta(id)
  const novo = arred2(valor)
  if (novo > alvo.valor) {
    throw new FinanceiroError(400, 'O desconto não pode ser maior que o valor adiantado.')
  }
  if (novo === arred2(alvo.valor)) {
    throw new FinanceiroError(400, 'Esse já é o valor do adiantamento. Para descontá-lo inteiro, volte ao valor original.')
  }
  const { data, error } = await supabaseAdmin
    .from('adiantamento_desconsiderados')
    .upsert(
      {
        adiantamento_id: alvo.id,
        justificativa,
        valor_desconto: novo,
        desconsiderado_por: user.id,
        desconsiderado_em: new Date().toISOString(),
      },
      { onConflict: 'adiantamento_id' },
    )
    .select('adiantamento_id, valor_desconto, justificativa')
    .single()
  if (error) throw error
  return {
    adiantamento_id: data.adiantamento_id as string,
    valor_desconto: Number(data.valor_desconto),
    justificativa: data.justificativa as string,
  }
}

/** DELETE /api/financeiro/folha/adiantamentos/:id/desconsiderar (RH) — volta a descontar o valor original. */
export async function reconsiderarAdiantamento(id: string): Promise<void> {
  const alvo = await adiantamentoDaFolhaAberta(id)
  const { error } = await supabaseAdmin
    .from('adiantamento_desconsiderados')
    .delete()
    .eq('adiantamento_id', alvo.id)
  if (error) throw error
}

/** Campos numéricos aceitos em folha_ajustes (todos ≥ 0; ausente = 0). */
const CAMPOS_AJUSTE = ['va', 'vt', 'premio', 'bonificacao', 'comissao', 'outros', 'descontos_extra'] as const

/**
 * PUT /api/financeiro/folha/ajustes (RH) — upsert dos lançamentos manuais de
 * um prestador na competência (VA, VT, prêmio, bonificação, comissão, outros
 * e descontos extra).
 */
export async function salvarAjustes(body: Record<string, unknown>): Promise<FolhaAjuste> {
  const userId = textoOuNull(body.user_id)
  if (userId == null) {
    throw new FinanceiroError(400, 'Informe o user_id do prestador.')
  }
  const competenciaBruta = textoOuNull(body.competencia)
  if (competenciaBruta == null || !DATE_RE.test(competenciaBruta)) {
    throw new FinanceiroError(400, 'Competência inválida. Use o formato AAAA-MM-01.')
  }
  const competencia = primeiroDiaDoMes(competenciaBruta)

  const { data: perfil, error: perfilError } = await supabaseAdmin
    .from('profiles')
    .select('id')
    .eq('id', userId)
    .maybeSingle()
  if (perfilError) throw perfilError
  if (!perfil) throw new FinanceiroError(404, 'Prestador não encontrado.')

  const valores: Record<string, number> = {}
  for (const campo of CAMPOS_AJUSTE) {
    const bruto = body[campo]
    const num = bruto == null || bruto === '' ? 0 : Number(bruto)
    if (!Number.isFinite(num) || num < 0) {
      throw new FinanceiroError(400, `Valor inválido em "${campo}". Informe um número maior ou igual a zero.`)
    }
    valores[campo] = arred2(num)
  }

  const { data, error } = await supabaseAdmin
    .from('folha_ajustes')
    .upsert(
      { user_id: userId, competencia, ...valores, obs: textoOuNull(body.obs) },
      { onConflict: 'user_id,competencia' },
    )
    .select('*')
    .single()
  if (error) throw error
  return data as FolhaAjuste
}

export interface FolhaStatus {
  competencia: string
  status: 'aberta' | 'fechada'
  fechada_em: string | null
  fechada_por: string | null
}

/** POST /api/financeiro/folha/fechar | /reabrir (RH) — upsert de folha_status. */
export async function definirStatusFolha(
  user: AuthUser,
  competenciaBruta: string,
  status: 'aberta' | 'fechada',
): Promise<FolhaStatus> {
  if (!competenciaBruta || !DATE_RE.test(competenciaBruta)) {
    throw new FinanceiroError(400, 'Competência inválida. Use o formato AAAA-MM-01.')
  }
  const competencia = primeiroDiaDoMes(competenciaBruta)

  const { data, error } = await supabaseAdmin
    .from('folha_status')
    .upsert(
      {
        competencia,
        status,
        fechada_em: status === 'fechada' ? new Date().toISOString() : null,
        fechada_por: status === 'fechada' ? user.id : null,
      },
      { onConflict: 'competencia' },
    )
    .select('*')
    .single()
  if (error) throw error
  return data as FolhaStatus
}

/* ──────────────────────────────── Rescisões ──────────────────────────────── */

/**
 * A ORDEM DE PAGAMENTO DE QUEM SAIU.
 *
 * PAGA os dias trabalhados no mês da saída, mais o que ficou em aberto,
 * menos o adiantado e as faltas. O SALDO DE RECESSO NÃO ENTRA: na BRL a
 * rescisão paga o que a pessoa trabalhou.
 *
 * Derivada, como a folha — e por necessidade, não por gosto: o desligado SOME
 * da folha no instante em que ganha linha em `desligamentos` (o filtro é por
 * presença, não por data), então o mês que ele trabalhou, os reembolsos já
 * aprovados e o desconto do adiantamento agendado ficam sem lugar nenhum.
 *
 * ⚠️ A ARITMÉTICA REPETE `frontend/src/modules/financeiro/rescisao.ts`, que é
 * onde ela tem TESTE — o backend não tem suíte. Mesmo arranjo (e mesmo risco)
 * do `descontoDeFaltas`: mudou uma, mude a outra.
 */

export interface RescisaoLinha {
  user_id: string
  nome: string | null
  cargo: string | null
  setor: string | null
  data_contrato: string | null
  data_saida: string
  base: number
  valor_dia: number
  dias_trabalhados: number
  dias_falta: number
  trabalhados: number
  faltas: number
  /** Reembolsos e diárias que nenhuma folha vai pagar, com as origens. */
  creditos: LancamentoDerivado
  /** Adiantamentos agendados cujo desconto ia para uma folha que não vai fechar. */
  adiantamentos: LancamentoDerivado
  total: number
  a_favor_da_empresa: boolean
  /** Adiantamentos ainda `solicitado`: ninguém decidiu, e não entram na conta. */
  pendentes: number
  /** Preenchido quando o financeiro já deu baixa. */
  pago: { total: number; pago_em: string; pago_por: string | null } | null
  /**
   * Preenchido quando esta saída JÁ VIROU DISTRATO — a ordem de pagamento que
   * o CFO assina. É a MEMÓRIA da rescisão: o `status` abaixo deriva dele.
   *
   * Não é coluna de lugar nenhum: é a existência de um distrato vivo para
   * `(user_id, data_saida)`, a mesma chave do índice `solicitacoes_distrato_unico`
   * (0080) e a mesma identidade que `rescisoes_pagas` usa. Derivar em vez de
   * gravar um status próprio evita o estado órfão: excluir o distrato devolve a
   * rescisão a "Aguardando CFO", que é exatamente o que ela volta a ser.
   */
  aprovada: { distrato_id: string; status: string } | null
  /**
   * O STATUS DA RESCISÃO, no VOCABULÁRIO DO ADIANTAMENTO — de propósito: a
   * tela reaproveita `etapasDoAdiantamento.ts` sem tradução, e este service
   * reaproveita `etapaDoAdiantamento`/`podeDecidirEtapa` do mesmo jeito.
   * Derivado por `statusDaRescisao`; a tabela está lá.
   */
  status: StatusDaRescisao
  /**
   * O CARIMBO DO CFO sobre o distrato, ou null. Sai da TRILHA
   * (`solicitacoes_eventos`), não de uma coluna: é o `created_at` do último
   * evento `acao='aprovada'` do distrato, desde que não haja um `reaberta`
   * depois dele. Sem evento, distrato em `aprovada`/`paga` usa `decidido_em`.
   *
   * É o que separa a reprovada pelo CFO da reprovada pelo Financeiro — a
   * primeira não volta a paga (faltaria a assinatura), a segunda volta. A
   * coluna `decidido_por` não serve para isso: ela é sobrescrita a cada
   * decisão, e depois da recusa do Financeiro já não diz que o CFO assinou.
   */
  aprovado_cfo_em: string | null
  /**
   * Quando foi pago: `pago.pago_em` (a baixa antiga de `rescisoes_pagas`) ou o
   * `recebida_em` do distrato quando ele está `paga`. null nos demais.
   */
  data_pagamento: string | null
}

/**
 * Os quatro status da rescisão — os MESMOS do adiantamento, sem os legados.
 *
 *   aguardando_cfo ──aprova──► aprovado_para_pagamento ──aprova (com data)──► paga
 *         │                             │
 *      reprova                       reprova
 *         ▼                             ▼
 *      recusado                      recusado ◄──alterna (só Financeiro)──► paga
 */
type StatusDaRescisao = 'aguardando_cfo' | 'aprovado_para_pagamento' | 'paga' | 'recusado'

/** O que `computarRescisoes` lê de cada distrato vivo. */
interface DistratoDaRescisao {
  distrato_id: string
  status: string
  recebida_em: string | null
  decidido_em: string | null
}

/**
 * A TABELA DE DERIVAÇÃO do status — a rescisão não tem coluna própria.
 *
 * A baixa antiga (`rescisoes_pagas`, a rota `/pagar` sem tela) vem primeiro:
 * dinheiro que já saiu é `paga` independentemente do que o distrato diga, e
 * `pagarRescisao` nunca deixou os dois coexistirem.
 *
 * Qualquer status de fila que não seja um dos três decididos lê "Aguardando
 * CFO": é `aguardando_aprovacao` hoje, e seria qualquer etapa anterior à mesa
 * que o distrato viesse a ganhar — ninguém assinou ainda, que é o que a etapa
 * significa.
 */
function statusDaRescisao(
  pago: { pago_em: string } | null,
  distrato: DistratoDaRescisao | null,
): StatusDaRescisao {
  if (pago != null) return 'paga'
  if (distrato == null) return 'aguardando_cfo'
  if (distrato.status === 'paga') return 'paga'
  if (distrato.status === 'reprovada') return 'recusado'
  if (distrato.status === 'aprovada') return 'aprovado_para_pagamento'
  return 'aguardando_cfo'
}

/**
 * GET /api/financeiro/rescisoes — uma linha por prestador desligado.
 *
 * Tudo lido com a service_role, como a folha: as policies de `fichas` e
 * `minimo_garantido` não conhecem a função específica, e pelo caminho do RLS a
 * lista sairia silenciosamente incompleta para o Financeiro.
 */
export async function computarRescisoes(): Promise<RescisaoLinha[]> {
  const [
    desligRes,
    perfisRes,
    fichasRes,
    minimosRes,
    adiantRes,
    solicitacoesRes,
    faltasRes,
    pagasRes,
    distratosRes,
  ] = await Promise.all([
    supabaseAdmin.from('desligamentos').select('user_id, data'),
    supabaseAdmin.from('profiles').select('id, nome, setor, cargo, data_contrato'),
    supabaseAdmin.from('fichas').select('user_id, valor_mensal'),
    supabaseAdmin.from('minimo_garantido').select('user_id, valor, valido_ate, fixo_apos'),
    supabaseAdmin
      .from('adiantamentos')
      .select('id, user_id, valor, status, competencia_desconto, motivo'),
    supabaseAdmin
      .from('solicitacoes_financeiras')
      .select('id, tipo, beneficiario_id, valor, motivo, motivo_outro, observacao, competencia_folha')
      .in('tipo', ['reembolso', 'diaria'])
      /* 'paga' entrou com as etapas do reembolso (30/10/2026): marcar "Pago"
         não pode fazer um crédito sumir da conta da saída em silêncio. */
      .in('status', ['aprovada', 'recebida', 'paga'])
      // Idem à consulta da folha: service_role não passa pela policy da 0077.
      .is('excluida_em', null),
    supabaseAdmin
      .from('ausencias')
      .select('user_id, data_inicio, data_fim')
      .eq('tipo', 'falta')
      .eq('status', 'aprovada'),
    supabaseAdmin.from('rescisoes_pagas').select('user_id, data_saida, total, pago_em, pago_por'),
    /*
     * OS DISTRATOS VIVOS — a memória de cada rescisão que já foi decidida.
     *
     * `excluida_em is null` importa: excluir o distrato (a forma de corrigir um
     * valor errado, ver 0080) devolve a rescisão a "Aguardando CFO". Sem o
     * filtro ela ficaria presa para sempre no status de um pedido que não
     * existe mais.
     */
    supabaseAdmin
      .from('solicitacoes_financeiras')
      .select('id, beneficiario_id, data_ocorrencia, status, recebida_em, decidido_em')
      .eq('tipo', 'distrato')
      .is('excluida_em', null),
  ])

  const erro =
    desligRes.error ?? perfisRes.error ?? fichasRes.error ?? minimosRes.error ??
    adiantRes.error ?? solicitacoesRes.error ?? faltasRes.error ?? pagasRes.error ??
    distratosRes.error
  if (erro) throw erro
  // A decisão do RH sobre o desconto vale também na saída da pessoa: o
  // desconsiderado não é cobrado, o editado é cobrado pelo valor novo (0138/0139).
  const decisoes = await decisoesDoDesconto((adiantRes.data ?? []).map((a) => a.id as string))

  const perfilPorId = new Map<string, { nome: string | null; setor: string | null; cargo: string | null; data_contrato: string | null }>()
  for (const p of perfisRes.data ?? []) {
    perfilPorId.set(p.id as string, {
      nome: p.nome as string | null,
      setor: p.setor as string | null,
      cargo: p.cargo as string | null,
      data_contrato: p.data_contrato as string | null,
    })
  }

  const valorMensalPorUser = new Map<string, number | null>()
  for (const f of fichasRes.data ?? []) {
    valorMensalPorUser.set(f.user_id as string, f.valor_mensal as number | null)
  }

  const minimoPorUser = new Map<string, MinimoGarantidoRow>()
  for (const m of minimosRes.data ?? []) minimoPorUser.set(m.user_id as string, m as MinimoGarantidoRow)

  const pagaPorChave = new Map<string, { total: number; pago_em: string; pago_por: string | null }>()
  for (const p of pagasRes.data ?? []) {
    pagaPorChave.set(`${p.user_id as string}:${p.data_saida as string}`, {
      total: Number(p.total),
      pago_em: p.pago_em as string,
      pago_por: p.pago_por as string | null,
    })
  }

  const distratoPorChave = new Map<string, DistratoDaRescisao>()
  for (const d of distratosRes.data ?? []) {
    const beneficiario = d.beneficiario_id as string | null
    const ocorrencia = d.data_ocorrencia as string | null
    if (beneficiario == null || ocorrencia == null) continue
    distratoPorChave.set(`${beneficiario}:${ocorrencia}`, {
      distrato_id: d.id as string,
      status: d.status as string,
      recebida_em: d.recebida_em as string | null,
      decidido_em: d.decidido_em as string | null,
    })
  }

  /*
   * O CARIMBO DO CFO, lido da TRILHA de cada distrato — segunda consulta, e
   * depois das outras de propósito: ela depende dos ids que acabaram de chegar,
   * e sem o `.in()` leria a trilha de toda solicitação do portal para usar a
   * de meia dúzia.
   *
   * Só dois eventos interessam, na ordem em que aconteceram: `aprovada` carimba
   * e `reaberta` descarimba (devolver à fila apaga a decisão da linha, e o
   * carimbo tem de ir junto — senão a reprovada DEPOIS de reaberta pareceria
   * reprovada pelo Financeiro e voltaria a paga sem assinatura nova). O que
   * fica é o último estado dessa sequência.
   */
  const carimboDoCfo = new Map<string, string | null>()
  const idsDosDistratos = [...distratoPorChave.values()].map((d) => d.distrato_id)
  if (idsDosDistratos.length > 0) {
    const { data: eventos, error: erroEventos } = await supabaseAdmin
      .from('solicitacoes_eventos')
      .select('solicitacao_id, acao, created_at')
      .in('solicitacao_id', idsDosDistratos)
      .in('acao', ['aprovada', 'reaberta'])
      .order('created_at', { ascending: true })
    if (erroEventos) throw erroEventos
    for (const e of eventos ?? []) {
      carimboDoCfo.set(
        e.solicitacao_id as string,
        (e.acao as string) === 'aprovada' ? (e.created_at as string) : null,
      )
    }
  }

  const linhas: RescisaoLinha[] = []

  for (const d of desligRes.data ?? []) {
    const userId = d.user_id as string
    const saida = d.data as string
    const perfil = perfilPorId.get(userId)
    if (perfil == null) continue

    const competencia = `${saida.slice(0, 7)}-01`
    const { base } = baseDaCompetencia(
      competencia,
      valorMensalPorUser.get(userId) ?? null,
      minimoPorUser.get(userId),
    )
    const valorDia = base > 0 ? base / 30 : 0

    const admissao = perfil.data_contrato
    const diasTrabalhados = diasNaCompetencia(competencia, admissao ?? competencia, saida)

    let diasFalta = 0
    for (const f of faltasRes.data ?? []) {
      if ((f.user_id as string) !== userId) continue
      diasFalta += diasNaCompetencia(competencia, f.data_inicio as string, f.data_fim as string)
    }

    /*
     * CRÉDITOS: reembolso e diária aprovados cuja competência é a da saída ou
     * posterior. São exatamente os que cairiam numa folha em que a pessoa já
     * não aparece — os de competência anterior foram pagos enquanto ela ainda
     * estava ativa.
     */
    const creditos: LancamentoDerivado = { valor: 0, itens: [] }
    for (const s of solicitacoesRes.data ?? []) {
      if ((s.beneficiario_id as string | null) !== userId) continue
      const comp = s.competencia_folha as string | null
      if (comp == null || comp < competencia) continue
      const valor = Number(s.valor ?? 0)
      creditos.valor = arred2(creditos.valor + valor)
      creditos.itens.push({
        id: s.id as string,
        valor: arred2(valor),
        motivo: (s.motivo_outro as string | null) ?? (s.motivo as string | null),
        descricao: s.observacao as string | null,
      })
    }

    /*
     * ADIANTAMENTOS: só os LIBERADOS (`paga`, ou o legado `agendado`), e só os
     * cujo desconto ia para a folha da saída ou depois. Quem ainda está numa
     * das três etapas fica de fora da conta e vira PENDÊNCIA na linha —
     * ninguém terminou de aprovar aquilo, e descontar o que não foi decidido
     * erra a favor da empresa.
     *
     * ⚠️ A classificação é a mesma de `classificarAdiantamento`, escrita de
     *    novo porque aqui o corte do mês é outro (>= a competência da saída, e
     *    não == a da folha). As duas usam `etapaDoAdiantamento` para o
     *    "pendente", e é o que mantém as duas respostas de acordo.
     */
    const adiantamentos: LancamentoDerivado = { valor: 0, itens: [] }
    let pendentes = 0
    for (const a of adiantRes.data ?? []) {
      if ((a.user_id as string) !== userId) continue
      if (etapaDoAdiantamento(a.status as string) != null) {
        pendentes += 1
        continue
      }
      const liberado = (a.status as string) === 'paga' || (a.status as string) === 'agendado'
      if (!liberado) continue
      const comp = a.competencia_desconto as string | null
      if (comp == null || comp < competencia) continue
      const decisao = decisoes.get(a.id as string)
      if (decisao != null && decisao.valor_desconto == null) continue
      const valor = decisao?.valor_desconto ?? Number(a.valor ?? 0)
      adiantamentos.valor = arred2(adiantamentos.valor + valor)
      adiantamentos.itens.push({
        id: a.id as string,
        valor: arred2(valor),
        motivo: a.motivo as string | null,
        descricao: null,
      })
    }

    // Cada parcela arredondada, e o total somando as arredondadas: a tela
    // exibe as parcelas, e quem confere soma o que vê.
    const trabalhados = arred2(valorDia * diasTrabalhados)
    const faltas = arred2(valorDia * diasFalta)
    const total = arred2(trabalhados + creditos.valor - adiantamentos.valor - faltas)

    const pago = pagaPorChave.get(`${userId}:${saida}`) ?? null
    const distrato = distratoPorChave.get(`${userId}:${saida}`) ?? null
    /*
     * O carimbo vem da trilha; sem evento, o distrato que está (ou passou por)
     * `aprovada` usa o `decidido_em` — é o distrato de antes da trilha carimbar
     * assinaturas, ou o aprovado por um caminho que não registrou evento. A
     * reprovada sem evento fica sem carimbo: não há como saber quem recusou, e
     * na dúvida ela NÃO volta a paga sem o CFO.
     */
    const carimboDaTrilha = distrato == null ? undefined : carimboDoCfo.get(distrato.distrato_id)
    const aprovadoCfoEm =
      carimboDaTrilha !== undefined
        ? carimboDaTrilha
        : distrato != null && (distrato.status === 'aprovada' || distrato.status === 'paga')
          ? distrato.decidido_em
          : null

    linhas.push({
      user_id: userId,
      nome: perfil.nome,
      cargo: perfil.cargo,
      setor: perfil.setor,
      data_contrato: admissao,
      data_saida: saida,
      base,
      valor_dia: valorDia,
      dias_trabalhados: diasTrabalhados,
      dias_falta: diasFalta,
      trabalhados,
      faltas,
      creditos,
      adiantamentos,
      total,
      a_favor_da_empresa: total < 0,
      pendentes,
      pago,
      aprovada: distrato == null ? null : { distrato_id: distrato.distrato_id, status: distrato.status },
      status: statusDaRescisao(pago, distrato),
      aprovado_cfo_em: aprovadoCfoEm,
      data_pagamento:
        pago?.pago_em ?? (distrato?.status === 'paga' ? distrato.recebida_em : null),
    })
  }

  // Quem saiu por último primeiro: é a fila de trabalho do financeiro.
  return linhas.sort((a, b) => b.data_saida.localeCompare(a.data_saida))
}

/**
 * POST /api/financeiro/rescisoes/:id/pagar — congela os números da rescisão.
 *
 * O valor gravado é o que o SERVIDOR acabou de calcular, nunca o que veio no
 * corpo: é dinheiro, e o cliente não é autoridade sobre ele.
 *
 * Idempotente pelo índice único `(user_id, data_saida)`: clicar duas vezes não
 * duplica a baixa, devolve a que existe.
 */
export async function pagarRescisao(id: string, autorId: string): Promise<RescisaoLinha> {
  const linhas = await computarRescisoes()
  const linha = linhas.find((l) => l.user_id === id)
  if (linha == null) throw new FinanceiroError(404, 'Este prestador não está desligado.')
  if (linha.pago != null) return linha
  /*
   * APROVADA NÃO SE PAGA POR AQUI. Com o distrato aberto, quem responde pela
   * saída é o pedido que está na mesa — dar baixa também na rescisão gravaria
   * a mesma saída como paga em dois lugares, e a segunda nunca apareceria na
   * trilha do pedido que o CFO assinou.
   */
  if (linha.aprovada != null) {
    throw new FinanceiroError(
      409,
      'Esta rescisão já foi aprovada e está na mesa do CFO, na aba Aprovações.',
    )
  }

  const { error } = await supabaseAdmin.from('rescisoes_pagas').insert({
    user_id: linha.user_id,
    data_saida: linha.data_saida,
    base: linha.base,
    dias_trabalhados: linha.dias_trabalhados,
    dias_falta: linha.dias_falta,
    creditos: linha.creditos.valor,
    adiantamentos: linha.adiantamentos.valor,
    total: linha.total,
    pago_por: autorId,
  })
  // 23505 = unique_violation: dois cliques ao mesmo tempo. A baixa que valeu é
  // a primeira, e recomputar devolve exatamente ela.
  if (error != null && error.code !== '23505') throw error

  const atualizadas = await computarRescisoes()
  return atualizadas.find((l) => l.user_id === id) ?? linha
}

/* ──────────── As etapas da rescisão (30/10/2026) — as do adiantamento ──────── */

/** Ninguém decide a própria rescisão, em etapa nenhuma. */
function recusarAutoDecisaoDaRescisao(user: AuthUser, linha: RescisaoLinha): void {
  if (linha.user_id === user.id) {
    // A concessão do RH alcança até aqui, como no adiantamento: acima do RH
    // não há quem decida a rescisão dele.
    if (!rhIrrestrito(user)) {
      throw new FinanceiroError(403, 'Ninguém decide a própria rescisão.')
    }
  }
}

/**
 * A etapa em que a linha está e quem pode decidi-la — as guardas comuns a
 * `aprovarRescisao` e `reprovarRescisao`, na ordem do adiantamento: a linha
 * existe, não é a própria, está em etapa, e a etapa é de quem clicou.
 *
 * REAPROVEITA `etapaDoAdiantamento`, `podeDecidirEtapa` e `DONO_DA_ETAPA` sem
 * tradução: o `status` da rescisão é o vocabulário do adiantamento de
 * propósito (ver `RescisaoLinha`), e as três cópias daquela regra (aqui, no
 * edge e em `etapasDoAdiantamento.ts`) já são o que a tela usa para decidir
 * que botão oferecer. Uma quarta regra, só para a rescisão, divergiria da
 * tela no primeiro ajuste.
 */
async function rescisaoEmEtapa(
  id: string,
  autor: AuthUser,
): Promise<{ linha: RescisaoLinha; etapa: EtapaDoAdiantamento }> {
  const linhas = await computarRescisoes()
  const linha = linhas.find((l) => l.user_id === id)
  if (linha == null) throw new FinanceiroError(404, 'Este prestador não está desligado.')
  recusarAutoDecisaoDaRescisao(autor, linha)

  const etapa = etapaDoAdiantamento(linha.status)
  if (etapa == null) {
    throw new FinanceiroError(409, 'Esta rescisão não está em etapa de aprovação.')
  }
  if (!podeDecidirEtapa(etapa, autor) && !rhIrrestrito(autor)) {
    throw new FinanceiroError(403, `Esta etapa é ${DONO_DA_ETAPA[etapa]}.`)
  }
  return { linha, etapa }
}

/**
 * A data de pagamento do corpo — obrigatória, `AAAA-MM-DD`. A mesma validação
 * da última etapa do adiantamento, e pelo mesmo motivo: é o dia em que o
 * dinheiro saiu, e a tela mostra essa data sob o chip "Pago".
 */
function dataDePagamentoDoCorpo(body: Record<string, unknown>): string {
  const dataPagamento = textoOuNull(body.data_pagamento)
  if (dataPagamento == null || !DATE_RE.test(dataPagamento)) {
    throw new FinanceiroError(400, 'Data de pagamento inválida. Use o formato AAAA-MM-DD.')
  }
  return dataPagamento
}

/**
 * O distrato que responde por esta linha, para as escritas que o exigem.
 *
 * O `status` da linha deriva do distrato, então uma rescisão na etapa do
 * Financeiro, paga pelo fluxo ou reprovada SEMPRE o tem — a única linha
 * decidida sem distrato é a baixa antiga, que cada chamador barra antes. Este
 * 409 existe para o TypeScript e para a corrida que o cálculo não vê (o
 * distrato excluído entre o `computarRescisoes` e a escrita).
 */
function distratoDaRescisao(linha: RescisaoLinha): { distrato_id: string; status: string } {
  if (linha.aprovada == null) {
    throw new FinanceiroError(409, 'Esta rescisão acabou de ser decidida por outra pessoa.')
  }
  return linha.aprovada
}

/**
 * POST /api/financeiro/rescisoes/:id/aprovar — empurra a rescisão uma etapa.
 *
 * AS MESMAS ETAPAS DO ADIANTAMENTO, por pedido do dono do sistema (30/10/2026):
 * "Aguardando CFO" → o CFO (função `aprovador_financeiro`) assina → "Pagar" →
 * o Financeiro (função `financeiro`) paga, com a data → "Pago". UMA ROTA PARA
 * AS DUAS, e quem diz o que acontece é o STATUS da linha, não o corpo — o
 * mesmo argumento de `aprovarEtapaDoAdiantamento`.
 *
 * A MEMÓRIA É O DISTRATO. A rescisão é CALCULADA (`computarRescisoes` a deriva
 * do desligamento), então não há linha onde gravar um status; o que existe é a
 * solicitação de tipo `distrato`, única por saída (`solicitacoes_distrato_unico`,
 * 0080), e cada etapa é uma escrita nela:
 *
 *   - a assinatura do CFO ABRE o distrato já `aprovada` (`abrirDistrato` com
 *     `aprovadoPorId`), ou, se o RH já abriu um pelo formulário da aba Saída e
 *     ele espera na mesa, o move de `aguardando_aprovacao` para `aprovada`;
 *   - o pagamento o move de `aprovada` para `paga`, com `recebida_*` de quem
 *     pagou e a data que veio no corpo.
 *
 * Até aqui "aprovar" era abrir o distrato PARA a mesa do CFO, e ele assinava
 * em Aprovações. Agora ele assina AQUI — a mesa continua existindo para o
 * distrato que o RH abre pelo formulário, e as duas portas convergem no mesmo
 * registro.
 *
 * O VALOR É O QUE O SERVIDOR ACABOU DE CALCULAR, nunca o do corpo — a mesma
 * regra de `pagarRescisao`: é dinheiro, e o cliente não é autoridade sobre ele.
 * Quem precisar de outro número (férias combinadas, equipamento a descontar)
 * abre pelo formulário do RH, que negocia o valor; esta porta é a de quem
 * confere a conta e diz "é isto".
 */
export async function aprovarRescisao(
  id: string,
  autor: AuthUser,
  body: Record<string, unknown> = {},
): Promise<RescisaoLinha> {
  const { linha, etapa } = await rescisaoEmEtapa(id, autor)

  if (etapa === 'aguardando_cfo') {
    if (linha.aprovada == null) {
      /*
       * SEM VALOR A PAGAR, NÃO HÁ ORDEM DE PAGAMENTO. Ver `impedimentoDoDistrato`:
       * a constraint da 0080 exige `valor > 0`, e sem esta linha a recusa do
       * Postgres chegava à tela como 500. Só quando o distrato ainda não existe:
       * o que o RH abriu pelo formulário já passou pela constraint com o valor
       * que ele negociou, e a conta derivada não manda nele.
       */
      const impedimento = impedimentoDoDistrato(linha)
      if (impedimento != null) throw new FinanceiroError(409, impedimento)

      await abrirDistrato({
        autorId: autor.id,
        beneficiarioId: linha.user_id,
        // O setor sai do profile, como em todos os tipos — `computarRescisoes` já
        // o leu de lá, e reler daqui só criaria uma segunda resposta possível.
        setor: linha.setor,
        valor: linha.total,
        vencimentoDias: VENCIMENTO_PADRAO_DIAS,
        observacao: observacaoDaRescisao(linha),
        aprovadoPorId: autor.id,
      })
    } else {
      await decidirDistratoDaRescisao({
        distratoId: linha.aprovada.distrato_id,
        autorId: autor.id,
        de: linha.aprovada.status,
        para: 'aprovada',
      })
    }
  } else {
    // A última etapa PAGA, e a data é obrigatória — como no adiantamento.
    const dataPagamento = dataDePagamentoDoCorpo(body)
    const distrato = distratoDaRescisao(linha)
    await decidirDistratoDaRescisao({
      distratoId: distrato.distrato_id,
      autorId: autor.id,
      de: distrato.status,
      para: 'paga',
      dataPagamento,
    })
  }

  const atualizadas = await computarRescisoes()
  return atualizadas.find((l) => l.user_id === id) ?? linha
}

/**
 * POST /api/financeiro/rescisoes/:id/reprovar — encerra em `recusado`, de
 * qualquer uma das duas etapas. As mesmas travas de `aprovarRescisao`: não é a
 * própria, está em etapa, e a etapa é de quem clicou.
 *
 * RECUSAR GRAVA NO DISTRATO, e não um status próprio — o porquê está em
 * `abrirDistrato`: a rescisão é calculada, não gravada, então a única memória
 * possível é a solicitação. Na etapa do CFO sem distrato, ele NASCE reprovado
 * (`reprovadoPorId`); com distrato na mesa, ou na etapa do Financeiro, o que
 * existe vai para `reprovada`.
 *
 * O CARIMBO DO CFO SOBREVIVE À RECUSA DO FINANCEIRO — está na trilha, e é de
 * lá que `computarRescisoes` o lê. É o que deixa o Financeiro desfazer a
 * própria recusa depois (`definirStatusFinalDaRescisao`), e o que impede
 * desfazer a do CFO: uma reprovada sem o carimbo não tem a assinatura que a
 * primeira etapa existe para exigir.
 *
 * ELA NÃO VAI PARA A MESA: aquela tabela é a fila do que o CFO ainda vai
 * assinar, e uma recusa não tem o que ser assinado — ela já é a decisão.
 * Aparece no "Histórico de decisões", como toda solicitação decidida.
 *
 * SEM JUSTIFICATIVA, ao contrário da reprovação na mesa (`POST /:id/reprovar`
 * de solicitações, que a exige). Lá quem é negado é uma PESSOA que pediu algo e
 * tem direito a saber por quê; aqui ninguém pediu nada — a conta foi derivada
 * de um desligamento pelo próprio sistema. Se um dia a recusa precisar de
 * motivo, o lugar é o corpo desta rota, e `abrirDistrato` já aceita o texto na
 * `observacao`.
 */
export async function reprovarRescisao(id: string, autor: AuthUser): Promise<RescisaoLinha> {
  const { linha } = await rescisaoEmEtapa(id, autor)

  if (linha.aprovada == null) {
    /*
     * A MESMA TRAVA DA APROVAÇÃO, e não é simetria decorativa: reprovar sem
     * distrato também GRAVA um (é a única memória possível de uma recusa), e o
     * banco o recusa pelo mesmo `valor > 0`. Sem isto, recusar uma conta de
     * R$ 0,00 devolvia 500.
     *
     * O efeito colateral é que uma conta sem valor não tem como ser marcada
     * como recusada — ela fica em "Aguardando CFO". É o preço de a recusa morar
     * numa ordem de pagamento; registrá-la exigiria afrouxar a constraint da
     * 0080 para o status 'reprovada', que é decisão de migration, não de
     * service.
     */
    const impedimento = impedimentoDoDistrato(linha)
    if (impedimento != null) throw new FinanceiroError(409, impedimento)

    await abrirDistrato({
      autorId: autor.id,
      beneficiarioId: linha.user_id,
      setor: linha.setor,
      valor: linha.total,
      vencimentoDias: VENCIMENTO_PADRAO_DIAS,
      observacao: observacaoDaRescisaoReprovada(linha),
      reprovadoPorId: autor.id,
    })
  } else {
    await decidirDistratoDaRescisao({
      distratoId: linha.aprovada.distrato_id,
      autorId: autor.id,
      de: linha.aprovada.status,
      para: 'reprovada',
    })
  }

  const atualizadas = await computarRescisoes()
  return atualizadas.find((l) => l.user_id === id) ?? linha
}

/**
 * Por que ESTA rescisão não tem o fim alternado — ou null, se tem.
 *
 * ESPELHO de `porQueNaoAlterna` do adiantamento, com uma saída a mais: a baixa
 * antiga. A linha paga por `rescisoes_pagas` (a rota `/pagar` sem tela) não
 * tem distrato, e "reprovar" o que não tem registro de decisão seria gravar um
 * distrato novo já reprovado sobre dinheiro que já saiu — não há o que
 * alternar ali.
 *
 * Vale para todo mundo, RH inclusive: a concessão do RH atravessa o 403 de
 * quem pode, não o estado da linha. Reprovada pelo CFO não vira paga nem pelo
 * RH — faltaria a assinatura dele.
 */
function porQueNaoAlternaARescisao(linha: RescisaoLinha): string | null {
  if (etapaDoAdiantamento(linha.status) != null) {
    return 'Esta rescisão ainda está em etapa de aprovação: quem decide é o dono da etapa.'
  }
  if (linha.pago != null && linha.aprovada == null) {
    return 'Esta rescisão teve baixa pela rota antiga e não tem distrato para reprovar.'
  }
  if (linha.status === 'recusado' && linha.aprovado_cfo_em == null) {
    return 'Esta rescisão foi reprovada pelo CFO, não pelo Financeiro.'
  }
  return null
}

/**
 * PATCH /api/financeiro/rescisoes/:id/status — o Financeiro corrige o fim.
 *
 * ESPELHO de `definirStatusFinalDoAdiantamento`: só os dois status finais, e a
 * rota não aceita etapa — empurrar etapa é `/aprovar`, reprovar dentro de uma
 * etapa é `/reprovar`. Esta é a correção do FIM: a paga que não devia ter sido
 * paga, e a reprovada pelo próprio Financeiro que volta a paga.
 *
 * ⚠️ É UMA TRAVA DE DINHEIRO, e o carimbo do CFO é ela. `paga → recusado`
 *    sempre; `recusado → paga` só se o CFO assinou (`aprovado_cfo_em`), porque
 *    a reprovada pelo CFO não tem a assinatura que a primeira etapa existe
 *    para exigir. Ver `porQueNaoAlternaARescisao`.
 *
 * VIRAR `paga` EXIGE A DATA, como na última etapa. VIRAR `recusado` apaga
 * `recebida_*` na mesma escrita (`decidirDistratoDaRescisao`): um distrato
 * reprovado com data de pagamento diria que pagou o que negou.
 */
export async function definirStatusFinalDaRescisao(
  id: string,
  autor: AuthUser,
  body: Record<string, unknown>,
): Promise<RescisaoLinha> {
  const linhas = await computarRescisoes()
  const linha = linhas.find((l) => l.user_id === id)
  if (linha == null) throw new FinanceiroError(404, 'Este prestador não está desligado.')
  recusarAutoDecisaoDaRescisao(autor, linha)

  // O RH manda em qualquer status (06/11/2026): antes da régua do fim.
  if (rhIrrestrito(autor)) return definirStatusDaRescisaoComoRh(linha, autor, body)

  // QUEM: a função `financeiro`. O RH atravessa, como em todo 403 do portal.
  if (autor.funcao !== 'financeiro' && !rhIrrestrito(autor)) {
    throw new FinanceiroError(403, 'Só o Financeiro altera o status final de uma rescisão.')
  }
  // O ESTADO: vale para todo mundo, RH inclusive — ver `porQueNaoAlternaARescisao`.
  const impedimento = porQueNaoAlternaARescisao(linha)
  if (impedimento != null) throw new FinanceiroError(409, impedimento)

  const alvo = textoOuNull(body.status)
  if (alvo !== 'paga' && alvo !== 'recusado') {
    throw new FinanceiroError(400, 'Status inválido. Aqui só se alterna entre pago e reprovado.')
  }
  if (alvo === linha.status) {
    throw new FinanceiroError(409, 'Esta rescisão já está nesse status.')
  }

  const distrato = distratoDaRescisao(linha)
  if (alvo === 'paga') {
    const dataPagamento = dataDePagamentoDoCorpo(body)
    await decidirDistratoDaRescisao({
      distratoId: distrato.distrato_id,
      autorId: autor.id,
      de: distrato.status,
      para: 'paga',
      dataPagamento,
    })
  } else {
    await decidirDistratoDaRescisao({
      distratoId: distrato.distrato_id,
      autorId: autor.id,
      de: distrato.status,
      para: 'reprovada',
    })
  }

  const atualizadas = await computarRescisoes()
  return atualizadas.find((l) => l.user_id === id) ?? linha
}

/**
 * POR QUE ESTA CONTA NÃO PODE VIRAR DISTRATO — ou `null` quando pode.
 *
 * ⚠️ GÊMEA de `impedimentoDoDistrato` em
 * `frontend/src/modules/financeiro/rescisao.ts`, que é a cópia COM TESTE (este
 * backend não tem suíte). Mudou uma, mude as três — aqui, na outra cópia do
 * backend e na do frontend.
 *
 * O distrato é uma ORDEM DE PAGAMENTO, e o banco recusa uma de valor zero: a
 * constraint `solicitacoes_distrato_completo` (0080) exige `valor > 0`, com a
 * razão escrita lá — "um distrato sem valor é um valor pedindo assinatura, e o
 * CFO assina no escuro".
 *
 * ESTA GUARDA EXISTE PORQUE AQUELA RECUSA CHEGAVA COMO 500. Aprovar a rescisão
 * de quem não tem ficha (base 0 → total 0) ia até o `insert` de
 * `abrirDistrato`, o Postgres o negava pela constraint, e o erro cru subia até
 * o handler genérico: "Erro interno do servidor." numa tela em que nada estava
 * quebrado — faltava um valor, e ninguém tinha como saber qual.
 *
 * A MENSAGEM DIZ O QUE FAZER, e por isso separa três casos que o total não
 * distingue sozinho: base zero é ficha incompleta (tem conserto na tela do
 * Cadastro); total negativo é a pessoa saindo devendo, e o caminho não é um
 * distrato; zero com base preenchida é conta que fechou empatada.
 */
/**
 * O RH MANDA EM QUALQUER STATUS DA RESCISÃO (06/11/2026) — pedido do dono do
 * sistema. O status da rescisão é DERIVADO do distrato (ver `RescisaoLinha`),
 * então mandar nele é mandar no distrato: cada alvo vira um estado do distrato
 * e passa por `decidirDistratoDaRescisao`, que grava e registra na trilha.
 *
 *   aguardando_cfo          → aguardando_aprovacao   (a volta, nova lá)
 *   aprovado_para_pagamento → aprovada
 *   paga                    → paga                   (com a data, como sempre)
 *   recusado                → reprovada
 *
 * SEM DISTRATO AINDA (`linha.aprovada == null`), a rescisão nasce com a
 * decisão do RH, como em `aprovarRescisao`/`reprovarRescisao`: abre-se o
 * distrato já aprovado ou já reprovado, e "Pago" paga em seguida. O
 * `impedimentoDoDistrato` continua valendo — rescisão sem valor não vira ordem
 * de pagamento, para ninguém.
 *
 * A BAIXA PELA ROTA ANTIGA (`rescisoes_pagas`, sem distrato) É A EXCEÇÃO: aquela
 * tabela é trilha imutável (`impede_alteracao`, 0112), e nem o RH a desfaz. A
 * função diz isso em vez de prometer e falhar.
 */
async function definirStatusDaRescisaoComoRh(
  linha: RescisaoLinha,
  autor: AuthUser,
  body: Record<string, unknown>,
): Promise<RescisaoLinha> {
  const alvo = textoOuNull(body.status)
  if (alvo == null || !(STATUS_DO_RH_NO_ADIANTAMENTO as readonly string[]).includes(alvo)) {
    throw new FinanceiroError(
      400,
      `Status inválido. Use ${STATUS_DO_RH_NO_ADIANTAMENTO.join(', ')}.`,
    )
  }
  if (alvo === linha.status) {
    throw new FinanceiroError(409, 'Esta rescisão já está nesse status.')
  }
  if (linha.pago != null && linha.aprovada == null) {
    throw new FinanceiroError(
      409,
      'Esta rescisão teve baixa pela rota antiga: o registro em rescisoes_pagas é trilha imutável, e não há distrato para mover.',
    )
  }

  const PARA = {
    aguardando_cfo: 'aguardando_aprovacao',
    aprovado_para_pagamento: 'aprovada',
    paga: 'paga',
    recusado: 'reprovada',
  } as const
  const para = PARA[alvo as keyof typeof PARA]
  const dataPagamento = alvo === 'paga' ? dataDePagamentoDoCorpo(body) : undefined

  if (linha.aprovada == null) {
    const impedimento = impedimentoDoDistrato(linha)
    if (impedimento != null) throw new FinanceiroError(409, impedimento)
    const distrato = await abrirDistrato({
      autorId: autor.id,
      beneficiarioId: linha.user_id,
      setor: linha.setor,
      valor: linha.total,
      vencimentoDias: VENCIMENTO_PADRAO_DIAS,
      observacao:
        alvo === 'recusado' ? observacaoDaRescisaoReprovada(linha) : observacaoDaRescisao(linha),
      ...(alvo === 'recusado' ? { reprovadoPorId: autor.id } : { aprovadoPorId: autor.id }),
    })
    if (alvo === 'paga') {
      await decidirDistratoDaRescisao({
        distratoId: distrato.id,
        autorId: autor.id,
        de: distrato.status,
        para: 'paga',
        dataPagamento,
      })
    }
  } else {
    await decidirDistratoDaRescisao({
      distratoId: linha.aprovada.distrato_id,
      autorId: autor.id,
      de: linha.aprovada.status,
      para,
      dataPagamento,
    })
  }

  const atualizadas = await computarRescisoes()
  return atualizadas.find((l) => l.user_id === linha.user_id) ?? linha
}

function impedimentoDoDistrato(l: RescisaoLinha): string | null {
  if (l.total > 0) return null
  if (l.base <= 0) {
    return 'Esta rescisão não tem valor a pagar porque a ficha do prestador está sem valor mensal. Preencha o valor na ficha, em Cadastro, e a conta se refaz sozinha.'
  }
  if (l.total < 0) {
    return 'O acerto desta saída é a favor da EMPRESA: não há pagamento a ordenar, e o distrato só existe para pagar. A devolução é cobrada fora do portal.'
  }
  return 'Esta rescisão fechou em R$ 0,00 — não há pagamento a ordenar. Confira as parcelas: o adiantamento consumiu tudo o que havia a receber.'
}

/**
 * O que o histórico lê quando a rescisão foi RECUSADA.
 *
 * As mesmas parcelas da aprovada — quem audita precisa saber que conta foi
 * recusada, e não só que houve uma recusa. O que muda é a primeira frase, e ela
 * importa: sem o verbo, as duas linhas ficariam idênticas no histórico e só o
 * chip de status as separaria.
 */
function observacaoDaRescisaoReprovada(l: RescisaoLinha): string {
  return observacaoDaRescisao(l).replace(
    'Rescisão aprovada pelo Financeiro',
    'Rescisão reprovada na conferência',
  )
}

/**
 * O que o CFO lê na mesa quando o distrato nasce de uma rescisão aprovada.
 *
 * Repete as PARCELAS que o Financeiro tinha na tela ao aprovar — o mesmo texto
 * da coluna "A pagar" da aba Rescisões. Um total sozinho é um número que
 * ninguém assina, e o §14 já resolveu isso assim na folha: quem confere soma o
 * que vê. Sem as parcelas, o CFO teria de abrir outra aba para saber de onde
 * saiu o valor que ele está assinando.
 */
function observacaoDaRescisao(l: RescisaoLinha): string {
  const partes = [`${l.dias_trabalhados} dia(s) trabalhado(s) × ${emReais(l.valor_dia)}`]
  if (l.creditos.valor > 0) partes.push(`+ ${emReais(l.creditos.valor)} em aberto`)
  if (l.adiantamentos.valor > 0) partes.push(`− ${emReais(l.adiantamentos.valor)} adiantado`)
  if (l.dias_falta > 0) partes.push(`− ${l.dias_falta} dia(s) de falta`)
  return `Rescisão aprovada pelo Financeiro · ${partes.join(' · ')}.`
}

/**
 * 1234.5 → 'R$ 1234,50'.
 *
 * Sem `toLocaleString('pt-BR')` de propósito: ele devolve ESPAÇO NÃO-QUEBRÁVEL
 * depois do 'R$', e este texto vai para a `observacao` do distrato — um campo
 * que alguém um dia vai comparar, buscar ou colar numa planilha. O tropeço já
 * está documentado no CLAUDE.md, e aqui ele ficaria gravado no banco.
 */
function emReais(valor: number): string {
  return `R$ ${valor.toFixed(2).replace('.', ',')}`
}
