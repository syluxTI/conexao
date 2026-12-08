import { describe, expect, it } from 'vitest'

import {
  MESES_DO_PERIODO,
  OPCAO_DE_PERIODO,
  PARTES_VAZIAS,
  dataDasPartes,
  diasDoMes,
  filtrarPorPeriodo,
} from '../buscaNaColuna'
import type { ColunaBuscavel } from '../buscaNaColuna'

/**
 * O PERÍODO (DE – ATÉ) DO FILTRO DE DATA (29/10/2026).
 *
 * "Hoje", "últimos 7 dias", "este mês" e os meses por extenso são recortes
 * prontos. Quem precisa de "do dia 5 ao dia 20" não tinha como pedir. O
 * período é o quinto recorte: duas pontas, cada uma montada por três
 * dropdowns — dia, mês e ano — em vez de um campo de data nativo.
 *
 * ⚠️ PONTA INCOMPLETA NÃO RECORTA. Enquanto falta o ano, a ponta é `null`, e
 *    uma ponta nula é aberta: só o início recorta "dali em diante", só o fim
 *    recorta "até ali", nenhuma deixa tudo passar. Uma data pela metade que
 *    recortasse alguma coisa esvaziaria a tabela no meio da digitação.
 *
 * ⚠️ O DIA TEM DE EXISTIR NO MÊS. '31' de fevereiro não vira 3 de março por
 *    conta do `Date`: vira `null`, e o hook apaga o dia quando o mês deixa de
 *    comportá-lo. Sem isto o recorte apontaria para um dia que ninguém pediu.
 */

interface Linha {
  nome: string
  quando: string
}

const COLUNAS: ColunaBuscavel<Linha>[] = [
  { chave: 'nome', label: 'Nome', texto: (l) => l.nome },
  { chave: 'data', label: 'Data', texto: (l) => l.quando },
]

const LINHAS: Linha[] = [
  { nome: 'Ana', quando: '26/10/2026' },
  { nome: 'Bruno', quando: '22/10/2026' },
  { nome: 'Carla', quando: '02/10/2026' },
  { nome: 'Davi', quando: '28/09/2026' },
  { nome: 'Sem data', quando: '—' },
]

const nomes = (ls: Linha[]) => ls.map((l) => l.nome)

describe('a opção de período no dropdown de data', () => {
  it('se chama "Período (de – até)" e tem um valor que não é mês nem recorte', () => {
    expect(OPCAO_DE_PERIODO.label).toBe('Período (de – até)')
    expect(OPCAO_DE_PERIODO.valor).toBe('periodo')
  })

  it('oferece os doze meses por extenso, de janeiro a dezembro, numerados de 1 a 12', () => {
    expect(MESES_DO_PERIODO).toHaveLength(12)
    expect(MESES_DO_PERIODO[0]).toEqual({ valor: '1', label: 'Janeiro' })
    expect(MESES_DO_PERIODO[11]).toEqual({ valor: '12', label: 'Dezembro' })
  })
})

describe('diasDoMes', () => {
  it('sem mês escolhido oferece 31 dias — o máximo que algum mês tem', () => {
    expect(diasDoMes('', '')).toBe(31)
    expect(diasDoMes('', '2026')).toBe(31)
  })

  it('com o mês, oferece os dias daquele mês', () => {
    expect(diasDoMes('4', '2026')).toBe(30)
    expect(diasDoMes('10', '2026')).toBe(31)
  })

  it('fevereiro sem ano oferece 29, porque ainda pode ser bissexto', () => {
    expect(diasDoMes('2', '')).toBe(29)
  })

  it('fevereiro com o ano decide: 28 em 2026, 29 em 2028', () => {
    expect(diasDoMes('2', '2026')).toBe(28)
    expect(diasDoMes('2', '2028')).toBe(29)
  })
})

describe('dataDasPartes', () => {
  it('monta o ISO com zeros à esquerda a partir de dia, mês e ano', () => {
    expect(dataDasPartes({ dia: '5', mes: '10', ano: '2026' })).toBe('2026-10-05')
  })

  it('falta uma das três partes: não há data', () => {
    expect(dataDasPartes(PARTES_VAZIAS)).toBeNull()
    expect(dataDasPartes({ dia: '5', mes: '10', ano: '' })).toBeNull()
    expect(dataDasPartes({ dia: '', mes: '10', ano: '2026' })).toBeNull()
    expect(dataDasPartes({ dia: '5', mes: '', ano: '2026' })).toBeNull()
  })

  it('dia que o mês não tem é nulo, e não o mês seguinte', () => {
    expect(dataDasPartes({ dia: '31', mes: '2', ano: '2026' })).toBeNull()
    expect(dataDasPartes({ dia: '29', mes: '2', ano: '2026' })).toBeNull()
    expect(dataDasPartes({ dia: '29', mes: '2', ano: '2028' })).toBe('2028-02-29')
  })
})

describe('filtrarPorPeriodo', () => {
  it('sem nenhuma ponta não filtra nada — nem a linha sem data', () => {
    expect(nomes(filtrarPorPeriodo(LINHAS, COLUNAS, 'data', null, null))).toEqual(
      nomes(LINHAS),
    )
  })

  it('com as duas pontas, fica o que está entre elas, inclusive nas bordas', () => {
    expect(
      nomes(filtrarPorPeriodo(LINHAS, COLUNAS, 'data', '2026-10-02', '2026-10-22')),
    ).toEqual(['Bruno', 'Carla'])
  })

  it('só o início recorta dali em diante', () => {
    expect(nomes(filtrarPorPeriodo(LINHAS, COLUNAS, 'data', '2026-10-20', null))).toEqual([
      'Ana',
      'Bruno',
    ])
  })

  it('só o fim recorta até ali', () => {
    expect(nomes(filtrarPorPeriodo(LINHAS, COLUNAS, 'data', null, '2026-10-05'))).toEqual([
      'Carla',
      'Davi',
    ])
  })

  it('início depois do fim vale como o intervalo invertido, e não como lista vazia', () => {
    expect(
      nomes(filtrarPorPeriodo(LINHAS, COLUNAS, 'data', '2026-10-22', '2026-10-02')),
    ).toEqual(['Bruno', 'Carla'])
  })

  it('a linha sem data fica fora de qualquer período com ponta', () => {
    expect(nomes(filtrarPorPeriodo(LINHAS, COLUNAS, 'data', '2000-01-01', null))).not.toContain(
      'Sem data',
    )
  })

  it('coluna desconhecida devolve tudo, e não lista vazia', () => {
    expect(nomes(filtrarPorPeriodo(LINHAS, COLUNAS, 'nada', '2026-10-02', '2026-10-22'))).toEqual(
      nomes(LINHAS),
    )
  })

  it('não mexe na lista que recebeu', () => {
    const copia = [...LINHAS]
    filtrarPorPeriodo(LINHAS, COLUNAS, 'data', '2026-10-02', '2026-10-22')
    expect(LINHAS).toEqual(copia)
  })
})
