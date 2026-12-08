import { describe, expect, it } from 'vitest'
import {
  TIPOS,
  TIPOS_PERGUNTA,
  arcosDaRosca,
  calcularEnps,
  comSinal,
  corDoIndicador,
  ehTipoDeEscolha,
  faltamOpcoes,
} from '../lib'

/**
 * A rosca do portal anterior era um `<circle>` com `stroke-dasharray`, não um
 * `<path>` com arcos. O cálculo é o mesmo aqui — e estes testes existem porque
 * ele é fácil de escrever quase certo: um erro de meio grau no `dashoffset` não
 * quebra nada, só desalinha os segmentos, e ninguém repara olhando.
 */
describe('arcosDaRosca', () => {
  const CIRC = 2 * Math.PI * 60

  it('um segmento sozinho ocupa a circunferência inteira', () => {
    const [arco] = arcosDaRosca([{ rotulo: 'Tudo', valor: 10 }])
    expect(Number(arco.dash.split(' ')[0])).toBeCloseTo(CIRC, 1)
    expect(arco.offset).toBe(0)
  })

  it('cada segmento começa onde o anterior terminou', () => {
    const arcos = arcosDaRosca([
      { rotulo: 'A', valor: 1 },
      { rotulo: 'B', valor: 1 },
      { rotulo: 'C', valor: 2 },
    ])
    expect(arcos).toHaveLength(3)
    expect(arcos[0].offset).toBe(0)
    // O segundo arco começa após um quarto da volta (1 de 4).
    expect(-arcos[1].offset).toBeCloseTo(CIRC / 4, 1)
    expect(-arcos[2].offset).toBeCloseTo(CIRC / 2, 1)
  })

  it('os comprimentos somam a volta completa', () => {
    const arcos = arcosDaRosca([
      { rotulo: 'A', valor: 3 },
      { rotulo: 'B', valor: 5 },
      { rotulo: 'C', valor: 7 },
    ])
    const soma = arcos.reduce((s, a) => s + Number(a.dash.split(' ')[0]), 0)
    expect(soma).toBeCloseTo(CIRC, 1)
  })

  /** Sem isto, o `stroke-linecap` do arco vazio pinta um respingo na borda. */
  it('segmento zerado não vira arco', () => {
    const arcos = arcosDaRosca([
      { rotulo: 'Tem', valor: 4 },
      { rotulo: 'Não tem', valor: 0 },
    ])
    expect(arcos).toHaveLength(1)
  })

  it('não estoura quando tudo é zero', () => {
    expect(arcosDaRosca([{ rotulo: 'A', valor: 0 }])).toEqual([])
  })

  it('respeita a cor pedida e só recorre à paleta quando falta', () => {
    const arcos = arcosDaRosca([
      { rotulo: 'A', valor: 1, cor: '#123456' },
      { rotulo: 'B', valor: 1 },
    ])
    expect(arcos[0].cor).toBe('#123456')
    expect(arcos[1].cor).toBe('#4CA46A')
  })
})

describe('eNPS', () => {
  /** O número que o portal anterior mostrava na pesquisa de eNPS: 18/9/5 de 32. */
  it('reproduz o eNPS do portal anterior', () => {
    expect(calcularEnps(18, 5, 32)).toBe(41)
  })

  it('mais detratores que promotores dá nota negativa', () => {
    expect(calcularEnps(2, 10, 20)).toBe(-40)
  })

  it('sem resposta nenhuma não divide por zero', () => {
    expect(calcularEnps(0, 0, 0)).toBe(0)
  })

  it('o sinal aparece no positivo e some no zero', () => {
    expect(comSinal(41)).toBe('+41')
    expect(comSinal(-12)).toBe('-12')
    expect(comSinal(0)).toBe('0')
  })
})

describe('cor do indicador', () => {
  it('verde a partir de 8, azul a partir de 6,5, laranja abaixo disso', () => {
    expect(corDoIndicador(8.1)).toBe('#2f8f57')
    expect(corDoIndicador(7.4)).toBe('#314898')
    expect(corDoIndicador(6.4)).toBe('#E67E22')
  })
})

describe('tipos de pergunta', () => {
  it('são os nove do portal anterior', () => {
    expect(TIPOS).toHaveLength(9)
  })

  it('todo tipo tem rótulo de tela', () => {
    for (const t of TIPOS) expect(TIPOS_PERGUNTA[t]).toBeTruthy()
  })

  it('só os três tipos de escolha usam opções', () => {
    expect(TIPOS.filter(ehTipoDeEscolha)).toEqual([
      'multipla_escolha',
      'selecao',
      'lista_opcao',
    ])
  })

  it('pergunta de escolha sem opções é sinalizada como incompleta', () => {
    expect(faltamOpcoes({ tipo: 'selecao', opcoes: null })).toBe(true)
    expect(faltamOpcoes({ tipo: 'selecao', opcoes: [] })).toBe(true)
    expect(faltamOpcoes({ tipo: 'selecao', opcoes: ['Sim', 'Não'] })).toBe(false)
  })

  it('pergunta de texto ou escala nunca é cobrada por opções', () => {
    expect(faltamOpcoes({ tipo: 'resposta_longa', opcoes: null })).toBe(false)
    expect(faltamOpcoes({ tipo: 'escala', opcoes: null })).toBe(false)
    expect(faltamOpcoes({ tipo: 'data', opcoes: null })).toBe(false)
  })
})
