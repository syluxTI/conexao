import { describe, expect, it } from 'vitest'
import { aniversariosDoDia, ausenciasDoDia, eventosDoDia, mesDaData } from '../agenda'

/**
 * OS TRÊS RECORTES DO DIA, que alimentam o pop-up do mapa do time.
 *
 * O pop-up passou a listar os três chips que a célula pinta, e ele NÃO consulta
 * o banco com o dia como filtro: recorta os mesmos arrays que a grade usa.
 * É por isso que estes três filtros precisam concordar com o desenho da célula
 * — quando discordam, a tela mostra um chip que o pop-up diz não existir, que é
 * exatamente o bug que o pop-up novo veio consertar.
 */

const recesso = {
  id: 'a1',
  data_inicio: '2026-08-10',
  data_fim: '2026-08-19',
}

describe('as ausências de um dia', () => {
  /**
   * O caso que uma comparação por `data_inicio` erraria: o recesso de 10 dias é
   * UMA linha, e o dia 14 está no meio dela. Filtrar pelo início mostraria a
   * ausência só no dia 10 e deixaria os outros nove com o pop-up vazio — com o
   * chip da pessoa pintado na célula, logo acima.
   */
  it('inclui a ausência que começou antes e termina depois', () => {
    expect(ausenciasDoDia([recesso], '2026-08-14')).toEqual([recesso])
  })

  it('inclui o primeiro e o último dia do intervalo', () => {
    expect(ausenciasDoDia([recesso], '2026-08-10')).toHaveLength(1)
    expect(ausenciasDoDia([recesso], '2026-08-19')).toHaveLength(1)
  })

  it('deixa de fora o dia seguinte ao fim', () => {
    expect(ausenciasDoDia([recesso], '2026-08-20')).toEqual([])
  })

  it('deixa de fora o dia anterior ao início', () => {
    expect(ausenciasDoDia([recesso], '2026-08-09')).toEqual([])
  })
})

describe('os aniversários de um dia', () => {
  const ana = { user_id: 'u1', nome: 'Ana', dia: 14, mes: 8 }
  const bruno = { user_id: 'u2', nome: 'Bruno', dia: 14, mes: 9 }

  /**
   * DIA E MÊS, nunca o ano: a função do banco (`aniversarios_visiveis`, 0034)
   * não devolve o ano de propósito, para não expor a idade do time. Então o ano
   * da data aberta não entra na comparação.
   */
  it('casa pelo dia e pelo mês, qualquer que seja o ano aberto', () => {
    expect(aniversariosDoDia([ana], '2026-08-14')).toEqual([ana])
    expect(aniversariosDoDia([ana], '2031-08-14')).toEqual([ana])
  })

  it('não confunde o mesmo dia de outro mês', () => {
    expect(aniversariosDoDia([ana, bruno], '2026-09-14')).toEqual([bruno])
  })

  /**
   * O mês vem de `slice`, e não de `new Date(iso).getMonth()`: `new Date` lê a
   * data ISO como UTC e o fuso de São Paulo a devolve um dia atrás, o que
   * trocaria o mês em todo dia 1º.
   */
  it('lê o mês da string, sem passar por Date', () => {
    expect(mesDaData('2026-01-01')).toBe(1)
    expect(mesDaData('2026-12-31')).toBe(12)
  })
})

describe('os eventos de um dia', () => {
  it('casa a data exata, e não o mês', () => {
    const evento = {
      id: 'e1',
      data: '2026-08-14',
      tipo: 'marca' as const,
      titulo: 'Salus',
      cor: '#2f8f57',
      emoji: '✦',
    }
    expect(eventosDoDia([evento], '2026-08-14')).toEqual([evento])
    expect(eventosDoDia([evento], '2026-08-15')).toEqual([])
  })
})
