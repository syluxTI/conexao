/**
 * Agregação do People Analytics — a matemática do relatório.
 *
 * Vive no BACKEND porque o relatório é da empresa inteira e as fontes são
 * escopadas por RLS: um líder lê só o próprio perfil, os liderados diretos e a
 * própria ficha. Agregar no navegador dele daria um relatório silenciosamente
 * errado — headcount menor, turnover zerado —, e não um relatório restrito.
 * Aqui a leitura é service_role e os números saem completos; o que o papel
 * decide é o que É DEVOLVIDO, em people.service.ts.
 *
 * Cópia quase literal de frontend/src/modules/people/lib.ts (a parte de
 * agregação); o frontend ficou só com a apresentação. Mudou um, confira:
 *   diff backend/src/modules/people/agregacao.ts supabase/functions/api/modules/people/agregacao.ts
 */

/** Item de gráfico de composição (donut, barras horizontais, legenda). */
export interface ItemGrafico {
  label: string
  value: number
  color?: string
  /**
   * A lista que o clique na fatia abre num modal. Nos gráficos que contam
   * GENTE (setor, perfil, gênero, liderança, turnover mensal) são os nomes;
   * no pipeline de vagas por etapa é o CARGO de cada vaga aberta — o nome do
   * campo ficou porque a tela trata as duas listas pelo mesmo gancho. Os de
   * dinheiro e candidatura seguem sem lista nenhuma.
   */
  pessoas?: string[]
}

/** Ponto da série mensal do gráfico de área (evolução do headcount). */
export interface PontoSerie {
  label: string
  v: number
}

/** Barra do gráfico de colunas verticais (turnover mensal, em %). */
export interface BarraVertical {
  label: string
  v: number
  color?: string
  /** Quem saiu naquele mês. Ver `pessoas` em `ItemGrafico`. */
  pessoas?: string[]
}

/* ───────────────────────── Tipos das linhas lidas ───────────────────────── */

/** Recorte de `profiles` usado pelo relatório. */
export interface PerfilRow {
  id: string
  nome: string | null
  papel: string | null
  setor: string | null
  cargo: string | null
  gestor_id: string | null
  data_contrato: string | null
  /** Conta de administração do portal (0074): fica fora do relatório. */
  protegido?: boolean
}

/** Recorte de `fichas` (gênero/nascimento/valor só existem aqui; pode faltar). */
export interface FichaRow {
  user_id: string
  nascimento: string | null
  genero: string | null
  tipo_contrato: string | null
  valor_mensal: number | null
}

/** `desligamentos` — ativo = profile SEM linha aqui. */
export interface DesligamentoRow {
  user_id: string
  motivo: string | null
  data: string | null
}

/** Recorte de `vagas` (pipeline de recrutamento). */
export interface VagaRow {
  id: string
  cargo: string | null
  status: string | null
  etapa: string | null
  abertura: string | null
  preenchimento: string | null
}

export interface CandidaturaRow {
  id: string
  vaga_id: string
  /** timestamptz — põe a candidatura no mês em que chegou. */
  created_at: string | null
}

export interface SolidesRow {
  user_id: string
  perfil: string | null
}

export interface TesteResultadoRow {
  user_id: string
  teste: string | null
  /**
   * timestamptz da última aplicação: o upsert de cada (re)aplicação regrava
   * esta coluna, e `created_at` ficaria na primeira vez.
   */
  updated_at: string | null
}

export interface MetaRow {
  id: string
  user_id: string
  status: string | null
  /** O prazo é o que põe a meta num mês. Meta sem prazo não é de mês nenhum. */
  data_venc: string | null
}

/** Recorte de `pdi_planos`: é o plano que diz de quem é e se está vigente. */
export interface PdiPlanoRow {
  id: string
  user_id: string
  status: string | null
}

export interface PdiMetaRow {
  id: string
  pdi_id: string
  status: string | null
}

export interface PesquisaRow {
  id: string
  nome: string | null
  status: string | null
  alvo: string | null
}

export interface PerguntaRow {
  id: string
  pesquisa_id: string
  tipo: string | null
  escala_min: number | null
  escala_max: number | null
}

export interface RespostaRow {
  id: string
  pesquisa_id: string
  user_id: string
  /** timestamptz — põe a resposta no mês em que foi dada. */
  created_at: string | null
}

export interface RespostaItemRow {
  resposta_id: string
  pergunta_id: string
  valor_num: number | null
}

/* ─────────── Entrevista de desligamento (link de saída, 0081 + 0113) ─────────── */

/** O id fixo da "Entrevista de Desligamento" criada pela 0113. */
export const ENTREVISTA_DESLIGAMENTO_ID = '5e1d0000-0000-4000-a000-000000000113'

/** O link de saída RESPONDIDO: de quem, de qual formulário, e quando. */
export interface ConviteSaidaRow {
  id: string
  pesquisa_id: string
  user_id: string
  respondido_em: string | null
}

export interface RespostaSaidaRow {
  id: string
  pesquisa_id: string
  user_id: string
}

export interface PerguntaSaidaRow {
  id: string
  pesquisa_id: string
  texto: string
  ordem: number | null
  tipo: string
  /** jsonb — a lista de opções das perguntas de escolha. */
  opcoes: unknown
  escala_min: number | null
  escala_max: number | null
}

export interface ItemSaidaRow {
  resposta_id: string
  pergunta_id: string
  valor_num: number | null
  valor_opcao: string | null
  valor_opcoes: unknown
}

/** As anotações do RH ("USO INTERNO DO RH", 0113) — só os campos de opção. */
export interface AnotacaoSaidaRow {
  convite_id: string
  motivo_classificado: string | null
  evitavel: string | null
  recontratacao: string | null
  risco_conhecimento: string | null
  risco_trabalhista: string | null
  encaminhar_para: string | null
}

/**
 * O que a entrevista de desligamento precisa, lido À PARTE das outras fontes e
 * paginado (`lerSaida`, em people.service.ts): o PostgREST corta cada leitura
 * em 1000 linhas, e os itens de todas as pesquisas juntas passam disso.
 */
export interface SaidaFontes {
  convites: ConviteSaidaRow[]
  respostas: RespostaSaidaRow[]
  perguntas: PerguntaSaidaRow[]
  itens: ItemSaidaRow[]
  anotacoes: AnotacaoSaidaRow[]
}

/**
 * Uma pizza da entrevista: as opções na ordem do formulário e os votos de cada
 * uma, POR MÊS ('AAAA-MM' de quando a entrevista foi respondida). A tela soma
 * os meses do período escolhido — trocar o período não pede nada ao servidor.
 */
export interface PizzaSaida {
  titulo: string
  opcoes: string[]
  porMes: Record<string, Record<string, number>>
  /**
   * QUEM respondeu a pergunta em cada mês, e o que marcou — a resposta inteira
   * da pessoa, não um nome por opção: na múltipla seleção ela marcou várias, e
   * "qual foi a resposta dela" é a lista toda. É o que o clique no cartão do
   * "Resumo das respostas" abre.
   *
   * A entrevista de desligamento é NOMINAL (entra pelo link de saída, com
   * login, e o RH já a lê por pessoa na aba Saída do Cadastro), então o nome
   * pode ir — ao contrário do Clima e do eNPS, que são anônimos e nunca passam
   * por aqui. Opcional porque as anotações do RH não o preenchem.
   */
  pessoasPorMes?: Record<string, PessoaDaPizza[]>
}

/** Uma pessoa que respondeu a pergunta, e o que ela marcou nela. */
export interface PessoaDaPizza {
  nome: string
  opcoes: string[]
}

export interface AnaliseDesligamento {
  /** Entrevistas respondidas por mês ('AAAA-MM'). */
  entrevistasPorMes: Record<string, number>
  /** Uma pizza por pergunta de escolha da Entrevista de Desligamento. */
  respostas: PizzaSaida[]
  /** Uma pizza por campo de opção das anotações do RH. */
  anotacoes: PizzaSaida[]
}

const TIPOS_DE_ESCOLHA_SAIDA = ['multipla_escolha', 'selecao', 'lista_opcao']

/** Os campos de opção das anotações do RH, na ordem e com as opções do PDF. */
const CAMPOS_DA_ANOTACAO: { campo: keyof Omit<AnotacaoSaidaRow, 'convite_id'>; titulo: string; opcoes: string[] }[] = [
  {
    campo: 'motivo_classificado',
    titulo: 'Motivo classificado pelo RH',
    opcoes: ['Remuneração', 'Liderança', 'Carreira', 'Clima / Ambiente', 'Motivo pessoal', 'Proposta externa', 'Comportamental', 'Flexibilidade', 'Outro'],
  },
  { campo: 'evitavel', titulo: 'Desligamento evitável?', opcoes: ['Sim', 'Não', 'Parcialmente'] },
  { campo: 'recontratacao', titulo: 'Recontratação recomendada?', opcoes: ['Sim', 'Não', 'Com ressalvas'] },
  { campo: 'risco_conhecimento', titulo: 'Risco de perda de conhecimento crítico', opcoes: ['Alto', 'Médio', 'Baixo'] },
  { campo: 'risco_trabalhista', titulo: 'Risco de processo trabalhista', opcoes: ['Alto', 'Médio', 'Baixo'] },
  { campo: 'encaminhar_para', titulo: 'Encaminhado para', opcoes: ['Diretoria', 'Gestor da área', 'Somente arquivo RH'] },
]

function somar(alvo: Record<string, Record<string, number>>, mes: string, opcao: string): void {
  const doMes = (alvo[mes] ??= {})
  doMes[opcao] = (doMes[opcao] ?? 0) + 1
}

/**
 * A ENTREVISTA DE DESLIGAMENTO EM PIZZAS — as respostas de quem saiu e as
 * anotações do RH, por mês.
 *
 * SÓ O QUE VEIO PELO LINK: a resposta conta quando há um convite de saída
 * RESPONDIDO da mesma pessoa no mesmo formulário; o mês é o da resposta.
 *
 * As pizzas de resposta são as perguntas de escolha da Entrevista de
 * Desligamento (0113) — única ou múltipla; na múltipla, cada opção marcada é
 * um voto. Texto livre não vira pizza. As das anotações valem para qualquer
 * link de saída que o RH anotou, inclusive os da Exit Interview antiga.
 */
export function analisarDesligamentos(
  s: SaidaFontes | undefined,
  /** Nome por id de perfil — quem falta vira "Sem nome", como nos outros gráficos. */
  nomePorId: ReadonlyMap<string, string> = new Map(),
): AnaliseDesligamento {
  const vazio: AnaliseDesligamento = { entrevistasPorMes: {}, respostas: [], anotacoes: [] }
  if (s == null) return vazio

  const mesDe = (iso: string | null): string | null => (iso == null ? null : iso.slice(0, 7))
  const respondidos = s.convites.filter((c) => c.respondido_em != null)

  // A resposta de cada link da Entrevista, e o mês dela.
  const mesDoLink = new Map<string, string>()
  for (const c of respondidos) {
    const mes = mesDe(c.respondido_em)
    if (mes != null && c.pesquisa_id === ENTREVISTA_DESLIGAMENTO_ID) mesDoLink.set(`${c.pesquisa_id}|${c.user_id}`, mes)
  }
  const mesDaResposta = new Map<string, string>()
  const donoDaResposta = new Map<string, string>()
  for (const r of s.respostas) {
    const mes = mesDoLink.get(`${r.pesquisa_id}|${r.user_id}`)
    if (mes != null) {
      mesDaResposta.set(r.id, mes)
      donoDaResposta.set(r.id, r.user_id)
    }
  }

  const entrevistasPorMes: Record<string, number> = {}
  for (const mes of mesDaResposta.values()) entrevistasPorMes[mes] = (entrevistasPorMes[mes] ?? 0) + 1

  const perguntas = s.perguntas
    .filter(
      (q) =>
        q.pesquisa_id === ENTREVISTA_DESLIGAMENTO_ID &&
        (TIPOS_DE_ESCOLHA_SAIDA.includes(q.tipo) || q.tipo === 'selecao_multipla'),
    )
    .sort((a, b) => (a.ordem ?? 0) - (b.ordem ?? 0))

  const itensPorPergunta = new Map<string, ItemSaidaRow[]>()
  for (const item of s.itens) {
    if (!mesDaResposta.has(item.resposta_id)) continue
    itensPorPergunta.set(item.pergunta_id, [...(itensPorPergunta.get(item.pergunta_id) ?? []), item])
  }

  const respostas: PizzaSaida[] = perguntas.map((q) => {
    const opcoes = Array.isArray(q.opcoes) ? (q.opcoes as unknown[]).map(String) : []
    const porMes: Record<string, Record<string, number>> = {}
    const pessoasPorMes: Record<string, PessoaDaPizza[]> = {}
    for (const item of itensPorPergunta.get(q.id) ?? []) {
      const mes = mesDaResposta.get(item.resposta_id) as string
      const marcadas =
        q.tipo === 'selecao_multipla'
          ? Array.isArray(item.valor_opcoes)
            ? (item.valor_opcoes as unknown[]).map(String)
            : []
          : item.valor_opcao != null
            ? [item.valor_opcao]
            : []
      for (const opcao of marcadas) {
        somar(porMes, mes, opcao)
        if (!opcoes.includes(opcao)) opcoes.push(opcao)
      }
      // A pessoa, UMA vez por mês, com tudo o que marcou. Quem não marcou nada
      // nesta pergunta não entra: não há resposta para mostrar.
      if (marcadas.length > 0) {
        const dono = donoDaResposta.get(item.resposta_id)
        const nome = (dono != null ? nomePorId.get(dono) : undefined) ?? 'Sem nome'
        ;(pessoasPorMes[mes] ??= []).push({ nome, opcoes: marcadas })
      }
    }
    return { titulo: q.texto, opcoes, porMes, pessoasPorMes }
  })

  // As anotações, no mês da entrevista do link anotado.
  const mesDoConvite = new Map(
    respondidos.map((c) => [c.id, mesDe(c.respondido_em)] as const).filter((p): p is [string, string] => p[1] != null),
  )
  const anotacoes: PizzaSaida[] = CAMPOS_DA_ANOTACAO.map(({ campo, titulo, opcoes }) => {
    const porMes: Record<string, Record<string, number>> = {}
    for (const a of s.anotacoes) {
      const mes = mesDoConvite.get(a.convite_id)
      const valor = a[campo]
      if (mes != null && valor != null) somar(porMes, mes, valor)
    }
    return { titulo, opcoes: [...opcoes], porMes }
  })

  return { entrevistasPorMes, respostas, anotacoes }
}

/** Tudo que a página carrega via `Promise.all` (arrays vazios são válidos). */
export interface PeopleFontes {
  perfis: PerfilRow[]
  fichas: FichaRow[]
  desligamentos: DesligamentoRow[]
  vagas: VagaRow[]
  candidaturas: CandidaturaRow[]
  solides: SolidesRow[]
  testes: TesteResultadoRow[]
  metas: MetaRow[]
  pdiPlanos: PdiPlanoRow[]
  pdiMetas: PdiMetaRow[]
  pesquisas: PesquisaRow[]
  perguntas: PerguntaRow[]
  respostas: RespostaRow[]
  itens: RespostaItemRow[]
  /**
   * A entrevista de desligamento — opcional: quem monta as fontes sem ela (a
   * função anterior, os testes) recebe a análise vazia.
   */
  saida?: SaidaFontes
}

/* ─────────────────── Helpers (copiados de cadastro/lib.ts) ──────────────── */

/** 3500 → 'R$ 3.500,00'. null → '—'. */
export function formatarBRL(valor: number | null | undefined): string {
  if (valor == null) return '—'
  return Number(valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

/** '2026-07-24' → '24/07/2026' (sem passar por Date, evita fuso). */
export function formatarData(iso: string | null | undefined): string {
  if (!iso) return '—'
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

/** Meses completos entre duas datas ISO (o "aniversário" do dia precisa ter passado). */
export function mesesEntre(inicioIso: string, fimIso: string): number {
  const [y1, m1, d1] = inicioIso.split('-').map(Number)
  const [y2, m2, d2] = fimIso.split('-').map(Number)
  let meses = (y2 - y1) * 12 + (m2 - m1)
  if (d2 < d1) meses -= 1
  return Math.max(0, meses)
}

const MESES_ABREV = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']
const MESES_CHEIOS = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
]

/** '2026-07-24' → 'jul/26' (rótulo dos gráficos por mês). */
export function rotuloMes(iso: string): string {
  const [ano, mes] = iso.split('-')
  return `${MESES_ABREV[Number(mes) - 1]}/${ano.slice(2)}`
}

/** 'AAAA-MM-DD' de hoje (fuso local). */
export function hojeIso(): string {
  const hoje = new Date()
  const mes = String(hoje.getMonth() + 1).padStart(2, '0')
  return `${hoje.getFullYear()}-${mes}-${String(hoje.getDate()).padStart(2, '0')}`
}

/** Chave sequencial do mês (ano*12 + mês-1), como no protótipo (`ymK`). */
export function chaveMes(iso: string | null | undefined): number | null {
  if (!iso) return null
  const [y, m] = iso.split('-').map(Number)
  if (!y || !m) return null
  return y * 12 + (m - 1)
}

/** Chave do mês → 'jan/26' (protótipo `ymLabel`). */
export function rotuloChave(k: number): string {
  const mes = ((k % 12) + 12) % 12
  return `${MESES_ABREV[mes]}/${String(Math.floor(k / 12)).slice(2)}`
}

/** Chave do mês → 'AAAA-MM' (o valor do seletor de mês da tela). */
export function isoDaChave(k: number): string {
  const mes = ((k % 12) + 12) % 12
  return `${Math.floor(k / 12)}-${String(mes + 1).padStart(2, '0')}`
}

/** Chave do mês → 'AAAA-MM-DD' do último dia dele. */
function ultimoDiaDaChave(k: number): string {
  const ano = Math.floor(k / 12)
  const mes = ((k % 12) + 12) % 12
  // Dia 0 do mês seguinte é o último deste — em UTC, sem efeito de fuso.
  const dia = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate()
  return `${isoDaChave(k)}-${String(dia).padStart(2, '0')}`
}

/** Quantos meses o seletor oferece para trás, contando o atual. */
const MESES_NO_SELETOR = 36

/** Dias corridos entre duas datas ISO (UTC, sem efeito de fuso). */
function diffDias(inicioIso: string, fimIso: string): number {
  const [y1, m1, d1] = inicioIso.split('-').map(Number)
  const [y2, m2, d2] = fimIso.split('-').map(Number)
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000)
}

/** 4.25 → '4,3' (uma casa, pt-BR). */

/* ───────────────────── Constantes visuais (do protótipo) ────────────────── */

const PAL = [
  '#2A4E8C', '#C0392B', '#E67E22', '#2f8f57', '#8E44AD', '#16A085',
  '#C79A2E', '#5b6472', '#D6336C', '#7a9e1e', '#3A66C4', '#9a5510',
]

const PERFCOL: Record<string, string> = {
  Executor: '#C0392B',
  Comunicador: '#E67E22',
  Planejador: '#2f8f57',
  Analista: '#2A4E8C',
}

const GENCOL: Record<string, string> = {
  Feminino: '#D6336C',
  Masculino: '#2A4E8C',
  Outro: '#8E44AD',
  'Não informado': '#9aa4b2',
}

export const MOTIVO_LABEL: Record<string, string> = {
  a_pedido_prestador: 'A pedido do prestador',
  a_pedido_empresa: 'A pedido da empresa',
  // Histórico importado do protótipo, cujo motivo real não veio na planilha
  // (migration 0060). Aparece como fatia própria no turnover em vez de somar a
  // um dos dois motivos de verdade — 34 saídas no balde errado inverteriam a
  // leitura de "por que as pessoas saem".
  pendente: 'Pendente',
}

const ETAPAS: { id: string; label: string }[] = [
  { id: 'divulgacao', label: 'Divulgação' },
  { id: 'triagem', label: 'Triagem' },
  { id: 'entrevistas', label: 'Entrevistas' },
  { id: 'testes', label: 'Testes' },
  { id: 'proposta', label: 'Proposta' },
  { id: 'pausada', label: 'Pausada' },
  { id: 'cancelada', label: 'Cancelada' },
]

/* ───────────────────────── Grau hierárquico (cargo) ─────────────────────── */

export type GrauHierarquico =
  | 'Diretoria e C-Level'
  | 'Gerência'
  | 'Coordenação e liderança'
  | 'Analistas e especialistas'
  | 'Operacional e assistência'

const GRAUS: GrauHierarquico[] = [
  'Diretoria e C-Level',
  'Gerência',
  'Coordenação e liderança',
  'Analistas e especialistas',
  'Operacional e assistência',
]

const GRAUCOL = ['#26356E', '#2A4E8C', '#16A085', '#E67E22', '#5b6472']

/** Classifica o cargo no grau hierárquico (regex portada do protótipo). */
export function grauNivel(cargo: string | null | undefined): GrauHierarquico {
  const c = (cargo ?? '').toLowerCase()
  if (/diretor|diretora|\bhead\b|ceo|cfo|cro|chief|presidente|s[óo]cio/.test(c)) {
    return 'Diretoria e C-Level'
  }
  if (/gerente/.test(c)) return 'Gerência'
  if (/coordenador|coordenadora|l[íi]der|supervisor|gestor t[áa]tico/.test(c)) {
    return 'Coordenação e liderança'
  }
  if (
    /analista|consultor|consultora|consultoria|especialista|desenvolvedor|copywriter|social media|storymaker|filmmaker|filmaker|videomaker|video maker|gestor|automa[çc]|designer/.test(c)
  ) {
    return 'Analistas e especialistas'
  }
  return 'Operacional e assistência'
}

/* ───────────────────────── Modelo agregado do relatório ─────────────────── */

export interface PeopleModelo {
  periodoLabel: string
  emitidoEm: string
  /** O mês analisado, 'AAAA-MM'. */
  mes: string
  /**
   * É o mês corrente? Nele o quadro é o de HOJE; num mês passado, o quadro é
   * reconstruído para o último dia dele (ver `agregarPeople`).
   */
  mesAtual: boolean
  /** Os meses que o seletor oferece, do mais recente ao mais antigo ('AAAA-MM'). */
  mesesDisponiveis: string[]
  /** A entrevista de desligamento em pizzas, por mês — a tela escolhe o período. */
  desligamentos: AnaliseDesligamento
  headcount: number
  /** Quadro no início do mês vigente (fim do mês anterior). */
  hc0: number
  /** Quadro hoje. */
  hcN: number
  dHc: number
  dHcPct: string
  /** Admissões do mês vigente (o "período" do relatório é o mês). */
  admPer: number
  /** Desligamentos do mês vigente. */
  exitPer: number
  /**
   * Quem está por trás de `admPer` e `exitPer`, em ordem alfabética: a tela
   * abre a lista no clique do número. Mesmo recorte das contagens — quem
   * entrou e saiu no mesmo mês aparece nas duas.
   */
  admNomes: string[]
  exitNomes: string[]
  /**
   * Turnover MENSAL em %, com uma casa: desligamentos do mês ÷ quadro médio do
   * mês, (hc0 + hcN) / 2.
   */
  taxaTurn: number
  tenAvg: number
  /** Histórico do quadro mês a mês (até 18 meses) — contexto, não soma. */
  serie: PontoSerie[]
  setItems: ItemGrafico[]
  perfItems: ItemGrafico[]
  perfN: number
  genItems: ItemGrafico[]
  idadeMedia: number | null
  grauItems: ItemGrafico[]
  nLideres: number
  nLiderados: number
  leadItems: ItemGrafico[]
  spanLid: number
  /** Turnover mensal (`v`, em %) de cada um dos últimos 12 meses. */
  turnMonths: BarraVertical[]
  /** Desligamentos do mês vigente — a base de `motItems` e `faixaItems`. */
  totalDesligados: number
  motItems: ItemGrafico[]
  faixaItems: ItemGrafico[]
  /**
   * Soma da folha. `null` = OMITIDO por papel (líder não vê dinheiro);
   * `0` = autorizado, mas nenhuma ficha tem valor informado. A distinção é o
   * que faz a tela esconder a seção sem precisar de flag separada.
   */
  folhaTotal: number | null
  folhaN: number
  folhaSet: ItemGrafico[]
  /** Vagas abertas HOJE, com a abertura que tiverem. */
  vagasAbertas: number
  /** Vagas preenchidas no mês; `diasPreenchimento` é a média delas. */
  vagasFechadas: number
  /** Candidaturas recebidas no mês; `funilItems` é o recorte delas por vaga. */
  candidaturas: number
  diasPreenchimento: number | null
  etapaItems: ItemGrafico[]
  funilItems: ItemGrafico[]
  /** Metas com prazo (`data_venc`) no mês vigente. */
  metasTotal: number
  metasCumpridas: number
  metasTaxa: number | null
  /** Metas dos PDIs ativos — o plano não tem mês, mas tem vigência. */
  pdiTotal: number
  pdiConcluidas: number
  /** Profilers aplicados no mês, entre os ativos. */
  profilers: number
  pesquisasAtivas: number
  /** Respostas do mês; participantes, adesão, eNPS e média saem delas. */
  respostasTotal: number
  participantes: number
  adesao: number
  /** null quando não há pergunta de escala 0–10 respondida no mês (mostrar '—'). */
  enps: number | null
  mediaEscalas: number | null
}

/**
 * Agrega todas as fontes no modelo do relatório (função pura).
 *
 * O período é o MÊS DE `hoje`, até hoje — ou, com `mes` ('AAAA-MM'), o mês
 * escolhido no seletor da tela. Ver "MÊS PASSADO" abaixo. O que é fluxo (entrou, saiu, fechou,
 * chegou, venceu, respondeu) conta só o que aconteceu nele; o que é foto
 * (quadro, composição, folha, vagas abertas) é o estado de hoje, que já é o do
 * mês. Somar a história inteira fazia os números só crescerem e não
 * responderem "como foi este mês" — o turnover chegou a 113%.
 *
 * Os dois gráficos de série (evolução do quadro e turnover mensal) seguem com
 * histórico: cada ponto é um mês, não um acumulado, e é o que dá contexto ao
 * número do mês. A série do quadro vai de `max(primeira admissão, mês − 17)`.
 *
 * MÊS PASSADO. Fluxos e séries só trocam de mês. A FOTO não pode ser a de hoje
 * — "43 ativos" ao lado das admissões de agosto mentiria —, e o quadro é
 * reconstruído para o último dia do mês pelas datas de admissão e de
 * desligamento, na mesma régua mensal de `quadroAte`. Quem estava no quadro
 * sai certo; setor, cargo, gênero e valor mensal são os de HOJE, porque o banco
 * não guarda o histórico deles. Vagas abertas, pipeline por etapa, PDIs
 * vigentes e pesquisas ativas também não têm data de quando mudaram de estado:
 * seguem como a foto de hoje, e a tela diz isso.
 */
export function agregarPeople(f: PeopleFontes, hoje: string, mes?: string): PeopleModelo {
  const kHoje = chaveMes(hoje) ?? 0
  /** O mês analisado. Sem `mes`, ou com um que não seja passado, é o de hoje. */
  const kRef = Math.min(mes != null ? (chaveMes(mes) ?? kHoje) : kHoje, kHoje)
  const mesAtual = kRef === kHoje
  /** A data da foto: hoje no mês corrente; o último dia dele num mês passado. */
  const ref = mesAtual ? hoje : ultimoDiaDaChave(kRef)

  /**
   * O nome como ele vai para o tooltip.
   *
   * Cadastro sem nome preenchido é estado possível, e devolver string vazia
   * deixaria uma linha em branco na lista — pior que dizer que falta o dado.
   */
  const nomeDe = (p: { nome: string | null }): string => (p.nome ?? '').trim() || 'Sem nome'
  const emOrdem = (nomes: string[]): string[] => [...nomes].sort((a, b) => a.localeCompare(b, 'pt-BR'))

  const desligPor: Record<string, DesligamentoRow> = {}
  for (const d of f.desligamentos) desligPor[d.user_id] = d
  const fichaPor: Record<string, FichaRow> = {}
  for (const fi of f.fichas) fichaPor[fi.user_id] = fi

  /** Ativo HOJE = profile SEM linha em `desligamentos`. */
  const ativosHoje = f.perfis.filter((p) => !desligPor[p.id])
  const desligados = f.perfis.filter((p) => desligPor[p.id])

  /**
   * No quadro ao fim do mês `k` — a mesma régua de `quadroAte`: entrou até o
   * mês e não saiu até ele. Quem saiu SEM data não tem mês onde ser posto e
   * fica fora, como no quadro de hoje; o ativo sem data de contrato conta desde
   * sempre, como na série.
   */
  const noQuadroAoFimDe = (p: PerfilRow, k: number): boolean => {
    const kAdm = chaveMes(p.data_contrato)
    const d = desligPor[p.id]
    if (d == null) return kAdm == null || kAdm <= k
    const kSai = chaveMes(d.data)
    if (kSai == null || kSai <= k) return false
    return (kAdm ?? kSai) <= k
  }

  /**
   * O quadro da FOTO. No mês corrente é o de hoje, exatamente como sempre foi;
   * num mês passado, o do último dia dele.
   */
  const ativos = mesAtual ? ativosHoje : f.perfis.filter((p) => noQuadroAoFimDe(p, kRef))
  const ativoIds = new Set(ativos.map((p) => p.id))
  const headcount = ativos.length

  /* Evolução do quadro: admissões (data_contrato) − saídas (desligamentos.data). */
  const hv: number[] = []
  const ev: number[] = []
  let ativosSemData = 0
  for (const p of ativosHoje) {
    const k = chaveMes(p.data_contrato)
    if (k != null) hv.push(k)
    else ativosSemData++
  }
  for (const p of desligados) {
    const kSai = chaveMes(desligPor[p.id]?.data)
    const kAdm = chaveMes(p.data_contrato) ?? kSai
    if (kSai != null) ev.push(kSai)
    if (kAdm != null) hv.push(kAdm)
  }
  const minK = hv.length ? Math.min(...hv) : kHoje
  const startK = Math.max(Math.min(minK, kRef), kRef - 17)
  // Ativos sem data de contrato contam como presentes desde o início da série.
  for (let i = 0; i < ativosSemData; i++) hv.push(startK)

  /** Quadro ao fim do mês `k`: quem entrou até ele menos quem saiu até ele. */
  const quadroAte = (k: number): number =>
    hv.filter((x) => x <= k).length - ev.filter((x) => x <= k).length

  /**
   * Turnover do mês `k`, em % com uma casa: saídas do mês ÷ quadro médio do
   * mês. O quadro médio é (início + fim) / 2, e o início é o fim do mês
   * anterior — dividir pelo quadro de um ponto só puniria o mês que contratou
   * ou desligou muito.
   */
  const turnoverDoMes = (k: number): number => {
    const medio = (quadroAte(k - 1) + quadroAte(k)) / 2
    const saidas = ev.filter((x) => x === k).length
    return medio > 0 ? Math.round((saidas / medio) * 1000) / 10 : 0
  }

  /** A data (ISO, ou timestamptz) cai no mês analisado? */
  const noMes = (iso: string | null | undefined): boolean => chaveMes(iso) === kRef

  const serie: PontoSerie[] = []
  for (let k = startK; k <= kRef; k++) serie.push({ label: rotuloChave(k), v: quadroAte(k) })

  /* Movimentação do mês analisado. */
  const hc0 = quadroAte(kRef - 1)
  const hcN = quadroAte(kRef)
  const dHc = hcN - hc0
  const dHcPct = hc0 ? `${dHc >= 0 ? '+' : ''}${Math.round((dHc / hc0) * 100)}%` : '—'
  const admPer = f.perfis.filter((p) => noMes(p.data_contrato)).length
  const desligadosDoMes = desligados.filter((p) => noMes(desligPor[p.id]?.data))
  const exitPer = desligadosDoMes.length
  const admNomes = emOrdem(f.perfis.filter((p) => noMes(p.data_contrato)).map(nomeDe))
  const exitNomes = emOrdem(desligadosDoMes.map(nomeDe))
  const totalDesligados = exitPer
  const taxaTurn = turnoverDoMes(kRef)

  /* Tempo médio de casa dos ativos (meses). */
  const posses: number[] = []
  for (const p of ativos) if (p.data_contrato) posses.push(mesesEntre(p.data_contrato, ref))
  const tenAvg = posses.length ? Math.round(posses.reduce((s, x) => s + x, 0) / posses.length) : 0

  /* Composição por setor (quadro ativo). */
  const setNomes = new Map<string, string[]>()
  for (const p of ativos) {
    const s = p.setor?.trim() || 'Não informado'
    setNomes.set(s, [...(setNomes.get(s) ?? []), nomeDe(p)])
  }
  const setItems: ItemGrafico[] = [...setNomes.entries()]
    .map(([label, nomes], i) => ({
      label,
      value: nomes.length,
      color: PAL[i % PAL.length],
      pessoas: emOrdem(nomes),
    }))
    .sort((a, b) => b.value - a.value)

  /* Perfil comportamental (Sólides) dos ativos. */
  const perf: Record<string, string[]> = { Executor: [], Comunicador: [], Planejador: [], Analista: [] }
  const nomePorId = new Map(f.perfis.map((p) => [p.id, nomeDe(p)]))
  let perfN = 0
  for (const s of f.solides) {
    if (!ativoIds.has(s.user_id)) continue
    const p = (s.perfil ?? '').trim().toLowerCase()
    const chave = p.startsWith('exec')
      ? 'Executor'
      : p.startsWith('comu')
        ? 'Comunicador'
        : p.startsWith('plan')
          ? 'Planejador'
          : p.startsWith('anal')
            ? 'Analista'
            : null
    if (chave) {
      perf[chave].push(nomePorId.get(s.user_id) ?? 'Sem nome')
      perfN++
    }
  }
  const perfItems: ItemGrafico[] = ['Executor', 'Comunicador', 'Planejador', 'Analista'].map(
    (k) => ({ label: k, value: perf[k].length, color: PERFCOL[k], pessoas: emOrdem(perf[k]) }),
  )

  /* Profilers aplicados no mês (teste_resultados, teste = 'perfil', entre ativos). */
  const profilers = f.testes.filter(
    (t) => t.teste === 'perfil' && ativoIds.has(t.user_id) && noMes(t.updated_at),
  ).length

  /* Gênero (só existe em fichas; sem ficha → 'Não informado'). */
  const genNomes: Record<string, string[]> = {}
  for (const p of ativos) {
    const bruto = (fichaPor[p.id]?.genero ?? '').trim().toLowerCase()
    let g: string
    if (!bruto || bruto.includes('inform') || bruto.startsWith('prefiro')) g = 'Não informado'
    else if (bruto.startsWith('f')) g = 'Feminino'
    else if (bruto.startsWith('m')) g = 'Masculino'
    else g = 'Outro'
    genNomes[g] = [...(genNomes[g] ?? []), nomeDe(p)]
  }
  const genItems: ItemGrafico[] = ['Feminino', 'Masculino', 'Outro', 'Não informado']
    .map((g) => ({
      label: g,
      value: (genNomes[g] ?? []).length,
      color: GENCOL[g],
      pessoas: emOrdem(genNomes[g] ?? []),
    }))
    .filter((x) => x.value > 0)

  /* Idade média dos ativos (fichas.nascimento). */
  const idades: number[] = []
  for (const p of ativos) {
    const nasc = fichaPor[p.id]?.nascimento
    if (nasc) idades.push(mesesEntre(nasc, ref) / 12)
  }
  const idadeMedia = idades.length
    ? Math.round(idades.reduce((s, x) => s + x, 0) / idades.length)
    : null

  /* Grau hierárquico e liderança (líder = C-Level, Gerência e Coordenação). */
  const grauCnt: Record<GrauHierarquico, number> = {
    'Diretoria e C-Level': 0,
    'Gerência': 0,
    'Coordenação e liderança': 0,
    'Analistas e especialistas': 0,
    'Operacional e assistência': 0,
  }
  for (const p of ativos) grauCnt[grauNivel(p.cargo)]++
  const grauItems: ItemGrafico[] = GRAUS.map((g, i) => ({
    label: g,
    value: grauCnt[g],
    color: GRAUCOL[i],
  })).filter((x) => x.value > 0)
  const nLideres =
    grauCnt['Diretoria e C-Level'] + grauCnt['Gerência'] + grauCnt['Coordenação e liderança']
  const nLiderados = headcount - nLideres
  // A mesma régua do gráfico de grau hierárquico: líder = C-Level, Gerência e
  // Coordenação. Os dois números saem da MESMA contagem para não divergirem.
  const ehLideranca = (p: PerfilRow): boolean =>
    grauNivel(p.cargo) !== 'Analistas e especialistas' &&
    grauNivel(p.cargo) !== 'Operacional e assistência'
  const leadItems: ItemGrafico[] = [
    {
      label: 'Líderes',
      value: nLideres,
      color: '#2A4E8C',
      pessoas: emOrdem(ativos.filter(ehLideranca).map(nomeDe)),
    },
    {
      label: 'Liderados',
      value: nLiderados,
      color: '#C79A2E',
      pessoas: emOrdem(ativos.filter((p) => !ehLideranca(p)).map(nomeDe)),
    },
  ]
  const spanLid = nLideres ? Math.round((nLiderados / nLideres) * 10) / 10 : 0

  /* Turnover mensal dos últimos 12 meses; a coluna ainda diz quem saiu. */
  const turnMonths: BarraVertical[] = []
  for (let k = kRef - 11; k <= kRef; k++) {
    const doMes = desligados.filter((p) => chaveMes(desligPor[p.id]?.data ?? null) === k)
    turnMonths.push({
      label: rotuloChave(k),
      v: turnoverDoMes(k),
      color: '#C0392B',
      pessoas: emOrdem(doMes.map(nomeDe)),
    })
  }

  /* Motivo de saída de quem saiu no mês (só 2 valores no banco). */
  const motCnt = new Map<string, number>()
  const motNomes = new Map<string, string[]>()
  for (const p of desligadosDoMes) {
    const d = desligPor[p.id]
    const rotulo = d.motivo ? (MOTIVO_LABEL[d.motivo] ?? d.motivo) : 'Não informado'
    motCnt.set(rotulo, (motCnt.get(rotulo) ?? 0) + 1)
    motNomes.set(rotulo, [...(motNomes.get(rotulo) ?? []), nomeDe(p)])
  }
  const motItems: ItemGrafico[] = [...motCnt.entries()].map(([label, value], i) => ({
    label,
    value,
    color: PAL[i % PAL.length],
    pessoas: emOrdem(motNomes.get(label) ?? []),
  }))

  /* Tempo de casa de quem saiu no mês (data_contrato → desligamentos.data). */
  const faixa: Record<string, number> = {
    '< 1 mês': 0,
    '1 a 3 meses': 0,
    '3 a 6 meses': 0,
    '6+ meses': 0,
  }
  for (const p of desligadosDoMes) {
    const d = desligPor[p.id]
    if (!p.data_contrato || !d?.data) continue
    const mo = mesesEntre(p.data_contrato, d.data)
    if (mo < 1) faixa['< 1 mês']++
    else if (mo < 3) faixa['1 a 3 meses']++
    else if (mo < 6) faixa['3 a 6 meses']++
    else faixa['6+ meses']++
  }
  const faixaItems: ItemGrafico[] = Object.keys(faixa).map((k) => ({
    label: k,
    value: faixa[k],
    color: '#8E44AD',
  }))

  /* Custo de pessoal: soma do valor mensal contratado dos ativos, por setor. */
  let folhaTotal = 0
  let folhaN = 0
  const folhaCnt = new Map<string, number>()
  for (const p of ativos) {
    const v = Number(fichaPor[p.id]?.valor_mensal ?? 0)
    if (!(v > 0)) continue
    folhaTotal += v
    folhaN++
    const s = p.setor?.trim() || 'Não informado'
    folhaCnt.set(s, (folhaCnt.get(s) ?? 0) + v)
  }
  const folhaSet: ItemGrafico[] = [...folhaCnt.entries()]
    .map(([label, value], i) => ({
      label,
      value: Math.round(value * 100) / 100,
      color: PAL[i % PAL.length],
    }))
    .sort((a, b) => b.value - a.value)

  /*
   * Recrutamento. As abertas são a foto de hoje (o pipeline atual); fechada no
   * mês é a preenchida no mês, e o funil conta só as candidaturas do mês.
   */
  const abertas = f.vagas.filter((v) => v.status === 'aberta')
  const fechadas = f.vagas.filter((v) => v.status === 'fechada' && noMes(v.preenchimento))
  const candidaturasDoMes = f.candidaturas.filter((c) => noMes(c.created_at))
  const diasFechamento: number[] = []
  for (const v of fechadas) {
    if (v.abertura && v.preenchimento) diasFechamento.push(diffDias(v.abertura, v.preenchimento))
  }
  const diasPreenchimento = diasFechamento.length
    ? Math.round(diasFechamento.reduce((s, x) => s + x, 0) / diasFechamento.length)
    : null
  // O cargo é o nome da vaga (não existe título à parte): é o que o clique na
  // barra da etapa lista. `cargo` é not null no banco; o fallback cobre o vazio.
  const cargoDaVaga = (v: VagaRow): string => v.cargo?.trim() || 'Vaga sem cargo'
  const etapaItems: ItemGrafico[] = ETAPAS.map((e, i) => {
    const daEtapa = abertas.filter((v) => v.etapa === e.id)
    return {
      label: e.label,
      value: daEtapa.length,
      color: PAL[i % PAL.length],
      pessoas: emOrdem(daEtapa.map(cargoDaVaga)),
    }
  }).filter((x) => x.value > 0)
  const candPorVaga = new Map<string, number>()
  for (const c of candidaturasDoMes) candPorVaga.set(c.vaga_id, (candPorVaga.get(c.vaga_id) ?? 0) + 1)
  const vagaPor = new Map(f.vagas.map((v) => [v.id, v]))
  const funilItems: ItemGrafico[] = [...candPorVaga.entries()]
    .map(([vagaId, value]) => ({
      label: vagaPor.get(vagaId)?.cargo?.trim() || 'Vaga removida',
      value,
      color: '#2A4E8C',
    }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 8)

  /*
   * Metas e desenvolvimento. A meta é do mês em que vence. A meta de PDI não
   * tem data própria: o recorte "de agora" dela é o plano estar ativo — os
   * planos encerrados de ciclos passados eram o acumulado.
   */
  const metasDoMes = f.metas.filter((m) => noMes(m.data_venc))
  const metasTotal = metasDoMes.length
  const metasCumpridas = metasDoMes.filter((m) => m.status === 'cumprida').length
  const metasTaxa = metasTotal ? Math.round((metasCumpridas / metasTotal) * 100) : null
  const planosAtivos = new Set(f.pdiPlanos.filter((p) => p.status === 'ativo').map((p) => p.id))
  const pdiMetasVigentes = f.pdiMetas.filter((m) => planosAtivos.has(m.pdi_id))
  const pdiTotal = pdiMetasVigentes.length
  const pdiConcluidas = pdiMetasVigentes.filter((m) => m.status === 'concluida').length

  /*
   * Clima & eNPS: só as respostas dadas no mês. Os itens penduram na resposta,
   * e saem por ela — senão a nota de uma pesquisa antiga puxaria o eNPS do mês.
   */
  const pesquisasAtivas = f.pesquisas.filter((p) => p.status === 'ativa').length
  const respostasDoMes = f.respostas.filter((r) => noMes(r.created_at))
  const respostasDoMesIds = new Set(respostasDoMes.map((r) => r.id))
  const respostasTotal = respostasDoMes.length
  const participantes = new Set(respostasDoMes.map((r) => r.user_id)).size
  const adesao = headcount ? Math.round((participantes / headcount) * 100) : 0
  const perguntaPor = new Map(f.perguntas.map((q) => [q.id, q]))
  let pro = 0
  let det = 0
  let nEnps = 0
  let somaEsc = 0
  let nEsc = 0
  for (const item of f.itens) {
    if (!respostasDoMesIds.has(item.resposta_id)) continue
    const q = perguntaPor.get(item.pergunta_id)
    if (!q || q.tipo !== 'escala' || item.valor_num == null) continue
    const v = Number(item.valor_num)
    somaEsc += v
    nEsc++
    // eNPS: só perguntas de escala 0–10 (promotores ≥ 9, detratores ≤ 6).
    if ((q.escala_min ?? 0) === 0 && q.escala_max === 10) {
      nEnps++
      if (v >= 9) pro++
      else if (v <= 6) det++
    }
  }
  const enps = nEnps ? Math.round(((pro - det) / nEnps) * 100) : null
  const mediaEscalas = nEsc ? Math.round((somaEsc / nEsc) * 10) / 10 : null

  const [anoRef, mesRef, diaRef] = ref.split('-')
  const periodoLabel = mesAtual
    ? `${MESES_CHEIOS[Number(mesRef) - 1]} de ${anoRef} (até ${diaRef}/${mesRef})`
    : `${MESES_CHEIOS[Number(mesRef) - 1]} de ${anoRef}`

  // Do mês corrente para trás, até a primeira admissão — e no máximo
  // `MESES_NO_SELETOR`: antes de existir alguém no quadro, todo mês é zero.
  const mesesDisponiveis: string[] = []
  for (let k = kHoje; k >= Math.max(Math.min(minK, kHoje), kHoje - MESES_NO_SELETOR + 1); k--) {
    mesesDisponiveis.push(isoDaChave(k))
  }

  return {
    periodoLabel,
    emitidoEm: formatarData(hoje),
    mes: isoDaChave(kRef),
    mesAtual,
    mesesDisponiveis,
    desligamentos: analisarDesligamentos(f.saida, nomePorId),
    headcount,
    hc0,
    hcN,
    dHc,
    dHcPct,
    admPer,
    exitPer,
    admNomes,
    exitNomes,
    taxaTurn,
    tenAvg,
    serie,
    setItems,
    perfItems,
    perfN,
    genItems,
    idadeMedia,
    grauItems,
    nLideres,
    nLiderados,
    leadItems,
    spanLid,
    turnMonths,
    totalDesligados,
    motItems,
    faixaItems,
    folhaTotal,
    folhaN,
    folhaSet,
    vagasAbertas: abertas.length,
    vagasFechadas: fechadas.length,
    candidaturas: candidaturasDoMes.length,
    diasPreenchimento,
    etapaItems,
    funilItems,
    metasTotal,
    metasCumpridas,
    metasTaxa,
    pdiTotal,
    pdiConcluidas,
    profilers,
    pesquisasAtivas,
    respostasTotal,
    participantes,
    adesao,
    enps,
    mediaEscalas,
  }
}
