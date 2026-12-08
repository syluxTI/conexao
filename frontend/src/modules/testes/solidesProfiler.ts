/**
 * Leitura do Relatório Comportamental do Sólides Profiler (modelo REGULAR).
 *
 * ESTE ARQUIVO É A FONTE DA VERDADE. Ele é copiado literalmente para os dois
 * backends, porque a produção roda a Edge Function (Deno) e o `backend/`
 * Express não tem suíte de testes — a suíte do projeto só roda no frontend, e
 * um parser de PDF é o código com mais regressão silenciosa possível para
 * ficar sem teste. Mudou aqui, copie nos dois e confira:
 *   diff backend/src/modules/testes/solidesProfiler.ts \
 *        supabase/functions/api/modules/testes/solidesProfiler.ts
 *
 * Por isso o arquivo é AUTOCONTIDO: nada de importar de `shared/`, que não
 * existe do lado dos backends. `chaveNome` é repetida aqui de propósito.
 *
 * ─────────────────────────────────────────────────────────────────────────
 * POR QUE GEOMETRIA E NÃO ORDEM DE LEITURA
 *
 * O relatório é HTML→PDF gerado por Chromium/Skia. Na ordem em que o pdf.js
 * entrega os itens, os títulos de seção saem DEPOIS dos parágrafos deles, e a
 * página de competências vem como dois blocos separados (os 20 rótulos, e
 * depois os 20 níveis). Casar por ordem funciona por acaso e quebra em
 * silêncio — gravando o nível de uma competência em outra.
 *
 * Medi a geometria real com `pdftotext -bbox-layout`: entre competências
 * consecutivas há 33,01 pt, e entre o centro do rótulo e o centro do nível
 * dele, 8,49 pt. Uma margem de 4x. Casar por proximidade vertical é seguro
 * com folga, e sobrevive a qualquer reordenação.
 *
 * ARMADILHA: cada relatório repete os rótulos de competência em DUAS páginas
 * — a do gráfico repete 11 deles no mesmo formato `N Nome`. Varrer o
 * documento inteiro encontra 31 rótulos, não 20. Toda extração é escopada à
 * página que contém o título da seção.
 */

/* ─────────────────────────────── Geometria ─────────────────────────────── */

/** Item de texto com origem no TOPO-esquerdo da página (o adaptador inverte o y do pdf.js). */
export interface ItemTexto {
  texto: string
  x: number
  y: number
  largura: number
  altura: number
}

export interface PaginaPdf {
  numero: number
  largura: number
  altura: number
  itens: ItemTexto[]
}

/** Erro de leitura do relatório — o controller traduz em 422 com esta mensagem. */
export class ProfilerInvalido extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ProfilerInvalido'
  }
}

/* ──────────────────────────── Catálogos fechados ───────────────────────── */

export const PERFIS = ['Executor', 'Comunicador', 'Planejador', 'Analista'] as const

/** As 20 competências, na ordem numerada do relatório. */
export const COMPETENCIAS = [
  'Tolerância',
  'Planejamento',
  'Empatia',
  'Capacidade de ouvir',
  'Concentração',
  'Condescendência',
  'Perfil Técnico',
  'Organização',
  'Detalhismo',
  'Rigorosidade',
  'Orientado por resultado',
  'Multitarefas',
  'Automotivação',
  'Proatividade',
  'Dinamismo',
  'Dominância',
  'Extroversão',
  'Relacionamento interpessoal',
  'Sociabilidade',
  'Orientado por relacionamento',
] as const

/** As 13 áreas de talento, na ordem numerada do relatório. */
export const TALENTOS = [
  'Comandante',
  'Competidor',
  'Administrador',
  'Motivador',
  'Vendedor',
  'Diplomata',
  'Aconselhador',
  'Atendente',
  'Professoral',
  'Técnico',
  'Especialista',
  'Estrategista',
  'Controlador',
] as const

/* ──────────────────────────────── Escala ───────────────────────────────── */

const NIVEL_RE = /^(EXTREMAMENTE |MUITO |NORMAL )?(ALT|BAIX)[AO]$/

/**
 * Nível textual → escore 1..8; 0 quando está fora do vocabulário.
 *
 * `NORMAL ALTA` e `NORMAL ALTO` são o MESMO nível: a flexão concorda com o
 * substantivo ("Tolerância" alta, "Planejamento" alto), não com a intensidade.
 */
export function escoreDoNivel(nivel: string): number {
  const m = NIVEL_RE.exec(normalizarEspacos(nivel).toUpperCase())
  if (m == null) return 0
  const prefixo = (m[1] ?? '').trim()
  if (m[2] === 'ALT') {
    return prefixo === 'EXTREMAMENTE' ? 8 : prefixo === 'MUITO' ? 7 : prefixo === 'NORMAL' ? 5 : 6
  }
  return prefixo === 'EXTREMAMENTE' ? 1 : prefixo === 'MUITO' ? 2 : prefixo === 'NORMAL' ? 4 : 3
}

/** Escore a partir do qual a competência conta como força natural. */
const ESCORE_FORCA = 6
/** Escore até o qual a competência conta como ponto de atenção. */
const ESCORE_ATENCAO = 4
/** Teto de pontos de atenção: uma lista de 10 não é prioridade de PDI, é inventário. */
const MAX_ATENCAO = 5
/** Piso de forças, para quem não tem nenhuma competência acima da faixa normal. */
const MIN_FORCAS = 3

/* ──────────────────────────────── Extração ─────────────────────────────── */

export interface ItemAvaliado {
  nome: string
  nivel: string
  escore: number
}

export interface ProfilerExtraido {
  nome: string
  email: string
  modelo: string
  /** Como o relatório escreve — PODE SER COMPOSTO ("Comunicador Executor"). */
  perfil: string
  /** Primeiro token do perfil; nos 40 relatórios medidos, sempre o maior fator. */
  perfilDominante: string
  /** Data em que o profiler foi RESPONDIDO, ISO `aaaa-mm-dd`. */
  realizadoEm: string
  fatores: Record<string, number>
  fatoresExatos: Record<string, number>
  competencias: ItemAvaliado[]
  talentos: ItemAvaliado[]
  /**
   * O nome ou o e-mail perderam algum caractere na extração (ver `PERDIDO`).
   * Os dados do diagnóstico continuam íntegros — eles casam contra catálogo
   * fechado. Serve para a tela avisar o RH de que a pista de identificação
   * está furada e a conferência importa mais nesta linha.
   */
  textoIncompleto: boolean
}

function normalizarEspacos(s: string): string {
  return s.replace(/ /g, ' ').replace(/\s+/g, ' ').trim()
}

/**
 * Caractere de substituição (U+FFFD): aqui havia um caractere que o extrator
 * não conseguiu decodificar.
 *
 * Os relatórios usam ligadura tipográfica — o "fi" de "Perfil" e de "Profiler"
 * é um glifo único — e o pdf.js não consegue mapeá-la de volta para texto em
 * NENHUMA configuração (testei com e sem `disableFontFace`, com e sem
 * `useSystemFonts`, e com os dados de fonte padrão do pdfjs-dist completo).
 * Ele devolve U+0000, e o adaptador converte nisto. São 1060 ocorrências nos
 * 40 relatórios medidos.
 *
 * O MuPDF lê certo, mas é AGPL-3.0 — inviável numa aplicação proprietária
 * acessada em rede. Então a saída é conviver: marcar o buraco em vez de fingir
 * que não houve, e reconstruir só onde o catálogo fechado permite PROVAR qual
 * era a palavra.
 */
const PERDIDO = '�'

function escaparRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Casa um texto (que pode ter caracteres perdidos) contra um catálogo fechado.
 *
 * Devolve a entrada do catálogo apenas quando UMA casa: duas casando significa
 * que reconstruir seria adivinhar. Por isso `null` cobre tanto "nenhuma"
 * quanto "mais de uma" — nos dois casos o parser recusa.
 */
function doCatalogo(texto: string, catalogo: readonly string[]): string | null {
  if (catalogo.includes(texto)) return texto
  if (!texto.includes(PERDIDO)) return null
  // Uma ligadura vale por 2 ou 3 letras (fi, fl, ffi, ffl); 1 cobre o caso de
  // um glifo solto qualquer.
  const padrao = texto.split(PERDIDO).map(escaparRegex).join('.{1,3}')
  const re = new RegExp(`^${padrao}$`)
  const casam = catalogo.filter((c) => re.test(c))
  return casam.length === 1 ? casam[0] : null
}

const centroX = (i: ItemTexto): number => i.x + i.largura / 2

/**
 * Linha reconstruída: o texto já juntado e a caixa que envolve os itens dela.
 * Tem a mesma forma de `ItemTexto` de propósito, para as primitivas de
 * proximidade servirem aos dois.
 */
type Linha = ItemTexto

/**
 * Linha de base do item, medida a partir do topo da página.
 *
 * É por ela que as linhas se agrupam, e NÃO pelo centro visual. O pdf.js
 * entrega o espaço entre palavras como um item de ALTURA ZERO: ele tem a mesma
 * linha de base do texto ao lado, mas um "topo" a meia altura de distância.
 * Agrupando pelo centro, todo espaço da página cai numa linha só deles, as
 * palavras se colam, e "Modelo de Relatório: REGULAR" vira
 * "Modelo de Relatório : REGULAR" — foi assim que 39 dos 40 relatórios foram
 * recusados na primeira tentativa.
 *
 * Como itens da mesma linha partilham a base EXATAMENTE, a tolerância pode ser
 * apertada, o que é mais seguro do que um centro com tolerância folgada.
 */
const linhaDeBase = (i: ItemTexto): number => i.y + i.altura

/**
 * Reconstrói as linhas da página: agrupa itens pela linha de base, ordena cada
 * grupo por x e junta o texto respeitando os vãos.
 *
 * Trabalhar com a LINHA e não com o item solto é o que torna o parser
 * indiferente a quanto o extrator fragmenta o texto — e isso não é contrato de
 * nenhuma biblioteca. Um nível como "NORMAL ALTA" pode chegar como um item ou
 * como dois; o e-mail chega em três pedaços.
 */
function agruparPorBase(itens: ItemTexto[], tolerancia = 2): ItemTexto[][] {
  const ordenados = [...itens].sort((a, b) => linhaDeBase(a) - linhaDeBase(b))
  const grupos: ItemTexto[][] = []
  for (const item of ordenados) {
    const ultimo = grupos[grupos.length - 1]
    if (ultimo != null && Math.abs(linhaDeBase(ultimo[0]) - linhaDeBase(item)) <= tolerancia) {
      ultimo.push(item)
    } else {
      grupos.push([item])
    }
  }
  return grupos.map((g) => [...g].sort((a, b) => a.x - b.x))
}

/** Une itens já ordenados por x numa Linha: caixa envolvente + texto juntado. */
function comporLinha(ordenados: ItemTexto[]): Linha {
  const x = Math.min(...ordenados.map((i) => i.x))
  const y = Math.min(...ordenados.map((i) => i.y))
  const xMax = Math.max(...ordenados.map((i) => i.x + i.largura))
  const yMax = Math.max(...ordenados.map((i) => i.y + i.altura))
  return { texto: juntarComVaos(ordenados), x, y, largura: xMax - x, altura: yMax - y }
}

function linhasDaPagina(itens: ItemTexto[], tolerancia = 2): Linha[] {
  return agruparPorBase(itens, tolerancia).map(comporLinha)
}

/**
 * Quebra uma linha em CÉLULAS, separadas por vão largo.
 *
 * Existe porque uma "linha" nem sempre é uma frase: os quatro rótulos de fator
 * partilham a mesma linha de base, e reconstruir a linha inteira daria
 * "Executor Comunicador Planejador Analista" — perdendo justamente a coluna.
 * Ao mesmo tempo, o pdf.js parte "Executor" em "E" + "xecutor", então também
 * não dá para trabalhar item a item.
 *
 * O limiar é o próprio corpo da fonte: vão entre colunas mede ~59 pt para
 * corpo 15; vão entre palavras da mesma célula, ~4 pt; e a quebra da capitular,
 * zero. Uma ordem de grandeza de folga dos dois lados.
 */
function celulasDaLinha(ordenados: ItemTexto[]): Linha[] {
  const corpo = Math.max(...ordenados.map((i) => i.altura), 0)
  const limiar = corpo > 0 ? corpo : 8
  const celulas: ItemTexto[][] = []
  let fimAnterior: number | null = null
  for (const item of ordenados) {
    // Um item que é só espaço em branco e ocupa mais que o corpo da fonte NÃO
    // é espaçamento entre palavras: é o vão entre colunas, materializado. O
    // pdf.js às vezes o entrega como item, às vezes como buraco — os dois
    // casos têm que separar igual, senão os quatro fatores viram uma célula só.
    if (item.texto.trim() === '' && item.largura > limiar) {
      fimAnterior = item.x + item.largura
      celulas.push([])
      continue
    }
    if (fimAnterior != null && item.x - fimAnterior > limiar) celulas.push([])
    if (celulas.length === 0) celulas.push([])
    celulas[celulas.length - 1].push(item)
    fimAnterior = item.x + item.largura
  }
  return celulas.filter((c) => c.length > 0).map(comporLinha)
}

/**
 * Junta os itens de uma linha inserindo espaço só onde há vão de verdade.
 *
 * Não dá para juntar sempre com espaço (quebraria "Relatório" + ":" em
 * "Relatório :") nem sempre sem (colaria palavras que vieram em itens
 * separados sem um item de espaço no meio). O critério é geométrico: um vão
 * maior que 15% do corpo da fonte é separação de palavra; menos que isso é
 * espaçamento entre letras.
 */
function juntarComVaos(ordenados: ItemTexto[]): string {
  const corpo = Math.max(...ordenados.map((i) => i.altura), 0)
  const limiar = corpo > 0 ? corpo * 0.15 : 0.5
  let texto = ''
  let fimAnterior: number | null = null
  for (const item of ordenados) {
    const precisaEspaco =
      fimAnterior != null &&
      item.x - fimAnterior > limiar &&
      !/\s$/.test(texto) &&
      !/^\s/.test(item.texto)
    texto += (precisaEspaco ? ' ' : '') + item.texto
    fimAnterior = item.x + item.largura
  }
  return normalizarEspacos(texto)
}

/** Página cuja alguma LINHA contém o marcador; `null` se nenhuma contiver. */
function paginaCom(paginas: PaginaPdf[], marcador: string): PaginaPdf | null {
  const alvo = normalizarEspacos(marcador).toUpperCase()
  return (
    paginas.find((p) => linhasDaPagina(p.itens).some((l) => l.texto.toUpperCase().includes(alvo))) ??
    null
  )
}

function exigirPagina(paginas: PaginaPdf[], marcador: string, secao: string): PaginaPdf {
  const p = paginaCom(paginas, marcador)
  if (p == null) {
    throw new ProfilerInvalido(`Não encontrei a seção ${secao} neste PDF.`)
  }
  return p
}

/* ─────────────────── Bloco 1: identificação (capa) ─────────────────────── */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function lerIdentificacao(paginas: PaginaPdf[]): { nome: string; email: string; modelo: string } {
  const pagina = exigirPagina(paginas, 'Email:', 'de identificação')
  const linhas = linhasDaPagina(pagina.itens)

  const iEmail = linhas.findIndex((l) => /^Email:/i.test(l.texto))
  if (iEmail < 0) throw new ProfilerInvalido('Não encontrei o e-mail na capa do relatório.')

  const email = normalizarEspacos(linhas[iEmail].texto.replace(/^Email:/i, ''))
  // E-mail com buraco é aceito, e só marcado. Recusar o relatório inteiro por
  // causa de uma ligadura no endereço seria jogar fora um laudo perfeitamente
  // legível — o e-mail aqui é pista de casamento, não chave: quem decide de
  // quem é o relatório é o RH, na tela de revisão. Acontece em 1 dos 40.
  if (!email.includes(PERDIDO) && !EMAIL_RE.test(email)) {
    throw new ProfilerInvalido(`O e-mail lido na capa é inválido: "${email}".`)
  }

  // O nome é a linha logo acima do e-mail. A inicial do avatar fica ~35 pt
  // mais acima e não entra: pegamos a linha imediatamente anterior, não a
  // primeira que aparecer.
  const nome = iEmail > 0 ? linhas[iEmail - 1].texto : ''
  if (nome === '') throw new ProfilerInvalido('Não encontrei o nome na capa do relatório.')

  const linhaModelo = linhas.map((l) => l.texto).find((t) => /^Modelo de Relat/i.test(t)) ?? ''
  const modelo = normalizarEspacos(linhaModelo.replace(/^Modelo de Relat[óo]rio:/i, ''))
  if (modelo.toUpperCase() !== 'REGULAR') {
    throw new ProfilerInvalido(
      `Só sei ler o modelo REGULAR do Profiler; este relatório é "${modelo || 'sem modelo'}".`,
    )
  }

  return { nome, email, modelo: 'REGULAR' }
}

/* ────────────────── Bloco 2: perfil predominante e fatores ─────────────── */

const DATA_RE = /^em (\d{2})\/(\d{2})\/(\d{4})$/
const PCT_RE = /^(\d{1,3})[.,](\d{1,2})%$/

function lerPerfilEFatores(paginas: PaginaPdf[]): {
  perfil: string
  perfilDominante: string
  realizadoEm: string
  fatoresExatos: Record<string, number>
} {
  const pagina = exigirPagina(paginas, 'Neste momento', 'do perfil predominante')
  const linhas = linhasDaPagina(pagina.itens)

  const iData = linhas.findIndex((l) => DATA_RE.test(l.texto))
  if (iData < 1) {
    throw new ProfilerInvalido('Não encontrei a data do profiler junto ao perfil predominante.')
  }
  const [, dd, mm, aaaa] = DATA_RE.exec(linhas[iData].texto)!
  const realizadoEm = `${aaaa}-${mm}-${dd}`

  // O perfil é a linha entre "Neste momento, X está:" e "em DD/MM/AAAA".
  const perfil = linhas[iData - 1].texto
  const tokens = perfil.split(' ').filter((t) => t !== '')
  if (tokens.length === 0 || !tokens.every((t) => (PERFIS as readonly string[]).includes(t))) {
    throw new ProfilerInvalido(
      `O perfil predominante lido ("${perfil}") tem termo fora de ${PERFIS.join(', ')}.`,
    )
  }

  // Aqui o trabalho é por CÉLULA, não por linha nem por item: os quatro
  // percentuais partilham a linha de base, então a linha inteira seria
  // "32.80% 24.35% 21.33% 21.53%" e perderia a coluna; e o pdf.js parte
  // "Executor" em "E" + "xecutor", então o item solto também não serve.
  // Percentual e rótulo partilham o centro-x EXATO, e é por ele que casam.
  const celulas = agruparPorBase(pagina.itens).flatMap(celulasDaLinha)

  const percentuais = celulas.filter((c) => PCT_RE.test(c.texto))
  if (percentuais.length !== 4) {
    throw new ProfilerInvalido(
      `Esperava 4 percentuais de fator na página do perfil, encontrei ${percentuais.length}.`,
    )
  }
  // A faixa em y é o que impede casar com o título grande do perfil, que
  // repete um nome de perfil 120 pt acima.
  const rotulos = celulas.filter((c) => (PERFIS as readonly string[]).includes(c.texto))

  const fatoresExatos: Record<string, number> = {}
  for (const pct of percentuais) {
    const perto = rotulos
      .filter((r) => Math.abs(linhaDeBase(r) - linhaDeBase(pct)) <= 40)
      .sort((a, b) => Math.abs(centroX(a) - centroX(pct)) - Math.abs(centroX(b) - centroX(pct)))[0]
    if (perto == null) {
      throw new ProfilerInvalido('Não consegui casar um percentual de fator com o perfil da coluna.')
    }
    const nome = normalizarEspacos(perto.texto)
    if (fatoresExatos[nome] != null) {
      throw new ProfilerInvalido(`Dois percentuais casaram com o mesmo fator (${nome}).`)
    }
    fatoresExatos[nome] = Number(normalizarEspacos(pct.texto).replace('%', '').replace(',', '.'))
  }

  for (const p of PERFIS) {
    if (fatoresExatos[p] == null) throw new ProfilerInvalido(`Faltou o fator ${p} no relatório.`)
  }
  const soma = PERFIS.reduce((acc, p) => acc + fatoresExatos[p], 0)
  if (soma < 99 || soma > 101) {
    throw new ProfilerInvalido(`Os quatro fatores somam ${soma.toFixed(2)}%, e deveriam somar 100%.`)
  }

  return { perfil, perfilDominante: tokens[0], realizadoEm, fatoresExatos }
}

/* ──────────────── Bloco 3: os 20 indicadores de competência ────────────── */

/**
 * Casa rótulos e níveis por proximidade vertical, e confere o resultado contra
 * o pareamento por posto (ambos ordenados por y e zipados).
 *
 * Os dois métodos são geométricos e independentes: concordarem é o que
 * autoriza confiar no parser sem conferir 40 relatórios no olho. Discordarem
 * significa que a página não tem a correspondência 1:1 vertical que o layout
 * do Sólides sempre teve — e aí é melhor recusar do que gravar trocado.
 */
function casarPorAltura(
  rotulos: { nome: string; item: ItemTexto }[],
  niveis: ItemTexto[],
  maxDelta: number,
  secao: string,
): ItemAvaliado[] {
  if (rotulos.length !== niveis.length) {
    throw new ProfilerInvalido(
      `Em ${secao} encontrei ${rotulos.length} rótulos e ${niveis.length} níveis.`,
    )
  }

  const porAltura = new Map<string, ItemTexto>()
  const usados = new Set<ItemTexto>()
  for (const { nome, item } of rotulos) {
    const perto = niveis
      .filter((n) => Math.abs(linhaDeBase(n) - linhaDeBase(item)) <= maxDelta)
      .sort((a, b) => Math.abs(linhaDeBase(a) - linhaDeBase(item)) - Math.abs(linhaDeBase(b) - linhaDeBase(item)))[0]
    if (perto == null) throw new ProfilerInvalido(`Não achei o nível de "${nome}" em ${secao}.`)
    if (usados.has(perto)) {
      throw new ProfilerInvalido(`Dois rótulos de ${secao} apontam para o mesmo nível.`)
    }
    usados.add(perto)
    porAltura.set(nome, perto)
  }

  const rotulosPorY = [...rotulos].sort((a, b) => linhaDeBase(a.item) - linhaDeBase(b.item))
  const niveisPorY = [...niveis].sort((a, b) => linhaDeBase(a) - linhaDeBase(b))
  rotulosPorY.forEach(({ nome }, i) => {
    if (porAltura.get(nome) !== niveisPorY[i]) {
      throw new ProfilerInvalido(
        `Em ${secao}, a leitura por proximidade discorda da leitura por ordem vertical — ` +
          'o layout deste PDF não é o esperado.',
      )
    }
  })

  return rotulos.map(({ nome }) => {
    const nivel = normalizarEspacos(porAltura.get(nome)!.texto)
    return { nome, nivel, escore: escoreDoNivel(nivel) }
  })
}

function lerCompetencias(paginas: PaginaPdf[]): ItemAvaliado[] {
  const pagina = exigirPagina(paginas, 'INDICADORES DE COMPET', 'INDICADORES DE COMPETÊNCIAS')

  const rotulos: { nome: string; item: Linha }[] = []
  const niveis: Linha[] = []
  for (const linha of linhasDaPagina(pagina.itens)) {
    const m = /^(\d{1,2}) (.+)$/.exec(linha.texto)
    // "Perfil Técnico" chega como "Per<perdido>l Técnico" nos 40 relatórios;
    // o catálogo fechado é o que permite reconstruir sem adivinhar.
    const nome = m != null ? doCatalogo(m[2], COMPETENCIAS) : null
    if (m != null && nome != null) {
      const ordinal = Number(m[1])
      if (COMPETENCIAS[ordinal - 1] !== nome) {
        throw new ProfilerInvalido(
          `A competência "${nome}" veio numerada como ${ordinal}, e no relatório é a ` +
            `${COMPETENCIAS.indexOf(nome as (typeof COMPETENCIAS)[number]) + 1}.`,
        )
      }
      rotulos.push({ nome, item: linha })
    } else if (escoreDoNivel(linha.texto) > 0) {
      niveis.push(linha)
    }
  }

  if (rotulos.length !== COMPETENCIAS.length) {
    throw new ProfilerInvalido(
      `Esperava ${COMPETENCIAS.length} competências, encontrei ${rotulos.length}.`,
    )
  }

  // Δ medido entre centro do rótulo e centro do nível: 8,49 pt. Passo entre
  // competências: 33,01 pt. 16 cai no meio do vale, com 2x de folga dos dois lados.
  const casados = casarPorAltura(rotulos, niveis, 16, 'INDICADORES DE COMPETÊNCIAS')

  // Devolve na ordem canônica do relatório, não na ordem em que apareceram.
  const porNome = new Map(casados.map((c) => [c.nome, c]))
  return COMPETENCIAS.map((nome) => porNome.get(nome)!)
}

/* ─────────────── Bloco 4: as 13 áreas de talento ───────────────────────── */

/**
 * A lista de talentos convive com o gráfico de quadrantes, e os números das
 * células caem na MESMA faixa vertical de várias entradas — a linha
 * reconstruída vira "1 13 11 8. Atendente - MUITO BAIXO", e a última chega a
 * ser "LEGENDA: Melhor área de atuação Exigência do meio 13. Controlador -
 * NORMAL ALTO". Ancorar no início da linha perde 4 das 13.
 *
 * A âncora passa a ser o próprio catálogo: `N. <nome conhecido> - <nível>` no
 * fim da linha. Como o nome tem que estar na lista fechada e o nível também,
 * o risco de falso positivo é nulo.
 */
const TALENTO_RE = new RegExp(
  `(\\d{1,2})\\.\\s+(${TALENTOS.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\s+-\\s+(.+)$`,
)

function lerTalentos(paginas: PaginaPdf[]): ItemAvaliado[] {
  const pagina = exigirPagina(paginas, 'ÁREA DE TALENTOS', 'GRÁFICO DE ÁREA DE TALENTOS')
  const encontrados = new Map<string, ItemAvaliado>()

  for (const linha of linhasDaPagina(pagina.itens)) {
    const m = TALENTO_RE.exec(linha.texto)
    if (m == null) continue
    const nome = m[2]
    if (!(TALENTOS as readonly string[]).includes(nome)) continue
    const ordinal = Number(m[1])
    if (TALENTOS[ordinal - 1] !== nome) {
      throw new ProfilerInvalido(`A área "${nome}" veio numerada como ${ordinal}.`)
    }
    const nivel = normalizarEspacos(m[3])
    const escore = escoreDoNivel(nivel)
    if (escore === 0) {
      throw new ProfilerInvalido(`Nível desconhecido em "${nome}": "${nivel}".`)
    }
    encontrados.set(nome, { nome, nivel, escore })
  }

  if (encontrados.size !== TALENTOS.length) {
    throw new ProfilerInvalido(
      `Esperava ${TALENTOS.length} áreas de talento, encontrei ${encontrados.size}.`,
    )
  }
  return TALENTOS.map((nome) => encontrados.get(nome)!)
}

/* ────────────────────────────── Orquestração ───────────────────────────── */

/** Lê o relatório inteiro. Lança `ProfilerInvalido` em vez de adivinhar. */
export function interpretarProfiler(paginas: PaginaPdf[]): ProfilerExtraido {
  if (paginas.length === 0) throw new ProfilerInvalido('O PDF não tem páginas legíveis.')

  const { nome, email, modelo } = lerIdentificacao(paginas)
  const { perfil, perfilDominante, realizadoEm, fatoresExatos } = lerPerfilEFatores(paginas)
  const competencias = lerCompetencias(paginas)
  const talentos = lerTalentos(paginas)

  const fatores: Record<string, number> = {}
  for (const p of PERFIS) fatores[p] = Math.round(fatoresExatos[p])

  return {
    nome,
    email,
    modelo,
    perfil,
    perfilDominante,
    realizadoEm,
    fatores,
    fatoresExatos,
    competencias,
    talentos,
    textoIncompleto: nome.includes(PERDIDO) || email.includes(PERDIDO),
  }
}

/* ─────────────────────────────── Derivações ────────────────────────────── */

/** Linha pronta para `solides_perfil`. */
export interface PerfilDerivado {
  perfil: string
  fator_executor: number
  fator_comunicador: number
  fator_planejador: number
  fator_analista: number
  talento: string | null
  aderentes: string | null
  atualizado_em: string
}

/**
 * `talento` = as áreas no nível MÁXIMO da própria pessoa; `aderentes` = as
 * demais de nível ALTO para cima.
 *
 * Sem corte em top-N: quando várias áreas empatam no topo, escolher entre elas
 * exigiria um desempate que o relatório não fornece — seria ranking inventado.
 * E `aderentes` NÃO é o "cargos aderentes" do Sólides: o modelo REGULAR não
 * traz essa seção. São áreas, e a tela rotula como tal.
 */
export function derivarPerfil(e: ProfilerExtraido): PerfilDerivado {
  const maximo = Math.max(...e.talentos.map((t) => t.escore))
  const noTopo = e.talentos.filter((t) => t.escore === maximo)
  const demais = e.talentos.filter((t) => t.escore >= ESCORE_FORCA && t.escore !== maximo)

  return {
    perfil: e.perfil,
    fator_executor: e.fatores.Executor,
    fator_comunicador: e.fatores.Comunicador,
    fator_planejador: e.fatores.Planejador,
    fator_analista: e.fatores.Analista,
    talento: noTopo.length > 0 ? noTopo.map((t) => t.nome).join(' · ') : null,
    aderentes: demais.length > 0 ? demais.map((t) => t.nome).join(', ') : null,
    atualizado_em: e.realizadoEm,
  }
}

/** Linha pronta para `solides_competencias`. */
export interface CompetenciaDerivada {
  nome: string
  nivel: string
  eh_forca: boolean
  eh_gap_critico: boolean
}

/**
 * Forças e pontos de atenção, na ordem canônica do relatório.
 *
 * A assimetria entre as duas regras é deliberada, e vem da distribuição real
 * dos 40 relatórios (800 níveis medidos):
 *
 * - Para CIMA a escala discrimina: 264 competências em ALTA ou acima, ~6,6 por
 *   pessoa. Só 2 pessoas não têm nenhuma — e a seção se chama "Top forças
 *   naturais", então elas ganham as 3 mais altas que têm. Piso otimista é
 *   generoso.
 * - Para BAIXO a escala quase não discrimina: só 11 competências em BAIXA ou
 *   abaixo, em 800. Esse critério deixaria 37 das 40 pessoas com o bloco
 *   vazio. O corte fica em NORMAL BAIXA (156 ocorrências, 30 das 40 pessoas),
 *   com teto de 5. E SEM piso: quem não tem nada abaixo da faixa esperada não
 *   tem ponto de atenção, e inventar déficit num documento que alimenta
 *   conversa de PDI seria difamatório.
 */
export function derivarCompetencias(e: ProfilerExtraido): CompetenciaDerivada[] {
  const forcas = new Set<string>()
  const acimaDaFaixa = e.competencias.filter((c) => c.escore >= ESCORE_FORCA)
  if (acimaDaFaixa.length > 0) {
    for (const c of acimaDaFaixa) forcas.add(c.nome)
  } else {
    // Empate no escore resolve pela ordem canônica, que é a do relatório.
    const topo = [...e.competencias]
      .map((c, i) => ({ c, i }))
      .sort((a, b) => b.c.escore - a.c.escore || a.i - b.i)
      .slice(0, MIN_FORCAS)
    for (const { c } of topo) forcas.add(c.nome)
  }

  const atencao = new Set(
    [...e.competencias]
      .map((c, i) => ({ c, i }))
      .filter(({ c }) => c.escore <= ESCORE_ATENCAO)
      .sort((a, b) => a.c.escore - b.c.escore || a.i - b.i)
      .slice(0, MAX_ATENCAO)
      .map(({ c }) => c.nome),
  )

  return e.competencias.map((c) => ({
    nome: c.nome,
    // O nível vai como o relatório escreve ("NORMAL ALTA" / "NORMAL ALTO"):
    // a tela do PDI exibe cru, e fidelidade ao instrumento vale mais que
    // uniformidade cosmética.
    nivel: c.nivel,
    eh_forca: forcas.has(c.nome),
    eh_gap_critico: atencao.has(c.nome),
  }))
}

/* ──────────────────── Casamento com o colaborador ──────────────────────── */

/** Normaliza nome para comparação: sem acento, sem caixa, sem espaço repetido. */
export function chaveNome(nome: string | null | undefined): string {
  return (nome ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

export interface CandidatoPessoa {
  id: string
  nome: string | null
  email: string | null
  /** Para a lista mostrar "Nome · Setor". Opcional: o casamento não o usa. */
  setor?: string | null
}

export type Confianca = 'email' | 'nome' | 'conflito' | 'ambigua' | 'nenhuma'

export interface Casamento {
  user_id: string | null
  confianca: Confianca
}

/**
 * Sugere de quem é o relatório. NUNCA decide sozinho quando há dúvida: devolve
 * `user_id: null` e cabe ao RH escolher na tela.
 *
 * O `conflito` não é hipótese: o relatório do Khaled traz um e-mail que
 * pertence à SEGUNDA conta dele. Casar por e-mail gravaria na pessoa errada,
 * em silêncio, e ninguém perceberia.
 */
export function casarPessoa(
  relatorio: { nome: string; email: string },
  candidatos: CandidatoPessoa[],
): Casamento {
  const email = relatorio.email.trim().toLowerCase()
  const nome = chaveNome(relatorio.nome)

  const porEmail = candidatos.filter((c) => (c.email ?? '').trim().toLowerCase() === email && email !== '')
  const porNome = candidatos.filter((c) => chaveNome(c.nome) === nome && nome !== '')

  if (porEmail.length === 1) {
    if (porNome.length === 1 && porNome[0].id !== porEmail[0].id) {
      return { user_id: null, confianca: 'conflito' }
    }
    return { user_id: porEmail[0].id, confianca: 'email' }
  }
  if (porEmail.length > 1) return { user_id: null, confianca: 'ambigua' }
  if (porNome.length === 1) return { user_id: porNome[0].id, confianca: 'nome' }
  if (porNome.length > 1) return { user_id: null, confianca: 'ambigua' }
  return { user_id: null, confianca: 'nenhuma' }
}
