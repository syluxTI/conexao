/**
 * Fixture do Relatório Comportamental (Sólides Profiler, modelo REGULAR).
 *
 * NÃO é um PDF, e NÃO é o relatório de ninguém: é um `PaginaPdf[]` montado à
 * mão para uma pessoa fictícia. Perfil comportamental é dado sensível do
 * art. 11 da LGPD (ver docs/ARCHITECTURE.md §8) — versionar o laudo de um
 * colega para servir de fixture seria vazar o dado pelo `git clone`.
 *
 * O que é real aqui é a GEOMETRIA, medida com `pdftotext -bbox-layout` nos
 * relatórios de verdade: passo de 33,014 pt entre competências, 8,49 pt entre
 * o centro do rótulo e o centro do nível, colunas dos fatores alinhadas no
 * mesmo centro-x. Geometria não é dado pessoal, e é exatamente o que o parser
 * lê — uma fixture com coordenadas inventadas não provaria nada.
 *
 * Os nomes das 20 competências e das 13 áreas de talento também não são dado
 * pessoal: são o vocabulário do instrumento, igual em todo relatório.
 */

import type { ItemTexto, PaginaPdf } from '../../solidesProfiler'
import { COMPETENCIAS, TALENTOS } from '../../solidesProfiler'

const LARGURA = 594.96
const ALTURA = 841.92

/** Item na origem topo-esquerda, que é como o adaptador entrega ao parser. */
function item(texto: string, x: number, y: number, largura: number, altura: number): ItemTexto {
  return { texto, x, y, largura, altura }
}

/* ──────────────────────────── Página 1 · capa ──────────────────────────── */

export function paginaIdentidade(nome: string, email: string, modelo = 'REGULAR'): PaginaPdf {
  return {
    numero: 1,
    largura: LARGURA,
    altura: ALTURA,
    itens: [
      item('BRL DESENVOLVIMENTO E TREINAMENTO LTDA', 132.63, 17.28, 275.0, 20.5),
      item('Relatório Comportamental', 76.91, 320.84, 441.1, 43.97),
      item(`Modelo de Relatório: ${modelo}`, 206.36, 370.24, 182.2, 17.59),
      // A inicial do avatar fica solta acima do nome; o parser tem que ignorá-la.
      item(nome.slice(0, 1).toUpperCase(), 32.3, 669.73, 12.0, 31.66),
      item(nome, 15.01, 710.99, 90.0, 19.35),
      item(`Email: ${email}`, 15.01, 732.42, 180.0, 14.07),
      item('Tempo de resposta: 5 minutos', 15.01, 746.68, 150.0, 14.07),
      item('Profiler realizado em: 05 de maio de 2026', 199.17, 805.96, 196.6, 14.06),
    ],
  }
}

/* ───────────────────── Página 2 · perfil e os 4 fatores ─────────────────── */

/** Centros-x reais das quatro colunas de fator (percentual e rótulo coincidem). */
const COLUNAS: { xMin: number; xMax: number }[] = [
  { xMin: 120.64, xMax: 172.15 },
  { xMin: 209.29, xMax: 288.26 },
  { xMin: 325.39, xMax: 388.74 },
  { xMin: 425.87, xMax: 474.34 },
]
const PERFIS_ORDEM = ['Executor', 'Comunicador', 'Planejador', 'Analista']

export function paginaPerfil(
  nome: string,
  perfil: string,
  pcts: [number, number, number, number],
  data = '05/05/2026',
): PaginaPdf {
  const itens: ItemTexto[] = [
    item(`Neste momento, ${nome.split(' ')[0]} está:`, 218.78, 72.15, 157.4, 14.07),
    item(perfil, 245.01, 85.99, 104.98, 31.65),
    item(`em ${data}`, 250.38, 118.03, 94.23, 15.82),
  ]
  pcts.forEach((p, i) => {
    const col = COLUNAS[i]
    const meio = (col.xMin + col.xMax) / 2
    // O percentual é mais estreito que o rótulo, mas partilha o mesmo centro —
    // é isso que permite casar fator↔perfil pela coluna em x.
    itens.push(item(`${p.toFixed(2)}%`, meio - 21.54, 221.68, 43.08, 17.58))
    itens.push(item(PERFIS_ORDEM[i], col.xMin, 239.68, col.xMax - col.xMin, 17.59))
  })
  return { numero: 2, largura: LARGURA, altura: ALTURA, itens }
}

/* ──────────── Página 5 · o chamariz: o GRÁFICO de competências ──────────── */

/**
 * A página do gráfico repete 11 dos 20 rótulos no mesmo formato `N Nome` da
 * seção de indicadores. Varrer o documento inteiro acha 31 rótulos, não 20 —
 * é por isso que o parser escopa por página.
 */
export function paginaGraficoCompetencias(): PaginaPdf {
  const itens: ItemTexto[] = [
    item('RELACIONANDO-SE COM OS OUTROS', 30.01, 29.81, 245.8, 21.11),
    item('TOMANDO DECISÕES', 30.01, 100.34, 150.0, 21.11),
    item('GRÁFICO DE COMPETÊNCIAS', 30.01, 258.66, 220.0, 21.11),
  ]
  const soltos: [string, number, number][] = [
    ['1 Tolerância', 296.06, 305.36],
    ['2 Planejamento', 334.33, 320.37],
    ['3 Empatia', 365.09, 336.87],
    ['4 Capacidade de ouvir', 389.1, 360.88],
    ['5 Concentração', 404.86, 387.89],
    ['6 Condescendência', 412.36, 420.91],
    ['7 Perfil Técnico', 409.36, 459.17],
    ['8 Organização', 395.1, 496.69],
    ['9 Detalhismo', 368.09, 525.95],
    ['10 Rigorosidade', 333.58, 543.21],
    ['11 Orientado por resultado', 293.06, 562.72],
  ]
  for (const [texto, x, y] of soltos) itens.push(item(texto, x, y, 90.0, 8.79))
  return { numero: 5, largura: LARGURA, altura: ALTURA, itens }
}

/* ─────────────── Página 6 · INDICADORES DE COMPETÊNCIAS (20) ────────────── */

const Y_ROTULO_0 = 96.8
const Y_NIVEL_0 = 89.19
const PASSO_COMPETENCIA = 33.014

export function paginaCompetencias(niveis: string[]): PaginaPdf {
  if (niveis.length !== COMPETENCIAS.length) {
    throw new Error(`a fixture precisa de ${COMPETENCIAS.length} níveis, recebeu ${niveis.length}`)
  }
  const itens: ItemTexto[] = [
    item('INDICADORES DE COMPETÊNCIAS', 30.01, 29.81, 245.29, 21.11),
  ]
  COMPETENCIAS.forEach((nome, i) => {
    // Os rótulos de 1 a 9 começam 2,59 pt à direita dos de dois dígitos.
    const x = i < 9 ? 36.05 : 33.46
    itens.push(item(`${i + 1} ${nome}`, x, Y_ROTULO_0 + PASSO_COMPETENCIA * i, 63.48, 12.31))
  })
  niveis.forEach((nivel, i) => {
    itens.push(item(nivel, 301.25, Y_NIVEL_0 + PASSO_COMPETENCIA * i, 51.99, 10.55))
  })
  itens.push(item('6', 500.21, 819.13, 7.66, 12.81))
  return { numero: 6, largura: LARGURA, altura: ALTURA, itens }
}

/* ──────────────── Página 7 · GRÁFICO DE ÁREA DE TALENTOS (13) ───────────── */

const Y_TALENTO_0 = 152.11
const PASSO_TALENTO = 30.763

export function paginaTalentos(niveis: string[]): PaginaPdf {
  if (niveis.length !== TALENTOS.length) {
    throw new Error(`a fixture precisa de ${TALENTOS.length} níveis, recebeu ${niveis.length}`)
  }
  const itens: ItemTexto[] = [
    item('GRÁFICO DE ÁREA DE TALENTOS', 30.01, 29.81, 235.82, 21.11),
  ]
  TALENTOS.forEach((nome, i) => {
    // No relatório real cada talento já vem numa linha só: "2. Competidor - ALTO".
    itens.push(
      item(`${i + 1}. ${nome} - ${niveis[i]}`, 316.26, Y_TALENTO_0 + PASSO_TALENTO * i, 108.61, 8.79),
    )
  })
  return { numero: 7, largura: LARGURA, altura: ALTURA, itens }
}

/* ───────────────────────── Relatório completo ───────────────────────────── */

/** Níveis padrão das 20 competências — escolhidos para cobrir a escala inteira. */
export const NIVEIS_COMPETENCIA_PADRAO = [
  'NORMAL ALTA', // 1 Tolerância            5
  'NORMAL ALTO', // 2 Planejamento          5
  'ALTA', // 3 Empatia                      6
  'MUITO ALTA', // 4 Capacidade de ouvir    7
  'NORMAL ALTA', // 5 Concentração          5
  'NORMAL BAIXA', // 6 Condescendência      4
  'MUITO ALTO', // 7 Perfil Técnico         7
  'ALTA', // 8 Organização                  6
  'EXTREMAMENTE ALTO', // 9 Detalhismo      8
  'NORMAL ALTA', // 10 Rigorosidade         5
  'ALTO', // 11 Orientado por resultado     6
  'BAIXO', // 12 Multitarefas               3
  'NORMAL BAIXA', // 13 Automotivação       4
  'NORMAL BAIXA', // 14 Proatividade        4
  'NORMAL ALTO', // 15 Dinamismo            5
  'MUITO BAIXA', // 16 Dominância           2
  'NORMAL BAIXA', // 17 Extroversão         4
  'NORMAL ALTO', // 18 Relacionamento…      5
  'NORMAL ALTA', // 19 Sociabilidade        5
  'NORMAL ALTO', // 20 Orientado por rel.   5
]

/** Níveis padrão das 13 áreas de talento — um único máximo, em Competidor. */
export const NIVEIS_TALENTO_PADRAO = [
  'NORMAL ALTO', // 1 Comandante        5
  'EXTREMAMENTE ALTO', // 2 Competidor  8
  'ALTO', // 3 Administrador            6
  'BAIXO', // 4 Motivador               3
  'ALTO', // 5 Vendedor                 6
  'ALTO', // 6 Diplomata                6
  'BAIXO', // 7 Aconselhador            3
  'MUITO BAIXO', // 8 Atendente         2
  'NORMAL ALTO', // 9 Professoral       5
  'BAIXO', // 10 Técnico                3
  'BAIXO', // 11 Especialista           3
  'ALTO', // 12 Estrategista            6
  'NORMAL ALTO', // 13 Controlador      5
]

export interface OpcoesRelatorio {
  nome: string
  email: string
  modelo: string
  perfil: string
  pcts: [number, number, number, number]
  data: string
  competencias: string[]
  talentos: string[]
  /** Inclui a página do gráfico, que duplica 11 rótulos de competência. */
  comGraficoDeCompetencias: boolean
}

/** Relatório inteiro de uma pessoa fictícia; sobrescreva só o que o teste precisa. */
export function relatorioRegular(over: Partial<OpcoesRelatorio> = {}): PaginaPdf[] {
  const o: OpcoesRelatorio = {
    nome: 'Fulana de Tal',
    email: 'fulana@exemplo.test',
    modelo: 'REGULAR',
    perfil: 'Executor',
    pcts: [32.8, 24.35, 21.33, 21.53],
    data: '05/05/2026',
    competencias: NIVEIS_COMPETENCIA_PADRAO,
    talentos: NIVEIS_TALENTO_PADRAO,
    comGraficoDeCompetencias: true,
    ...over,
  }
  const paginas = [
    paginaIdentidade(o.nome, o.email, o.modelo),
    paginaPerfil(o.nome, o.perfil, o.pcts, o.data),
  ]
  if (o.comGraficoDeCompetencias) paginas.push(paginaGraficoCompetencias())
  paginas.push(paginaCompetencias(o.competencias), paginaTalentos(o.talentos))
  return paginas
}

/**
 * Embaralha os itens dentro de cada página, de forma determinística.
 *
 * É o cerne da suíte: o parser real recebe do pdf.js uma ordem que NÃO é a de
 * leitura (nos relatórios medidos, os títulos de seção saem depois dos
 * parágrafos, e os 20 níveis saem em bloco separado dos 20 rótulos). Se o
 * resultado sobrevive ao embaralhamento, o parser está lendo geometria e não
 * ordem — que é a única forma de trocar `pdftotext` por pdf.js com segurança.
 */
/**
 * Quebra cada item em um item por palavra, distribuindo a largura.
 *
 * Quanto o extrator fragmenta o texto NÃO é contrato: o pdf.js costuma
 * entregar a linha inteira num item só, mas depende de como o gerador do PDF
 * emitiu os spans, e o `pdftotext -bbox-layout` fragmenta por palavra. Se o
 * parser só funciona com itens já inteiros, ele quebra no dia em que a
 * biblioteca mudar — foi assim que "Neste momento" deixou de ser encontrado
 * quando rodei contra os 40 relatórios de verdade.
 */
export function fragmentarEmPalavras(paginas: PaginaPdf[]): PaginaPdf[] {
  return paginas.map((p) => ({
    ...p,
    itens: p.itens.flatMap((i) => {
      const palavras = i.texto.split(' ').filter((w) => w !== '')
      if (palavras.length <= 1) return [i]
      // A largura se reparte entre as letras E os espaços: o espaço ocupa
      // lugar na página, e é o vão que ele deixa que diz ao parser que ali
      // termina uma palavra. Distribuir só entre as letras produziria itens
      // encostados e uma fixture que não modela nada.
      const caracteres = i.texto.length
      let x = i.x
      const itens: ItemTexto[] = []
      palavras.forEach((w, k) => {
        const largura = (i.largura * w.length) / caracteres
        itens.push({ texto: w, x, y: i.y, largura, altura: i.altura })
        x += largura
        if (k < palavras.length - 1) x += i.largura / caracteres
      })
      return itens
    }),
  }))
}

/**
 * Separa a primeira letra de cada item num item próprio — "Executor" vira
 * "E" + "xecutor".
 *
 * Não é hipótese: é literalmente o que o pdf.js faz com os rótulos dos quatro
 * fatores nestes relatórios (par de kerning entre a capitular e o resto). Um
 * parser que procure o item cujo texto é exatamente "Executor" não acha nada.
 */
export function separarCapitular(paginas: PaginaPdf[]): PaginaPdf[] {
  return paginas.map((p) => ({
    ...p,
    itens: p.itens.flatMap((i) => {
      if (i.texto.length < 2) return [i]
      const larguraPrimeira = i.largura / i.texto.length
      return [
        { texto: i.texto.slice(0, 1), x: i.x, y: i.y, largura: larguraPrimeira, altura: i.altura },
        {
          texto: i.texto.slice(1),
          x: i.x + larguraPrimeira,
          y: i.y,
          largura: i.largura - larguraPrimeira,
          altura: i.altura,
        },
      ]
    }),
  }))
}

/**
 * Substitui os vãos entre palavras por itens de espaço EXPLÍCITOS de altura
 * zero — que é como o pdf.js entrega.
 *
 * O detalhe cruel: um item de altura zero tem a mesma LINHA DE BASE do texto
 * ao lado, mas um "topo" completamente diferente. Agrupar linha pelo centro
 * visual joga esses espaços numa linha só deles, e as palavras se colam.
 */
export function comEspacosExplicitos(paginas: PaginaPdf[]): PaginaPdf[] {
  return paginas.map((p) => {
    const porBase = new Map<number, ItemTexto[]>()
    for (const i of p.itens) {
      const base = Math.round((i.y + i.altura) * 100) / 100
      const grupo = porBase.get(base)
      if (grupo == null) porBase.set(base, [i])
      else grupo.push(i)
    }
    const itens: ItemTexto[] = []
    for (const [base, grupo] of porBase) {
      const ord = [...grupo].sort((a, b) => a.x - b.x)
      ord.forEach((i, k) => {
        itens.push(i)
        const proximo = ord[k + 1]
        if (proximo == null) return
        const vao = proximo.x - (i.x + i.largura)
        if (vao > 0.5) {
          // Altura zero, e o `y` é a própria linha de base — exatamente o que
          // o pdf.js produz para um item cujo `height` é 0.
          itens.push({ texto: ' ', x: i.x + i.largura, y: base, largura: vao, altura: 0 })
        }
      })
    }
    return { ...p, itens }
  })
}

export function embaralhar(paginas: PaginaPdf[]): PaginaPdf[] {
  let semente = 20260805
  const proximo = () => {
    semente = (semente * 1103515245 + 12345) & 0x7fffffff
    return semente / 0x7fffffff
  }
  return paginas.map((p) => {
    const itens = [...p.itens]
    for (let i = itens.length - 1; i > 0; i--) {
      const j = Math.floor(proximo() * (i + 1))
      ;[itens[i], itens[j]] = [itens[j], itens[i]]
    }
    return { ...p, itens }
  })
}
