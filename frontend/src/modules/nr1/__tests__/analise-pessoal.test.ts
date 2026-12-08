import { describe, expect, it } from 'vitest'
import {
  DIMS,
  PERGUNTAS,
  analisarAutoavaliacao,
  computeDims,
  fatiasDaPizza,
  somarPolaridade,
} from '../lib'
import type { AgregadoPergunta, DimKey } from '../lib'

/**
 * A PONDERAÇÃO DAS 18 RESPOSTAS CONTRA AS 6 DIMENSÕES.
 *
 * O que está sendo medido aqui não é aritmética de média — disso já cuidava o
 * `computeDims`. É a REGRA DE LEITURA que transforma seis médias numa frase
 * ("a sua maior dor é X"), e ela tem três decisões que uma média sozinha não
 * toma: o que fazer no empate, o que fazer quando não há dor nenhuma, e o que
 * fazer quando a dimensão sensível aparece sem estar no topo.
 */

/** Monta as 18 respostas a partir de um valor por dimensão. */
function respostasPorDimensao(valores: Partial<Record<DimKey, number>>): Record<number, number> {
  const r: Record<number, number> = {}
  PERGUNTAS.forEach((q, i) => {
    r[i] = valores[q.d] ?? 1
  })
  return r
}

/**
 * Monta as 18 respostas dando itens EXATOS a uma ou mais dimensões.
 * O que não for citado responde `resto` nas três afirmações.
 */
function respostasComItens(
  porDimensao: Partial<Record<DimKey, number[]>>,
  resto = 1,
): Record<number, number> {
  const r: Record<number, number> = {}
  const usados: Partial<Record<DimKey, number>> = {}
  PERGUNTAS.forEach((q, i) => {
    const itens = porDimensao[q.d]
    if (itens == null) {
      r[i] = resto
      return
    }
    const pos = usados[q.d] ?? 0
    r[i] = itens[pos] ?? resto
    usados[q.d] = pos + 1
  })
  return r
}

describe('a análise pessoal da autoavaliação', () => {
  it('aponta como dor principal a dimensão de maior média', () => {
    const analise = analisarAutoavaliacao(
      respostasPorDimensao({ demanda: 2, controle: 2, apoio: 5, reconhecimento: 2 }),
    )
    expect(analise.principal?.k).toBe('apoio')
    expect(analise.principal?.media).toBe(5)
  })

  it('ordena as seis dimensões da maior dor para a menor', () => {
    const analise = analisarAutoavaliacao(
      respostasPorDimensao({
        demanda: 4, controle: 1, apoio: 5, reconhecimento: 2, assedio: 1, equilibrio: 3,
      }),
    )
    expect(analise.dims.map((d) => d.k)).toEqual([
      'apoio', 'demanda', 'equilibrio', 'reconhecimento', 'controle', 'assedio',
    ])
  })

  /**
   * 3 afirmações numa escala de 5 degraus dão só 13 médias possíveis: empate no
   * topo é o caso comum. Sem critério declarado, a "maior dor" viraria o que o
   * `sort` do navegador deixou na frente.
   *
   * O par é escolhido para ISOLAR o critério: mesma média (3,00) e mesma
   * amplitude (3), então nem a média nem a amplitude decidem. O que sobra é a
   * contagem de itens altos — 2 em Apoio contra 1 em Demanda.
   *
   * A ordem fixa de `DIMS` põe Demanda ANTES de Apoio, então, sem este
   * critério, o último desempate entregaria Demanda. É por isso que o par está
   * nesta ordem e não na inversa: assim o teste falha se a regra sumir.
   */
  it('no empate de média, prefere a dimensão com mais afirmações em 4 ou 5', () => {
    const analise = analisarAutoavaliacao(
      respostasComItens({ apoio: [4, 4, 1], demanda: [5, 2, 2] }),
    )
    const apoio = analise.dims.find((d) => d.k === 'apoio')
    const demanda = analise.dims.find((d) => d.k === 'demanda')
    expect([apoio?.media, demanda?.media]).toEqual([3, 3])
    expect([apoio?.amplitude, demanda?.amplitude]).toEqual([3, 3])
    expect([apoio?.itensAltos, demanda?.itensAltos]).toEqual([2, 1])
    expect(analise.principal?.k).toBe('apoio')
  })

  /**
   * Um degrau abaixo no desempate: média e itens altos iguais, amplitude
   * diferente. Um pico de 5 cercado de notas baixas é queixa concreta e
   * localizada; a mesma média espalhada é desconforto difuso.
   *
   * Mesma armadilha do teste acima — Demanda vem antes de Apoio na ordem fixa,
   * então a regra é o único caminho para Apoio ganhar.
   */
  it('com média e itens altos iguais, prefere a dimensão de maior amplitude', () => {
    const analise = analisarAutoavaliacao(
      respostasComItens({ apoio: [5, 2, 2], demanda: [4, 3, 2] }),
    )
    const apoio = analise.dims.find((d) => d.k === 'apoio')
    const demanda = analise.dims.find((d) => d.k === 'demanda')
    expect([apoio?.media, demanda?.media]).toEqual([3, 3])
    expect([apoio?.itensAltos, demanda?.itensAltos]).toEqual([1, 1])
    expect([apoio?.amplitude, demanda?.amplitude]).toEqual([3, 2])
    expect(analise.principal?.k).toBe('apoio')
  })

  it('desempata de forma estável, sem depender da ordem do sort', () => {
    // Todas as seis em 3: empate perfeito em média, itens altos e amplitude.
    const analise = analisarAutoavaliacao(respostasPorDimensao({
      demanda: 3, controle: 3, apoio: 3, reconhecimento: 3, assedio: 3, equilibrio: 3,
    }))
    // Cai na ordem fixa de DIMS — a primeira delas.
    expect(analise.principal?.k).toBe(DIMS[0].k)
    // E o resultado é o mesmo em qualquer execução.
    const denovo = analisarAutoavaliacao(respostasPorDimensao({
      demanda: 3, controle: 3, apoio: 3, reconhecimento: 3, assedio: 3, equilibrio: 3,
    }))
    expect(denovo.dims.map((d) => d.k)).toEqual(analise.dims.map((d) => d.k))
  })

  /**
   * Quem respondeu "Nunca" em quase tudo tem uma dimensão no topo por
   * aritmética. Chamá-la de "a sua dor" inventaria um problema que a pessoa não
   * relatou — e este é um módulo de saúde mental.
   */
  it('não aponta dor nenhuma quando todas as dimensões ficam na faixa baixa', () => {
    const analise = analisarAutoavaliacao(respostasPorDimensao({
      demanda: 2, controle: 1, apoio: 2, reconhecimento: 1, assedio: 1, equilibrio: 2,
    }))
    expect(analise.principal).toBeNull()
    // Mas o ranking continua existindo, para quem quiser ver o detalhe.
    expect(analise.dims).toHaveLength(6)
  })

  /** O desvio é o que separa "responde alto em tudo" de "esta aqui destoa". */
  it('mede o quanto cada dimensão destoa da média da própria pessoa', () => {
    const analise = analisarAutoavaliacao(respostasPorDimensao({
      demanda: 2, controle: 2, apoio: 4, reconhecimento: 2, assedio: 2, equilibrio: 2,
    }))
    const apoio = analise.dims.find((d) => d.k === 'apoio')
    expect(apoio?.desvio).toBeCloseTo(4 - analise.overall, 2)
    expect(apoio?.desvio).toBeGreaterThan(0)
    // Quem responde igual em tudo não destoa em lugar nenhum.
    const parelho = analisarAutoavaliacao(respostasPorDimensao({
      demanda: 4, controle: 4, apoio: 4, reconhecimento: 4, assedio: 4, equilibrio: 4,
    }))
    expect(parelho.dims.every((d) => d.desvio === 0)).toBe(true)
  })

  it('mede a amplitude da dimensão: um pico isolado não é o mesmo que incômodo parelho', () => {
    const pico = analisarAutoavaliacao(respostasComItens({ demanda: [5, 1, 1] }))
    const parelho = analisarAutoavaliacao(respostasComItens({ demanda: [3, 2, 2] }))
    expect(pico.dims.find((d) => d.k === 'demanda')?.amplitude).toBe(4)
    expect(parelho.dims.find((d) => d.k === 'demanda')?.amplitude).toBe(1)
  })

  /**
   * Assédio não concorre por posição no ranking: é a regra de tolerância zero
   * que o módulo já aplica no `n_assedio` do painel.
   */
  it('acusa assédio mesmo quando a dimensão não é a dor principal', () => {
    // Demanda em 5 lidera; assédio tem UMA afirmação em 'Frequentemente'.
    const respostas = respostasPorDimensao({ demanda: 5 })
    const primeiraDeAssedio = PERGUNTAS.findIndex((q) => q.d === 'assedio')
    respostas[primeiraDeAssedio] = 4
    const analise = analisarAutoavaliacao(respostas)
    expect(analise.principal?.k).toBe('demanda')
    expect(analise.alertaAssedio).toBe(true)
  })

  it('não acusa assédio quando nenhuma afirmação da dimensão passa de "Às vezes"', () => {
    const respostas = respostasPorDimensao({ assedio: 3, demanda: 5 })
    expect(analisarAutoavaliacao(respostas).alertaAssedio).toBe(false)
  })

  /** A média mostrada à pessoa é a MESMA que o servidor grava. */
  it('usa a mesma média por dimensão que vai para o banco', () => {
    const respostas = respostasPorDimensao({ demanda: 4, apoio: 2 })
    const analise = analisarAutoavaliacao(respostas)
    const { dims, overall } = computeDims(respostas)
    expect(analise.overall).toBe(overall)
    for (const d of analise.dims) expect(d.media).toBe(dims[d.k])
  })
})

/* ──────────────────────── A pizza de polaridade ────────────────────────── */

function linha(p: number, d: DimKey, pos: number, neu: number, neg: number): AgregadoPergunta {
  return { pergunta: p, dimensao: d, positivas: pos, neutras: neu, negativas: neg, n: pos + neu + neg }
}

describe('a contagem de polaridade das 18 afirmações', () => {
  it('soma as respostas de todas as afirmações recebidas', () => {
    const total = somarPolaridade([
      linha(1, 'demanda', 3, 2, 5),
      linha(2, 'demanda', 4, 4, 2),
    ])
    expect(total).toEqual({ positivas: 7, neutras: 6, negativas: 7, n: 20 })
  })

  it('devolve zeros quando o ciclo não tem nenhuma linha (n < 5 suprimido)', () => {
    expect(somarPolaridade([])).toEqual({ positivas: 0, neutras: 0, negativas: 0, n: 0 })
  })

  it('reparte a circunferência na proporção das três fatias', () => {
    const fatias = fatiasDaPizza({ positivas: 25, neutras: 25, negativas: 50, n: 100 })
    expect(fatias.map((f) => f.k)).toEqual(['positiva', 'neutra', 'negativa'])
    expect(fatias.map((f) => f.pct)).toEqual([25, 25, 50])
  })

  it('começa a primeira fatia no zero, sem o "-0" que sujaria o SVG', () => {
    const fatias = fatiasDaPizza({ positivas: 10, neutras: 5, negativas: 5, n: 20 })
    expect(Object.is(fatias[0].offset, -0)).toBe(false)
    expect(fatias[0].offset).toBe(0)
  })

  /**
   * Arco de comprimento zero ainda pinta a ponta do traço e deixa um respingo
   * de cor na borda — o mesmo cuidado da rosca do módulo Pesquisas.
   */
  it('descarta a fatia zerada em vez de desenhá-la com comprimento zero', () => {
    const fatias = fatiasDaPizza({ positivas: 10, neutras: 0, negativas: 10, n: 20 })
    expect(fatias.map((f) => f.k)).toEqual(['positiva', 'negativa'])
  })

  it('não desenha nada quando não há resposta alguma', () => {
    expect(fatiasDaPizza({ positivas: 0, neutras: 0, negativas: 0, n: 0 })).toEqual([])
  })

  /** Fatia fina não comporta o rótulo direto: ele fica só na legenda. */
  it('só marca rótulo direto na fatia que o comporta', () => {
    const fatias = fatiasDaPizza({ positivas: 97, neutras: 2, negativas: 1, n: 100 })
    expect(fatias.find((f) => f.k === 'positiva')?.cabeRotulo).toBe(true)
    expect(fatias.find((f) => f.k === 'neutra')?.cabeRotulo).toBe(false)
  })

  it('põe o rótulo de uma fatia única no centro do desenho', () => {
    const [unica] = fatiasDaPizza({ positivas: 12, neutras: 0, negativas: 0, n: 12 })
    expect(unica.pct).toBe(100)
    // Meio da fatia de 360° = 180° a partir das 12h, ou seja, abaixo do centro.
    expect(unica.x).toBeCloseTo(50, 1)
  })
})
