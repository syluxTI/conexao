import { rhIrrestrito } from '../../_shared/rhIrrestrito.ts'
import { randomUUID } from 'node:crypto'
import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { lidera } from '../../_shared/time.ts'
import { AppError } from '../../_shared/errors.ts'
import type { ArquivoUpload } from '../../_shared/multipart.ts'
import type { AuthUser } from '../../_shared/types.ts'

/**
 * Service do módulo Solicitações financeiras — o eixo de aprovação do CFO.
 *
 * ATENÇÃO: o client supabaseAdmin usa a service_role key e IGNORA o RLS.
 * Toda autorização (gestor do alvo, setor do líder, quem decide) é REVALIDADA
 * aqui, manualmente, a partir do req.user autenticado — nunca confie no frontend.
 *
 * Uma tabela para os cinco tipos de pedido (ver o cabeçalho da 0056); esta fase
 * implementa só `premiacao`. Cada escrita grava também uma linha em
 * `solicitacoes_eventos`, que é imutável no banco: a trilha não depende de este
 * código se comportar.
 */

/** Erro de domínio com status HTTP — o controller traduz em `{ error }`. */
export class SolicitacoesError extends AppError {
  constructor(status: number, message: string) {
    super(status, message)
    this.name = 'SolicitacoesError'
  }
}

export type SolicitacoesBody = Record<string, unknown>

/**
 * O CATÁLOGO DE PRÊMIOS.
 *
 * `valor` sai daqui e NUNCA do body: PIX de R$ 100 vale 100 porque o catálogo
 * diz, não porque o navegador mandou. Aceitar o valor do cliente transformaria
 * o `<select>` de prêmios num campo de digitar dinheiro.
 *
 * `valor: null` não é zero. Spa Day e voucher custam algo à empresa; o que não
 * existe é um número que a premiação carregue para dentro de um cálculo.
 *
 * A MESMA lista vive em `frontend/src/shared/lib/premiacoes.ts`, que é
 * onde ela tem teste (este backend não tem suíte) — o mesmo arranjo de
 * `descontoDeFaltas` no módulo Financeiro.
 */
export const PREMIOS = [
  { chave: 'pix_100', label: 'PIX R$ 100', valor: 100 },
  { chave: 'pix_200', label: 'PIX R$ 200', valor: 200 },
  { chave: 'pix_250', label: 'PIX R$ 250', valor: 250 },
  { chave: 'pix_500', label: 'PIX R$ 500', valor: 500 },
  { chave: 'spa_day', label: 'Spa Day', valor: null },
  { chave: 'voucher_ricco', label: 'Voucher Ricco', valor: null },
  { chave: 'voucher_soho', label: 'Voucher Soho', valor: null },
  { chave: 'outro', label: 'Outro prêmio', valor: null },
] as const

export type ChavePremio = (typeof PREMIOS)[number]['chave']

/** Os motivos de reembolso do §7. */
export const MOTIVOS_REEMBOLSO = ['uber', 'estacionamento', 'papelaria', 'demais'] as const

/** Os motivos de diária do §8. 'outros' obriga observação. */
export const MOTIVOS_DIARIA = [
  'turbo',
  'focus',
  'sallus',
  'fechamento',
  'jantar',
  'experience',
  'match',
  'iron',
  'outros',
] as const

export const CATEGORIAS_DIARIA = ['operacao', 'lideranca', 'producao', 'limpeza'] as const
export type CategoriaDiaria = (typeof CATEGORIAS_DIARIA)[number]

export const CONTEXTOS_DIARIA = ['interno_dia_util', 'externo_ou_fds', 'viagem'] as const
export type ContextoDiaria = (typeof CONTEXTOS_DIARIA)[number]

/**
 * A TABELA DE VALORES DA DIÁRIA (§8), contexto × categoria.
 *
 * É a AUTORIDADE: o valor gravado sai daqui, e o `valor` do corpo da
 * requisição é ignorado. O §8 diz "permitindo seleção somente dentro dos
 * valores autorizados" — a única forma de garantir isso é o servidor não
 * aceitar número nenhum do cliente.
 *
 * A mesma tabela vive em `frontend/src/shared/lib/diarias.ts`, que é onde ela
 * tem teste (este backend não tem suíte).
 */
const TABELA_DIARIA: Record<ContextoDiaria, Partial<Record<CategoriaDiaria, number>>> = {
  interno_dia_util: { operacao: 125, lideranca: 150, producao: 250, limpeza: 100 },
  externo_ou_fds: { operacao: 250, lideranca: 300, producao: 500, limpeza: 200 },
  // Viagem não tem coluna para a limpeza — N/A na tabela oficial, e o
  // solicitarDiaria recusa o par em vez de emprestar valor de outra coluna.
  viagem: { operacao: 450, lideranca: 600, producao: 900 },
}

/**
 * SÁBADO E DOMINGO NÃO SÃO DIA ÚTIL — o contexto que a data impõe.
 *
 * ⚠️ A regra existe em TRÊS lugares: aqui, na edge function e em
 * `frontend/src/shared/lib/diarias.ts` — que é onde ficam os testes, porque o
 * backend não tem suíte. Mudou uma, mude as outras.
 *
 * A tabela sempre teve a linha "fora do espaço OU FIM DE SEMANA", mas quem
 * lançava escolhia a linha num `<select>` e a data do fato nunca era
 * consultada. Uma diária de domingo marcada como "dia útil" pagava R$ 125 em
 * vez de R$ 250, e ESTE arquivo aceitava: o valor saía do par (categoria,
 * contexto) e o contexto vinha do corpo da requisição. O §8 manda "permitir
 * seleção somente dentro dos valores autorizados", e num domingo o valor
 * autorizado é o de fim de semana.
 *
 * Sobe `interno_dia_util` para `externo_ou_fds`, e SÓ isso: `viagem` paga mais
 * (600 contra 300 na liderança), e rebaixá-la tiraria dinheiro de quem viajou
 * no sábado. A regra é piso, não teto.
 *
 * O dia da semana sai de `Date.UTC`, e não de `new Date('AAAA-MM-DD').getDay()`:
 * a string é lida como meia-noite UTC, e em fuso negativo o `getDay()` local
 * devolve o dia ANTERIOR — um sábado vira sexta em Brasília e a diária volta a
 * pagar dia útil.
 */
function contextoEfetivo(contexto: ContextoDiaria, dataOcorrencia: string): ContextoDiaria {
  if (contexto !== 'interno_dia_util') return contexto
  const [ano, mes, dia] = dataOcorrencia.slice(0, 10).split('-').map(Number)
  if (!Number.isFinite(ano) || !Number.isFinite(mes) || !Number.isFinite(dia)) return contexto
  const semana = new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay()
  return semana === 0 || semana === 6 ? 'externo_ou_fds' : contexto
}

function metadeDaDiaria(valor: number): number {
  return Math.round(valor * 50) / 100
}

export const STATUS = [
  /**
   * SÓ DA COMPRA (migration 0092) — a TRIAGEM do Financeiro e do CFO.
   *
   * Os outros tipos nascem direto na fila do CFO; a compra nasce aqui e é
   * DECIDIDA aqui desde a 0122: "Compramos" a aprova, "Recusamos" a reprova, e
   * ela não passa mais pela mesa. Ver `aceitarCompra` e `reprovarCompra`.
   */
  'aguardando_financeiro',
  /**
   * SÓ DA DIÁRIA DE EVENTO (migration 0099) — a etapa do CRO, antes da mesa.
   *
   * Quem pede marca a diária como de evento, e ela passa pelo CRO: aprovar a
   * manda para 'aguardando_aprovacao' (a mesa do CFO), reprovar a encerra. Ver
   * `aprovarComoCro` e `reprovarComoCro`.
   */
  'aguardando_cro',
  'aguardando_aprovacao',
  'aprovada',
  'reprovada',
  'recebida',
  /**
   * SÓ DA NOTA FISCAL (migration 0077).
   *
   * Ela não passa pela mesa do CFO — é uma cobrança do prestador, e o que a
   * empresa registra é se o pagamento saiu. Não se reaproveitou 'recebida':
   * aquele estado quer dizer "o prêmio chegou às mãos da pessoa" e é marcado
   * por quem confere a ENTREGA; este quer dizer "a empresa pagou" e é marcado
   * por quem opera o PAGAMENTO.
   */
  'paga',
] as const
export type Status = (typeof STATUS)[number]

/** Os quatro tipos de nota fiscal do §6. */
export const TIPOS_NF = ['servico_mensal', 'diaria', 'comissao', 'demais'] as const

export const TIPOS = [
  'premiacao',
  'reembolso',
  'diaria',
  'nota_fiscal',
  'distrato',
  'compra',
  /**
   * 0108 — a comissão criada À MÃO, que precisa de aprovação para entrar na
   * folha. NÃO confundir com `comissao_itens`, a planilha importada, que cai na
   * folha sem passar por decisão nenhuma e continua lá para o histórico.
   */
  'comissao',
] as const
export type Tipo = (typeof TIPOS)[number]

/**
 * Os tipos cujo valor aprovado entra na folha da competência.
 *
 * A NOTA FISCAL fica de fora, e não é esquecimento: para o prestador PJ ela É o
 * pagamento mensal, que já está na folha como `base` (de `fichas.valor_mensal`).
 * Somá-la de novo pagaria duas vezes a mesma coisa.
 *
 * O DISTRATO fica de fora pelo mesmo motivo, num lugar diferente: a RESCISÃO
 * (0072/0073) já é o acerto do mês da saída — dias trabalhados, créditos,
 * adiantamentos e faltas. O distrato é a ORDEM de pagar esse acerto num
 * vencimento combinado; somá-lo à folha da competência pagaria duas vezes.
 *
 * A COMISSÃO (0108) entra, e é o que faz "o valor cai direto na folha" ser
 * verdade: aprovar carimba `competencia_folha`, e `computarFolha` soma por essa
 * coluna. Ela cai na MESMA coluna "Comissão" que a planilha importada alimenta
 * — duas fontes, um número, e é de propósito: para quem lê a folha, comissão é
 * comissão, e separar por origem criaria uma coluna que só o Financeiro saberia
 * ler.
 */
/* A NOTA FISCAL entrou em 30/10/2026, e não por cair na folha (`computarFolha`
   filtra por tipo e não a lê): a competência carimbada na aprovação é o
   CARIMBO DO CFO que o fluxo em etapas exige — ver `alterarStatusEmEtapas`. */
const TIPOS_DE_FOLHA: readonly Tipo[] = ['reembolso', 'diaria', 'comissao', 'nota_fiscal']

/**
 * A competência da folha de HOJE — o primeiro dia do mês corrente.
 *
 * Extraída porque passou a ter DOIS chamadores: `decidir` (a aprovação) e
 * `marcarRecebida` (a entrega vinda da fila, que não passa pela aprovação).
 * Com a conta duplicada, um ajuste de regra pegaria um caminho e não o outro —
 * e o sintoma seria um valor fora da folha, que é justamente o bug que o
 * segundo chamador existe para fechar.
 */
function competenciaDeHoje(): string {
  const agora = new Date()
  return `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}-01`
}

/**
 * Os motivos de saída que um distrato aceita.
 *
 * É o vocabulário de `desligamentos.motivo` (0004 + 0060) MENOS 'pendente' — e
 * a ausência é a regra: 'pendente' significa que ninguém levantou por que a
 * pessoa saiu (são as 34 saídas importadas do protótipo). Mandar isso à mesa do
 * CFO é pedir assinatura no escuro, e o RH resolve em dois cliques na aba
 * Desligados. Ver `solicitarDistrato`.
 */
const MOTIVOS_DE_SAIDA = ['a_pedido_prestador', 'a_pedido_empresa'] as const

/**
 * O teto do vencimento, em dias corridos.
 *
 * Não há regra de negócio em 365 — há a diferença entre um acordo e um dígito
 * a mais. "3000 dias corridos" é oito anos, e o único jeito de alguém digitar
 * isso é sem querer; sem um teto, o pedido entraria calado e venceria em 2034.
 */
const VENCIMENTO_MAX_DIAS = 365

export interface Solicitacao {
  id: string
  tipo: Tipo
  solicitante_id: string
  beneficiario_id: string | null
  equipe: string | null
  setor: string | null
  valor: number | null
  motivo: string | null
  motivo_outro: string | null
  observacao: string | null
  status: Status
  prazo_em: string
  decidido_por: string | null
  decidido_em: string | null
  justificativa_decisao: string | null
  recebida_por: string | null
  recebida_em: string | null
  created_at: string
  /* Diária */
  data_ocorrencia: string | null
  categoria: string | null
  contexto: string | null
  meia_diaria: boolean
  /* Diária de evento (0099): passa pelo CRO antes da mesa do CFO. */
  evento: boolean
  aprovada_cro_por: string | null
  aprovada_cro_em: string | null
  /* Reembolso */
  comprovante_path: string | null
  comprovante_nome: string | null
  /**
   * TODOS os anexos, na ordem do envio (0104) — o reembolso aceita vários.
   *
   * As duas colunas acima seguem apontando para o PRIMEIRO: a nota fiscal é de
   * um arquivo só, e ficha antiga tem só elas. Quem lê a lista usa
   * `anexosDaSolicitacao`, que resolve as duas formas num lugar só.
   */
  comprovantes: AnexoComprovante[] | null
  /**
   * O COMPROVANTE DE QUE O PAGAMENTO SAIU (0107) — outra coisa, e de outra mão.
   *
   * `comprovantes`, acima, é a DESPESA: a nota que o líder anexa ao PEDIR, e
   * que a mesa lê para decidir. Esta é a EXECUÇÃO: o recibo do PIX que o RH ou
   * o Financeiro anexa DEPOIS de aprovado, na aba "Comprovantes de pagamento".
   * Guardar os dois na mesma lista faria o botão "Baixar N arquivos" da aba de
   * Reembolsos entregar o recibo do banco junto com os da despesa.
   */
  comprovantes_pagamento: AnexoComprovante[] | null
  /* Distrato: o prazo de PAGAMENTO, que não é o `prazo_em` da decisão.
     `vencimento_em` é coluna GERADA no banco (0080) — nunca escreva nela. */
  vencimento_dias: number | null
  vencimento_em: string | null
  /* Reembolso e diária */
  competencia_folha: string | null
  /* Compra (0092): a quantidade do item, e quem decidiu na triagem e quando.
     O item em si vai em `observacao`. */
  quantidade: number | null
  aceita_por: string | null
  aceita_em: string | null
  /**
   * COMPRA: qual das duas modalidades (0122) — 'solicitacao' ou 'pagamento'.
   *
   * 'solicitacao' é o pedido de sempre, sem preço. 'pagamento' é a compra JÁ
   * FEITA: traz `valor` e a nota fiscal no anexo, e o check
   * `solicitacoes_compra_pagamento_completo` exige os dois no banco.
   *
   * NULL nos outros tipos — e numa compra NULL se lê 'solicitacao': é a linha
   * anterior à 0122, ou a criada na janela de deploy em que o banco já tinha a
   * coluna e a função ainda não a gravava. Quem lê usa `modalidadeDaCompra`.
   */
  modalidade: string | null
  /* Exclusão LÓGICA (0077) — NULL = viva. Ver `excluirSolicitacao`. */
  excluida_em: string | null
  excluida_por: string | null
}

/**
 * Um anexo já gravado: a key do bucket privado e o nome original de quem enviou.
 *
 * `path` NÃO é URL (§6 da ARCHITECTURE) — o bucket não tem policy, e quem
 * entrega link é `comprovanteSignedUrl`, por 5 minutos. `nome` existe porque a
 * key é sanitizada e tem UUID na frente: sem ele a tela mostraria
 * `3f2a…-nota_01.pdf` no lugar de `nota 01.pdf`.
 */
export interface AnexoComprovante {
  path: string
  nome: string
}

/** Arquivo de upload (buffer: Uint8Array) — reexporta o tipo compartilhado. */
export type { ArquivoUpload }

/** Bucket PRIVADO dos comprovantes de despesa. Sem policy: só o backend entra. */
export const BUCKET_COMPROVANTES = 'comprovantes'

/** Teto do upload, em bytes — o mesmo dos anexos de ficha. */
export const COMPROVANTE_MAX = 10 * 1024 * 1024

/** Quanto vale a signed URL entregue à tela. Minutos, como manda a ARCHITECTURE §6. */
const SIGNED_URL_SEGUNDOS = 300

/** '' e undefined viram null; strings são aparadas. */
function textoOuNull(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const aparado = value.trim()
  return aparado === '' ? null : aparado
}

/** Um dos valores da lista, ou 400 com a lista inteira na mensagem. */
function daLista<T extends string>(
  value: unknown,
  lista: readonly T[],
  campo: string,
): T {
  const texto = textoOuNull(value)
  if (texto == null) throw new SolicitacoesError(400, `Informe ${campo}.`)
  if (!(lista as readonly string[]).includes(texto)) {
    throw new SolicitacoesError(400, `${campo} inválido. Use um de: ${lista.join(', ')}.`)
  }
  return texto as T
}

/**
 * Valor em reais vindo do corpo, > 0.
 *
 * Só o REEMBOLSO usa isto: ele é o reembolso de uma despesa real, e o número
 * está na nota que o líder anexou — não há tabela de onde derivá-lo. A diária
 * NÃO passa por aqui: o valor dela sai de `TABELA_DIARIA`, e a premiação, do
 * catálogo de prêmios.
 */
function valorDoCorpo(value: unknown): number {
  const numero = typeof value === 'number' ? value : Number(textoOuNull(value) ?? Number.NaN)
  if (!Number.isFinite(numero) || numero <= 0) {
    throw new SolicitacoesError(400, 'Informe um valor maior que zero.')
  }
  // Duas casas: centavo é o menor pedaço de dinheiro que existe, e um valor com
  // três casas viraria arredondamento silencioso na soma da folha.
  return Math.round(numero * 100) / 100
}

const DATA_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/

function dataIso(value: unknown, campo: string): string {
  const texto = textoOuNull(value)
  if (texto == null) throw new SolicitacoesError(400, `Informe ${campo}.`)
  if (!DATA_RE.test(texto)) {
    throw new SolicitacoesError(400, `${campo} inválida. Use o formato AAAA-MM-DD.`)
  }
  return texto
}

/** Nome de arquivo seguro para a key do Storage (mesma regra do Cadastro). */
function sanitizarNomeArquivo(nome: string): string {
  const limpo = nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_{2,}/g, '_')
    .slice(-80)
  return limpo === '' ? 'comprovante' : limpo
}

const MIMETYPES_COMPROVANTE = ['application/pdf']

/**
 * Valida o comprovante da despesa: PDF ou imagem, até 10 MB.
 *
 * `size === 0` é checado porque um multipart truncado chega como arquivo de
 * zero byte e seria gravado sem erro nenhum — a mesma armadilha que
 * `problemaNaFoto` documenta no módulo de foto.
 */
function validarComprovante(file: ArquivoUpload | undefined): ArquivoUpload {
  if (!file) throw new SolicitacoesError(400, 'Anexe o comprovante da despesa.')
  const ok = MIMETYPES_COMPROVANTE.includes(file.mimetype) || file.mimetype.startsWith('image/')
  if (!ok) throw new SolicitacoesError(400, 'Formato inválido. Envie PDF ou imagem.')
  if (file.size === 0) {
    throw new SolicitacoesError(400, 'O arquivo chegou vazio. Envie o comprovante de novo.')
  }
  if (file.size > COMPROVANTE_MAX) {
    throw new SolicitacoesError(400, 'Arquivo muito grande. O tamanho máximo é 10 MB.')
  }
  return file
}

/**
 * Os comprovantes do reembolso: um ou MUITOS, cada um pelas regras de cima.
 *
 * Sem teto de quantidade — uma despesa de evento vem com a nota, o cupom do
 * cartão e o recibo do estacionamento, e inventar um número aqui só criaria o
 * dia em que o líder tem um arquivo a mais do que a tela aceita. O teto que
 * importa continua sendo POR ARQUIVO (10 MB, o mesmo dos anexos de ficha), e é
 * ele que impede um upload só de derrubar a função.
 *
 * O primeiro inválido interrompe tudo: aceitar os válidos e calar sobre o resto
 * deixaria na mesa do CFO um reembolso com menos comprovante do que o líder
 * acha que anexou — e ninguém teria como saber qual faltou.
 */
function validarComprovantes(files: ArquivoUpload[] | undefined): ArquivoUpload[] {
  const lista = files ?? []
  if (lista.length === 0) throw new SolicitacoesError(400, 'Anexe o comprovante da despesa.')
  return lista.map(validarComprovante)
}

/**
 * OS ANEXOS DE UMA SOLICITAÇÃO, nas duas formas que o banco guarda.
 *
 * `comprovantes` (0104) é a lista; `comprovante_path`/`comprovante_nome` são o
 * anexo único de antes dela — e seguem sendo os da NOTA FISCAL, que é de um
 * arquivo só. A migration faz o backfill, então na prática a lista já vem
 * preenchida; o fallback fica porque é ele que mantém de pé a ordem de deploy
 * em que a função sobe antes de alguém rodar o SQL à mão.
 */
export function anexosDaSolicitacao(s: Solicitacao): AnexoComprovante[] {
  if (Array.isArray(s.comprovantes) && s.comprovantes.length > 0) return s.comprovantes
  if (s.comprovante_path == null) return []
  return [{ path: s.comprovante_path, nome: s.comprovante_nome ?? 'comprovante' }]
}

/** O prêmio do catálogo, ou 400. */
function premioDoCatalogo(value: unknown): (typeof PREMIOS)[number] {
  const chave = textoOuNull(value)
  if (chave == null) throw new SolicitacoesError(400, 'Escolha o prêmio.')
  const premio = PREMIOS.find((p) => p.chave === chave)
  if (!premio) {
    throw new SolicitacoesError(
      400,
      `Prêmio inválido. Use um de: ${PREMIOS.map((p) => p.chave).join(', ')}.`,
    )
  }
  return premio
}

/**
 * Autoriza a solicitação para UMA PESSOA e devolve o setor dela.
 *
 * O setor é copiado para a solicitação em vez de consultado depois: quem muda de
 * área no mês seguinte não reescreve o pedido que já está na fila do CFO.
 *
 * `siMesmo` separa os tipos, e não é detalhe de conveniência:
 *
 *   * PREMIAÇÃO ('nunca') — nem para si mesmo, nem para o RH. Prêmio que a
 *     pessoa se dá é prêmio sem quem reconheça, e o valor sai da mesma folha.
 *   * REEMBOLSO ('rh') — o RH pode ser o próprio beneficiário, por falta de
 *     alternativa: acima dele não há quem lance a despesa dele, e sem isso ele
 *     não recebe o que gastou do próprio bolso.
 *   * DIÁRIA ('rh_ou_lider') — o líder também lança a própria: ele trabalha no
 *     evento como todo mundo, e a tabela oficial tem coluna própria de líder.
 *
 * Nos três casos o conflito não se abre porque quem ASSINA continua sendo
 * outro — a aprovação é do CFO, e é ela que libera o pagamento. O C-Level não
 * entra em exceção nenhuma: quem lança a dele é o RH.
 *
 * `escopo` diz ATÉ ONDE o líder alcança, e é OPT-IN de propósito:
 *
 *   * 'gestor' (padrão) — o TIME do líder: os liderados diretos e a squad que
 *     ele lidera (0098, `lidera`). Vale para REEMBOLSO, DIÁRIA e DISTRATO, onde
 *     o líder está autorizando DINHEIRO ou FIM DE CONTRATO de alguém: quem
 *     responde por isso é o líder da pessoa — e não o setor inteiro, que a 0045
 *     cortou destas telas.
 *   * 'gestor_ou_setor' — os liderados MAIS o próprio setor. Só a PREMIAÇÃO
 *     entra aqui, e pela régua que a própria função `autorizarEquipe` logo
 *     abaixo já usa: o líder premia o time do setor dele porque responde por
 *     esse setor. Não fazia sentido ele poder premiar o time inteiro do
 *     Comercial e não poder premiar uma pessoa do Comercial. Ver a 0087, que é
 *     quem faz o select oferecer essa lista.
 *
 * O padrão é o ESTREITO: um tipo novo que esqueça de escolher nasce com a
 * régua antiga, que é a que erra fechado.
 */
async function autorizarPessoa(
  user: AuthUser,
  alvoId: string,
  siMesmo: 'nunca' | 'rh' | 'rh_ou_lider' = 'nunca',
  escopo: 'gestor' | 'gestor_ou_setor' = 'gestor',
): Promise<string | null> {
  const paraMim = alvoId === user.id
  const posso =
    siMesmo === 'rh'
      ? user.papel === 'rh'
      : siMesmo === 'rh_ou_lider' && (user.papel === 'rh' || user.papel === 'lider')
  if (paraMim && !posso) {
    if (!rhIrrestrito(user)) {
      throw new SolicitacoesError(403, 'Você não pode abrir esta solicitação para si mesmo.')
    }
  }

  const { data, error } = await supabaseAdmin
    .from('profiles')
    .select('id, setor')
    .eq('id', alvoId)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new SolicitacoesError(404, 'Colaborador não encontrado.')

  const setor = data.setor ?? null
  if (user.papel === 'rh' || user.papel === 'cfo') return setor
  // O líder para si mesmo já passou pela régua acima — ele não é gestor de si.
  if (paraMim) return setor
  if (await lidera(user.id, alvoId)) return setor
  if (
    escopo === 'gestor_ou_setor' &&
    user.papel === 'lider' &&
    user.setor != null &&
    setor === user.setor
  ) {
    return setor
  }
  if (!rhIrrestrito(user)) {
    throw new SolicitacoesError(
      403,
      escopo === 'gestor_ou_setor'
        ? 'Você só pode solicitar para colaboradores liderados por você ou do seu setor.'
        : 'Você só pode solicitar para colaboradores liderados por você.',
    )
  }
  /*
   * O RH IRRESTRITO cai aqui, e o retorno existe para o compilador: todos os
   * outros caminhos acima ou retornaram ou lançaram. Na prática o `rh` já saiu
   * no `return` de papel lá em cima — esta linha é o que o `tsc` precisa para
   * provar que a função não acaba sem valor.
   */
  return setor
}

/**
 * Autoriza premiar UM TIME e devolve o setor do pedido.
 *
 * Time não tem `gestor_id` para conferir, então a régua é o setor: o líder premia
 * o time do setor dele, e é ele quem responde por esse setor. RH/C-Level premiam
 * qualquer time.
 */
function autorizarEquipe(user: AuthUser, setorPedido: string | null): string {
  if (setorPedido == null) {
    throw new SolicitacoesError(400, 'Informe o setor do time premiado.')
  }
  if (user.papel === 'rh' || user.papel === 'cfo') return setorPedido
  if (user.setor != null && user.setor === setorPedido) return setorPedido
  if (!rhIrrestrito(user)) {
    throw new SolicitacoesError(403, 'Você só pode premiar times do seu setor.')
  }
  /*
   * O RH IRRESTRITO cai aqui, e o retorno existe para o compilador: todos os
   * outros caminhos acima ou retornaram ou lançaram. Na prática o `rh` já saiu
   * no `return` de papel lá em cima — esta linha é o que o `tsc` precisa para
   * provar que a função não acaba sem valor.
   */
  return setorPedido
}

/**
 * Grava a linha da trilha. Chamada logo após cada escrita na solicitação.
 *
 * Se ela falhar, o erro sobe e vira 500: é de propósito. Não há transação entre
 * duas chamadas ao PostgREST, então a alternativa seria engolir a falha e
 * responder 200 com uma decisão registrada e um histórico sem ela — exatamente
 * o buraco que a tabela existe para não ter. Uma decisão que não conseguiu ser
 * historiada é melhor repetida do que dada por feita.
 */
async function registrarEvento(campos: {
  solicitacao_id: string
  autor_id: string
  /**
   * O vocabulário da trilha — o mesmo check da tabela (0056 + 0077).
   *
   * `paga`, `reaberta` e `excluida` entraram na 0077. `reaberta` é a que mais
   * importa registrar: devolver para a fila é a única operação do sistema que
   * REMOVE informação da linha (decisão, entrega e competência de folha), e sem
   * o evento não sobraria vestígio de que a decisão apagada existiu.
   */
  acao:
    | 'criada'
    | 'aceita'
    | 'aprovada_cro'
    | 'aprovada'
    | 'reprovada'
    | 'recebida'
    | 'paga'
    | 'reaberta'
    | 'excluida'
    /** 0107: o comprovante do PAGAMENTO foi anexado. */
    | 'comprovada'
    /** 0111: a nota fiscal foi editada (valor, tipo, observação, arquivo). */
    | 'editada'
  status_anterior?: string | null
  status_novo?: string | null
  valor_anterior?: number | null
  valor_novo?: number | null
  observacao?: string | null
}): Promise<void> {
  const { error } = await supabaseAdmin.from('solicitacoes_eventos').insert({
    status_anterior: null,
    status_novo: null,
    valor_anterior: null,
    valor_novo: null,
    observacao: null,
    ...campos,
  })
  if (error) throw error
}

/**
 * POST /api/solicitacoes/premiacoes — líder/RH/C-Level pede uma premiação.
 *
 * Nasce em 'aguardando_aprovacao' com `prazo_em` vindo do default do banco
 * (now() + 48h). Não há upsert aqui, ao contrário de `destaques`: duas
 * premiações para a mesma pessoa no mesmo mês são dois prêmios, não uma correção.
 */
export async function solicitarPremiacao(
  user: AuthUser,
  body: SolicitacoesBody,
): Promise<Solicitacao> {
  const beneficiarioId = textoOuNull(body.beneficiario_id)
  const equipe = textoOuNull(body.equipe)

  // O mesmo XOR que a constraint do banco garante, checado aqui para virar 400
  // com texto útil em vez do 23514 cru do Postgres.
  if (beneficiarioId != null && equipe != null) {
    throw new SolicitacoesError(400, 'Escolha uma pessoa OU um time, não os dois.')
  }
  if (beneficiarioId == null && equipe == null) {
    throw new SolicitacoesError(400, 'Escolha a pessoa ou o time a ser premiado.')
  }

  const premio = premioDoCatalogo(body.premio)
  const premioOutro = textoOuNull(body.premio_outro)
  if (premio.chave === 'outro' && premioOutro == null) {
    throw new SolicitacoesError(400, 'Descreva qual é o outro prêmio.')
  }

  const observacao = textoOuNull(body.observacao)
  if (observacao == null) {
    throw new SolicitacoesError(400, 'Descreva o motivo da premiação na observação.')
  }

  const setor =
    beneficiarioId != null
      ? await autorizarPessoa(user, beneficiarioId, 'nunca', 'gestor_ou_setor')
      : autorizarEquipe(user, textoOuNull(body.setor))

  const { data, error } = await supabaseAdmin
    .from('solicitacoes_financeiras')
    .insert({
      tipo: 'premiacao',
      solicitante_id: user.id,
      beneficiario_id: beneficiarioId,
      equipe,
      setor,
      valor: premio.valor,
      // A API fala "premio"; a coluna se chama `motivo` porque é o mesmo SLOT
      // em todos os tipos — a escolha feita numa lista curta (ver o comentário
      // da coluna na 0056). Nomear a coluna "premio" obrigaria reembolso e
      // diária a guardar o motivo deles numa coluna chamada prêmio.
      motivo: premio.chave,
      // Só faz sentido junto de 'outro'; gravar o texto ao lado de um prêmio do
      // catálogo deixaria duas descrições do mesmo prêmio na mesma linha.
      motivo_outro: premio.chave === 'outro' ? premioOutro : null,
      observacao,
    })
    .select('*')
    .single()
  if (error) throw error

  const solicitacao = data as Solicitacao
  await registrarEvento({
    solicitacao_id: solicitacao.id,
    autor_id: user.id,
    acao: 'criada',
    status_novo: solicitacao.status,
    valor_novo: solicitacao.valor,
    observacao: solicitacao.observacao,
  })
  return solicitacao
}

/**
 * POST /api/solicitacoes/reembolsos — o líder pede a devolução de uma despesa.
 *
 * O único tipo que aceita valor do corpo: é uma despesa que já aconteceu, e o
 * número está no comprovante anexado. Por isso o anexo é OBRIGATÓRIO — sem ele
 * o valor seria a palavra de quem pediu, e o CFO assinaria no escuro.
 *
 * E são VÁRIOS anexos (0104), não um: a ida e a volta são dois recibos, e o
 * almoço da equipe é a nota mais o comprovante do cartão. Com um arquivo só, o
 * resto chegava por WhatsApp — fora da trilha que o §15 exige.
 */
export async function solicitarReembolso(
  user: AuthUser,
  body: SolicitacoesBody,
  files: ArquivoUpload[] | undefined,
): Promise<Solicitacao> {
  const beneficiarioId = textoOuNull(body.beneficiario_id)
  if (beneficiarioId == null) {
    throw new SolicitacoesError(400, 'Escolha o colaborador que será reembolsado.')
  }

  const valor = valorDoCorpo(body.valor)
  const motivo = daLista(body.motivo, MOTIVOS_REEMBOLSO, 'o motivo')
  // O §7 pede que o líder descreva COMO o valor foi usado — em todos os
  // motivos, não só em "Demais". "Uber" não diz para onde nem por quê.
  const observacao = textoOuNull(body.observacao)
  if (observacao == null) {
    throw new SolicitacoesError(400, 'Descreva na observação como o valor foi usado.')
  }

  const comprovantes = validarComprovantes(files)
  const setor = await autorizarPessoa(user, beneficiarioId, 'rh')

  /*
   * OS UPLOADS VÊM ANTES DO INSERT. Ao contrário, uma falha no Storage deixaria
   * na fila do CFO um reembolso sem comprovante — e ele não teria como saber
   * que faltou, porque a linha estaria completa em tudo o mais.
   *
   * Em série, e não em paralelo: são arquivos de até 10 MB cada, e quem anexa
   * quinze subiria quinze de uma vez pela rede da função. O ganho de tempo não
   * compensa o pico — e o primeiro erro para a fila inteira, que é o que se
   * quer: reembolso pela metade é pior do que reembolso recusado.
   */
  const anexos: AnexoComprovante[] = []
  for (const comprovante of comprovantes) {
    const path = `${beneficiarioId}/${randomUUID()}-${sanitizarNomeArquivo(comprovante.originalname)}`
    const { error: erroUpload } = await supabaseAdmin.storage
      .from(BUCKET_COMPROVANTES)
      .upload(path, comprovante.buffer, { contentType: comprovante.mimetype, upsert: false })
    if (erroUpload) throw erroUpload
    anexos.push({ path, nome: comprovante.originalname })
  }

  const { data, error } = await supabaseAdmin
    .from('solicitacoes_financeiras')
    .insert({
      tipo: 'reembolso',
      solicitante_id: user.id,
      beneficiario_id: beneficiarioId,
      setor,
      valor,
      motivo,
      observacao,
      comprovantes: anexos,
      // As duas colunas de antes da 0104 apontam para o PRIMEIRO anexo: é o que
      // mantém legível quem ainda as lê — a nota fiscal, que é de um arquivo só.
      comprovante_path: anexos[0].path,
      comprovante_nome: anexos[0].nome,
    })
    .select('*')
    .single()
  if (error) throw error

  const solicitacao = data as Solicitacao
  await registrarEvento({
    solicitacao_id: solicitacao.id,
    autor_id: user.id,
    acao: 'criada',
    status_novo: solicitacao.status,
    valor_novo: solicitacao.valor,
    observacao: solicitacao.observacao,
  })
  return solicitacao
}

/**
 * POST /api/solicitacoes/diarias — o líder lança a diária de quem trabalhou.
 *
 * O VALOR NÃO VEM DO CORPO. O §8 manda "permitir seleção somente dentro dos
 * valores autorizados", e a única forma de isso ser verdade é o servidor
 * derivar o número do par (categoria, contexto) e ignorar o que o navegador
 * mandou. A tela mostra o mesmo valor porque tem a mesma tabela — se as duas
 * divergirem, quem paga é a daqui.
 */
export async function solicitarDiaria(
  user: AuthUser,
  body: SolicitacoesBody,
): Promise<Solicitacao> {
  const beneficiarioId = textoOuNull(body.beneficiario_id)
  if (beneficiarioId == null) {
    throw new SolicitacoesError(400, 'Escolha o colaborador que recebe a diária.')
  }

  const categoria = daLista(body.categoria, CATEGORIAS_DIARIA, 'a categoria')
  const contexto = daLista(body.contexto, CONTEXTOS_DIARIA, 'o contexto')
  const motivo = daLista(body.motivo, MOTIVOS_DIARIA, 'o motivo')
  const dataOcorrencia = dataIso(body.data_ocorrencia, 'a data da diária')

  const observacao = textoOuNull(body.observacao)
  // Só 'outros' obriga: os motivos nomeados já dizem o que são, e exigir texto
  // neles produziria o campo preenchido com "-".
  if (motivo === 'outros' && observacao == null) {
    throw new SolicitacoesError(400, 'Descreva o motivo da diária na observação.')
  }

  const meia = body.meia_diaria === true
  const cheio = TABELA_DIARIA[contextoEfetivo(contexto, dataOcorrencia)][categoria]
  if (cheio == null) {
    throw new SolicitacoesError(400, 'A tabela não prevê diária de viagem para a Limpeza.')
  }
  const valor = meia ? metadeDaDiaria(cheio) : cheio
  // Quem pede diz se a diária é de EVENTO (0099): a de evento passa pelo CRO
  // antes da mesa do CFO. Só `true` conta — um "sim" em texto não vira evento
  // por acaso, e na dúvida a diária segue o caminho de sempre.
  const evento = body.evento === true
  const setor = await autorizarPessoa(user, beneficiarioId, 'rh_ou_lider')
  // Sem CRO que possa decidir esta diária, a etapa é DISPENSADA e ela nasce na
  // mesa do CFO — senão ficaria presa para sempre. Ver `haCroQueDecide`.
  const etapaDoCro = evento && (await haCroQueDecide(user.id, beneficiarioId))

  const { data, error } = await supabaseAdmin
    .from('solicitacoes_financeiras')
    .insert({
      tipo: 'diaria',
      solicitante_id: user.id,
      beneficiario_id: beneficiarioId,
      setor,
      valor,
      motivo,
      observacao,
      data_ocorrencia: dataOcorrencia,
      categoria,
      contexto,
      evento,
      meia_diaria: meia,
      status: etapaDoCro ? 'aguardando_cro' : 'aguardando_aprovacao',
      // Etapa dispensada: `aprovada_cro_em` preenchido e `aprovada_cro_por`
      // vazio. É o que diz à mesa que ela chegou lá, e à "volta para a fila"
      // que não há CRO para quem devolvê-la.
      ...(evento && !etapaDoCro ? { aprovada_cro_em: new Date().toISOString() } : {}),
    })
    .select('*')
    .single()
  if (error) throw error

  const solicitacao = data as Solicitacao
  await registrarEvento({
    solicitacao_id: solicitacao.id,
    autor_id: user.id,
    acao: 'criada',
    status_novo: solicitacao.status,
    valor_novo: solicitacao.valor,
    observacao: solicitacao.observacao,
  })
  return solicitacao
}

/**
 * QUEM OPERA A TABELA DE DIÁRIAS — a coluna "Ação" (13/10/2026).
 *
 * O pedido nomeou quatro: "o financeiro, CFO, CRO e RH". O C-Level entra junto
 * porque ele ASSINA com o CFO (0101, `operaPagamento`) e já muda o status
 * desta mesma linha: deixá-lo corrigir o status e não corrigir a data seria
 * uma porta mais larga que a outra sem razão nenhuma.
 *
 * O LÍDER QUE LANÇOU FICA DE FORA, e é a parte deliberada — ele é o candidato
 * natural a consertar o próprio lançamento, mas o valor da diária vira FOLHA,
 * e quem responde pela folha é quem opera a tabela.
 *
 * Mesmo corpo de `operaNotaFiscal` e de `mandaNoStatusDaDiaria`, e as três
 * seguem separadas pelo argumento que `operaNotaFiscal` já faz: são perguntas
 * diferentes que hoje têm a mesma resposta, e fundi-las faria tirar um acesso
 * de uma tirá-lo das outras por acidente.
 *
 * Par de `operaDiaria` em `frontend/src/modules/financeiro/statusDaSolicitacao.ts`,
 * inclusive na frase do 403.
 */
function operaDiaria(user: AuthUser): boolean {
  return operaPagamento(user) || user.papel === 'rh' || user.funcao === 'aprovador_cro'
}

/**
 * PATCH /api/solicitacoes/diarias/:id — corrige uma diária já lançada:
 * colaborador, data, contexto, motivo, observação e a marca de evento.
 *
 * O VALOR CONTINUA SEM VIR DO CORPO. Ele sai da mesma `TABELA_DIARIA` do
 * lançamento, pelo par (contexto efetivo, categoria) — e o contexto efetivo
 * olha a DATA, porque sábado e domingo sobem o dia útil para a linha de fim de
 * semana. Aceitar `valor` aqui abriria, na rota de CORREÇÃO, exatamente o furo
 * que `solicitarDiaria` fecha na de criação: o §8 manda "permitir seleção
 * somente dentro dos valores autorizados".
 *
 * TROCAR O COLABORADOR REESCREVE SETOR, CATEGORIA E VALOR, e é o caso que mais
 * motivou a tela: um evento despeja dezenas de linhas, e a pessoa trocada é o
 * erro mais comum delas. O `setor` é relido do cadastro de quem passa a
 * receber — copiá-lo do corpo deixaria a linha afirmar um setor que o cadastro
 * não diz.
 *
 * "É DE EVENTO" SÓ MUDA ENQUANTO NINGUÉM DECIDIU. Essa marca não é informação
 * da linha: é o CAMINHO dela (o CRO antes do CFO). Mudá-la numa diária já
 * aprovada desfaria a decisão sem passar pela mesa — e a saída para isso já
 * existe, é devolver para a fila pelo menu de status. Na fila, mudá-la refaz o
 * caminho: vira 'aguardando_cro' se houver CRO que a decida, e cai direto na
 * mesa quando não houver (a mesma dispensa de `solicitarDiaria`, pelo mesmo
 * motivo — senão a diária ficaria presa para sempre).
 *
 * O PRAZO NÃO REINICIA. As 48h são o relógio de quem precisa decidir, e esta
 * rota é conserto de lançamento, não pedido novo: zerá-lo daria a quem edita
 * uma forma de empurrar o vencimento para frente.
 *
 * NÃO MUDA O STATUS em mais nenhum caso — nem quando o valor muda. A trilha
 * ganha um 'editada' (0111) com o valor de/para nas colunas próprias e o resto
 * na `observacao`.
 */
export async function editarDiaria(
  user: AuthUser,
  id: string,
  body: SolicitacoesBody,
): Promise<Solicitacao> {
  const atual = await buscar(id)
  if (atual.tipo !== 'diaria') {
    throw new SolicitacoesError(400, 'Só a diária é editada por aqui.')
  }
  if (!operaDiaria(user)) {
    if (!rhIrrestrito(user)) {
      throw new SolicitacoesError(
        403,
        'Editar a diária é do RH, do Financeiro, do CFO, do C-Level ou do CRO.',
      )
    }
  }

  const beneficiarioId = textoOuNull(body.beneficiario_id)
  if (beneficiarioId == null) {
    throw new SolicitacoesError(400, 'Escolha o colaborador que recebe a diária.')
  }
  const categoria = daLista(body.categoria, CATEGORIAS_DIARIA, 'a categoria')
  const contexto = daLista(body.contexto, CONTEXTOS_DIARIA, 'o contexto')
  const motivo = daLista(body.motivo, MOTIVOS_DIARIA, 'o motivo')
  const dataOcorrencia = dataIso(body.data_ocorrencia, 'a data da diária')
  const observacao = textoOuNull(body.observacao)
  if (motivo === 'outros' && observacao == null) {
    throw new SolicitacoesError(400, 'Descreva o motivo da diária na observação.')
  }
  const meia = body.meia_diaria === true
  const cheio = TABELA_DIARIA[contextoEfetivo(contexto, dataOcorrencia)][categoria]
  if (cheio == null) {
    throw new SolicitacoesError(400, 'A tabela não prevê diária de viagem para a Limpeza.')
  }
  const valor = meia ? metadeDaDiaria(cheio) : cheio

  const evento = body.evento === true
  const eraEvento = atual.evento === true
  const naFila = atual.status === 'aguardando_cro' || atual.status === 'aguardando_aprovacao'
  if (evento !== eraEvento && !naFila) {
    throw new SolicitacoesError(
      400,
      'Esta diária já foi decidida: devolva-a para a fila antes de mudar se ela é de evento.',
    )
  }

  /*
   * OS DOIS NOMES NUMA CONSULTA SÓ: o de quem passa a receber (de onde sai o
   * `setor`) e o de quem recebia, que a trilha precisa para dizer de quem para
   * quem a diária mudou. Dois `maybeSingle` seguidos custariam uma ida a mais
   * ao banco pela mesma resposta.
   */
  const idsDasPontas = [beneficiarioId]
  if (atual.beneficiario_id != null && atual.beneficiario_id !== beneficiarioId) {
    idsDasPontas.push(atual.beneficiario_id)
  }
  const { data: perfis, error: erroPerfis } = await supabaseAdmin
    .from('profiles')
    .select('id, nome, setor')
    .in('id', idsDasPontas)
  if (erroPerfis) throw erroPerfis
  const cadastro = (perfis ?? []) as { id: string; nome: string | null; setor: string | null }[]
  const novo = cadastro.find((p) => p.id === beneficiarioId)
  if (novo == null) throw new SolicitacoesError(404, 'Colaborador não encontrado.')
  const setor = novo.setor ?? null

  /*
   * O CAMINHO SÓ É REFEITO SE AINDA NÃO FOI ANDADO.
   *
   * A segunda condição é a que não se adivinha: numa diária de evento parada
   * em 'aguardando_cro', trocar o beneficiário pode fazer o ÚNICO CRO virar
   * quem recebe — e ninguém decide o próprio pedido (`haCroQueDecide`). Sem
   * recalcular, ela esperaria para sempre uma assinatura que ninguém pode dar.
   *
   * Já a diária de evento que o CRO JÁ aprovou (`aprovada_cro_em` preenchido,
   * status na mesa) não volta para ele por uma troca de pessoa: isso apagaria
   * uma assinatura que existiu.
   */
  const refazerCaminho =
    evento !== eraEvento ||
    (evento && atual.status === 'aguardando_cro' && beneficiarioId !== atual.beneficiario_id)

  let caminho: Record<string, unknown> = {}
  if (refazerCaminho) {
    if (evento) {
      const etapaDoCro = await haCroQueDecide(atual.solicitante_id, beneficiarioId)
      caminho = {
        status: etapaDoCro ? 'aguardando_cro' : 'aguardando_aprovacao',
        // Etapa dispensada: `aprovada_cro_em` preenchido e `aprovada_cro_por`
        // vazio — a mesma marca que `solicitarDiaria` deixa.
        aprovada_cro_em: etapaDoCro ? null : new Date().toISOString(),
        aprovada_cro_por: null,
      }
    } else {
      caminho = { status: 'aguardando_aprovacao', aprovada_cro_em: null, aprovada_cro_por: null }
    }
  }

  const mudancas: string[] = []
  if (beneficiarioId !== atual.beneficiario_id) {
    const antes = cadastro.find((p) => p.id === atual.beneficiario_id)
    mudancas.push(`colaborador: ${antes?.nome ?? '—'} → ${novo.nome ?? '—'}`)
  }
  if (atual.data_ocorrencia !== dataOcorrencia) {
    mudancas.push(`data: ${atual.data_ocorrencia ?? '—'} → ${dataOcorrencia}`)
  }
  if (atual.contexto !== contexto) mudancas.push(`contexto: ${atual.contexto ?? '—'} → ${contexto}`)
  if (atual.categoria !== categoria) {
    mudancas.push(`categoria: ${atual.categoria ?? '—'} → ${categoria}`)
  }
  if (atual.motivo !== motivo) mudancas.push(`motivo: ${atual.motivo ?? '—'} → ${motivo}`)
  if ((atual.observacao ?? null) !== observacao) mudancas.push('observação alterada')
  if (evento !== eraEvento) {
    mudancas.push(evento ? 'passou a ser diária de evento' : 'deixou de ser diária de evento')
  }
  if (meia !== (atual.meia_diaria === true)) {
    mudancas.push(meia ? 'passou a ser meia diária' : 'passou a ser diária inteira')
  }
  const valorMudou = Number(atual.valor) !== valor
  if (!valorMudou && mudancas.length === 0) {
    throw new SolicitacoesError(400, 'Nada mudou nesta diária.')
  }

  // `.eq('status')`: a diária decidida entre abrir o modal e salvar não pode
  // ser reescrita contra a decisão que acabou de ser tomada.
  const { data, error } = await supabaseAdmin
    .from('solicitacoes_financeiras')
    .update({
      beneficiario_id: beneficiarioId,
      setor,
      valor,
      motivo,
      observacao,
      data_ocorrencia: dataOcorrencia,
      categoria,
      contexto,
      evento,
      meia_diaria: meia,
      ...caminho,
    })
    .eq('id', id)
    .eq('status', atual.status)
    .is('excluida_em', null)
    .select('*')
    .single()
  if (ehCorrida(error)) {
    throw new SolicitacoesError(
      409,
      'Esta diária acabou de ser atualizada por outra pessoa. Recarregue a página.',
    )
  }
  if (error) throw error

  const solicitacao = data as Solicitacao
  await registrarEvento({
    solicitacao_id: solicitacao.id,
    autor_id: user.id,
    acao: 'editada',
    status_anterior: atual.status,
    status_novo: solicitacao.status,
    valor_anterior: atual.valor,
    valor_novo: solicitacao.valor,
    observacao: mudancas.length > 0 ? mudancas.join('; ') : null,
  })
  return solicitacao
}

/**
 * POST /api/solicitacoes/distratos — o RH manda o acerto da saída ao CFO.
 *
 * O QUINTO TIPO, e o que a 0056 reservou desde o começo. Ele herda de graça
 * tudo o que aquela tabela já tem — as 48h, a trilha imutável, a fila do CFO,
 * as policies — e acrescenta uma coisa só: um VENCIMENTO EM DIAS CORRIDOS.
 *
 * TRÊS CAMPOS NÃO VÊM DO CORPO, e é o que impede o pedido de contar uma história
 * diferente da do desligamento:
 *   - `data_ocorrencia` é a DATA DE SAÍDA, lida de `desligamentos`. É dela que
 *     o vencimento é contado, e aceitá-la do navegador deixaria alguém empurrar
 *     o vencimento para frente mudando um campo escondido;
 *   - `motivo` é o motivo da saída, copiado, para o CFO ter o contexto na mesa
 *     sem precisar abrir a ficha;
 *   - `setor` sai do profile, como em todos os outros tipos.
 *
 * O VALOR, ESSE VEM DO CORPO. É a diferença em relação à diária e à premiação,
 * e é deliberada: a tela abre com o total da rescisão já calculado
 * (`computarRescisoes`), e o acerto final da saída é negociado — férias
 * proporcionais combinadas, um equipamento não devolvido a descontar. Travar o
 * número aqui obrigaria a corrigir a data de saída para mudar um centavo.
 */
export async function solicitarDistrato(
  user: AuthUser,
  body: SolicitacoesBody,
): Promise<Solicitacao> {
  const beneficiarioId = textoOuNull(body.beneficiario_id)
  if (beneficiarioId == null) {
    throw new SolicitacoesError(400, 'Escolha o prestador de quem é o distrato.')
  }

  const valor = valorDoCorpo(body.valor)

  const dias = typeof body.vencimento_dias === 'number'
    ? body.vencimento_dias
    : Number(textoOuNull(body.vencimento_dias) ?? Number.NaN)

  const observacao = textoOuNull(body.observacao)
  if (observacao == null) {
    throw new SolicitacoesError(400, 'Descreva o que está sendo acertado no distrato.')
  }

  const setor = await autorizarPessoa(user, beneficiarioId)

  return abrirDistrato({
    autorId: user.id,
    beneficiarioId,
    setor,
    valor,
    vencimentoDias: dias,
    observacao,
  })
}

/**
 * O vencimento de um distrato aberto sem formulário — a aprovação da rescisão.
 *
 * Trinta dias corridos da saída. O número repete o `VENCIMENTO_PADRAO_DIAS` que
 * o formulário do RH oferece por padrão (`frontend/src/modules/cadastro/saida.ts`):
 * quem aprova pela aba Rescisões não digita prazo nenhum, e abrir com um prazo
 * diferente do que o RH veria na outra porta faria a mesma saída vencer em dois
 * dias distintos conforme quem clicou.
 */
export const VENCIMENTO_PADRAO_DIAS = 30

/**
 * ESCREVE O DISTRATO. As duas portas que abrem um passam por aqui.
 *
 * Separada de `solicitarDistrato` porque as portas se distinguem só na
 * AUTORIZAÇÃO, e em mais nada:
 *
 *   - o RH, pelo formulário da aba Saída, passa por `autorizarPessoa` — é a
 *     régua de papel, que dá ao RH e ao C-Level qualquer pessoa e ao líder os
 *     liderados dele;
 *   - o Financeiro e o CFO, aprovando a rescisão, passam pelo `requireAcesso`
 *     da rota — é a régua de FUNÇÃO, e `autorizarPessoa` os recusaria: o papel
 *     de quem trabalha no financeiro é `colaborador`, e ele não lidera o
 *     desligado.
 *
 * O que NÃO se distingue é tudo o que está aqui dentro: a data de saída e o
 * motivo lidos de `desligamentos`, a recusa do motivo 'pendente', o vencimento
 * dentro da faixa, o índice de um distrato por saída e a trilha. Duas cópias
 * disso divergiriam no dia em que alguém mexesse numa só — e a que ficaria para
 * trás é a que abre dinheiro sem o contexto que o CFO lê na mesa.
 */
export async function abrirDistrato(params: {
  autorId: string
  beneficiarioId: string
  /** Já resolvido por quem chamou: sai do profile, nunca do corpo. */
  setor: string | null
  valor: number | null
  vencimentoDias: number
  observacao: string
  /**
   * NASCE REPROVADO, decidido por quem passou o id — é a RESCISÃO RECUSADA.
   *
   * Por que o distrato existe mesmo recusado: a rescisão é CALCULADA, não
   * gravada (`computarRescisoes` a deriva do desligamento), então não há linha
   * nenhuma onde carimbar "recusada". A única memória possível é aqui, e sem
   * ela a recusa não deixaria rastro: a conta voltaria a aparecer em aberto na
   * manhã seguinte, para alguém recusar de novo.
   *
   * O par insert + decisão NÃO passa por `decidir()`, e não é atalho: lá o
   * `recusarAutoDecisao` barra quem decide a solicitação que ele mesmo abriu, e
   * aqui abrir e recusar são UM ATO da mesma pessoa — o Financeiro olhou a
   * conta e disse que não. Chamar `decidir()` daria 403 sempre.
   *
   * O par (`reprovadoPorId`, `aprovadoPorId`) é exclusivo: a rescisão foi
   * recusada OU assinada, e passar os dois é erro de quem chama — o reprovado
   * prevalece, porque negar dinheiro é o lado seguro de um erro.
   */
  reprovadoPorId?: string
  /**
   * NASCE APROVADO, assinado por quem passou o id — é a RESCISÃO ASSINADA PELO
   * CFO (30/10/2026: a aba Rescisões ganhou as etapas do adiantamento).
   *
   * Até aqui aprovar a rescisão era abrir o distrato PARA A MESA, e o CFO o
   * assinava em Aprovações. Agora o CFO assina NA PRÓPRIA aba Rescisões, no
   * mesmo clique que cria o distrato — então ele já nasce `aprovada`, com
   * `decidido_por/decidido_em` dele, e vai direto à etapa do Financeiro
   * ("Pagar"). Abrir em `aguardando_aprovacao` e aprovar em seguida seria o
   * mesmo par de passos que o `reprovadoPorId` evita: entre os dois, o pedido
   * apareceria na mesa como coisa a assinar, e se o segundo falhasse ficaria lá.
   *
   * A trilha ganha DOIS eventos (`criada` + `aprovada`), pelo mesmo motivo da
   * recusa — e com um peso a mais: é o evento `aprovada` que `computarRescisoes`
   * lê como o carimbo do CFO, e é esse carimbo que separa a reprovada pelo CFO
   * (que não volta a paga) da reprovada pelo Financeiro (que volta).
   */
  aprovadoPorId?: string
}): Promise<Solicitacao> {
  const {
    autorId,
    beneficiarioId,
    setor,
    valor,
    vencimentoDias,
    observacao,
    reprovadoPorId,
    aprovadoPorId,
  } = params
  /*
   * A DECISÃO QUE NASCE COM O DISTRATO, se houver — recusa ou assinatura do
   * CFO. Resolvida uma vez aqui para que o insert e os eventos leiam o mesmo
   * par (status, autor) e não possam discordar.
   */
  const decisaoInicial =
    reprovadoPorId != null
      ? { status: 'reprovada' as const, acao: 'reprovada' as const, por: reprovadoPorId }
      : aprovadoPorId != null
        ? { status: 'aprovada' as const, acao: 'aprovada' as const, por: aprovadoPorId }
        : null

  const { data: desligamento, error: erroDesligamento } = await supabaseAdmin
    .from('desligamentos')
    .select('motivo, data')
    .eq('user_id', beneficiarioId)
    .maybeSingle()
  if (erroDesligamento) throw erroDesligamento
  if (!desligamento) {
    throw new SolicitacoesError(
      404,
      'Este prestador não está desligado — não há distrato a fazer.',
    )
  }
  /*
   * 'pendente' NÃO É UM MOTIVO, é a ausência de um — são as saídas importadas
   * do protótipo, cuja planilha não tinha a coluna (ver 0060). Um distrato com
   * esse motivo chegaria à mesa do CFO dizendo "Pendente" onde deveria dizer
   * por que a pessoa saiu, e ele assinaria no escuro. O RH resolve em dois
   * cliques pela aba Desligados, e é para lá que a mensagem manda.
   */
  if (!(MOTIVOS_DE_SAIDA as readonly string[]).includes(desligamento.motivo as string)) {
    throw new SolicitacoesError(
      400,
      'Defina o motivo real da saída na aba Desligados antes de mandar o distrato ao CFO.',
    )
  }

  if (
    !Number.isInteger(vencimentoDias) ||
    vencimentoDias < 1 ||
    vencimentoDias > VENCIMENTO_MAX_DIAS
  ) {
    throw new SolicitacoesError(
      400,
      `Informe o vencimento em dias corridos, de 1 a ${VENCIMENTO_MAX_DIAS}.`,
    )
  }

  const { data, error } = await supabaseAdmin
    .from('solicitacoes_financeiras')
    .insert({
      tipo: 'distrato',
      solicitante_id: autorId,
      beneficiario_id: beneficiarioId,
      setor,
      valor,
      motivo: desligamento.motivo,
      observacao,
      data_ocorrencia: desligamento.data,
      vencimento_dias: vencimentoDias,
      // `vencimento_em` é coluna GERADA (0080) — o banco a calcula. Escrever
      // nela aqui faria o Postgres recusar o insert inteiro.
      /*
       * A DECISÃO NO MESMO INSERT, quando nasce decidido (recusa, ou a
       * assinatura do CFO). Dois passos (inserir e depois decidir) abririam a
       * janela em que o pedido aparece na mesa do CFO como coisa a assinar — e
       * se o segundo falhasse, ele ficaria lá.
       *
       * `competencia_folha` fica NULL de propósito: o distrato não entra na
       * folha (não está em `TIPOS_DE_FOLHA`), exatamente como em `decidir()`.
       */
      ...(decisaoInicial == null
        ? {}
        : {
            status: decisaoInicial.status,
            decidido_por: decisaoInicial.por,
            decidido_em: new Date().toISOString(),
          }),
    })
    .select('*')
    .single()
  // 23505 é o índice `solicitacoes_distrato_unico`: já existe um distrato vivo
  // para esta saída. É o clique duplo e a segunda aba aberta, e merece uma
  // frase em vez do erro do Postgres.
  if (error?.code === '23505') {
    throw new SolicitacoesError(409, 'Já existe um distrato aberto para esta saída.')
  }
  if (error) throw error

  const solicitacao = data as Solicitacao
  await registrarEvento({
    solicitacao_id: solicitacao.id,
    autor_id: autorId,
    acao: 'criada',
    status_novo: solicitacao.status,
    valor_novo: solicitacao.valor,
    observacao: solicitacao.observacao,
  })
  /*
   * DOIS EVENTOS QUANDO NASCE DECIDIDO, e não um só 'criada' com o status final.
   *
   * A trilha conta o que ACONTECEU, e aconteceram duas coisas no mesmo ato: o
   * distrato passou a existir e foi decidido. Um 'criada' que já nascesse
   * reprovado esconderia a decisão de quem auditasse por `acao = 'reprovada'`,
   * que é como se procura uma recusa — e um que já nascesse aprovado não teria
   * o evento `aprovada` de que `computarRescisoes` deriva o carimbo do CFO.
   */
  if (decisaoInicial != null) {
    await registrarEvento({
      solicitacao_id: solicitacao.id,
      autor_id: decisaoInicial.por,
      acao: decisaoInicial.acao,
      status_anterior: 'aguardando_aprovacao',
      status_novo: solicitacao.status,
      observacao: solicitacao.observacao,
    })
  }
  return solicitacao
}

/**
 * MOVE O DISTRATO DE UMA RESCISÃO entre os status do fluxo — a escrita que as
 * etapas da aba Rescisões fazem depois do distrato existir.
 *
 * Exportada para o módulo Financeiro (30/10/2026) em vez de ele inserir em
 * `solicitacoes_eventos` por conta própria: `registrarEvento` não é exportado
 * de propósito — o vocabulário da trilha e a decisão de que a falha dela vira
 * 500 moram num lugar só, e duplicar o insert lá seria a segunda cópia que um
 * dia diverge. O que o Financeiro decide é QUAL transição; o que acontece com
 * a linha e com a trilha é daqui.
 *
 * NÃO PASSA POR `decidir()` NEM POR `atualizarStatus`, e pelo mesmo motivo do
 * `reprovadoPorId` de `abrirDistrato`: lá `recusarAutoDecisao` barra quem
 * decide a solicitação que ele mesmo abriu, e o distrato da rescisão é aberto
 * por quem decide a primeira etapa — o Financeiro conferiu a conta E assina ou
 * recusa. A auto-decisão que importa aqui (ninguém decide a PRÓPRIA rescisão) é
 * conferida pelo Financeiro contra o `user_id` da linha, antes de chamar.
 *
 * A GUARDA DA CORRIDA é `.eq('status', de)`: só sai do status quem ainda está
 * nele. Dois cliques, ou duas pessoas na mesma linha, fazem o segundo update
 * não achar linha e cair no 409 — o mesmo arranjo de `decidir()`, só que com
 * `maybeSingle` para a corrida não chegar como erro do PostgREST.
 */
export async function decidirDistratoDaRescisao(params: {
  distratoId: string
  autorId: string
  /** O status em que a rescisão LEU o distrato — a guarda da corrida. */
  de: string
  /**
   * `aguardando_aprovacao` entrou em 06/11/2026: é o RH devolvendo a rescisão
   * a "Aguardando CFO" (`definirStatusDaRescisaoComoRh`). Limpa a decisão e a
   * entrega, como `devolverParaFila`, e registra `reaberta` na trilha.
   */
  para: 'aprovada' | 'reprovada' | 'paga' | 'aguardando_aprovacao'
  /**
   * Só para `paga`: o dia do pagamento, `AAAA-MM-DD`, já validado por quem
   * chama. Vira `recebida_em` ao MEIO-DIA UTC, e não à meia-noite: meia-noite
   * UTC é 21h do dia anterior em Brasília, e a data que o Financeiro digitou
   * apareceria um dia antes em toda tela que formata o timestamp no fuso local.
   * Ao meio-dia ela cai no mesmo dia em qualquer fuso do Brasil.
   */
  dataPagamento?: string
}): Promise<Solicitacao> {
  const { distratoId, autorId, de, para, dataPagamento } = params
  const agora = new Date().toISOString()

  /*
   * O QUE CADA DESTINO ESCREVE, e por quê:
   *
   *   - `aprovada` e `reprovada` são DECISÕES: `decidido_*` é de quem decidiu
   *     agora. A reprovada também limpa `recebida_*`, porque a origem pode ser
   *     a paga (o Financeiro alternando o fim) — e um distrato reprovado com
   *     data de pagamento diria que pagou o que negou.
   *   - `paga` é a EXECUÇÃO: `recebida_*` é de quem pagou, como em `marcarPaga`
   *     (o par responde "quem confirmou e quando"). `decidido_por` só muda
   *     quando se vem da REPROVADA — é o Financeiro desfazendo a própria
   *     recusa; vindo da aprovada, a assinatura do CFO fica como está.
   */
  const patch: Record<string, unknown> =
    para === 'paga'
      ? {
          status: 'paga',
          recebida_por: autorId,
          recebida_em: `${dataPagamento}T12:00:00.000Z`,
          // Vindo de qualquer lugar que não a aprovada (a reprovada do
          // Financeiro, ou a fila pulada pelo RH), quem paga é quem decidiu.
          ...(de !== 'aprovada' ? { decidido_por: autorId } : {}),
        }
      : para === 'aguardando_aprovacao'
        ? {
            status: para,
            decidido_por: null,
            decidido_em: null,
            recebida_por: null,
            recebida_em: null,
          }
        : {
            status: para,
            decidido_por: autorId,
            decidido_em: agora,
            recebida_por: null,
            recebida_em: null,
          }

  const { data, error } = await supabaseAdmin
    .from('solicitacoes_financeiras')
    .update(patch)
    .eq('id', distratoId)
    .eq('tipo', 'distrato')
    .eq('status', de)
    .is('excluida_em', null)
    .select('*')
    .maybeSingle()
  if (error) throw error
  if (!data) {
    throw new SolicitacoesError(409, 'Esta rescisão acabou de ser decidida por outra pessoa.')
  }

  const solicitacao = data as Solicitacao
  await registrarEvento({
    solicitacao_id: solicitacao.id,
    autor_id: autorId,
    acao: para === 'aguardando_aprovacao' ? 'reaberta' : para,
    status_anterior: de,
    status_novo: solicitacao.status,
  })
  return solicitacao
}

/**
 * POST /api/solicitacoes/notas-fiscais — o prestador manda a PRÓPRIA nota.
 *
 * O único tipo em que solicitante e beneficiário são a MESMA pessoa, e o §6 diz
 * isso literalmente ("selecionar seu próprio nome"). Por isso não passa por
 * `autorizarPessoa`, que existe para o caso oposto — lá o problema é alguém
 * abrir pedido em nome de terceiro, aqui é exatamente o que se quer.
 *
 * `beneficiario_id` vem do TOKEN e não do corpo. Aceitar o id do corpo deixaria
 * qualquer pessoa emitir nota em nome de outra, que é o buraco óbvio de um
 * formulário cujo campo "nome" é do próprio usuário.
 */
export async function enviarNotaFiscal(
  user: AuthUser,
  body: SolicitacoesBody,
  file: ArquivoUpload | undefined,
): Promise<Solicitacao> {
  const valor = valorDoCorpo(body.valor)
  const tipoNf = daLista(body.tipo_nf, TIPOS_NF, 'o tipo da nota')
  const nota = validarComprovante(file)

  const { data: perfil, error: erroPerfil } = await supabaseAdmin
    .from('profiles')
    .select('setor')
    .eq('id', user.id)
    .maybeSingle()
  if (erroPerfil) throw erroPerfil

  const path = `${user.id}/${randomUUID()}-${sanitizarNomeArquivo(nota.originalname)}`
  const { error: erroUpload } = await supabaseAdmin.storage
    .from(BUCKET_COMPROVANTES)
    .upload(path, nota.buffer, { contentType: nota.mimetype, upsert: false })
  if (erroUpload) throw erroUpload

  const { data, error } = await supabaseAdmin
    .from('solicitacoes_financeiras')
    .insert({
      tipo: 'nota_fiscal',
      solicitante_id: user.id,
      beneficiario_id: user.id,
      setor: perfil?.setor ?? null,
      valor,
      motivo: tipoNf,
      observacao: textoOuNull(body.observacao),
      comprovante_path: path,
      comprovante_nome: nota.originalname,
    })
    .select('*')
    .single()
  if (error) throw error

  const solicitacao = data as Solicitacao
  await registrarEvento({
    solicitacao_id: solicitacao.id,
    autor_id: user.id,
    acao: 'criada',
    status_novo: solicitacao.status,
    valor_novo: solicitacao.valor,
    observacao: solicitacao.observacao,
  })
  return solicitacao
}

/**
 * PATCH /api/solicitacoes/notas-fiscais/:id — corrige uma nota já enviada:
 * valor, tipo e observação, e o arquivo quando vier um novo.
 *
 * QUEM EDITA (decisão de 07/10/2026):
 *   · quem enviou — na nota, solicitante e beneficiário são a mesma pessoa —,
 *     ENQUANTO ela não está paga. Paga, o dinheiro já saiu conforme o que o
 *     Financeiro conferiu, e o prestador reescrever a nota depois apagaria o
 *     que foi pago;
 *   · quem opera a tabela de notas (`operaNotaFiscal`: RH, Financeiro, CFO,
 *     C-Level e CRO — a mesma régua do status e do Excluir), em qualquer
 *     estado: são eles que consertam a nota lançada errada, inclusive a já
 *     paga.
 *
 * O STATUS NÃO MUDA. A trilha ganha um 'editada' (0111) com o valor de/para nas
 * colunas próprias e o resto na `observacao`. O arquivo trocado NÃO sai do
 * bucket (§15: nenhuma alteração apaga o histórico anterior) — a key dele fica
 * no evento, que é o único lugar de onde alguém o acharia de novo.
 */
export async function editarNotaFiscal(
  user: AuthUser,
  id: string,
  body: SolicitacoesBody,
  file: ArquivoUpload | undefined,
): Promise<Solicitacao> {
  const atual = await buscar(id)
  if (atual.tipo !== 'nota_fiscal') {
    throw new SolicitacoesError(400, 'Só a nota fiscal é editada por aqui.')
  }
  if (!operaNotaFiscal(user)) {
    if (atual.beneficiario_id !== user.id) {
      if (!rhIrrestrito(user)) {
        throw new SolicitacoesError(
          403,
          'Editar é de quem enviou a nota, do RH, do Financeiro, do CFO, do C-Level ou do CRO.',
        )
      }
    }
    if (atual.status === 'paga') {
      if (!rhIrrestrito(user)) {
        throw new SolicitacoesError(
          403,
          'Esta nota já foi paga: só o RH, o Financeiro, o CFO, o C-Level ou o CRO a editam.',
        )
      }
    }
  }

  const valor = valorDoCorpo(body.valor)
  const tipoNf = daLista(body.tipo_nf, TIPOS_NF, 'o tipo da nota')
  const observacao = textoOuNull(body.observacao)
  const nota = file != null ? validarComprovante(file) : null

  const valorMudou = Number(atual.valor) !== valor
  const mudancas: string[] = []
  if (atual.motivo !== tipoNf) mudancas.push(`tipo: ${atual.motivo ?? '—'} → ${tipoNf}`)
  if ((atual.observacao ?? null) !== observacao) mudancas.push('observação alterada')
  const anexoAnterior = anexosDaSolicitacao(atual)[0] ?? null
  if (nota != null) {
    mudancas.push(
      `arquivo: ${anexoAnterior?.nome ?? '—'} → ${nota.originalname}` +
        (anexoAnterior != null ? ` (o anterior segue no bucket em ${anexoAnterior.path})` : ''),
    )
  }
  if (!valorMudou && mudancas.length === 0) {
    throw new SolicitacoesError(400, 'Nada mudou nesta nota.')
  }

  // Na pasta do DONO da nota, e não de quem edita: o Financeiro trocando o
  // arquivo não pode tirar a nota da pasta do prestador.
  let path: string | null = null
  if (nota != null) {
    path = `${atual.beneficiario_id ?? user.id}/${randomUUID()}-${sanitizarNomeArquivo(nota.originalname)}`
    const { error: erroUpload } = await supabaseAdmin.storage
      .from(BUCKET_COMPROVANTES)
      .upload(path, nota.buffer, { contentType: nota.mimetype, upsert: false })
    if (erroUpload) throw erroUpload
  }

  const campos: Record<string, unknown> = { valor, motivo: tipoNf, observacao }
  if (nota != null && path != null) {
    campos.comprovante_path = path
    campos.comprovante_nome = nota.originalname
    // A lista da 0104 é a que a leitura prefere (`anexosDaSolicitacao`), e a
    // nota antiga tem o arquivo copiado nela pelo backfill: trocar só as
    // colunas deixaria o download entregando o arquivo velho.
    campos.comprovantes = [{ path, nome: nota.originalname }]
  }

  // `.eq('status')`: a nota paga entre abrir o modal e salvar não pode ser
  // reescrita por quem só edita a não paga.
  const { data, error } = await supabaseAdmin
    .from('solicitacoes_financeiras')
    .update(campos)
    .eq('id', id)
    .eq('status', atual.status)
    .is('excluida_em', null)
    .select('*')
    .single()
  if (error) {
    if (path != null) await supabaseAdmin.storage.from(BUCKET_COMPROVANTES).remove([path])
    if (ehCorrida(error)) {
      throw new SolicitacoesError(
        409,
        'Esta nota acabou de ser atualizada por outra pessoa. Recarregue a página.',
      )
    }
    throw error
  }

  const solicitacao = data as Solicitacao
  await registrarEvento({
    solicitacao_id: solicitacao.id,
    autor_id: user.id,
    acao: 'editada',
    status_anterior: atual.status,
    status_novo: solicitacao.status,
    valor_anterior: atual.valor,
    valor_novo: solicitacao.valor,
    observacao: mudancas.length > 0 ? mudancas.join('; ') : null,
  })
  return solicitacao
}

/**
 * O teto da quantidade. Não há regra de negócio em 10 mil — há a diferença
 * entre um pedido e um dígito a mais, como o `VENCIMENTO_MAX_DIAS` do distrato.
 */
const QUANTIDADE_MAX = 10000

/** O item de compra: texto corrido, mas não um documento inteiro. */
const ITEM_MAX = 1000

function quantidadeDoCorpo(value: unknown): number {
  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number(value)
        : NaN
  if (!Number.isInteger(n) || n < 1 || n > QUANTIDADE_MAX) {
    throw new SolicitacoesError(
      400,
      `Informe a quantidade: um número inteiro de 1 a ${QUANTIDADE_MAX}.`,
    )
  }
  return n
}

/**
 * O TETO DE NOTAS DE UMA COMPRA PAGA — cinco.
 *
 * É um número ARBITRADO, ao contrário do reembolso (`validarComprovantes`), que
 * não tem teto nenhum: lá o pedido foi "quantos recibos a despesa tiver", e
 * aqui foi "até cinco de uma vez". A tela repete o número para avisar antes
 * (`NOTAS_MAX_COMPRA` em `FinanceiroPage`); quem RECUSA é esta função, porque
 * multipart montado à mão não passa por tela nenhuma.
 */
const NOTAS_MAX_COMPRA = 5

/**
 * AS NOTAS FISCAIS DA COMPRA JÁ PAGA — de uma a cinco, cada uma pelas mesmas
 * regras de formato e tamanho do comprovante de despesa (`validarComprovante`).
 *
 * ERA UM ARQUIVO SÓ, da 0122 até aqui. Compra paga em duas notas — o produto
 * numa, o frete na outra — obrigava a escolher qual anexar, e a outra chegava
 * por WhatsApp, fora da trilha que o §15 exige.
 *
 * O que muda em relação ao `validarComprovantes` do reembolso é a FRASE do
 * arquivo ausente: "Anexe o comprovante da despesa" mandaria a pessoa procurar,
 * no formulário de compra, um campo que não existe com esse nome.
 *
 * O primeiro inválido interrompe tudo, como no reembolso: gravar os válidos e
 * calar sobre o resto deixaria na triagem um pagamento com menos nota do que
 * quem anexou acha que mandou.
 */
function validarNotasDaCompra(files: ArquivoUpload[] | undefined): ArquivoUpload[] {
  const lista = files ?? []
  if (lista.length === 0) throw new SolicitacoesError(400, 'Anexe a nota fiscal da compra.')
  if (lista.length > NOTAS_MAX_COMPRA) {
    throw new SolicitacoesError(
      400,
      `Anexe no máximo ${NOTAS_MAX_COMPRA} notas fiscais por compra.`,
    )
  }
  return lista.map(validarComprovante)
}

/**
 * AS DUAS MODALIDADES DA COMPRA (0122).
 *
 * 'solicitacao' — o pedido da 0092: o item e a quantidade, sem preço. Quem pede
 *                 não sabe quanto custa, e inventar um número aqui seria pior
 *                 do que não ter nenhum;
 * 'pagamento'   — a compra JÁ FEITA, com o valor e a NOTA FISCAL. Não é pedido:
 *                 é prestação de contas de quem comprou e pagou.
 *
 * Exportada porque a tela oferece as duas e o teste mede a lista.
 */
export const MODALIDADES_DE_COMPRA = ['solicitacao', 'pagamento'] as const
export type ModalidadeDeCompra = (typeof MODALIDADES_DE_COMPRA)[number]

/**
 * A modalidade de uma compra já gravada, com NULL lido como 'solicitacao'.
 *
 * NULL é a linha anterior à 0122 e a criada na janela de deploy em que o banco
 * já tinha a coluna e a função ainda não a gravava (ver a 0122). Tratá-la como
 * 'pagamento' por engano faria a tela prometer uma nota fiscal que não existe.
 */
export function modalidadeDaCompra(s: {
  modalidade?: string | null
}): ModalidadeDeCompra {
  return s.modalidade === 'pagamento' ? 'pagamento' : 'solicitacao'
}

/**
 * POST /api/solicitacoes/compras — qualquer funcionário cria, nas duas
 * modalidades (0092, 0122).
 *
 * Como a nota fiscal, é de qualquer autenticado, e é SEMPRE em nome de quem está
 * logado: `solicitante_id` e `beneficiario_id` saem do TOKEN, nunca do corpo —
 * um campo "nome" no corpo seria o jeito de pedir compra em nome de outra
 * pessoa. O check `solicitacoes_compra_completa` garante o mesmo no banco.
 *
 * O QUE CADA MODALIDADE TRAZ:
 *   · 'solicitacao' — item e quantidade. `valor` fica NULL, e NULL não é zero:
 *                     é o "não se mede assim" da 0056;
 *   · 'pagamento'   — item, quantidade, VALOR e as NOTAS FISCAIS (até cinco,
 *                     ver `validarNotasDaCompra`). Valor e nota são
 *                     obrigatórios aqui e o banco repete a exigência
 *                     (`solicitacoes_compra_pagamento_completo`): sem arquivo
 *                     não há o que conferir, e sem o valor não há quanto.
 *
 * AS DUAS NASCEM EM 'aguardando_financeiro' — inclusive a que já foi paga. A
 * tela de quem cria não decide nada: quem confere (Financeiro ou CFO) é que diz
 * "compramos" ou "recusamos", e um registro que nascesse aprovado seria a pessoa
 * aprovando a própria despesa.
 *
 * OS UPLOADS VÊM ANTES DO INSERT, como no reembolso: ao contrário, uma falha no
 * Storage deixaria na triagem um pagamento sem nota — e quem confere não teria
 * como saber que faltou, porque a linha estaria completa em tudo o mais.
 */
export async function solicitarCompra(
  user: AuthUser,
  body: SolicitacoesBody,
  files?: ArquivoUpload[] | undefined,
): Promise<Solicitacao> {
  const item = textoOuNull(body.item)
  if (item == null) throw new SolicitacoesError(400, 'Descreva o item a comprar.')
  if (item.length > ITEM_MAX) {
    throw new SolicitacoesError(400, `Descreva o item em até ${ITEM_MAX} caracteres.`)
  }
  const quantidade = quantidadeDoCorpo(body.quantidade)
  /*
   * Modalidade AUSENTE é 'solicitacao', e não 400.
   *
   * É a tela antiga (Netlify publica o frontend por conta própria, sem esperar
   * a função) mandando o corpo de sempre: item e quantidade. Aquele corpo
   * descreve exatamente um pedido, e recusá-lo deixaria a aba sem conseguir
   * criar nada durante a janela de deploy.
   */
  const modalidade =
    body.modalidade == null
      ? 'solicitacao'
      : daLista(body.modalidade, MODALIDADES_DE_COMPRA, 'a modalidade da compra')
  const valor = modalidade === 'pagamento' ? valorDoCorpo(body.valor) : null
  const notas = modalidade === 'pagamento' ? validarNotasDaCompra(files) : []

  const { data: perfil, error: erroPerfil } = await supabaseAdmin
    .from('profiles')
    .select('setor')
    .eq('id', user.id)
    .maybeSingle()
  if (erroPerfil) throw erroPerfil

  /*
   * EM SÉRIE, E O PRIMEIRO ERRO PARA A FILA — a mesma escolha do reembolso.
   * São até cinco arquivos de 10 MB: subir todos de uma vez é um pico que a
   * função não precisa tomar, e o ganho de tempo não compensa. Meia nota
   * gravada é pior do que nenhuma.
   */
  const anexos: AnexoComprovante[] = []
  for (const nota of notas) {
    const path = `${user.id}/${randomUUID()}-${sanitizarNomeArquivo(nota.originalname)}`
    const { error: erroUpload } = await supabaseAdmin.storage
      .from(BUCKET_COMPROVANTES)
      .upload(path, nota.buffer, { contentType: nota.mimetype, upsert: false })
    if (erroUpload) throw erroUpload
    anexos.push({ path, nome: nota.originalname })
  }

  const { data, error } = await supabaseAdmin
    .from('solicitacoes_financeiras')
    .insert({
      tipo: 'compra',
      solicitante_id: user.id,
      beneficiario_id: user.id,
      setor: perfil?.setor ?? null,
      observacao: item,
      quantidade,
      modalidade,
      valor,
      status: 'aguardando_financeiro',
      /*
       * AS DUAS FORMAS DE GUARDAR OS ANEXOS, como no reembolso: a lista da 0104
       * e o par de colunas de antes dela, que aponta para o PRIMEIRO arquivo —
       * é `comprovante_path` que o check da 0122 exige e que
       * `anexosDaSolicitacao` lê como fallback.
       *
       * Com até cinco notas, a LISTA é a verdade e o par é o resumo: quem ainda
       * lê só as colunas antigas encontra uma nota, não zero.
       */
      ...(anexos.length === 0
        ? {}
        : {
            comprovantes: anexos,
            comprovante_path: anexos[0].path,
            comprovante_nome: anexos[0].nome,
          }),
    })
    .select('*')
    .single()
  if (error) throw error

  const solicitacao = data as Solicitacao
  await registrarEvento({
    solicitacao_id: solicitacao.id,
    autor_id: user.id,
    acao: 'criada',
    status_novo: solicitacao.status,
    valor_novo: solicitacao.valor,
    observacao: item,
  })
  return solicitacao
}

/**
 * GET /api/solicitacoes/:id/comprovante — signed URL de 5 min do anexo.
 *
 * A autorização é REFEITA aqui, com as mesmas cinco regras da policy da 0056,
 * porque este caminho passa por `service_role` e não vê RLS nenhum. É o ponto
 * em que "quem pode ver a solicitação" precisa existir em código, e não só em
 * SQL — e é por isso que ele está num lugar só.
 */
/**
 * POST /api/solicitacoes/comissoes — o lançamento MANUAL de comissão (0108).
 *
 * Três campos, e é tudo: quem recebe, quanto, e a data do fato. Nasce
 * 'aguardando_aprovacao' como as outras, e só entra na folha quando alguém
 * aprovar — é a diferença inteira em relação à planilha importada, que cai na
 * folha no instante do upload.
 *
 * O VALOR VEM DO CORPO, e aqui isso está certo: não há tabela de onde derivá-lo
 * (ao contrário da diária, cujo valor sai de `TABELA_DIARIA`, e da premiação,
 * que sai do catálogo). Comissão é um número apurado fora do portal — a regra
 * de cálculo é do negócio, não do sistema —, e quem a lança responde por ele.
 * Por isso ela PRECISA de aprovação: a conferência é a trava, não a fórmula.
 *
 * A DATA É A DO FATO (`data_ocorrencia`), o mesmo slot do dia trabalhado da
 * diária. Ela NÃO decide a competência da folha: isso continua sendo carimbado
 * na aprovação (ver `decidir()`), porque o que define o mês é quando a empresa
 * assumiu o gasto. Uma comissão de setembro aprovada em outubro é despesa de
 * outubro, e derivar da data faria toda aprovação depois da virada do mês cair
 * numa folha que já pode estar fechada.
 *
 * `motivo` recebe a constante 'comissao'. A coluna é obrigatória na tabela e
 * este tipo não tem catálogo; repetir o tipo ali é mais honesto do que inventar
 * uma lista de motivos que ninguém pediu.
 */
export async function solicitarComissao(
  user: AuthUser,
  body: SolicitacoesBody,
): Promise<Solicitacao> {
  const beneficiarioId = textoOuNull(body.beneficiario_id)
  if (beneficiarioId == null) {
    throw new SolicitacoesError(400, 'Escolha quem recebe a comissão.')
  }

  const valor = valorDoCorpo(body.valor)
  const dataOcorrencia = dataIso(body.data_ocorrencia, 'a data da comissão')
  const observacao = textoOuNull(body.observacao)

  /*
   * `siMesmo: 'rh'` — a mesma régua do reembolso, e pelo mesmo motivo: acima do
   * RH não há quem lance a comissão dele, e sem isto a pessoa não receberia o
   * que apurou. O conflito não se abre porque quem APROVA continua sendo outro
   * — `recusarAutoDecisao` barra quem decide o que abriu ou o que recebe.
   */
  const setor = await autorizarPessoa(user, beneficiarioId, 'rh')

  const { data, error } = await supabaseAdmin
    .from('solicitacoes_financeiras')
    .insert({
      tipo: 'comissao',
      solicitante_id: user.id,
      beneficiario_id: beneficiarioId,
      setor,
      valor,
      motivo: 'comissao',
      observacao,
      data_ocorrencia: dataOcorrencia,
    })
    .select('*')
    .single()
  if (error) throw error

  const solicitacao = data as Solicitacao
  await registrarEvento({
    solicitacao_id: solicitacao.id,
    autor_id: user.id,
    acao: 'criada',
    status_novo: solicitacao.status,
    valor_novo: solicitacao.valor,
    observacao: solicitacao.observacao,
  })
  return solicitacao
}

export async function comprovanteSignedUrl(
  user: AuthUser,
  id: string,
  /**
   * QUAL dos anexos — a posição na lista da 0104, contada de zero.
   *
   * Ausente vale 0, e não "todos": a rota entrega UMA URL porque quem a chama
   * acabou de clicar em UM botão. Assinar a lista inteira a cada clique criaria
   * links de 5 minutos para arquivos que ninguém pediu.
   */
  indice = 0,
): Promise<{ url: string; nome: string }> {
  const solicitacao = await buscar(id)
  const anexos = anexosDaSolicitacao(solicitacao)
  if (anexos.length === 0) {
    throw new SolicitacoesError(404, 'Esta solicitação não tem comprovante anexado.')
  }
  // Índice fora da lista é 404, e não o primeiro anexo: devolver outro arquivo
  // abriria ao navegador um comprovante que ele não pediu, e calado.
  const anexo = anexos[indice]
  if (anexo == null) {
    throw new SolicitacoesError(404, 'Este comprovante não existe nesta solicitação.')
  }
  await exigirLeitura(user, solicitacao)

  /*
   * ASSINADA COMO ANEXO (`download`), e não para abrir na aba.
   *
   * A opção põe `Content-Disposition: attachment` na resposta do Storage, e é
   * isso que faz o navegador SALVAR o arquivo. Sem ela, a tela teria de navegar
   * até a URL para cada comprovante — e um reembolso com três recibos exigiria
   * três abas, das quais o bloqueador de pop-up deixaria passar UMA. O botão
   * "Baixar 3 arquivos" da tabela existe por causa desta linha.
   *
   * O nome passado é o ORIGINAL (`anexo.nome`): a key do bucket é sanitizada e
   * tem UUID na frente, então sem isto o arquivo chegaria ao disco da pessoa
   * como "9f2c…-nota.pdf".
   */
  const { data, error } = await supabaseAdmin.storage
    .from(BUCKET_COMPROVANTES)
    .createSignedUrl(anexo.path, SIGNED_URL_SEGUNDOS, { download: anexo.nome })
  if (error) throw error
  return { url: data.signedUrl, nome: anexo.nome }
}

/* ──────────────── Comprovante do PAGAMENTO (0107) ───────────────── */

/**
 * OS COMPROVANTES DO PAGAMENTO — a lista da 0107, sempre como array.
 *
 * Gêmea de `anexosDaSolicitacao`, e separada dela porque as duas colunas provam
 * coisas opostas: aquela é a DESPESA que o líder anexou ao PEDIR, e que a mesa
 * lê para decidir; esta é o recibo de que o dinheiro SAIU, anexado depois.
 *
 * SEM FALLBACK nas colunas antigas, e isto é a diferença que importa:
 * `comprovante_path` é da despesa, e herdá-lo aqui faria todo reembolso nascer
 * "já comprovado" — com o arquivo errado, e sem ninguém ter anexado nada.
 */
export function anexosDoPagamento(s: Solicitacao): AnexoComprovante[] {
  return Array.isArray(s.comprovantes_pagamento) ? s.comprovantes_pagamento : []
}

/**
 * A pasta da key no bucket. MESMO bucket privado dos comprovantes de despesa
 * (`comprovantes`, 0057) e outra pasta: é o que mantém os dois distinguíveis
 * para quem abrir o Storage, e não só pela coluna que os cita.
 */
const PASTA_PAGAMENTO = 'pagamentos'

/**
 * Os estados em que o pagamento JÁ FOI APROVADO.
 *
 * Três, não um: aprovada é o veredicto, mas a linha segue para 'recebida' (a
 * entrega) e 'paga' (a baixa). O gêmeo testável está em
 * `frontend/src/modules/financeiro/comprovantesDePagamento.ts`, e é lá que o
 * porquê de cada um está escrito por extenso.
 */
const STATUS_COMPROVAVEIS: readonly Status[] = ['aprovada', 'recebida', 'paga']

/**
 * QUEM ANEXA E QUEM LÊ o comprovante de pagamento: o RH e o Financeiro.
 *
 * A guarda das duas rotas (`requireAcesso`) já diz o mesmo, e esta repete de
 * propósito: o que ela protege é a leitura do ARQUIVO, e arquivo alcançado por
 * duas rotas não pode depender de as duas estarem decoradas certo — é o mesmo
 * argumento de `exigirLeitura`.
 *
 * E esta régua é MAIS ESTREITA que a de `exigirLeitura`, de propósito: o
 * beneficiário lê a própria solicitação e o comprovante da própria despesa, mas
 * não o recibo bancário com que a empresa pagou — ali aparece a conta de quem
 * pagou, que não é assunto de quem recebeu. O CRO, o líder e o colaborador
 * também ficam de fora.
 *
 * O CFO E O C-LEVEL ENTRARAM, por pedido próprio. O recorte original era só RH
 * + Financeiro ("quem assina o pagamento não é quem guarda o recibo dele"), e
 * essa separação continua descrevendo algo real — ela é que deixou de ser o
 * recorte pedido. Par de `doComprovanteDePagamento` nas rotas, nos dois verbos.
 */
function exigirAcessoAoPagamento(user: AuthUser): void {
  if (
    user.papel === 'rh' ||
    user.papel === 'cfo' ||
    user.funcao === 'financeiro' ||
    user.funcao === 'aprovador_financeiro'
  ) {
    return
  }
  if (!rhIrrestrito(user)) {
    throw new SolicitacoesError(
      403,
      'Apenas RH, Financeiro, CFO e C-Level acessam os comprovantes de pagamento.',
    )
  }
}

/**
 * Esta solicitação aceita comprovante de pagamento?
 *
 * As duas exclusões são as da aba Aprovações, porque a lista é a mesma:
 *
 *   · a NOTA FISCAL fica fora. Ela nunca passou pela mesa do CFO — o que a
 *     empresa registra sobre ela é se o pagamento saiu, na própria aba NF — e
 *     ela TAMBÉM chega a 'paga', então o status sozinho não a separaria;
 *   · o que não foi APROVADO fica fora. Comprovante de pagamento numa linha
 *     reprovada, ou ainda na fila, é dinheiro que saiu sem assinatura. A tela
 *     não oferece o botão; esta checagem é o que faz de não oferecer uma
 *     garantia, e não uma gentileza.
 */
function exigirPagamentoAprovado(s: Solicitacao): void {
  if (s.tipo === 'nota_fiscal') {
    throw new SolicitacoesError(
      400,
      'A nota fiscal não passa por esta aba: o pagamento dela se registra na aba Nota Fiscal.',
    )
  }
  if (!STATUS_COMPROVAVEIS.includes(s.status)) {
    throw new SolicitacoesError(
      409,
      `Só pagamento aprovado aceita comprovante — este está ${LABEL[s.status]}.`,
    )
  }
}

/**
 * Os arquivos do comprovante de pagamento: um ou vários, pelas regras do
 * `validarComprovante` (PDF ou imagem, até 10 MB, nada de zero byte).
 *
 * Existe ao lado de `validarComprovantes` só pela MENSAGEM: a de lá fala da
 * despesa ("Anexe o comprovante da despesa"), e aqui quem anexa é o Financeiro
 * depois de pagar. Uma frase sobre despesa nesta aba manda a pessoa procurar
 * um arquivo que não é o que falta.
 */
function validarComprovantesDePagamento(files: ArquivoUpload[] | undefined): ArquivoUpload[] {
  const lista = files ?? []
  if (lista.length === 0) throw new SolicitacoesError(400, 'Anexe o comprovante do pagamento.')
  return lista.map(validarComprovante)
}

/**
 * POST /api/solicitacoes/:id/comprovante-pagamento — o RH e o Financeiro anexam
 * o recibo de que o pagamento saiu.
 *
 * ACUMULA, não substitui. Um pagamento pode sair em duas parcelas, e o recibo
 * da segunda não apaga o da primeira; substituir seria a forma mais calada de
 * perder a prova de algo que aconteceu, e a §15 diz que nenhuma alteração
 * relevante apaga o histórico anterior. É a mesma escolha do `CampoArquivos` na
 * tela, e por isso não há rota de remover: comprovante errado se corrige
 * anexando o certo, e os dois ficam.
 *
 * NÃO MUDA O STATUS. Comprovar é registrar que o dinheiro saiu, não decidir:
 * levar a linha a 'paga' daqui daria a esta rota uma transição que o
 * `alterarStatus` concede a outras mãos — e sem passar por ele.
 */
export async function anexarComprovanteDePagamento(
  user: AuthUser,
  id: string,
  files: ArquivoUpload[] | undefined,
): Promise<Solicitacao> {
  exigirAcessoAoPagamento(user)
  const atual = await buscar(id)
  exigirPagamentoAprovado(atual)
  const arquivos = validarComprovantesDePagamento(files)

  /*
   * OS UPLOADS VÊM ANTES DO UPDATE, como no reembolso. Ao contrário, uma falha
   * no Storage deixaria a linha afirmando que há comprovante sem o arquivo
   * existir — e a tela só descobriria no clique de quem fosse baixá-lo.
   *
   * Em série, e o primeiro erro para a fila inteira: são arquivos de até 10 MB,
   * e meio comprovante gravado é pior do que nenhum.
   *
   * A KEY É POR SOLICITAÇÃO (`pagamentos/<id>/…`), e não por pessoa como a da
   * despesa: pagamento de EQUIPE não tem `beneficiario_id`, e a premiação de um
   * time é justamente um dos casos desta aba.
   */
  const anexos = [...anexosDoPagamento(atual)]
  for (const arquivo of arquivos) {
    const path = `${PASTA_PAGAMENTO}/${atual.id}/${randomUUID()}-${sanitizarNomeArquivo(arquivo.originalname)}`
    const { error: erroUpload } = await supabaseAdmin.storage
      .from(BUCKET_COMPROVANTES)
      .upload(path, arquivo.buffer, { contentType: arquivo.mimetype, upsert: false })
    if (erroUpload) throw erroUpload
    anexos.push({ path, nome: arquivo.originalname })
  }

  const { data, error } = await supabaseAdmin
    .from('solicitacoes_financeiras')
    .update({ comprovantes_pagamento: anexos })
    .eq('id', atual.id)
    .select('*')
    .single()
  if (error) throw error

  const solicitacao = data as Solicitacao
  /*
   * A TRILHA REGISTRA O ANEXO — e é a única escrita desta tabela que não muda
   * status, então sem o evento não sobraria no banco vestígio de quem anexou o
   * recibo de um pagamento, nem quando. É o primeiro dado que uma auditoria de
   * pagamento procura. O nome dos arquivos vai na observação porque a key do
   * bucket é sanitizada e com UUID: a trilha guarda o que a pessoa enviou.
   */
  await registrarEvento({
    solicitacao_id: solicitacao.id,
    autor_id: user.id,
    acao: 'comprovada',
    status_novo: solicitacao.status,
    observacao: arquivos.map((a) => a.originalname).join(', '),
  })
  return solicitacao
}

/**
 * GET /api/solicitacoes/:id/comprovante-pagamento?indice=N — signed URL de 5
 * minutos para UM dos recibos de pagamento.
 *
 * Gêmea de `comprovanteSignedUrl` em tudo menos em duas coisas, e as duas são o
 * motivo de ela existir: a COLUNA que lê (`comprovantes_pagamento`, não a da
 * despesa) e QUEM alcança (`exigirAcessoAoPagamento`, mais estreito que
 * `exigirLeitura`). Um parâmetro "qual lista?" na função antiga esconderia a
 * segunda diferença, que é a que protege o recibo bancário.
 */
export async function comprovantePagamentoSignedUrl(
  user: AuthUser,
  id: string,
  indice = 0,
): Promise<{ url: string; nome: string }> {
  exigirAcessoAoPagamento(user)
  const solicitacao = await buscar(id)
  const anexos = anexosDoPagamento(solicitacao)
  if (anexos.length === 0) {
    throw new SolicitacoesError(404, 'Este pagamento não tem comprovante anexado.')
  }
  // Índice fora da lista é 404, e não o primeiro anexo: devolver outro arquivo
  // abriria ao navegador um comprovante que ele não pediu, e calado.
  const anexo = anexos[indice]
  if (anexo == null) {
    throw new SolicitacoesError(404, 'Este comprovante não existe neste pagamento.')
  }

  // Assinada como ANEXO (`download`), pelo mesmo motivo da despesa: é o que
  // permite baixar os recibos de uma linha num gesto, sem três abas e sem o
  // bloqueador de pop-up descartar duas. Ver `comprovanteSignedUrl`.
  const { data, error } = await supabaseAdmin.storage
    .from(BUCKET_COMPROVANTES)
    .createSignedUrl(anexo.path, SIGNED_URL_SEGUNDOS, { download: anexo.nome })
  if (error) throw error
  return { url: data.signedUrl, nome: anexo.nome }
}

/**
 * Quem pode LER esta solicitação — o espelho em código da policy
 * `solicitacoes_financeiras_select` (0056).
 *
 * As duas listas têm de dizer a mesma coisa. Divergir aqui não abre a tabela
 * (o RLS continua valendo para o que o navegador lê direto), mas abre o
 * COMPROVANTE, que só se alcança por esta função.
 */
async function exigirLeitura(user: AuthUser, s: Solicitacao): Promise<void> {
  if (s.solicitante_id === user.id || s.beneficiario_id === user.id) return
  if (user.papel === 'rh' || user.papel === 'cfo') return
  if (user.funcao === 'financeiro' || user.funcao === 'aprovador_financeiro') return
  // O CRO lê as diárias — a etapa dele (0099) —, e só elas.
  if (user.funcao === 'aprovador_cro' && s.tipo === 'diaria') return
  // O líder, pelo TIME — a régua que `eh_do_meu_time(beneficiario_id)` aplica
  // na policy (0098): gestor direto ou líder da squad. Comparar SETOR aqui
  // abriria o comprovante para quem o banco não deixa ler a solicitação.
  if (s.beneficiario_id != null && (await lidera(user.id, s.beneficiario_id))) return
  if (!rhIrrestrito(user)) {
    throw new SolicitacoesError(403, 'Você não tem acesso a esta solicitação.')
  }
}

/** A solicitação, ou 404. */
async function buscar(id: string): Promise<Solicitacao> {
  const { data, error } = await supabaseAdmin
    .from('solicitacoes_financeiras')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new SolicitacoesError(404, 'Solicitação não encontrada.')
  /*
   * Excluída é 404, e não 403 nem "ok, siga".
   *
   * Para o portal ela deixou de existir: a policy da 0077 já a esconde de toda
   * leitura do cliente. O service usa service_role, que não passa por policy —
   * sem esta linha, uma aba esquecida aberta antes da exclusão continuaria
   * aprovando, pagando e devolvendo para a fila uma solicitação que sumiu da
   * tela de todo mundo.
   */
  const solicitacao = data as Solicitacao
  if (solicitacao.excluida_em != null) {
    throw new SolicitacoesError(404, 'Solicitação não encontrada.')
  }
  return solicitacao
}

/**
 * Ninguém decide a própria solicitação — nem quem pediu, nem quem recebe.
 *
 * É a mesma regra de `podeDecidirAusencia` ("if ehMeuProprioPedido return
 * false", e lá vale inclusive para o RH), e aqui ela é o que impede o buraco
 * óbvio do desenho: a rota de aprovar exige a função de CFO (ou a de
 * Financeiro, que tem os mesmos acessos dela), então sem esta checagem quem
 * assina poderia pedir um prêmio para si e assiná-lo em seguida.
 */
function recusarAutoDecisao(user: AuthUser, solicitacao: Solicitacao): void {
  if (solicitacao.solicitante_id === user.id) {
    if (!rhIrrestrito(user)) {
      throw new SolicitacoesError(403, 'Você não pode decidir uma solicitação que você mesmo abriu.')
    }
  }
  if (solicitacao.beneficiario_id === user.id) {
    if (!rhIrrestrito(user)) {
      throw new SolicitacoesError(403, 'Você não pode decidir uma solicitação em seu próprio nome.')
    }
  }
}

const LABEL: Record<Status, string> = {
  aguardando_financeiro: 'aguardando o Financeiro',
  aguardando_cro: 'aguardando o CRO',
  aguardando_aprovacao: 'aguardando aprovação',
  aprovada: 'aprovada',
  reprovada: 'reprovada',
  recebida: 'recebida',
  paga: 'paga',
}

/**
 * Guarda de transição, no padrão de `agendarAdiantamento`: 409 quando a
 * solicitação não está no status de partida. Sem ela, dois cliques na mesma tela
 * (ou uma aba esquecida aberta) reescrevem uma decisão já tomada.
 */
function exigirStatus(solicitacao: Solicitacao, esperado: Status, acao: string): void {
  if (solicitacao.status !== esperado) {
    throw new SolicitacoesError(409, `Só é possível ${acao} uma solicitação ${LABEL[esperado]}.`)
  }
}

/**
 * O UPDATE condicional (`.eq('status', …)`) não encontrou linha: outra pessoa
 * decidiu entre o `buscar` e o `update`.
 *
 * Sem este tratamento a corrida vira 500 com a mensagem do PostgREST em inglês,
 * quando é exatamente o mesmo 409 do `exigirStatus` — só que perdido por
 * milissegundos em vez de por um clique repetido.
 */
function ehCorrida(error: { code?: string } | null): boolean {
  return error?.code === 'PGRST116'
}

/**
 * Decide (aprova ou reprova) — o caminho comum das duas rotas do CFO.
 *
 * O PRAZO DE 48H NÃO BLOQUEIA. Passar do prazo é assunto de alerta, não de
 * permissão: recusar a assinatura de um pedido atrasado deixaria a solicitação
 * presa para sempre, e quem pagaria por isso é a pessoa que espera o prêmio.
 */
async function decidir(
  user: AuthUser,
  id: string,
  novoStatus: 'aprovada' | 'reprovada',
  justificativa: string | null,
  /*
   * DE QUALQUER ESTADO — só o PATCH da tabela de diárias passa `true`, e só
   * para quem `mandaNoStatusDaDiaria` aceita. Dispensa `exigirStatus` e a
   * trava da etapa do CRO; o conflito de interesse acima continua valendo, e
   * é por isso que ele é checado ANTES deste parâmetro ser lido.
   */
  deQualquerEstado = false,
): Promise<Solicitacao> {
  const atual = await buscar(id)
  recusarAutoDecisao(user, atual)
  // A diária de evento ainda na etapa do CRO não chega à mesa por atalho: a
  // mensagem genérica do `exigirStatus` não diria o que falta.
  if (atual.status === 'aguardando_cro' && !deQualquerEstado) {
    throw new SolicitacoesError(409, 'Esta diária de evento ainda aguarda a aprovação do CRO.')
  }
  // DUAS ASSINATURAS SÃO DUAS PESSOAS. Quem aprovou como CRO não decide a etapa
  // do CFO da mesma diária — o C-Level que também é o CRO passaria sozinho pelas
  // duas, e a etapa a mais não protegeria nada.
  if (atual.aprovada_cro_por != null && atual.aprovada_cro_por === user.id) {
    if (!rhIrrestrito(user)) {
      throw new SolicitacoesError(
        403,
        'Quem aprovou como CRO não decide a etapa do CFO da mesma diária.',
      )
    }
  }
  if (!deQualquerEstado) {
    exigirStatus(atual, 'aguardando_aprovacao', novoStatus === 'aprovada' ? 'aprovar' : 'reprovar')
  }

  const agora = new Date()

  /*
   * A COMPETÊNCIA DA FOLHA é carimbada aqui, e não na solicitação.
   *
   * Um reembolso pedido em 30/09 e aprovado em 02/10 é despesa de outubro: o
   * que define a competência é quando a empresa assumiu o gasto, não quando
   * alguém digitou o pedido. Derivar da data do pedido faria toda aprovação
   * feita depois da virada do mês cair numa folha que já pode estar fechada.
   *
   * Só para os tipos que entram na folha, e só ao APROVAR — reprovar não
   * lança nada.
   *
   * A PREMIAÇÃO TAMBÉM A RECEBE (04/11/2026), e não por entrar na folha — ela
   * é paga por fora, e os leitores da folha filtram por tipo antes de ler a
   * competência. Aqui ela é o CARIMBO DO CFO que o fluxo em etapas exige (ver
   * `alterarStatusEmEtapas`): é o que distingue a reprovada pelo Financeiro,
   * que volta a paga, da reprovada pelo CFO, que não.
   */
  const competenciaFolha =
    novoStatus === 'aprovada' &&
    (TIPOS_DE_FOLHA.includes(atual.tipo) || atual.tipo === 'premiacao')
      ? competenciaDeHoje()
      : null

  const { data, error } = await supabaseAdmin
    .from('solicitacoes_financeiras')
    .update({
      status: novoStatus,
      decidido_por: user.id,
      decidido_em: agora.toISOString(),
      justificativa_decisao: justificativa,
      competencia_folha: competenciaFolha,
    })
    .eq('id', id)
    /*
     * A corrida tranca no status QUE FOI LIDO, e não na fila: fecha a disputa
     * entre dois aprovadores clicando ao mesmo tempo (que o `buscar` acima não
     * alcança) e continua valendo quando a origem não é a fila — corrigir uma
     * diária já decidida cairia em 409 sem corrida nenhuma se o filtro fosse
     * fixo em 'aguardando_aprovacao'.
     */
    .eq('status', atual.status)
    .select('*')
    .single()
  if (ehCorrida(error)) {
    throw new SolicitacoesError(409, 'Esta solicitação acabou de ser decidida por outra pessoa.')
  }
  if (error) throw error

  const solicitacao = data as Solicitacao
  await registrarEvento({
    solicitacao_id: solicitacao.id,
    autor_id: user.id,
    acao: novoStatus,
    status_anterior: atual.status,
    status_novo: solicitacao.status,
    observacao: justificativa,
  })
  return solicitacao
}

/** POST /api/solicitacoes/:id/aprovar (funções CFO e Financeiro) */
export async function aprovarSolicitacao(
  user: AuthUser,
  id: string,
  body: SolicitacoesBody,
  /** Ver `decidir`: só o PATCH da tabela de diárias passa `true`. */
  deQualquerEstado = false,
): Promise<Solicitacao> {
  // Justificativa é opcional ao aprovar e obrigatória ao reprovar — a mesma
  // assimetria de `agendarAdiantamento` × `recusarAdiantamento`. Quem é negado
  // tem direito a saber por quê; quem é aprovado já tem a resposta.
  return decidir(user, id, 'aprovada', textoOuNull(body.justificativa), deQualquerEstado)
}

/** POST /api/solicitacoes/:id/reprovar (funções CFO e Financeiro) */
export async function reprovarSolicitacao(
  user: AuthUser,
  id: string,
  body: SolicitacoesBody,
): Promise<Solicitacao> {
  const justificativa = textoOuNull(body.justificativa)
  if (justificativa == null) {
    throw new SolicitacoesError(400, 'Explique o motivo da reprovação.')
  }
  return decidir(user, id, 'reprovada', justificativa)
}

/**
 * Há um CRO que possa decidir esta diária? (0099)
 *
 * Alguém com a função `aprovador_cro`, fora do desligamento, sem a senha
 * provisória (com ela a função não vale, ver `current_funcao()`) e que NÃO seja
 * quem pede nem quem recebe — ninguém decide o próprio pedido. Sem nenhum, a
 * etapa do CRO não teria quem a movesse: a diária é dispensada dela.
 */
async function haCroQueDecide(solicitanteId: string, beneficiarioId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin
    .from('profiles')
    .select('id, senha_provisoria')
    .eq('funcao_especifica', 'aprovador_cro')
  if (error) throw error
  const candidatos = ((data ?? []) as { id: string; senha_provisoria: boolean | null }[])
    .filter((p) => p.senha_provisoria !== true)
    .map((p) => p.id)
    .filter((id) => id !== solicitanteId && id !== beneficiarioId)
  if (candidatos.length === 0) return false
  const { data: saidas, error: erroSaidas } = await supabaseAdmin
    .from('desligamentos')
    .select('user_id')
    .in('user_id', candidatos)
  if (erroSaidas) throw erroSaidas
  const saiu = new Set(((saidas ?? []) as { user_id: string }[]).map((d) => d.user_id))
  return candidatos.some((id) => !saiu.has(id))
}

/** A etapa do CRO é só da diária de evento (0099). */
function exigirDiariaDeEvento(solicitacao: Solicitacao): void {
  if (solicitacao.tipo !== 'diaria' || !solicitacao.evento) {
    throw new SolicitacoesError(400, 'A aprovação do CRO é só da diária de evento.')
  }
}

/**
 * POST /api/solicitacoes/:id/aprovar-cro (função CRO) — a diária de evento
 * passa da etapa do CRO para a mesa do CFO.
 *
 * APROVAR AQUI NÃO É PAGAR: quem autoriza a despesa continua sendo o CFO. O
 * CRO confirma que a diária do evento procede, e a linha vai para
 * 'aguardando_aprovacao' — não para 'aprovada'. Era também o caminho da compra,
 * até a 0122 fazer a triagem dela decidir de uma vez; aqui as duas etapas
 * continuam, porque quem confirma o evento não é quem paga por ele.
 *
 * O PRAZO REINICIA: as 48h são o relógio da mesa. Mantido o prazo da criação,
 * uma diária que esperou o CRO chegaria ao CFO já vencida.
 *
 * Ninguém aprova a própria diária (`recusarAutoDecisao`), nem aqui.
 */
export async function aprovarComoCro(user: AuthUser, id: string): Promise<Solicitacao> {
  const atual = await buscar(id)
  exigirDiariaDeEvento(atual)
  recusarAutoDecisao(user, atual)
  exigirStatus(atual, 'aguardando_cro', 'aprovar como CRO')

  const agora = new Date()
  const { data, error } = await supabaseAdmin
    .from('solicitacoes_financeiras')
    .update({
      status: 'aguardando_aprovacao',
      aprovada_cro_por: user.id,
      aprovada_cro_em: agora.toISOString(),
      prazo_em: new Date(agora.getTime() + 48 * 3600000).toISOString(),
    })
    .eq('id', id)
    // Só sai da etapa quem ainda está nela: fecha a corrida de dois cliques.
    .eq('status', 'aguardando_cro')
    .select('*')
    .single()
  if (ehCorrida(error)) {
    throw new SolicitacoesError(409, 'Esta diária acabou de ser decidida por outra pessoa.')
  }
  if (error) throw error

  const solicitacao = data as Solicitacao
  await registrarEvento({
    solicitacao_id: solicitacao.id,
    autor_id: user.id,
    acao: 'aprovada_cro',
    status_anterior: atual.status,
    status_novo: solicitacao.status,
  })
  return solicitacao
}

/**
 * POST /api/solicitacoes/:id/reprovar-cro (função CRO) — a diária de evento
 * para na etapa do CRO.
 *
 * Justificativa OBRIGATÓRIA, como na mesa do CFO: quem pediu tem direito a
 * saber por quê, e lê o motivo no mesmo `justificativa_decisao` de sempre. O
 * `aprovada_cro_em` fica NULL — é o que diz que ela nunca chegou à mesa.
 */
export async function reprovarComoCro(
  user: AuthUser,
  id: string,
  body: SolicitacoesBody,
): Promise<Solicitacao> {
  const justificativa = textoOuNull(body.justificativa)
  if (justificativa == null) {
    throw new SolicitacoesError(400, 'Explique o motivo da reprovação.')
  }
  const atual = await buscar(id)
  exigirDiariaDeEvento(atual)
  recusarAutoDecisao(user, atual)
  exigirStatus(atual, 'aguardando_cro', 'reprovar como CRO')

  const { data, error } = await supabaseAdmin
    .from('solicitacoes_financeiras')
    .update({
      status: 'reprovada',
      decidido_por: user.id,
      decidido_em: new Date().toISOString(),
      justificativa_decisao: justificativa,
    })
    .eq('id', id)
    .eq('status', 'aguardando_cro')
    .select('*')
    .single()
  if (ehCorrida(error)) {
    throw new SolicitacoesError(409, 'Esta diária acabou de ser decidida por outra pessoa.')
  }
  if (error) throw error

  const solicitacao = data as Solicitacao
  await registrarEvento({
    solicitacao_id: solicitacao.id,
    autor_id: user.id,
    acao: 'reprovada',
    status_anterior: atual.status,
    status_novo: solicitacao.status,
    observacao: justificativa,
  })
  return solicitacao
}

/** A triagem é só da compra: nos outros tipos não há etapa antes da mesa. */
function exigirCompra(solicitacao: Solicitacao): void {
  if (solicitacao.tipo !== 'compra') {
    throw new SolicitacoesError(400, 'A triagem do Financeiro é só da solicitação de compra.')
  }
}

/**
 * POST /api/solicitacoes/compras/:id/aceitar — "COMPRAMOS" (0122): a decisão
 * FINAL da compra, pelo Financeiro ou pelo CFO.
 *
 * MUDOU DE SIGNIFICADO, e é a mudança desta leva. Até a 0122 esta rota dizia
 * "este pedido faz sentido" e mandava a linha para a mesa de Aprovações
 * ('aguardando_aprovacao'), onde o CFO autorizava a despesa — eram duas etapas,
 * e "aceitar não é aprovar" era a regra. Hoje é uma: quem clica em "Compramos"
 * ENCERRA o pedido, e a linha aparece no "Histórico de decisões" da aba
 * Aprovações. O motivo é quem passou a decidir: a triagem deixou de ser só da
 * função `financeiro` e passou a incluir o CFO, e a segunda etapa mandava o
 * pedido da mesa do CFO para a mesa do CFO.
 *
 * O NOME DA ROTA FICOU, de propósito: a tela (Netlify) e a função (Actions)
 * sobem por caminhos independentes, e renomear o path abriria uma janela em que
 * uma das duas chama o que a outra não serve. É o mesmo argumento que manteve o
 * nome `Premiacao` no tipo que descreve sete tipos de solicitação.
 *
 * O QUE SE GRAVA, e por que os dois pares:
 *   · `status`/`decidido_por`/`decidido_em` — é uma decisão final, e é assim que
 *     toda decisão do portal se registra. É o que o Histórico de decisões mostra
 *     nas colunas "Decidida em" e "Por";
 *   · `aceita_por`/`aceita_em` — o par que diz "passou pela triagem". É por ele
 *     que `chegouAMesa` separa a compra DECIDIDA da RECUSADA na triagem, que
 *     continua fora daquela relação.
 *
 * O PRAZO NÃO REINICIA MAIS: as 48h eram o relógio da mesa, e não há mais mesa
 * depois daqui. Reiniciá-lo carimbaria um vencimento em algo já decidido.
 *
 * Ninguém decide o próprio pedido (`recusarAutoDecisao`): quem confere também é
 * funcionário e pede compra, e comprar a própria seria autorizar a si mesmo.
 */
/**
 * A PRIMEIRA ETAPA DA COMPRA É DO CFO (04/11/2026) — a função
 * `aprovador_financeiro`, e só ela. A rota (`daTriagem`) continua aberta ao
 * Financeiro e ao C-Level porque a guarda de rota aberta ao CFO tem de abrir
 * ao Financeiro também (0101, `financeiro-com-acesso-do-cfo.test.ts`); quem
 * separa as etapas é o service, como em `alterarStatusEmEtapas`. Sem isto o
 * Financeiro aprovaria a triagem e em seguida pagaria — sozinho.
 */
function exigirCfoNaTriagem(user: AuthUser): void {
  if (user.funcao !== 'aprovador_financeiro' && !rhIrrestrito(user)) {
    throw new SolicitacoesError(403, 'A primeira etapa da compra é do CFO.')
  }
}

export async function aceitarCompra(user: AuthUser, id: string): Promise<Solicitacao> {
  const atual = await buscar(id)
  exigirCompra(atual)
  exigirCfoNaTriagem(user)
  recusarAutoDecisao(user, atual)
  exigirStatus(atual, 'aguardando_financeiro', 'aceitar')

  const agora = new Date().toISOString()
  const { data, error } = await supabaseAdmin
    .from('solicitacoes_financeiras')
    .update({
      status: 'aprovada',
      aceita_por: user.id,
      aceita_em: agora,
      decidido_por: user.id,
      decidido_em: agora,
    })
    .eq('id', id)
    // Só sai da triagem quem ainda está nela: fecha a corrida entre duas
    // pessoas clicando ao mesmo tempo.
    .eq('status', 'aguardando_financeiro')
    .select('*')
    .single()
  if (ehCorrida(error)) {
    throw new SolicitacoesError(409, 'Esta solicitação acabou de ser atualizada por outra pessoa.')
  }
  if (error) throw error

  const solicitacao = data as Solicitacao
  /*
   * O EVENTO É 'aprovada', e não 'aceita'.
   *
   * A trilha conta o que aconteceu, e o que aconteceu foi uma aprovação — é o
   * que um auditor procura quando procura por `acao = 'aprovada'`. 'aceita'
   * segue válida no check da tabela porque descreve os eventos JÁ GRAVADOS
   * entre a 0092 e a 0122, que não se reescrevem (§15).
   */
  await registrarEvento({
    solicitacao_id: solicitacao.id,
    autor_id: user.id,
    acao: 'aprovada',
    status_anterior: atual.status,
    status_novo: solicitacao.status,
    valor_novo: solicitacao.valor,
  })
  return solicitacao
}

/**
 * POST /api/solicitacoes/compras/:id/reprovar — "RECUSAMOS": a compra para na
 * triagem, decidida pelo Financeiro ou pelo CFO.
 *
 * Justificativa OBRIGATÓRIA, como em toda reprovação: quem pediu tem direito a
 * saber por quê, e lê o motivo no mesmo `justificativa_decisao` de sempre, na
 * própria aba de compras. O `aceita_em` fica NULL — é o que mantém a recusa
 * fora do "Histórico de decisões", onde ela apareceria como se alguém na mesa a
 * tivesse visto.
 */
export async function reprovarCompra(
  user: AuthUser,
  id: string,
  body: SolicitacoesBody,
): Promise<Solicitacao> {
  const justificativa = textoOuNull(body.justificativa)
  if (justificativa == null) {
    throw new SolicitacoesError(400, 'Explique o motivo da reprovação.')
  }
  const atual = await buscar(id)
  exigirCompra(atual)
  exigirCfoNaTriagem(user)
  recusarAutoDecisao(user, atual)
  exigirStatus(atual, 'aguardando_financeiro', 'reprovar')

  const { data, error } = await supabaseAdmin
    .from('solicitacoes_financeiras')
    .update({
      status: 'reprovada',
      decidido_por: user.id,
      decidido_em: new Date().toISOString(),
      justificativa_decisao: justificativa,
    })
    .eq('id', id)
    .eq('status', 'aguardando_financeiro')
    .select('*')
    .single()
  if (ehCorrida(error)) {
    throw new SolicitacoesError(409, 'Esta solicitação acabou de ser atualizada por outra pessoa.')
  }
  if (error) throw error

  const solicitacao = data as Solicitacao
  await registrarEvento({
    solicitacao_id: solicitacao.id,
    autor_id: user.id,
    acao: 'reprovada',
    status_anterior: atual.status,
    status_novo: solicitacao.status,
    observacao: justificativa,
  })
  return solicitacao
}

/**
 * OS STATUS QUE CADA TIPO ACEITA.
 *
 * A NOTA FISCAL NÃO PASSA PELO CFO (05/11/2026). Entre 30/10 e 05/11 ela andou
 * nas duas etapas do adiantamento, como o reembolso — o CFO aprovava para
 * 'aprovada' e o Financeiro pagava. Pedido do dono do sistema tirou a etapa:
 * "deixe somente a opção pago e recusado, sendo possível reverter a ação". A
 * nota é a cobrança do prestador pelo que a folha já fechou, e o que a empresa
 * registra nela é se o pagamento saiu ou se foi recusada — nos dois sentidos,
 * quantas vezes for preciso (ver `alterarStatusDaNota`).
 *
 * 'aprovada' SAIU DA LISTA DE ALVOS, e de propósito: gravá-la devolveria a nota
 * à mesa que não existe mais. As linhas que JÁ ESTÃO em 'aprovada' (assinadas
 * pelo CFO antes da mudança) continuam válidas como ORIGEM — a tela as lê como
 * "Aguardando pagamento" (`etapasDaNota`) e o Financeiro as paga ou reprova
 * como qualquer outra.
 *
 * Par de `frontend/src/shared/lib/etapasDaNota.ts`.
 */
const STATUS_DA_NOTA: readonly Status[] = ['aguardando_aprovacao', 'reprovada', 'paga']
const STATUS_DAS_DEMAIS: readonly Status[] = [
  'aguardando_aprovacao',
  'aprovada',
  'reprovada',
  'recebida',
]

/**
 * O DISTRATO É O ÚNICO QUE PRECISA DOS DOIS LADOS.
 *
 * Ele passa pela mesa do CFO (aprovada/reprovada) E o dinheiro sai depois, num
 * vencimento combinado — então precisa de 'paga', que `STATUS_DAS_DEMAIS` não
 * tem, e da aprovação, que `STATUS_DA_NOTA` não tem. Reaproveitar uma das duas
 * deixaria metade do fluxo sem estado.
 *
 * 'recebida' fica FORA de propósito. Aquele estado quer dizer "o prêmio chegou
 * às mãos da pessoa" e é marcado por quem confere a ENTREGA; aqui não há
 * entrega para conferir, há dinheiro que sai — e para isso o nome é 'paga'. É a
 * mesma distinção que a 0077 fez questão de não borrar na nota fiscal.
 */
const STATUS_DO_DISTRATO: readonly Status[] = [
  'aguardando_aprovacao',
  'aprovada',
  'reprovada',
  'paga',
]

/**
 * A COMISSÃO TEM TRÊS ESTADOS, e nenhum a mais.
 *
 * 'recebida' fica de fora — aquele estado quer dizer "o prêmio chegou às mãos
 * da pessoa", e comissão não se entrega: ela entra na folha e é paga com o
 * salário. 'paga' também fica fora, pelo outro lado: quem registra o pagamento
 * da comissão é o FECHAMENTO DA FOLHA, não um clique nesta tabela.
 *
 * Sobram os três que o pedido nomeia: em aberto, reprovar, aprovar.
 */
const STATUS_DA_COMISSAO: readonly Status[] = [
  'aguardando_aprovacao',
  'aprovada',
  'reprovada',
]

/**
 * O REEMBOLSO ANDA EM DUAS ETAPAS, como o adiantamento (30/10/2026) — pedido
 * do dono do sistema: a coluna de situação da aba Reembolsos passou a ter "a
 * exata mesma regra de aprovação e as etapas" da fila de adiantamentos.
 *
 *   aguardando_aprovacao ──o CFO aprova──► aprovada ──o Financeiro paga──► paga
 *          │                                  │
 *       reprova                            reprova
 *          ▼                                  ▼
 *      reprovada                          reprovada ──o Financeiro paga──► paga
 *
 * Por isso 'paga' entra e 'recebida' sai: "Pagar" é a mesa do Financeiro, e o
 * fim dela se chama pago; a entrega conferida era o vocabulário da diária.
 * Quem decide cada etapa está em `alterarStatusEmEtapas`.
 *
 * Par de `frontend/src/modules/financeiro/etapasDoReembolso.ts`, que traduz a
 * linha para a máquina de `etapasDoAdiantamento` e é a cópia testável.
 */
const STATUS_DO_REEMBOLSO: readonly Status[] = [
  'aguardando_aprovacao',
  'aprovada',
  'reprovada',
  'paga',
]

/**
 * A PREMIAÇÃO ANDA NAS MESMAS DUAS ETAPAS (04/11/2026) — pedido do dono do
 * sistema para a aba Premiações: o CFO aprova ("Aguardando pagamento"), o
 * Financeiro paga ("Pago"); reprovar cabe aos dois, e só a reprovada pelo
 * Financeiro volta a paga. 'recebida' sai pela mesma razão do reembolso: o fim
 * da mesa do Financeiro se chama pago. A rota `/recebida` continua existindo
 * para o legado, e a tela lê 'recebida' como pago (`statusNoFluxo`).
 *
 * Par de `frontend/src/modules/destaques/etapasDaPremiacao.ts`.
 */
const STATUS_DA_PREMIACAO: readonly Status[] = [
  'aguardando_aprovacao',
  'aprovada',
  'reprovada',
  'paga',
]

/**
 * A COMPRA ANDA NAS MESMAS DUAS ETAPAS (04/11/2026) — pedido do dono do
 * sistema para a tabela de solicitações de compra: o CFO aprova a triagem
 * ("Aguardando pagamento"), o Financeiro paga ("Pago"); reprovar cabe aos
 * dois, e só a reprovada pelo Financeiro volta a paga. A triagem continua se
 * chamando `aguardando_financeiro` no banco (0122): é o nome de nascença, e a
 * tela o lê como "Aguardando CFO". Não há 'aguardando_aprovacao' aqui — a
 * compra não volta para a fila.
 *
 * Par de `frontend/src/modules/financeiro/etapasDaCompra.ts`.
 */
const STATUS_DA_COMPRA: readonly Status[] = [
  'aguardando_financeiro',
  'aprovada',
  'reprovada',
  'paga',
]

function statusDoTipo(tipo: Tipo): readonly Status[] {
  if (tipo === 'nota_fiscal') return STATUS_DA_NOTA
  if (tipo === 'compra') return STATUS_DA_COMPRA
  if (tipo === 'premiacao') return STATUS_DA_PREMIACAO
  if (tipo === 'distrato') return STATUS_DO_DISTRATO
  if (tipo === 'comissao') return STATUS_DA_COMISSAO
  if (tipo === 'reembolso') return STATUS_DO_REEMBOLSO
  return STATUS_DAS_DEMAIS
}

/**
 * Quem DECIDE pagamento: a função CFO, a função Financeiro (que tem os mesmos
 * acessos do CFO, 0101) e o papel C-Level.
 */
function decidePagamento(user: AuthUser): boolean {
  return (
    user.funcao === 'aprovador_financeiro' || user.funcao === 'financeiro' || user.papel === 'cfo'
  )
}

/**
 * Quem OPERA pagamento: os três acima — o Financeiro escrito de novo aqui.
 *
 * É a lista de quem devolve para a fila, registra o pagamento da nota e exclui
 * uma linha — as três operações que corrigem lançamento em vez de autorizar
 * despesa. Hoje é o mesmo conjunto de `decidePagamento`; o Financeiro fica
 * explícito para que tirar dele a assinatura não lhe tire também a operação.
 */
function operaPagamento(user: AuthUser): boolean {
  return decidePagamento(user) || user.funcao === 'financeiro'
}

/**
 * QUEM MANDA NO STATUS DA DIÁRIA — muda de qualquer estado para qualquer outro.
 *
 * O C-Level (papel `cfo`), o RH, o CFO (`aprovador_financeiro`), o CRO
 * (`aprovador_cro`) e o Financeiro, que tem os mesmos acessos do CFO (0101).
 *
 * É um AFROUXAMENTO CONSCIENTE de `exigirStatus`, e vale SÓ na diária. A ordem
 * dos estados existe para que ninguém reescreva uma decisão por engano — dois
 * cliques, uma aba esquecida aberta. Mas a tabela de diárias é onde um evento
 * grande lança dezenas de linhas de uma vez, e consertar uma delas exigia
 * devolver para a fila e decidir de novo: dois passos e dois eventos de
 * histórico para corrigir um clique.
 *
 * O QUE NÃO AFROUXOU — porque não é ordem de estado, é CONFLITO DE INTERESSE:
 * `recusarAutoDecisao` (ninguém decide o que pediu ou recebe) e a trava das
 * duas assinaturas da 0099 continuam valendo para todos. A trilha também:
 * `registrarEvento` grava a mudança com o status anterior, como sempre.
 *
 * Nota fiscal, reembolso, premiação, distrato e compra ficam como estavam.
 */
/**
 * QUEM OPERA A TABELA DE NOTAS FISCAIS — os de `operaPagamento` MAIS o RH.
 *
 * CFO (`aprovador_financeiro`), C-Level (papel `cfo`) e Financeiro são os donos
 * originais desta régua. O RH e o CRO entraram por pedido explícito, e com eles
 * a tabela da nota passou a ser de todo acesso financeiro do portal — fica fora
 * só quem não tem nenhum: líder e colaborador.
 *
 * A nota é onde isso custa menos: é a única solicitação SEM APROVAÇÃO, então não
 * há assinatura para diluir. O conserto de uma nota errada é mudar o status ou
 * tirá-la da lista, e quem atende o prestador que reclama não era quem podia
 * consertar.
 *
 * ESTE CONJUNTO HOJE É O MESMO DE `mandaNoStatusDaDiaria`, e as duas funções
 * ficam separadas de propósito — o mesmo argumento de `operaPagamento` contra
 * `decidePagamento`. Uma responde "quem corrige a ordem dos estados da diária",
 * a outra "quem opera a tabela da nota"; tirar um acesso de uma não deve tirá-lo
 * da outra por acidente de terem coincidido.
 *
 * NO STATUS O RECORTE É POR TIPO: só o ramo da nota fiscal em `alterarStatus`
 * chama esta função, e nos outros cinco tipos o RH e o CRO continuam levando
 * 403 ao tentar mexer no status.
 *
 * NA EXCLUSÃO NÃO HÁ RECORTE — foi decisão explícita, e `excluirSolicitacao`
 * tem o porquê: a exclusão é lógica e a trilha é imutável, então ela tira da
 * tela sem apagar histórico.
 *
 * Par de `operaNotaFiscal` em `frontend/src/modules/financeiro/statusDaSolicitacao.ts`,
 * inclusive nas frases dos 403.
 */
function operaNotaFiscal(user: AuthUser): boolean {
  return operaPagamento(user) || user.papel === 'rh' || user.funcao === 'aprovador_cro'
}

function mandaNoStatusDaDiaria(user: AuthUser): boolean {
  return (
    operaPagamento(user) || user.papel === 'rh' || user.funcao === 'aprovador_cro'
  )
}

/**
 * PATCH /api/solicitacoes/:id/status — a mesma decisão, por um caminho só.
 *
 * A tela muda o status pela célula da tabela, e um menu não tem como virar
 * quatro rotas diferentes sem espalhar pelo frontend a regra de qual verbo
 * pertence a qual status. Aqui ele manda o status ALVO, e este despachante
 * escolhe a função — que é a MESMA das rotas POST, com o mesmo `exigirStatus`,
 * o mesmo `recusarAutoDecisao`, a mesma competência de folha e o mesmo evento
 * no histórico. Não há um segundo caminho de escrita: há uma segunda porta para
 * o caminho que já existia.
 *
 * A GUARDA POR CARGO É AQUI, e não só na rota. As transições não têm o mesmo
 * dono — assinar é do CFO, do Financeiro (0101) e do C-Level; conferir a
 * entrega é só do Financeiro — e a rota precisa deixar os três entrarem. Sem
 * esta checagem, o CFO e o C-Level marcariam a entrega que não é deles.
 */
export async function alterarStatus(
  user: AuthUser,
  id: string,
  body: SolicitacoesBody,
): Promise<Solicitacao> {
  const pedido = textoOuNull(body.status)
  const atual = await buscar(id)
  const aceitos = statusDoTipo(atual.tipo)
  if (pedido == null || !(aceitos as readonly string[]).includes(pedido)) {
    throw new SolicitacoesError(
      400,
      `Status inválido para este tipo de solicitação. Use ${aceitos.join(', ')}.`,
    )
  }
  const alvo = pedido as Status
  if (alvo === atual.status) {
    throw new SolicitacoesError(409, 'Já está neste status.')
  }

  /*
   * O RH MANDA EM QUALQUER STATUS, A QUALQUER MOMENTO (06/11/2026) — ver
   * `definirStatusComoRh`. VEM ANTES DE TODA RÉGUA DE TRANSIÇÃO deste
   * despachante, e depois das duas validações que valem para todo mundo: o
   * alvo é um status do tipo (400) e não é o atual (409).
   */
  if (rhIrrestrito(user)) return definirStatusComoRh(user, atual, alvo, body)

  /*
   * A COMPRA, NAS DUAS ETAPAS (04/11/2026) — ver `STATUS_DA_COMPRA`. O que
   * continua fechado é o ESTORNO: "voltar para a triagem" poria na mesa do CFO
   * uma compra que ninguém aceitou — ou que foi recusada. As anteriores à 0122
   * que ficaram na mesa de Aprovações seguem decididas lá (`/aprovar`,
   * `/reprovar`).
   */
  if (atual.tipo === 'compra') {
    if (alvo === 'aguardando_financeiro') {
      throw new SolicitacoesError(409, 'A solicitação de compra não volta para a triagem.')
    }
    return alterarStatusEmEtapas(user, atual, alvo, body)
  }

  /*
   * A NOTA FISCAL: PAGO OU REPROVADO, SEM ETAPA (05/11/2026) — ver
   * `STATUS_DA_NOTA`. Só "voltar para a fila" segue pelo caminho comum logo
   * abaixo: é o estorno, e a regra dele não mudou.
   */
  if (atual.tipo === 'nota_fiscal' && alvo !== 'aguardando_aprovacao') {
    return alterarStatusDaNota(user, atual, alvo, body)
  }

  /*
   * O REEMBOLSO, NAS DUAS ETAPAS DO ADIANTAMENTO (30/10/2026) — ver
   * `STATUS_DO_REEMBOLSO`. Só "voltar para a fila" segue pelo caminho comum
   * logo abaixo: é o estorno, e a regra dele não mudou. A premiação entrou em
   * 04/11/2026 (`STATUS_DA_PREMIACAO`); a nota andou aqui entre 30/10 e 05/11,
   * e hoje tem a régua própria acima.
   */
  if (
    (atual.tipo === 'reembolso' || atual.tipo === 'premiacao') &&
    alvo !== 'aguardando_aprovacao'
  ) {
    return alterarStatusEmEtapas(user, atual, alvo, body)
  }

  /*
   * A VOLTA DA NOTA PARA A FILA é de quem opera a nota, sem separar quem
   * assina de quem confere.
   *
   * Aquela separação existe porque autorizar uma despesa e dar por entregue são
   * atos diferentes. Aqui não há autorização: a nota já é uma cobrança do
   * prestador. `recusarAutoDecisao` também fica de fora — a nota é do prestador
   * POR DEFINIÇÃO (`enviarNotaFiscal` grava `beneficiario_id` a partir do
   * token), e aplicá-la aqui travaria o caso normal em vez de um conflito.
   */
  if (atual.tipo === 'nota_fiscal') {
    if (!operaNotaFiscal(user)) {
      if (!rhIrrestrito(user)) {
        throw new SolicitacoesError(
          403,
          'O pagamento da nota é registrado pelo RH, pelo Financeiro, pelo CFO, pelo C-Level ou pelo CRO.',
        )
      }
    }
    // Só a volta para a fila chega aqui: pagar e reprovar são de `alterarStatusDaNota`.
    return devolverParaFila(user, atual)
  }

  /*
   * A DIÁRIA, PARA QUEM MANDA NO STATUS DELA (ver `mandaNoStatusDaDiaria`).
   *
   * VEM ANTES DE TODOS OS RAMOS POR TRANSIÇÃO, e a ordem é o que faz este ramo
   * funcionar: os de baixo começam por uma guarda de cargo (`operaPagamento`,
   * `funcao === 'financeiro'`) que o RH e o CRO não passam, então colocado
   * depois deles este bloco seria inalcançável — 403 antes de ser lido.
   *
   * O que ele dispensa é a régua de QUAL ESTADO SAI PARA QUAL. Quem pode
   * decidir o quê continua decidido: só a diária entra aqui, e só estes cinco
   * acessos. Cada chamada abaixo é a mesma das rotas POST — nenhum UPDATE novo
   * nasce aqui, e `registrarEvento` grava a mudança com o status anterior.
   */
  if (atual.tipo === 'diaria' && mandaNoStatusDaDiaria(user)) {
    if (alvo === 'aguardando_aprovacao') {
      /*
       * DA ETAPA DO CRO PARA A MESA DO CFO — e isto não é devolver para a fila,
       * é a etapa ANDANDO. É o mesmo trabalho do `POST /aprovar-cro`, que era o
       * botão "Aprovar" da coluna de Aprovação da tabela; com a coluna fora,
       * esta é a única porta do portal para a etapa do CRO, e sem ela a 0099
       * ficaria com uma etapa sem como sair dela a não ser pulando o CFO.
       *
       * `aprovarComoCro` é quem carimba `aprovada_cro_por` — inclusive quando
       * quem move não é o CRO, e é o que se quer: a trava das duas assinaturas
       * passa a valer contra essa pessoa na etapa do CFO.
       */
      if (atual.status === 'aguardando_cro') {
        return aprovarComoCro(user, id)
      }
      return devolverParaFila(user, atual)
    }
    /*
     * A ENTREGA SAI DE QUALQUER ESTADO, a reprovada inclusive — para estes
     * acessos é conserto de lançamento, não a contradição que a régua comum
     * barra. A lista não traz 'recebida' porque o `alvo === atual.status` lá
     * acima já recusou o repetido.
     */
    if (alvo === 'recebida') {
      return marcarRecebida(user, id, [
        'aprovada',
        'aguardando_aprovacao',
        'aguardando_cro',
        'reprovada',
      ])
    }
    return alvo === 'aprovada'
      ? aprovarSolicitacao(user, id, body, true)
      : decidir(user, id, 'reprovada', textoOuNull(body.justificativa), true)
  }

  if (alvo === 'aguardando_aprovacao') {
    if (!operaPagamento(user)) {
      if (!rhIrrestrito(user)) {
        throw new SolicitacoesError(
          403,
          'Devolver para a fila é do Financeiro, do CFO ou do C-Level.',
        )
      }
    }
    // A diária de evento na etapa do CRO JÁ está na fila. "Devolver" aqui a
    // mandaria direto à mesa do CFO, pulando o CRO.
    if (atual.status === 'aguardando_cro') {
      throw new SolicitacoesError(409, 'Esta diária já está na fila, aguardando o CRO.')
    }
    return devolverParaFila(user, atual)
  }

  if (alvo === 'recebida') {
    if (user.funcao !== 'financeiro') {
      if (!rhIrrestrito(user)) {
        throw new SolicitacoesError(403, 'A entrega é marcada pelo Financeiro.')
      }
    }
    /*
     * Sai da APROVADA e também da fila.
     *
     * A segunda origem é o pedido do Financeiro: alternar entre "recebido" e
     * "aguardando aprovação" sem depender de uma assinatura no meio. É um
     * afrouxamento consciente — antes só uma diária aprovada podia ser marcada
     * como entregue — e fica escrito aqui, na lista de origens, em vez de
     * diluído num `if`. A REPROVADA continua de fora: marcar entrega do que foi
     * negado não é atalho, é contradição.
     */
    return marcarRecebida(user, id, ['aprovada', 'aguardando_aprovacao'])
  }

  /*
   * O DISTRATO PAGO — e só ele chega aqui.
   *
   * A nota fiscal já saiu no ramo de cima, e 'paga' não está em
   * `STATUS_DAS_DEMAIS`, então nenhum outro tipo alcança esta linha. Sem ela, o
   * `?:` lá embaixo leria "paga" como "não é aprovada" e gravaria REPROVADA —
   * um distrato quitado viraria um distrato negado, calado.
   *
   * QUEM PAGA NÃO É QUEM ASSINA. `operaPagamento` inclui o Financeiro, que é
   * quem vê o dinheiro sair; e exigir que a linha esteja APROVADA é o que
   * impede pagar o que o CFO ainda não assinou — a nota fiscal não precisa
   * disso porque não passa pela mesa dele.
   */
  if (alvo === 'paga') {
    if (!operaPagamento(user)) {
      if (!rhIrrestrito(user)) {
        throw new SolicitacoesError(
          403,
          'O pagamento é registrado pelo Financeiro, pelo CFO ou pelo C-Level.',
        )
      }
    }
    exigirStatus(atual, 'aprovada', 'marcar como paga')
    return marcarPaga(user, atual)
  }

  if (!decidePagamento(user)) {
    if (!rhIrrestrito(user)) {
      throw new SolicitacoesError(403, 'Só o CFO, o Financeiro e o C-Level aprovam ou reprovam.')
    }
  }
  /*
   * Reprovar AQUI não exige justificativa — por isso `decidir` direto, e não
   * `reprovarSolicitacao`.
   *
   * A única coisa que a rota POST `/reprovar` acrescenta a `decidir` é o 400
   * quando falta o motivo, e é ela que a mesa do CFO usa: lá reprovar é o
   * trabalho, a pessoa está decidindo, e quem é negado tem direito a saber por
   * quê. Na tabela a mudança é de correção — pedir um texto obrigatório no meio
   * de um menu transformaria um clique em formulário.
   *
   * Todo o RESTO continua vindo de `decidir`: `exigirStatus`,
   * `recusarAutoDecisao`, a competência da folha e o evento no histórico. E se
   * um motivo vier no corpo, ele é gravado igual.
   */
  return alvo === 'aprovada'
    ? aprovarSolicitacao(user, id, body)
    : decidir(user, id, 'reprovada', textoOuNull(body.justificativa))
}

/**
 * O RH MANDA EM QUALQUER STATUS, A QUALQUER MOMENTO (06/11/2026) — pedido do
 * dono do sistema, para toda tabela do módulo Financeiro.
 *
 * `rhIrrestrito` já atravessava as guardas de CARGO deste arquivo; o que
 * barrava o RH era a régua de ESTADO — `exigirStatus`, as mesas em etapas, "a
 * compra não volta para a triagem", "a reprovada não vira recebida". Este
 * caminho dispensa a régua inteira e grava o alvo direto, com as colunas que
 * cada estado carrega — as MESMAS que as funções da régua gravariam, para a
 * linha não ficar incoerente com o resto do módulo:
 *
 *   · FILA (`aguardando_*`): a limpeza de `devolverParaFila` — sem decisão,
 *     sem competência de folha, sem entrega, prazo renovado. A compra perde o
 *     `aceita_em`, que é o carimbo da triagem. A diária de EVENTO ainda sem o
 *     CRO volta para a fila dele, como lá: a fila daquela diária é a do CRO.
 *   · APROVADA: a decisão é do RH, e a competência da folha de hoje entra se a
 *     linha não tinha (é o carimbo do CFO que `decidir` grava); a compra ganha
 *     o `aceita_em`.
 *   · REPROVADA: a decisão é do RH; a justificativa do corpo, se vier, senão a
 *     que já havia. A competência FICA, como em `reprovarReembolsoAprovado`.
 *   · PAGA e RECEBIDA: a entrega é do RH — e a decisão também, se não havia:
 *     uma linha paga sem ninguém que a tenha decidido não existe no resto do
 *     módulo. A competência de folha entra se faltava, para a folha enxergar.
 *
 * O que NÃO muda: o UPDATE tranca no status lido (corrida → 409), e cada
 * mudança vai para `solicitacoes_eventos` com o status anterior — a trilha é o
 * que torna esta liberdade auditável. `recusarAutoDecisao` não é consultada:
 * para o RH ela já passava (`rhIrrestrito`), e o conflito de interesse fica
 * registrado pelo autor do evento.
 *
 * Par de `impedimentoDoStatus` (RH → null) e de `acoesDoRh` na tela.
 */
async function definirStatusComoRh(
  user: AuthUser,
  atual: Solicitacao,
  alvo: Status,
  body: SolicitacoesBody,
): Promise<Solicitacao> {
  const agora = new Date()
  const justificativa = textoOuNull(body.justificativa)
  const entraNaFolha = TIPOS_DE_FOLHA.includes(atual.tipo) || atual.tipo === 'premiacao'
  const naFila =
    alvo === 'aguardando_aprovacao' ||
    alvo === 'aguardando_cro' ||
    alvo === 'aguardando_financeiro'
  // A fila da diária de evento ainda sem o CRO é a do CRO (ver `devolverParaFila`).
  const status: Status =
    alvo === 'aguardando_aprovacao' &&
    atual.tipo === 'diaria' &&
    atual.evento &&
    atual.aprovada_cro_em == null
      ? 'aguardando_cro'
      : alvo

  const patch: Record<string, unknown> = { status }
  if (naFila) {
    Object.assign(patch, {
      decidido_por: null,
      decidido_em: null,
      justificativa_decisao: null,
      competencia_folha: null,
      recebida_por: null,
      recebida_em: null,
      prazo_em: new Date(agora.getTime() + 48 * 3600000).toISOString(),
    })
    if (atual.tipo === 'compra') Object.assign(patch, { aceita_por: null, aceita_em: null })
  } else if (alvo === 'aprovada') {
    Object.assign(patch, {
      decidido_por: user.id,
      decidido_em: agora.toISOString(),
      justificativa_decisao: justificativa,
      competencia_folha: entraNaFolha
        ? (atual.competencia_folha ?? competenciaDeHoje())
        : atual.competencia_folha,
      recebida_por: null,
      recebida_em: null,
    })
    if (atual.tipo === 'compra') {
      Object.assign(patch, {
        aceita_por: atual.aceita_por ?? user.id,
        aceita_em: atual.aceita_em ?? agora.toISOString(),
      })
    }
  } else if (alvo === 'reprovada') {
    Object.assign(patch, {
      decidido_por: user.id,
      decidido_em: agora.toISOString(),
      justificativa_decisao: justificativa ?? atual.justificativa_decisao,
      recebida_por: null,
      recebida_em: null,
    })
  } else {
    // 'paga' e 'recebida': a entrega — e a decisão, se faltava.
    Object.assign(patch, {
      recebida_por: user.id,
      recebida_em: agora.toISOString(),
      decidido_por: atual.decidido_por ?? user.id,
      decidido_em: atual.decidido_em ?? agora.toISOString(),
    })
    if (entraNaFolha && atual.competencia_folha == null) {
      patch.competencia_folha = competenciaDeHoje()
    }
    if (atual.tipo === 'compra' && atual.aceita_em == null) {
      Object.assign(patch, { aceita_por: user.id, aceita_em: agora.toISOString() })
    }
  }

  const { data, error } = await supabaseAdmin
    .from('solicitacoes_financeiras')
    .update(patch)
    .eq('id', atual.id)
    .eq('status', atual.status)
    .select('*')
    .single()
  if (ehCorrida(error)) {
    throw new SolicitacoesError(409, 'Esta solicitação acabou de ser atualizada por outra pessoa.')
  }
  if (error) throw error

  const solicitacao = data as Solicitacao
  await registrarEvento({
    solicitacao_id: solicitacao.id,
    autor_id: user.id,
    acao: naFila ? 'reaberta' : (alvo as 'aprovada' | 'reprovada' | 'paga' | 'recebida'),
    status_anterior: atual.status,
    status_novo: solicitacao.status,
    observacao: justificativa,
  })
  return solicitacao
}

/**
 * AS DUAS ETAPAS DO REEMBOLSO (e da premiação e da compra) — a régua de
 * `etapasDoAdiantamento`, com os nomes das solicitações. Ver
 * `STATUS_DO_REEMBOLSO` para o desenho. A nota fiscal andou aqui entre 30/10 e
 * 05/11/2026 e saiu para `alterarStatusDaNota`: ela não tem mais a etapa do CFO.
 *
 * CADA ETAPA TEM UM DECISOR, e os dois são pessoas diferentes de propósito: é
 * o que faz a segunda assinatura valer alguma coisa.
 *
 *   · na mesa do CFO (`aguardando_aprovacao`) decide a função
 *     `aprovador_financeiro`, e só ela — o Financeiro NÃO aprova a etapa do
 *     CFO, senão levaria o reembolso de aguardando a pago sozinho;
 *   · em "Pagar" (`aprovada`) decide a função `financeiro`, e só ela;
 *   · no FIM (`paga` ou `reprovada`) só o Financeiro mexe: a paga volta a
 *     reprovada, e a reprovada DEPOIS do CFO volta a paga.
 *
 * A TRAVA DE DINHEIRO é a `competencia_folha`. `decidir` a grava só ao
 * aprovar, então a reprovada pelo CFO não a tem — e promovê-la a paga daria o
 * reembolso sem a assinatura que a primeira etapa existe para exigir. A
 * reprovada pelo Financeiro a PRESERVA (`reprovarReembolsoAprovado`), e é isso
 * que a deixa voltar. O caminho da outra é "voltar para a fila".
 *
 * A JUSTIFICATIVA é da decisão de etapa (reprovar na mesa do CFO ou em
 * "Pagar"), e não da correção do fim — a mesma assimetria do adiantamento.
 *
 * `rhIrrestrito` passa, como em todo o resto deste módulo: é a concessão
 * transversal do portal, e a tela do RH não oferece o menu de todo jeito.
 */
async function alterarStatusEmEtapas(
  user: AuthUser,
  atual: Solicitacao,
  alvo: Status,
  body: SolicitacoesBody,
): Promise<Solicitacao> {
  const justificativa = textoOuNull(body.justificativa)
  /* As mensagens nomeiam O QUE está andando: a mesma régua vale para o
     reembolso, a nota fiscal e a premiação (04/11/2026), e "o reembolso" numa
     recusa de premiação faria quem lê procurar o pedido errado. */
  const nome =
    atual.tipo === 'premiacao'
      ? 'a premiação'
      : atual.tipo === 'compra'
        ? 'a compra'
        : atual.tipo === 'nota_fiscal'
          ? 'a nota fiscal'
          : 'o reembolso'
  /*
   * O CARIMBO DO CFO: `competencia_folha`, que `decidir` grava ao aprovar — ou,
   * na compra, o `aceita_em` que `aceitarCompra` já gravava antes das etapas.
   * É ele que distingue a reprovada pelo Financeiro (volta a paga) da reprovada
   * pelo CFO (não volta); `reprovarReembolsoAprovado` preserva os dois.
   */
  const carimboDoCfo = atual.tipo === 'compra' ? atual.aceita_em : atual.competencia_folha
  const Nome = nome.charAt(0).toUpperCase() + nome.slice(1)
  const genero = nome.startsWith('a ') ? 'a' : 'o'
  const soA = (funcao: string, mensagem: string) => {
    if (user.funcao !== funcao && !rhIrrestrito(user)) {
      throw new SolicitacoesError(403, mensagem)
    }
  }

  // A MESA DO CFO — a triagem da compra (`aguardando_financeiro`, 0122) é ela.
  if (atual.status === 'aguardando_aprovacao' || atual.status === 'aguardando_financeiro') {
    soA('aprovador_financeiro', `A primeira etapa d${nome} é do CFO.`)
    if (alvo === 'paga') {
      throw new SolicitacoesError(
        409,
        `${Nome} ainda aguarda o CFO; só depois dele o Financeiro paga.`,
      )
    }
    if (alvo === 'reprovada' && justificativa == null) {
      throw new SolicitacoesError(400, 'Explique o motivo da reprovação.')
    }
    // A compra decide pela triagem de sempre (`aceita_em` é o carimbo); as
    // outras por `decidir`, que traz `recusarAutoDecisao`, `exigirStatus`, a
    // competência da folha (o carimbo) e o evento no histórico.
    if (atual.tipo === 'compra') {
      return alvo === 'aprovada'
        ? aceitarCompra(user, atual.id)
        : reprovarCompra(user, atual.id, body)
    }
    return decidir(user, atual.id, alvo === 'aprovada' ? 'aprovada' : 'reprovada', justificativa)
  }

  // A MESA DO FINANCEIRO: "Pagar".
  if (atual.status === 'aprovada') {
    soA('financeiro', `Pagar ${nome} é do Financeiro.`)
    recusarAutoDecisao(user, atual)
    if (alvo === 'paga') return marcarPaga(user, atual)
    if (justificativa == null) {
      throw new SolicitacoesError(400, 'Explique o motivo da reprovação.')
    }
    return reprovarReembolsoAprovado(user, atual, justificativa)
  }

  // O FIM: paga ou reprovada. Só o Financeiro mexe, e só para o outro lado.
  soA('financeiro', `Depois de decidid${genero}, só o Financeiro muda o status d${nome}.`)
  if (atual.status === 'paga' && alvo === 'reprovada') {
    return reprovarReembolsoAprovado(user, atual, justificativa)
  }
  if (atual.status === 'reprovada' && alvo === 'paga') {
    if (carimboDoCfo == null) {
      throw new SolicitacoesError(
        409,
        `${Nome} foi reprovad${genero} pelo CFO; sem a assinatura dele não há o que pagar. Devolva para a fila.`,
      )
    }
    return marcarPaga(user, atual)
  }
  throw new SolicitacoesError(
    409,
    `Depois de decidid${genero}, ${nome} só alterna entre pag${genero} e reprovad${genero} — ou volta para a fila.`,
  )
}

/**
 * A NOTA FISCAL: PAGO OU REPROVADO, E A VOLTA (05/11/2026) — pedido do dono do
 * sistema para a aba Notas fiscais: "remova a opção do status de edição do CFO
 * e deixe somente a opção pago e recusado, sendo possível reverter a ação".
 *
 *   aguardando_aprovacao ──paga──► paga ◄──────┐
 *            │                      │           │
 *         reprova               reprova       paga
 *            ▼                      ▼           │
 *        reprovada ◄────────────────┘───────────┘
 *
 * UMA MESA SÓ, a do Financeiro (função `financeiro`), e só ela: é quem paga, e
 * era quem já mexia no fim do fluxo antigo. O CFO (`aprovador_financeiro`)
 * perdeu a única ação que tinha — a etapa que saiu —, e o C-Level, o RH e o
 * CRO nunca decidiram a nota. `rhIrrestrito` passa, como em todo o módulo.
 *
 * A ORIGEM NÃO IMPORTA: `aguardando_aprovacao`, a `aprovada` legada (assinada
 * pelo CFO antes da mudança) e cada um dos dois finais saem para o outro. O
 * CARIMBO DO CFO (`competencia_folha`) NÃO MANDA NADA AQUI — no reembolso ele
 * trava a volta da reprovada pelo CFO para paga; na nota a assinatura dele
 * deixou de existir, e a trava com ela. A nota não entra na folha
 * (`computarFolha` filtra por tipo), então a coluna é só rastro.
 *
 * A JUSTIFICATIVA é da reprovação que DECIDE (a nota que aguardava): quem é
 * negado tem direito a saber por quê, e o motivo aparece na coluna de status,
 * que é o que o prestador procura. Desfazer um pago é correção e é um clique —
 * a mesma assimetria do adiantamento e do reembolso.
 *
 * `recusarAutoDecisao` FICA DE FORA, como no resto da nota: ela é do prestador
 * por definição, e a trava barraria o Financeiro de pagar a própria nota — que
 * é o caso normal de um PJ do Financeiro, não um conflito.
 *
 * Par de `frontend/src/shared/lib/etapasDaNota.ts`.
 */
async function alterarStatusDaNota(
  user: AuthUser,
  atual: Solicitacao,
  alvo: Status,
  body: SolicitacoesBody,
): Promise<Solicitacao> {
  if (user.funcao !== 'financeiro' && !rhIrrestrito(user)) {
    throw new SolicitacoesError(403, 'Pagar ou reprovar a nota fiscal é do Financeiro.')
  }
  const justificativa = textoOuNull(body.justificativa)
  if (alvo === 'paga') return pagarNota(user, atual)
  if (alvo === 'reprovada') {
    // Da espera, a reprovação decide e pede motivo; do pago, é correção.
    if (atual.status !== 'paga' && justificativa == null) {
      throw new SolicitacoesError(400, 'Explique o motivo da reprovação.')
    }
    return reprovarReembolsoAprovado(user, atual, justificativa)
  }
  throw new SolicitacoesError(
    409,
    'A nota fiscal só alterna entre paga e reprovada — ou volta para a fila.',
  )
}

/**
 * O PAGAMENTO DA NOTA, de qualquer origem.
 *
 * É o `marcarPaga` com duas colunas a mais, e as duas são o que a volta exige:
 *
 * · `decidido_por`/`decidido_em` — na nota não há decisão antes do pagamento,
 *   então é aqui que fica registrado QUEM resolveu a linha. Sem isto a nota
 *   paga direto da espera não teria autor em coluna nenhuma além da trilha.
 * · `justificativa_decisao: null` — a reprovada que volta a paga carregava o
 *   motivo da recusa, e a célula de status o mostra em qualquer estado. Um
 *   "Pago" com "CNPJ divergente" embaixo diria duas coisas ao mesmo tempo.
 *
 * `competencia_folha` fica como está: não entra na folha para a nota, e
 * apagá-la ou carimbá-la aqui mudaria um rastro que nada lê.
 */
async function pagarNota(user: AuthUser, atual: Solicitacao): Promise<Solicitacao> {
  const agora = new Date().toISOString()
  const { data, error } = await supabaseAdmin
    .from('solicitacoes_financeiras')
    .update({
      status: 'paga',
      decidido_por: user.id,
      decidido_em: agora,
      justificativa_decisao: null,
      recebida_por: user.id,
      recebida_em: agora,
    })
    .eq('id', atual.id)
    .eq('status', atual.status)
    .select('*')
    .single()
  if (ehCorrida(error)) {
    throw new SolicitacoesError(409, 'Esta solicitação acabou de ser atualizada por outra pessoa.')
  }
  if (error) throw error

  const solicitacao = data as Solicitacao
  await registrarEvento({
    solicitacao_id: solicitacao.id,
    autor_id: user.id,
    acao: 'paga',
    status_anterior: atual.status,
    status_novo: solicitacao.status,
  })
  return solicitacao
}

/**
 * A REPROVAÇÃO DEPOIS DO CFO — na mesa do Financeiro ou desfazendo um pago.
 * A NOTA FISCAL também sai por aqui (05/11/2026), de qualquer origem: é a
 * mesma escrita, e preservar a `competencia_folha` não muda nada para ela.
 *
 * Não é `decidir`, e a diferença é UMA coluna: `decidir` zera a
 * `competencia_folha` ao reprovar, e aqui ela FICA. Ela é o carimbo de que o
 * CFO assinou (ver `alterarStatusEmEtapas`), e apagá-la deixaria esta
 * reprovada igual à reprovada pelo CFO — sem caminho de volta para paga.
 *
 * Ela não vaza para a folha: o reembolso não entra em `computarFolha`, e
 * `computarRescisoes` filtra por status antes de ler a competência.
 *
 * O carimbo do PAGAMENTO (`recebida_*`) sai, porque o dinheiro deixou de
 * contar como saído — é o par do adiantamento apagando `data_pagamento`.
 * A justificativa só é trocada quando vem uma: a correção do fim é um clique.
 */
async function reprovarReembolsoAprovado(
  user: AuthUser,
  atual: Solicitacao,
  justificativa: string | null,
): Promise<Solicitacao> {
  const { data, error } = await supabaseAdmin
    .from('solicitacoes_financeiras')
    .update({
      status: 'reprovada',
      decidido_por: user.id,
      decidido_em: new Date().toISOString(),
      justificativa_decisao: justificativa ?? atual.justificativa_decisao,
      recebida_por: null,
      recebida_em: null,
    })
    .eq('id', atual.id)
    .eq('status', atual.status)
    .select('*')
    .single()
  if (ehCorrida(error)) {
    throw new SolicitacoesError(409, 'Esta solicitação acabou de ser atualizada por outra pessoa.')
  }
  if (error) throw error

  const solicitacao = data as Solicitacao
  await registrarEvento({
    solicitacao_id: solicitacao.id,
    autor_id: user.id,
    acao: 'reprovada',
    status_anterior: atual.status,
    status_novo: solicitacao.status,
    observacao: justificativa,
  })
  return solicitacao
}

/**
 * O ESTORNO: a solicitação volta para a fila, limpa.
 *
 * Isto era proibido de propósito — "voltar para a fila não é decisão, é
 * desfazer" — e passou a existir porque quem opera pagamento precisa consertar
 * o próprio erro sem abrir um pedido novo, que duplicaria o lançamento.
 *
 * LIMPAR É O TRABALHO, e é o motivo de esta função existir em vez de um UPDATE
 * de status solto. Sem apagar `decidido_por`, `decidido_em` e a justificativa,
 * a linha voltaria para a fila carregando a assinatura de uma decisão que já
 * não vale. Sem apagar `competencia_folha`, ela continuaria caindo na folha
 * daquele mês: `computarFolha` filtra por competência e status, e
 * 'aguardando_aprovacao' com competência carimbada é um estado que nunca
 * existiu — o efeito seria um valor na folha que nenhuma tela explica.
 *
 * O PRAZO REINICIA. Um pedido que volta para a fila precisa de decisão nova, e
 * o relógio das 48h é o que diz "alguém tem que agir agora": mantido o prazo
 * antigo, a linha nasceria vermelha e permanente, e o alerta perderia o sentido
 * para a fila inteira. O que aconteceu antes não se perde — está no evento
 * 'reaberta', com o status de origem.
 */
async function devolverParaFila(user: AuthUser, atual: Solicitacao): Promise<Solicitacao> {
  const agora = new Date()
  // A diária de evento cuja etapa do CRO não terminou volta para ele; a que já
  // passou (aprovada pelo CRO, ou dispensada por não haver CRO) volta para a
  // mesa do CFO — a etapa do CRO não é a decisão que está sendo desfeita.
  const fila: Status =
    atual.tipo === 'diaria' && atual.evento && atual.aprovada_cro_em == null
      ? 'aguardando_cro'
      : 'aguardando_aprovacao'
  const { data, error } = await supabaseAdmin
    .from('solicitacoes_financeiras')
    .update({
      status: fila,
      decidido_por: null,
      decidido_em: null,
      justificativa_decisao: null,
      competencia_folha: null,
      recebida_por: null,
      recebida_em: null,
      prazo_em: new Date(agora.getTime() + 48 * 3600000).toISOString(),
    })
    .eq('id', atual.id)
    // Só volta o que ainda está onde estava: fecha a corrida entre duas pessoas
    // mexendo na mesma linha, que o `buscar` acima não alcança.
    .eq('status', atual.status)
    .select('*')
    .single()
  if (ehCorrida(error)) {
    throw new SolicitacoesError(409, 'Esta solicitação acabou de ser atualizada por outra pessoa.')
  }
  if (error) throw error

  const solicitacao = data as Solicitacao
  await registrarEvento({
    solicitacao_id: solicitacao.id,
    autor_id: user.id,
    acao: 'reaberta',
    status_anterior: atual.status,
    status_novo: solicitacao.status,
  })
  return solicitacao
}

/**
 * A NOTA FOI PAGA — o estado final dela.
 *
 * Reusa `recebida_por`/`recebida_em`, e não colunas próprias: o par responde
 * "quem confirmou e quando", e do lado do prestador a nota paga é exatamente a
 * nota recebida. Duas colunas a mais para um tipo só diriam a mesma coisa com
 * outro nome.
 */
async function marcarPaga(user: AuthUser, atual: Solicitacao): Promise<Solicitacao> {
  const { data, error } = await supabaseAdmin
    .from('solicitacoes_financeiras')
    .update({
      status: 'paga',
      recebida_por: user.id,
      recebida_em: new Date().toISOString(),
    })
    .eq('id', atual.id)
    .eq('status', atual.status)
    .select('*')
    .single()
  if (ehCorrida(error)) {
    throw new SolicitacoesError(409, 'Esta solicitação acabou de ser atualizada por outra pessoa.')
  }
  if (error) throw error

  const solicitacao = data as Solicitacao
  await registrarEvento({
    solicitacao_id: solicitacao.id,
    autor_id: user.id,
    acao: 'paga',
    status_anterior: atual.status,
    status_novo: solicitacao.status,
  })
  return solicitacao
}

/**
 * DELETE /api/solicitacoes/:id — exclusão LÓGICA (Financeiro, CFO, C-Level).
 *
 * Não apaga a linha, e não é escolha de estilo: `solicitacoes_eventos`
 * referencia a solicitação com `on delete cascade` e tem uma trigger que recusa
 * qualquer DELETE, inclusive do service_role (§15 — "nenhuma alteração
 * relevante deverá apagar o histórico anterior"). Um DELETE físico faria o
 * Postgres tentar apagar a trilha e abortar a operação inteira; o único jeito
 * de ele funcionar seria derrubar a imutabilidade de TODAS as solicitações.
 *
 * Com `excluida_em`, a linha some de toda leitura do cliente pela policy da
 * 0077, deixa de entrar na folha (`computarFolha` filtra por `excluida_em is
 * null`) e continua auditável por quem tem service_role.
 */
export async function excluirSolicitacao(user: AuthUser, id: string): Promise<void> {
  /*
   * O RH E O CRO EXCLUEM QUALQUER TIPO, e foi uma decisão explícita.
   *
   * A exclusão aqui é LÓGICA (carimba `excluida_em`, ver a 0077) e a trilha de
   * `solicitacoes_eventos` é imutável até para o service_role, então o que ele
   * alcança é tirar a linha da tela — nenhum histórico se perde, e o evento
   * 'excluida' grava quem fez.
   *
   * A GUARDA VEM ANTES DO `buscar`, e a ordem é o que importa: quem não passa
   * leva 403 sem descobrir se o id existe. Invertida, a rota responderia 404
   * para id inexistente e 403 para id real — um oráculo de existência para
   * qualquer autenticado.
   *
   * A TELA é mais estreita que esta porta, de propósito: `ofereceExclusao`
   * (frontend) só põe "Excluir" na nota fiscal, para TODOS os acessos, porque
   * o que se faz com uma diária errada é reprovar ou devolver para a fila, não
   * apagar. Esta função é o que o servidor ACEITA; a tela é onde o caminho até
   * ela existe.
   */
  if (!operaNotaFiscal(user)) {
    if (!rhIrrestrito(user)) {
      throw new SolicitacoesError(
        403,
        'Excluir é do RH, do Financeiro, do CFO, do C-Level ou do CRO.',
      )
    }
  }
  // `buscar` já devolve 404 para a que outra pessoa excluiu antes — a corrida
  // por milissegundos é o `.is` do update abaixo.
  const atual = await buscar(id)

  const { error } = await supabaseAdmin
    .from('solicitacoes_financeiras')
    .update({ excluida_em: new Date().toISOString(), excluida_por: user.id })
    .eq('id', id)
    .is('excluida_em', null)
    .select('id')
    .single()
  if (ehCorrida(error)) {
    throw new SolicitacoesError(409, 'Esta solicitação acabou de ser excluída por outra pessoa.')
  }
  if (error) throw error

  await registrarEvento({
    solicitacao_id: id,
    autor_id: user.id,
    acao: 'excluida',
    status_anterior: atual.status,
    status_novo: atual.status,
  })
}

/**
 * POST /api/solicitacoes/:id/recebida (RH) — o prêmio chegou às mãos da pessoa.
 *
 * É o RH que marca, e não o CFO: quem assina o pagamento não é quem confere a
 * entrega. `decidido_por` e `recebida_por` ficam em colunas separadas pelo mesmo
 * motivo.
 */
export async function marcarRecebida(
  user: AuthUser,
  id: string,
  /*
   * DE ONDE a entrega pode sair.
   *
   * Parâmetro, e não um `if` interno, porque as duas portas desta função têm
   * réguas diferentes de propósito: a rota POST (a mesa do CFO, que marca
   * PREMIAÇÃO entregue) só aceita a aprovada — lá pular a assinatura seria
   * entregar prêmio que ninguém autorizou. O PATCH da tabela de diárias aceita
   * também a que está na fila, que é o que o Financeiro pediu para alternar
   * entre "recebido" e "aguardando aprovação".
   */
  origens: readonly Status[] = ['aprovada'],
): Promise<Solicitacao> {
  const atual = await buscar(id)
  if (!origens.includes(atual.status)) {
    const lista = origens.map((o) => LABEL[o]).join(' ou ')
    throw new SolicitacoesError(
      409,
      `Só é possível marcar como recebida uma solicitação ${lista}.`,
    )
  }

  const { data, error } = await supabaseAdmin
    .from('solicitacoes_financeiras')
    .update({
      status: 'recebida',
      recebida_por: user.id,
      recebida_em: new Date().toISOString(),
      /*
       * A COMPETÊNCIA DA FOLHA É CARIMBADA AQUI TAMBÉM — e sem isto a entrega
       * marcada direto da fila sumia da folha.
       *
       * `computarFolha` escolhe o que entra com DOIS filtros: o status (onde
       * 'recebida' entra junto de 'aprovada') e `competencia_folha = <mês>`.
       * Quem carimbava a competência era só `decidir()`, na aprovação — mas a
       * entrega pode sair da FILA, sem passar por "aprovada" (é o afrouxamento
       * que o Financeiro pediu, para alternar entre "recebido" e "aguardando
       * aprovação" sem uma assinatura no meio).
       *
       * O resultado era status 'recebida' com competência NULA: passava no
       * primeiro filtro e reprovava no segundo. A diária não aparecia em folha
       * nenhuma — nem na do mês, nem na seguinte —, e a coluna "Diárias" ficava
       * em R$ 0,00 como se fosse a verdade. Sem erro e sem log.
       *
       * SÓ QUANDO ESTÁ VAZIA. Uma diária aprovada em setembro e entregue em
       * outubro continua na folha de SETEMBRO: a competência responde "em que
       * folha isto cai", e quem a definiu foi a aprovação. Sobrescrever aqui
       * moveria o valor de mês sozinho, depois de a folha já ter fechado.
       *
       * E só nos tipos que entram na folha — a mesma guarda de `decidir`:
       * premiação é paga fora dela.
       */
      ...(atual.competencia_folha == null && TIPOS_DE_FOLHA.includes(atual.tipo)
        ? { competencia_folha: competenciaDeHoje() }
        : {}),
    })
    .eq('id', id)
    // A corrida acompanha as origens aceitas: travar em 'aprovada' faria o
    // PATCH vindo da fila cair sempre em 409, e não por corrida nenhuma.
    .in('status', origens)
    .select('*')
    .single()
  if (ehCorrida(error)) {
    throw new SolicitacoesError(409, 'Esta solicitação acabou de ser atualizada por outra pessoa.')
  }
  if (error) throw error

  const solicitacao = data as Solicitacao
  await registrarEvento({
    solicitacao_id: solicitacao.id,
    autor_id: user.id,
    acao: 'recebida',
    status_anterior: atual.status,
    status_novo: solicitacao.status,
  })
  return solicitacao
}
