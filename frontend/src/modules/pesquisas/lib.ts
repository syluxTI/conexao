/** Tipos e helpers do módulo Pesquisas (espelham as tabelas `pesquisas`,
 * `pesquisa_perguntas` e `pesquisa_respostas` e a resposta de /resultados). */

export type AlvoPesquisa = 'empresa' | 'setor'
export type StatusPesquisa = 'ativa' | 'encerrada'

/**
 * A ENTREVISTA DE DESLIGAMENTO, pelo id fixo que a migration 0113 semeou.
 *
 * Ela é uma linha de `pesquisas` como as outras, e é só por isso que ganhava
 * painel na aba Resultados — onde ela não cabe: o Clima e o eNPS são anônimos
 * e se leem no agregado, enquanto esta é IDENTIFICADA e se lê pessoa a pessoa,
 * no "Link de saída" (aba Pesquisas) e, somada, no People Analytics.
 *
 * Pelo ID, e não pelo nome: o nome é texto livre que o RH edita na própria
 * tela, e um filtro por `/desligamento/i` voltaria a mostrar o painel no dia
 * em que alguém renomeasse a pesquisa — sem erro nenhum para avisar.
 */
export const ID_ENTREVISTA_DESLIGAMENTO = '5e1d0000-0000-4000-a000-000000000113'

/**
 * Esta pesquisa é a Entrevista de Desligamento?
 *
 * Existe como FUNÇÃO, e não como `p.id === ID_...` espalhado pela página,
 * porque a resposta decide qual dos dois botões o cartão ganha — e os dois são
 * a mesma palavra ("link") para coisas opostas:
 *
 *   • "LINK DE SAÍDA", só aqui: abre a lista de DESLIGADOS e mostra o acesso de
 *     uso único que cada um recebeu ao sair. Credencial na tela.
 *   • "LINK DE FORMULÁRIO", em todas as outras: escolhe gente ATIVA e manda o
 *     endereço do questionário por e-mail. Nenhuma credencial em lugar nenhum.
 *
 * Trocar um pelo outro oferece ao RH a lista errada de pessoas — e, no sentido
 * que importa, convida a mandar formulário de clima para quem já saiu da
 * empresa. Era o que acontecia antes: o botão de saída nascia em TODO cartão.
 */
export function ehEntrevistaDeDesligamento(p: Pick<Pesquisa, 'id'>): boolean {
  return p.id === ID_ENTREVISTA_DESLIGAMENTO
}

/**
 * O endereço do formulário de uma pesquisa — o que vai no e-mail do convite.
 *
 * Gêmeo de `linkDoFormulario` em `backend/src/modules/pesquisas/pesquisaEmail.ts`
 * (e da cópia Deno dele). Tem de ser: o link que o RH vê na tela depois de
 * enviar e o link que chegou na caixa de entrada são o MESMO, e dois endereços
 * diferentes para o mesmo convite é o tipo de divergência que ninguém percebe
 * até alguém reclamar que "o link não abre". `convite-de-pesquisa-por-email.test.ts`
 * roda as duas implementações lado a lado.
 *
 * SEM o nome da pessoa no fim, ao contrário de `linkDaSaida`: aqui o link é um
 * só para todos os destinatários.
 */
export function linkDoFormulario(origem: string, pesquisaId: string): string {
  return `${origem}/formulario/${pesquisaId}`
}

/**
 * Os nove tipos do portal anterior. Três (`escala`, `multipla_escolha`,
 * `texto`) já existiam aqui com a mesma chave — as perguntas gravadas antes
 * continuam válidas, e é por isso que a ampliação não pediu conversão de dado.
 */
export const TIPOS = [
  'texto',
  'numero',
  'resposta_curta',
  'resposta_longa',
  'multipla_escolha',
  'selecao',
  'escala',
  'lista_opcao',
  'data',
] as const

/**
 * MÚLTIPLA SELEÇÃO (0113) — o tipo que este portal acrescentou: marca quantas
 * opções quiser ("pode marcar mais de uma", na entrevista de desligamento).
 * Fica FORA de `TIPOS`, que são os nove do portal anterior.
 */
export const TIPO_MULTIPLA = 'selecao_multipla' as const

/**
 * COLABORADORES (0142): a resposta é um colaborador ativo, escolhido numa lista
 * "Nome · Setor". Sem `opcoes` — a lista vem do servidor na hora de responder.
 */
export const TIPO_COLABORADOR = 'colaborador' as const

/** Os tipos que o editor oferece: os nove do portal anterior, a múltipla seleção e Colaboradores. */
export const TIPOS_DO_EDITOR = [...TIPOS, TIPO_MULTIPLA, TIPO_COLABORADOR] as const

export type TipoPergunta = (typeof TIPOS_DO_EDITOR)[number]

/** Os que respondem escolhendo de uma lista — os únicos que usam `opcoes`. */
export const TIPOS_DE_ESCOLHA: TipoPergunta[] = ['multipla_escolha', 'selecao', 'lista_opcao']

export function ehTipoDeEscolha(tipo: TipoPergunta): boolean {
  return TIPOS_DE_ESCOLHA.includes(tipo)
}

/** O tipo responde com opções da lista? Os de escolha única E a múltipla seleção. */
export function usaOpcoes(tipo: TipoPergunta): boolean {
  return ehTipoDeEscolha(tipo) || tipo === TIPO_MULTIPLA
}

/**
 * A pergunta está pronta para ser respondida?
 *
 * Três perguntas importadas do portal anterior são de escolha e chegaram sem
 * opções — elas não existiam na fonte, e inventá-las mudaria o que se está
 * perguntando às pessoas. A tela marca essas perguntas em vez de escondê-las: o
 * RH precisa ver o que falta completar.
 */
export function faltamOpcoes(p: Pick<Pergunta, 'tipo' | 'opcoes'>): boolean {
  return usaOpcoes(p.tipo) && (p.opcoes ?? []).length === 0
}

export interface Pesquisa {
  id: string
  nome: string
  descricao: string | null
  alvo: AlvoPesquisa
  setor: string | null
  data_expiracao: string | null
  status: StatusPesquisa
  /**
   * As duas mensagens que cercam o questionário (0103), escritas pelo RH no
   * editor. Só a página do link de saída as exibe hoje; `null` em cada uma é a
   * ausência dela, não string vazia — ver a migration.
   */
  mensagem_inicial: string | null
  mensagem_final: string | null
  criado_por: string | null
  created_at: string
}

export interface Pergunta {
  id: string
  pesquisa_id: string
  ordem: number
  texto: string
  tipo: TipoPergunta
  escala_min: number | null
  escala_max: number | null
  opcoes: string[] | null
  /** Precisa de resposta para o envio ser aceito (0113). Ausente = não. */
  obrigatoria?: boolean
}

/** Linha de `pesquisa_respostas` (o RLS libera as próprias + RH/C-Level). */
export interface RespostaResumo {
  id: string
  pesquisa_id: string
  user_id: string
  created_at: string
}

/** Recorte eNPS de uma pergunta de escala 0–10. */
export interface EnpsResumo {
  promotores: number
  neutros: number
  detratores: number
  enps: number
}

/** Agregado por pergunta devolvido por GET /api/pesquisas/:id/resultados. */
export interface ResultadoPergunta {
  id: string
  ordem: number
  texto: string
  tipo: TipoPergunta
  escala_min: number | null
  escala_max: number | null
  opcoes: string[] | null
  respostas: number
  media: number | null
  distribuicao: { valor: number; quantidade: number }[] | null
  enps: EnpsResumo | null
  contagens: { opcao: string; quantidade: number }[] | null
  textos: { nome: string | null; texto: string }[] | null
}

/** Item de barra da apuração importada: média por tema ou contagem por opção. */
export interface ItemApuracao {
  rotulo: string
  valor: number
  natureza: 'media' | 'contagem'
}

/**
 * Apuração AGREGADA vinda de um sistema anterior — sem respostas individuais
 * por trás. Fica separada de `participacao` de propósito: um é o que este
 * portal contou e pode auditar linha a linha, o outro é um número que chegou
 * pronto. Somar os dois apagaria a diferença.
 */
export interface ApuracaoImportada {
  respostas: number
  fonte: string
  indicador: number | null
  indicador_rotulo: string | null
  promotores: number | null
  neutros: number | null
  detratores: number | null
  enps: number | null
  itens: ItemApuracao[]
}

export interface Resultados {
  pesquisa: Pesquisa
  participacao: { total: number }
  perguntas: ResultadoPergunta[]
  apuracaoImportada: ApuracaoImportada | null
}

/** O nome de cada tipo na tela — os mesmos rótulos do portal anterior. */
export const TIPOS_PERGUNTA: Record<TipoPergunta, string> = {
  texto: 'Texto',
  numero: 'Número',
  resposta_curta: 'Resposta curta',
  resposta_longa: 'Resposta longa',
  multipla_escolha: 'Múltipla escolha',
  selecao: 'Seleção',
  escala: 'Escala',
  lista_opcao: 'Lista de opção',
  data: 'Data',
  selecao_multipla: 'Caixas de seleção (várias)',
  colaborador: 'Colaboradores',
}

export const ALVO_LABEL: Record<AlvoPesquisa, string> = {
  empresa: 'Toda a empresa',
  setor: 'Por setor',
}

export const STATUS_LABEL: Record<StatusPesquisa, string> = {
  ativa: 'Ativa',
  encerrada: 'Encerrada',
}

/** Mapeia o status para a variante visual do <Pill>. */
export const STATUS_PILL: Record<StatusPesquisa, 'draft' | 'rev' | 'info' | 'ok' | 'bad'> = {
  ativa: 'ok',
  encerrada: 'draft',
}

/** Hoje em 'AAAA-MM-DD' (comparação lexicográfica, sem fuso). */
export function hojeIso(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** A pesquisa já passou da data de expiração? */
export function pesquisaExpirada(p: Pesquisa): boolean {
  return p.data_expiracao != null && p.data_expiracao < hojeIso()
}

/** O usuário (pelo setor do profile) está no público-alvo da pesquisa? */
export function estaNoAlvo(p: Pesquisa, setor: string | null): boolean {
  return p.alvo === 'empresa' || (p.setor != null && p.setor === setor)
}

/** Rótulo do público-alvo: 'Toda a empresa' ou 'Setor · Comercial'. */
export function rotuloAlvo(p: Pesquisa): string {
  return p.alvo === 'empresa' ? ALVO_LABEL.empresa : `Setor · ${p.setor ?? '—'}`
}

/** '2026-07-24' → '24/07/2026' (sem passar por Date, evita fuso). */
export function formatarData(iso: string | null): string {
  if (!iso) return '—'
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

/** Média com vírgula (7.5 → '7,5'); null → '—'. */
export function formatarMedia(media: number | null): string {
  if (media == null) return '—'
  return media.toLocaleString('pt-BR', { maximumFractionDigits: 1 })
}

/** Percentual de uma barra (0–100), seguro para total 0. */
export function pctBarra(quantidade: number, total: number): number {
  if (total <= 0) return 0
  return Math.round((quantidade / total) * 100)
}

/** Faixa da nota eNPS: promotor (9–10), neutro (7–8) ou detrator (0–6). */
export function faixaEnps(valor: number): 'promotor' | 'neutro' | 'detrator' {
  if (valor >= 9) return 'promotor'
  if (valor >= 7) return 'neutro'
  return 'detrator'
}

/* ─────────────────────── Gráficos do portal anterior ────────────────────── */

/** Paleta dos segmentos, na ordem em que o portal anterior a usava. */
export const PALETA = [
  '#314898',
  '#4CA46A',
  '#E67E22',
  '#8E44AD',
  '#C0392B',
  '#16A085',
  '#D6336C',
  '#2E86DE',
]

export interface SegmentoRosca {
  rotulo: string
  valor: number
  cor?: string
}

/** Um arco da rosca, já com os atributos que o `<circle>` recebe. */
export interface ArcoRosca {
  cor: string
  /** `stroke-dasharray`: comprimento do arco e o resto da circunferência. */
  dash: string
  /** `stroke-dashoffset`: onde este arco começa. */
  offset: number
}

const RAIO = 60
const CIRCUNFERENCIA = 2 * Math.PI * RAIO

/**
 * Converte segmentos em arcos de rosca — o mesmo desenho do portal anterior,
 * que era feito com `stroke-dasharray` num `<circle>` em vez de `<path>`.
 *
 * Segmento de valor zero é DESCARTADO, não desenhado com comprimento zero: um
 * arco de comprimento zero ainda pinta a ponta arredondada do traço e deixa um
 * respingo de cor na borda da rosca.
 */
export function arcosDaRosca(segmentos: SegmentoRosca[]): ArcoRosca[] {
  const total = segmentos.reduce((s, x) => s + (Number(x.valor) || 0), 0) || 1
  let percorrido = 0
  const arcos: ArcoRosca[] = []
  segmentos.forEach((seg, i) => {
    const valor = Number(seg.valor) || 0
    if (valor <= 0) return
    const comprimento = (valor / total) * CIRCUNFERENCIA
    arcos.push({
      cor: seg.cor ?? PALETA[i % PALETA.length],
      dash: `${comprimento.toFixed(2)} ${(CIRCUNFERENCIA - comprimento).toFixed(2)}`,
      // `|| 0` normaliza o `-0` do primeiro arco: negar zero em JS dá `-0`, que
      // vira a string "-0" no atributo do SVG. Funciona, mas suja o DOM.
      offset: -percorrido || 0,
    })
    percorrido += comprimento
  })
  return arcos
}

/** A cor do indicador 0–10, como no portal anterior: verde, azul ou laranja. */
export function corDoIndicador(valor: number): string {
  if (valor >= 8) return '#2f8f57'
  if (valor >= 6.5) return '#314898'
  return '#E67E22'
}

/** eNPS = (promotores − detratores) / total × 100, arredondado. */
export function calcularEnps(promotores: number, detratores: number, total: number): number {
  if (total <= 0) return 0
  return Math.round(((promotores - detratores) / total) * 100)
}

/** '+41' / '−12' / '0' — o sinal explícito, como o portal anterior mostrava. */
export function comSinal(n: number): string {
  return n > 0 ? `+${n}` : String(n)
}
