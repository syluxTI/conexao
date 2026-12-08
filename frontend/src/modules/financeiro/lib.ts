/** Tipos e helpers do módulo Financeiro (espelham `adiantamentos` e a folha computada no backend). */

import { rotuloDoMotivo } from '../../shared/lib/diarias'
import type { Opcao } from '../../shared/lib/diarias'
import {
  ETAPAS,
  STATUS_ADIANTAMENTO,
  STATUS_LABEL,
  STATUS_PILL,
  classificarNaFolha,
} from '../../shared/lib/etapasDoAdiantamento'
import type { StatusAdiantamento } from '../../shared/lib/etapasDoAdiantamento'

/*
 * OS RÓTULOS E AS CORES DAS ETAPAS MORAM NO SHARED desde 04/11/2026, junto da
 * máquina: o chip (`StatusDoAdiantamento`) foi para lá porque a aba Premiações
 * passou a usá-lo de outro módulo. Reexportados daqui para quem já importava.
 */
export { STATUS_LABEL, STATUS_PILL }

export type MotivoAdiantamento =
  | 'despesa_emergencial'
  | 'saude'
  | 'educacao'
  | 'moradia'
  | 'dividas'
  | 'compra_bem'
  | 'despesa_familiar'
  | 'imprevisto'
  | 'outro'

/*
 * O STATUS DO ADIANTAMENTO mora em `etapasDoAdiantamento.ts` desde a 0127, com
 * a máquina de estados das três etapas. Reexportado daqui para quem já o
 * importava deste módulo não ter que mudar de porta.
 */
export type { StatusAdiantamento }

export interface Adiantamento {
  id: string
  user_id: string
  valor: number
  salario_base: number | null
  percentual: number | null
  motivo: MotivoAdiantamento | null
  justificativa: string | null
  /**
   * Texto livre e OPCIONAL de quem pede (0131). Não é a justificativa: aquela
   * só existe (e é obrigatória) quando o motivo é "Outro". Opcional no tipo
   * pelo mesmo motivo dos carimbos: linha de antes da migration, e mocks.
   * A fila da gestão a entrega só ao RH, como a justificativa.
   */
  motivacao?: string | null
  recebimento_desejado: string | null
  status: StatusAdiantamento
  /** Carimbos das etapas (0127): quem aprovou e quando, em cada uma. */
  aprovado_cro_por?: string | null
  aprovado_cro_em?: string | null
  aprovado_cfo_por?: string | null
  aprovado_cfo_em?: string | null
  /**
   * Quem registrou o pedido (0128). Diferente de `user_id` = o RH abriu em nome
   * da pessoa (emergência). Opcional pelo mesmo motivo dos carimbos: linha de
   * antes da migration, e mocks que não a conhecem.
   */
  solicitado_por?: string | null
  data_pagamento: string | null
  competencia_desconto: string | null
  justificativa_rh: string | null
  decidido_por: string | null
  created_at: string
}

/** Resumo de perfil usado para exibir nome/área no card do RH. */
export interface PerfilResumo {
  id: string
  nome: string | null
  setor: string | null
  cargo?: string | null
  /** Quem lidera esta pessoa. É daqui que sai o recorte da visão de líder. */
  gestor_id?: string | null
  /**
   * Conta que não é prestador (0100): a de TI que administra o portal. Tem
   * perfil e papel, não tem desligamento — e não tem folha. Sai do seletor de
   * adiantamento, que é desconto em folha. Opcional porque nem toda porta de
   * nomes traz a coluna; `undefined` conta como "está na folha".
   */
  fora_da_folha?: boolean | null
}

/** Lançamentos manuais do RH em uma competência (tabela `folha_ajustes`). */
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

/** Linha da folha computada pelo backend (GET /api/financeiro/folha). */
export interface FolhaLinha {
  user_id: string
  nome: string | null
  setor: string | null
  cargo: string | null
  base: number
  /**
   * O acordo de mínimo garantido em vigência, quando existe — mesmo quando o
   * salário o supera e é o salário que paga. Diz QUAL é o acordo; quem responde
   * o que virou base é a `origem`.
   */
  minimo: number | null
  /**
   * De onde saiu a `base`. 'sem_salario' = pessoa ATIVA sem valor mensal
   * cadastrado (ficha inexistente ou campo vazio): base 0, que sem aviso é
   * indistinguível de um salário de R$ 0,00.
   */
  origem: OrigemDaBase
  /**
   * Presente SÓ no mês da contratação: a base veio proporcional aos dias
   * úteis desde `desde` (regra em `proporcaoDoNovato`). Opcional também pela
   * janela de deploy — a API antiga não manda o campo.
   */
  novato?: ProporcaoNovato
  /**
   * Os adiantamentos JÁ LIBERADOS que descontam nesta competência, com os
   * pedidos que formam o total. Era um número seco — passa pelo `lancamento()`
   * porque a folha antiga ainda o manda assim.
   */
  adiantamentos: LancamentoDerivado | number
  /**
   * Pedidos ainda `solicitado`: fora da conta, mas na tela. Ninguém decidiu
   * aquilo, e quem vai fechar a folha precisa saber que existem.
   */
  adiantamentos_pendentes?: number
  beneficios: number
  /** Total descontado: o que o RH lançou à mão MAIS as faltas da competência. */
  descontos: number
  /**
   * A parcela de falta dentro de `descontos`: quantos dias, quanto, e QUANDO.
   * `periodos` já vem recortado na competência pelo backend.
   */
  faltas: { dias: number; valor: number; periodos: PeriodoFalta[] }
  /**
   * As parcelas de `beneficios` que vieram de solicitação aprovada.
   *
   * Chegam separadas, com `itens`, para a tela poder responder de onde saiu o
   * número — é o §14 ("clicar no valor e consultar a solicitação que o gerou").
   * O RH não lançou isso à mão, e a folha precisa dizer isso.
   *
   * ⚠️ `reembolsos` SAIU DAQUI: reembolso é pago por fora, pelo Comprovante de
   * pagamento, e não cai mais na folha. A API antiga pode CONTINUAR mandando o
   * campo durante a janela entre os dois deploys, e isso é inofensivo — campo
   * que o tipo não declara a tela ignora. O que não se pode fazer é EXIGIR que
   * ele não venha: a janela existe nos dois sentidos.
   */
  diarias?: LancamentoDerivado
  /**
   * Comissão IMPORTADA de planilha. Não confundir com `ajuste.comissao`, que é
   * o lançamento manual do RH — as duas convivem e somam.
   */
  comissoes?: LancamentoDerivado
  liquido: number
  ajuste: FolhaAjuste | null
}

/** Um valor que a folha soma mas não guarda: total + as origens que o formam. */
export interface LancamentoDerivado {
  valor: number
  itens: ItemDerivado[]
}

/** Lançamento vazio — o que se mostra quando não há nada a mostrar. */
export const SEM_LANCAMENTO: LancamentoDerivado = { valor: 0, itens: [] }

/**
 * Lê um lançamento derivado da resposta da folha, tolerando ausência.
 *
 * O campo pode faltar por uma janela real: o frontend é publicado pela Netlify
 * e a Edge Function pelo workflow do Supabase, que são deploys independentes.
 * Entre um e outro, a tela nova conversa com a API antiga — e `l.diarias.valor`
 * numa resposta sem o campo derruba a aba de Pagamentos inteira para o RH, o
 * C-Level e o Financeiro.
 *
 * Mostrar R$ 0,00 por alguns minutos é degradação; tela branca é queda.
 */
export function lancamento(
  /**
   * `number` está aqui por um caso concreto: `adiantamentos` ERA um número seco
   * na folha, e virou lançamento detalhado. Na janela de deploy a tela nova
   * recebe o número antigo, e um `.valor` nele derruba a aba inteira — mas o
   * valor está ali e não há razão para perdê-lo.
   */
  valor: LancamentoDerivado | number | undefined | null,
): LancamentoDerivado {
  if (typeof valor === 'number') return { valor, itens: [] }
  return valor ?? SEM_LANCAMENTO
}

export interface ItemDerivado {
  /** Id da solicitação — o vínculo com a origem exigido pelo §14. */
  id: string
  valor: number
  motivo: string | null
  descricao: string | null
  /**
   * Só adiantamento (0138): o RH desconsiderou o desconto. Vem na lista, mas
   * o servidor já o tirou do total. Opcional: função de antes da 0138.
   */
  desconsiderado?: { justificativa: string; em: string } | null
  /** Só adiantamento (0139): valor editado pelo RH. `valor` já é o editado. */
  editado?: { valor_original: number; justificativa: string; em: string } | null
}

/**
 * Quantas origens a célula da folha LISTA antes de resumir o resto.
 *
 * Quatro é o que cabe embaixo do total sem a linha da folha crescer o
 * suficiente para atrapalhar a leitura das outras colunas. Quem tem mais
 * diárias que isso no mês vê o excedente contado ("+2 lançamentos") e o
 * detalhe completo continua no `title` — o mesmo arranjo de
 * `rotuloDosDiasDeFalta`, que também mostra três períodos e conta o resto.
 */
export const MAX_ORIGENS_NA_CELULA = 4

/** Uma origem como a célula a escreve: o texto pronto e o id que a gerou. */
export interface OrigemVisivel {
  id: string
  texto: string
}

/**
 * AS ORIGENS QUE A CÉLULA DA FOLHA MOSTRA, uma linha por solicitação.
 *
 * A coluna Diárias mostrava o total e, embaixo, de quantos lançamentos ele
 * veio — com valor e motivo de cada um apenas no `title`. Quem fecha a folha
 * confere aquela coluna contra a aba de Diárias linha a linha, e o detalhe
 * atrás do mouse não serve para isso: o que estava na tela era um número que
 * ninguém lançou.
 *
 * O texto sai `valor · motivo`, na ordem em que o backend agrupou (a mesma da
 * consulta), e com o RÓTULO do catálogo — 'sallus' na folha e "Salus" na aba
 * seriam duas telas falando da mesma diária com nomes diferentes. Sem motivo,
 * só o valor: " · " sozinho pareceria dado faltando.
 */
export function origensVisiveis(
  l: LancamentoDerivado,
  motivos: readonly Opcao[],
): { visiveis: OrigemVisivel[]; restantes: number } {
  const visiveis = l.itens.slice(0, MAX_ORIGENS_NA_CELULA).map((i) => ({
    id: i.id,
    texto:
      i.motivo == null
        ? formatarBRL(i.valor)
        : `${formatarBRL(i.valor)} · ${rotuloDoMotivo(motivos, i.motivo)}`,
  }))
  return { visiveis, restantes: l.itens.length - visiveis.length }
}

export interface FolhaTotais {
  base: number
  adiantamentos: number
  beneficios: number
  descontos: number
  /** Só a parcela de falta, para o rodapé poder abrir o total. */
  faltas: number
  /**
   * As parcelas derivadas de solicitação aprovada. Opcionais pelo mesmo motivo
   * de `lancamento()`: a API antiga não as manda, e a janela entre os dois
   * deploys é real. `reembolsos` saiu — ver `FolhaLinha`.
   */
  diarias?: number
  comissoes?: number
  liquido: number
}

export interface FolhaResposta {
  competencia: string
  status: 'aberta' | 'fechada'
  linhas: FolhaLinha[]
  totais: FolhaTotais
}

export const MOTIVO_LABEL: Record<MotivoAdiantamento, string> = {
  despesa_emergencial: 'Despesa emergencial',
  saude: 'Saúde',
  educacao: 'Educação',
  moradia: 'Moradia',
  dividas: 'Dívidas',
  compra_bem: 'Compra de um bem',
  despesa_familiar: 'Despesa familiar',
  imprevisto: 'Imprevisto',
  outro: 'Outro',
}


/**
 * AS OPÇÕES DO FILTRO DE STATUS: o fluxo inteiro, na ordem dele (28/10/2026).
 *
 * Aguardando CFO → Pagar → Pago → Reprovado. Ao contrário da área, a lista NÃO
 * sai das linhas: o pedido foi que o filtro mostrasse os status do fluxo, e
 * quem abre o dropdown quer achar "Reprovado" ali mesmo quando ainda não há
 * reprovado nenhum — é como se aprende o que a fila pode ter.
 *
 * ORDENADO PELO FLUXO, e não pelo alfabeto: lido de cima para baixo, o dropdown
 * é o caminho do pedido, que é como quem trabalha na fila pensa.
 *
 * O LEGADO SÓ ENTRA SE ESTIVER NA LISTA: `agendado` é dinheiro de antes das
 * etapas e quase nunca existe. `aguardando_cro` e `solicitado` nem isso — eles
 * leem "Aguardando CFO", que já está na lista, e o filtro compara pelo texto da
 * célula; um segundo "Aguardando CFO" seria a mesma opção duas vezes. Daí a
 * deduplicação pelo rótulo.
 *
 * USADA PELAS DUAS ABAS (30/10/2026): a fila de adiantamentos e a de rescisões
 * são a MESMA máquina de estados, e o dropdown tem de contar a mesma história
 * nas duas. Recebe só os status presentes, e não as linhas, para servir a
 * qualquer tabela que fale este vocabulário.
 */
export function opcoesDeStatusDoFluxo(
  presentes: Iterable<string>,
): { valor: string; label: string }[] {
  const vistos = new Set(presentes)
  const rotulos = new Set<string>()
  const opcoes: { valor: string; label: string }[] = []
  for (const s of STATUS_ADIANTAMENTO) {
    const doFluxo = (ETAPAS as readonly string[]).includes(s) || s === 'paga' || s === 'recusado'
    if (!doFluxo && !vistos.has(s)) continue
    if (rotulos.has(STATUS_LABEL[s])) continue
    rotulos.add(STATUS_LABEL[s])
    opcoes.push({ valor: STATUS_LABEL[s], label: STATUS_LABEL[s] })
  }
  return opcoes
}

/** 3500 → 'R$ 3.500,00'. null → '—'. */
export function formatarBRL(valor: number | null | undefined): string {
  if (valor == null) return '—'
  return Number(valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

/** '2026-07-24' → '24/07/2026' (sem passar por Date, evita fuso). */
export function formatarData(iso: string | null | undefined): string {
  if (!iso) return '—'
  // `slice(0, 10)` porque nem toda coluna é `date`: `rescisoes_pagas.pago_em` é
  // timestamptz, e partir a string inteira no '-' fazia o dia sair como
  // "20T12:00:00Z". Mesma correção que os gêmeos do Cadastro e do Feedback já
  // tinham; este era o último sem ela.
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

export function diaDaSemanaCurto(iso: string): string {
  const [ano, mes, dia] = (iso ?? '').slice(0, 10).split('-').map(Number)
  if (!Number.isFinite(ano) || !Number.isFinite(mes) || !Number.isFinite(dia)) return ''
  return new Date(Date.UTC(ano, mes - 1, dia))
    .toLocaleDateString('pt-BR', { weekday: 'short', timeZone: 'UTC' })
    .replace('.', '')
}

/** Percentual do salário: valor/base × 100 (2 casas). null quando não há base. */
/** Percentual do salário a partir do qual o RH avalia o pedido com atenção. */
export const LIMITE_SUGERIDO_PCT = 30

/**
 * O pedido passou do limite sugerido?
 *
 * Devolve um BOOLEANO de propósito, e não o percentual. O percentual, exibido
 * ao lado do valor pedido, revela o salário por uma conta de cabeça
 * (valor ÷ percentual × 100) — e a tela do colaborador é justamente a que
 * alguém pode ler por cima do ombro. Quem precisa do número é o RH, que o vê
 * no próprio bloco, atrás de acesso restrito.
 *
 * Sem percentual (ficha sem `valor_mensal`) não há aviso: alarme sobre uma
 * conta que não existe só confunde.
 */
export function acimaDoLimiteSugerido(percentual: number | null | undefined): boolean {
  return percentual != null && percentual > LIMITE_SUGERIDO_PCT
}

/** 25.5 → '25,5%'. null → '—'. */
export function formatarPercentual(pct: number | null | undefined): string {
  if (pct == null) return '—'
  return `${Number(pct).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`
}

/** 'AAAA-MM-DD' de um Date (fuso local). */
function isoDe(data: Date): string {
  const mes = String(data.getMonth() + 1).padStart(2, '0')
  return `${data.getFullYear()}-${mes}-${String(data.getDate()).padStart(2, '0')}`
}

/**
 * Próximas `qtd` quartas-feiras com pelo menos 48h de antecedência
 * (datas 'AAAA-MM-DD' — opções do recebimento desejado do adiantamento).
 */
export function proximasQuartas(qtd = 10): string[] {
  const minimo = new Date(Date.now() + 48 * 3600 * 1000)
  const data = new Date(minimo.getFullYear(), minimo.getMonth(), minimo.getDate())
  while (data.getDay() !== 3) data.setDate(data.getDate() + 1) // 3 = quarta-feira
  const quartas: string[] = []
  for (let i = 0; i < qtd; i++) {
    quartas.push(isoDe(data))
    data.setDate(data.getDate() + 7)
  }
  return quartas
}

/**
 * O pedido foi aberto pelo RH em nome da pessoa (0128)?
 *
 * Só o RH abre em nome de outra pessoa — o servidor recusa o resto —, então
 * "registrado por outra pessoa" e "aberto pelo RH" são a mesma frase. Linha sem
 * `solicitado_por` é de antes da 0128, quando todo pedido era da própria pessoa.
 */
export function abertoPeloRh(a: Pick<Adiantamento, 'user_id' | 'solicitado_por'>): boolean {
  return a.solicitado_por != null && a.solicitado_por !== a.user_id
}

const MESES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

/** '2026-07-01' → 'Julho de 2026' (rótulo da competência da folha). */
export function rotuloCompetencia(iso: string): string {
  const [ano, mes] = iso.split('-')
  return `${MESES[Number(mes) - 1]} de ${ano}`
}

/**
 * EM QUE FOLHA O ADIANTAMENTO É DESCONTADO: a do mês em que o dinheiro saiu.
 *
 * ⚠️ A regra existe em TRÊS lugares: aqui, no `backend/` e na edge function.
 * Mudou uma, mude as outras — os testes ficam aqui porque o backend não tem
 * suíte, como já acontece com `descontoDeFaltas` e `baseDaCompetencia`.
 *
 * Era o mês SEGUINTE ao pagamento. Pago em 26/08, descontava em setembro, e a
 * folha de agosto — a que o RH tem aberta — não mostrava nada. Ninguém escolheu
 * isso: a tela do agendamento só manda a data de pagamento, e o resto era um
 * padrão do backend que não aparecia em lugar nenhum.
 *
 * Recorte em string, sem passar por `Date`: é o mesmo cuidado com fuso que o
 * resto do módulo tem, e aqui evita que um pagamento no dia 1º em fuso negativo
 * caia no mês anterior.
 */
export function competenciaDoDesconto(dataPagamento: string): string {
  return `${dataPagamento.slice(0, 7)}-01`
}

/** 'AAAA-MM' do mês atual (valor inicial do seletor de competência). */
export function mesAtual(): string {
  const hoje = new Date()
  return `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}`
}


/* ─────────────────────────── Desconto por falta ─────────────────────────── */

/**
 * O DIVISOR do salário-dia: trinta dias corridos, sempre.
 *
 * Não são os dias do mês nem os dias úteis. É o que mantém o valor do dia igual
 * em fevereiro e em julho — a mesma falta custa o mesmo, independentemente de
 * quando aconteceu.
 */
export const DIAS_DO_MES_PARA_DESCONTO = 30

/** Quanto vale um dia de falta para quem tem esta base mensal. */
export function valorDoDiaDeFalta(base: number): number {
  if (base <= 0) return 0
  return base / DIAS_DO_MES_PARA_DESCONTO
}

/**
 * O desconto de N dias de falta: `base ÷ 30 × dias`.
 *
 * ⚠️ Esta regra existe em DOIS lugares: aqui e no `financeiro.service.ts` do
 * backend (nas duas cópias dele), que é quem de fato calcula a folha. A daqui é
 * a que a tela usa para abrir o número em "N dias × R$ X/dia" e é a que tem
 * teste — o backend não tem suíte. Mudou uma, mude a outra.
 *
 * O arredondamento acontece UMA VEZ, no fim. Arredondar o valor do dia antes de
 * multiplicar erra: com base 5.000 o dia é 166,6667, e dois dias são 333,33 —
 * não os 333,34 que sairiam de 166,67 × 2.
 */
/**
 * QUAL ADIANTAMENTO DESCONTA DESTA FOLHA.
 *
 * ⚠️ A regra existe em TRÊS lugares: aqui, no `backend/` e na edge function.
 * Mudou uma, mude as outras — os testes ficam aqui porque o backend não tem
 * suíte, como já acontece com `descontoDeFaltas` e `baseDaCompetencia`.
 *
 * Desde a 0127 a implementação é do `classificarNaFolha`, no módulo das três
 * etapas — ele é que sabe quais status ainda esperam decisão. Este nome
 * continua exportado porque é por ele que a suíte e os dois backends se
 * referem à regra.
 */
export function classificarAdiantamento(
  a: { status: string; competencia_desconto: string | null },
  competencia: string,
): 'desconta' | 'pendente' | 'fora' {
  return classificarNaFolha(a, competencia)
}

/** Acordo de mínimo garantido, como o banco o guarda. */
export interface AcordoMinimo {
  valor: number | null
  valido_ate: string | null
  /** `text` no banco: há acordo antigo com 'a combinar' escrito aqui. */
  fixo_apos: string | null
}

/** De onde saiu a base — o que a folha mostra para não deixar dúvida. */
export type OrigemDaBase = 'salario' | 'minimo' | 'fixo' | 'sem_salario'

/** O que a folha anota quando o mês é o da contratação. Chaves em snake_case: viajam na API. */
export interface ProporcaoNovato {
  desde: string
  dias: number
  fracao: number
}

/**
 * O PRIMEIRO MÊS DO NOVATO É PROPORCIONAL, EM TRINTA AVOS.
 *
 * ⚠️ A regra existe em TRÊS lugares: aqui, no `backend/` e na edge function.
 * Mudou uma, mude as outras — os testes ficam aqui, como em `baseDaCompetencia`.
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

/**
 * A BASE SALARIAL DA COMPETÊNCIA.
 *
 * ⚠️ A regra existe em TRÊS lugares: aqui, no `backend/` e na edge function.
 * Mudou uma, mude as outras — os testes ficam aqui porque o backend não tem
 * suíte, exatamente como acontece com `descontoDeFaltas`.
 *
 * O mínimo garantido é um PISO, e não um substituto: a tela do Cadastro o chama
 * de "valor mínimo assegurado ao prestador". Por isso a base é o MAIOR entre o
 * salário do contrato e o acordo em vigência.
 *
 * Era o menor, na prática: o acordo entrava no lugar do salário enquanto
 * valesse. Quem tinha salário acima do mínimo recebia o mínimo, e reajustar o
 * contrato no Cadastro não mexia na folha — sem erro, sem log, e sem nada na
 * tela explicando por quê. Foi o que trouxe este código à tona.
 *
 * `origem` acompanha a base porque o número sozinho não responde a pergunta que
 * o RH faz quando edita o salário e a folha não muda.
 */
export function baseDaCompetencia(
  competencia: string,
  valorMensal: number | null,
  acordo: AcordoMinimo | undefined,
): { base: number; minimo: number | null; origem: OrigemDaBase } {
  const salario = valorMensal != null ? Number(valorMensal) : 0

  // Comparação de datas em string 'AAAA-MM-DD', ordenável, sem passar por
  // `Date` — o mesmo cuidado com fuso que o resto do módulo tem.
  const vigente =
    acordo?.valor != null && (acordo.valido_ate == null || competencia <= acordo.valido_ate)
  if (vigente && acordo?.valor != null) {
    const minimo = Number(acordo.valor)
    return salario > minimo
      ? { base: salario, minimo, origem: 'salario' }
      : { base: minimo, minimo, origem: 'minimo' }
  }

  if (acordo?.valido_ate != null && competencia > acordo.valido_ate) {
    const fixo = acordo.fixo_apos == null ? Number.NaN : Number(acordo.fixo_apos)
    if (Number.isFinite(fixo)) {
      return salario > fixo
        ? { base: salario, minimo: fixo, origem: 'salario' }
        : { base: fixo, minimo: fixo, origem: 'fixo' }
    }
  }

  // Zero aqui não é "ganha zero": é "ninguém cadastrou o valor". A folha
  // distingue os dois pela `origem`, e é o que faz a pessoa aparecer na tela
  // com aviso em vez de sumir dela.
  return {
    base: salario,
    minimo: null,
    origem: valorMensal == null ? 'sem_salario' : 'salario',
  }
}

export function descontoDeFaltas(base: number, dias: number): number {
  if (base <= 0 || dias <= 0) return 0
  return Math.round(valorDoDiaDeFalta(base) * dias * 100) / 100
}

/** Dias no mês da competência ('AAAA-MM-01'). Fevereiro bissexto incluso. */
function diasNoMes(competencia: string): number {
  const ano = Number(competencia.slice(0, 4))
  const mes = Number(competencia.slice(5, 7))
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate()
}

/**
 * Quantos dias de uma ausência caem DENTRO da competência.
 *
 * Uma falta de 30/09 a 02/10 são quatro dias, mas dois são de setembro e dois de
 * outubro — e cada mês fecha a sua folha. Jogar os quatro no mês do
 * `data_inicio` cobraria de setembro dias de outubro.
 *
 * Comparação em string 'AAAA-MM-DD', ordenável lexicograficamente, sem passar
 * por `Date` — o mesmo cuidado com fuso que o resto do módulo tem.
 */
export function diasNaCompetencia(
  competencia: string,
  dataInicio: string,
  dataFim: string,
): number {
  const ultimo = `${competencia.slice(0, 7)}-${String(diasNoMes(competencia)).padStart(2, '0')}`
  const inicio = dataInicio > competencia ? dataInicio : competencia
  const fim = dataFim < ultimo ? dataFim : ultimo
  if (inicio > fim) return 0
  const ms = Date.parse(`${fim}T00:00:00Z`) - Date.parse(`${inicio}T00:00:00Z`)
  return Math.round(ms / 86_400_000) + 1
}


/** Um trecho faltado, já recortado nas bordas da competência. */
export interface PeriodoFalta {
  inicio: string
  fim: string
}

/** '2026-08-12' → '12/08'. Sem o ano: a competência já diz de que ano se fala. */
function diaMes(iso: string): string {
  const [, mes, dia] = iso.split('-')
  return `${dia}/${mes}`
}

/**
 * O intervalo da ausência limitado às bordas da competência.
 *
 * ⚠️ A mesma função existe no `financeiro.service.ts` do backend, que é quem
 * produz o dado. A daqui é a que tem teste — o backend não tem suíte. Mudou
 * uma, mude a outra.
 */
export function recortarNaCompetencia(
  competencia: string,
  dataInicio: string,
  dataFim: string,
): PeriodoFalta {
  const ano = Number(competencia.slice(0, 4))
  const mes = Number(competencia.slice(5, 7))
  const ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate()
  const ultimo = `${competencia.slice(0, 7)}-${String(ultimoDia).padStart(2, '0')}`
  return {
    inicio: dataInicio > competencia ? dataInicio : competencia,
    fim: dataFim < ultimo ? dataFim : ultimo,
  }
}

/** Quantos períodos cabem na linha antes de o rótulo resumir. */
const MAX_PERIODOS_NA_LINHA = 3

/**
 * Quando a pessoa faltou, para a linha da folha.
 *
 * Um dia vira '12/08'; um intervalo, '12/08 a 14/08'; lançamentos separados
 * ficam separados ('14/08 · 17/08') — quem faltou sexta e segunda tem dois
 * registros, e juntá-los num intervalo diria que faltou o fim de semana também.
 *
 * A partir do quarto lançamento o rótulo resume, senão a coluna estica. Quem
 * precisa do detalhe abre o módulo de Folgas, que é onde ele mora.
 */
export function rotuloDosDiasDeFalta(periodos: PeriodoFalta[]): string {
  if (periodos.length === 0) return ''
  const visiveis = periodos.slice(0, MAX_PERIODOS_NA_LINHA)
  const restantes = periodos.length - visiveis.length
  const texto = visiveis
    .map((p) => (p.inicio === p.fim ? diaMes(p.inicio) : `${diaMes(p.inicio)} a ${diaMes(p.fim)}`))
    .join(' · ')
  return restantes > 0 ? `${texto} +${restantes}` : texto
}

/**
 * O RECORTE QUE O BANCO NÃO CONSEGUE FAZER.
 *
 * A policy da 0056 libera as solicitações a `current_funcao() in ('financeiro',
 * 'aprovador_financeiro')` — ou seja, à PESSOA. E está certa: é a função que
 * concede, e ela vale sempre, com acesso adicional ou sem. O banco não sabe o que é
 * acesso, e não deve saber; acesso adicional é conceito de tela.
 *
 * A consequência é que quem tem a função recebia TODAS as linhas mesmo abrindo
 * o Financeiro pelo próprio papel — e via os reembolsos dos colegas numa tela
 * que, para ela, é a dela. Não é vazamento de permissão (ela pode mesmo ler
 * aquilo), é vazamento de CONTEXTO: a tela do colaborador mostrando o que só a
 * tela do financeiro deveria mostrar.
 *
 * Quem recorta, então, é aqui — pela VISÃO que desenha a tela, não pelo que a
 * pessoa é:
 *
 *   colaborador  → só as próprias (como beneficiário ou como solicitante)
 *   líder        → as próprias e as de quem ele lidera
 *   gestão       → tudo o que o banco devolveu
 *
 * O líder entra porque a mesma pessoa pode ser líder E ter a função: sem o
 * caso, ela veria a empresa inteira na aba do próprio setor.
 */
export function solicitacoesDaVisao<
  T extends { beneficiario_id: string | null; solicitante_id: string },
>(lista: T[], visao: string | null, meuId: string, liderados: ReadonlySet<string>): T[] {
  // O CRO (0099) também: o banco só lhe entrega diárias (a etapa dele) e o que é
  // dele mesmo, e recortar de novo aqui esconderia a fila que ele decide.
  if (
    visao === 'rh' ||
    visao === 'cfo' ||
    visao === 'financeiro' ||
    visao === 'aprovador_financeiro' ||
    visao === 'aprovador_cro'
  ) {
    return lista
  }

  const minha = (s: T) => s.beneficiario_id === meuId || s.solicitante_id === meuId
  if (visao === 'lider') {
    return lista.filter(
      (s) => minha(s) || (s.beneficiario_id != null && liderados.has(s.beneficiario_id)),
    )
  }
  return lista.filter(minha)
}

/**
 * A solicitação chegou à MESA do CFO? É o filtro da aba Histórico.
 *
 * Dois tipos passam antes por outra etapa:
 *   · a COMPRA (0092, 0122) — entra depois que a triagem decide comprar
 *     (`aceita_em` preenchido). Desde a 0122 essa decisão é FINAL: a compra não
 *     fica na FILA, aparece no Histórico já decidida — e a RECUSADA na
 *     triagem, sem `aceita_em`, não aparece nele, porque ninguém
 *     na mesa a viu;
 *   · a DIÁRIA DE EVENTO (0099) — chega depois da etapa do CRO (aprovada por
 *     ele, ou dispensada por não haver CRO: `aprovada_cro_em` preenchido); a
 *     que o CRO reprovou nunca chegou.
 * O que parou antes da mesa não foi decidido por ela, e na relação "tudo o que
 * já foi decidido" apareceria como se fosse. Os outros tipos estão na mesa
 * desde que nascem.
 */
export function chegouAMesa(s: {
  tipo: string
  status: string
  aceita_em?: string | null
  evento?: boolean
  aprovada_cro_em?: string | null
}): boolean {
  if (s.tipo === 'compra') return s.status !== 'aguardando_financeiro' && s.aceita_em != null
  if (s.tipo === 'diaria' && s.evento === true) {
    return s.status !== 'aguardando_cro' && s.aprovada_cro_em != null
  }
  return true
}
