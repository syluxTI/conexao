import { describe, expect, it } from 'vitest'
import { proporcaoDoNovato } from '../lib'

/**
 * O PRIMEIRO MÊS DO NOVATO É PROPORCIONAL, EM TRINTA AVOS.
 *
 * O dia do novato vale salário ÷ 30 — o MESMO trinta do desconto de falta,
 * sempre 30, tenha o mês 28 ou 31 dias. Paga os dias corridos desde a data
 * do contrato até o fim do mês, com teto no salário cheio (31 dias corridos
 * não pagam 31/30). Quem entrou no dia 1º trabalhou o mês inteiro e recebe
 * cheio, inclusive em fevereiro. No mês seguinte o valor volta a ser cheio
 * sozinho — a regra olha a competência, ninguém precisa zerar nada.
 */

const AGOSTO = '2026-08-01'
const SETEMBRO = '2026-09-01'

describe('a proporção do novato no mês da contratação', () => {
  it('contratado antes do mês recebe cheio — a regra devolve null', () => {
    expect(proporcaoDoNovato(SETEMBRO, '2026-08-24')).toBeNull()
    expect(proporcaoDoNovato(SETEMBRO, '2020-01-02')).toBeNull()
  })

  it('sem data de contrato, recebe cheio — dado ausente não zera salário', () => {
    expect(proporcaoDoNovato(AGOSTO, null)).toBeNull()
    expect(proporcaoDoNovato(AGOSTO, '')).toBeNull()
  })

  it('contratado no meio do mês recebe os dias que restam, em avos de 30', () => {
    // 24 a 31 de agosto: 8 dias corridos → 8/30 avos.
    const p = proporcaoDoNovato(AGOSTO, '2026-08-24')
    expect(p).toEqual({ desde: '2026-08-24', dias: 8, fracao: 8 / 30 })
  })

  it('quem entrou no último dia do mês recebe um avo: salário ÷ 30', () => {
    const p = proporcaoDoNovato(AGOSTO, '2026-08-31')
    expect(p).toEqual({ desde: '2026-08-31', dias: 1, fracao: 1 / 30 })
  })

  it('o divisor é SEMPRE 30 — fevereiro não muda a régua', () => {
    // 15 a 28 de fevereiro: 14 dias → 14/30, e não 14/28.
    const p = proporcaoDoNovato('2026-02-01', '2026-02-15')
    expect(p).toEqual({ desde: '2026-02-15', dias: 14, fracao: 14 / 30 })
  })

  it('mês de 31 dias não paga 31/30 — o teto é o salário cheio', () => {
    // Entrou dia 2 de agosto: 30 dias corridos → exatamente 30/30. Dia 1º
    // seriam 31 corridos, e o teto segura em 1.
    expect(proporcaoDoNovato(AGOSTO, '2026-08-02')?.fracao).toBe(1)
    expect(proporcaoDoNovato(AGOSTO, '2026-08-01')?.fracao).toBe(1)
  })

  it('contratado no dia 1º recebe cheio até em fevereiro — mês inteiro é mês inteiro', () => {
    // Sem esta regra, 28 corridos ÷ 30 pagariam 93% de quem não faltou um dia.
    const p = proporcaoDoNovato('2026-02-01', '2026-02-01')
    expect(p?.fracao).toBe(1)
  })

  it('contratado depois da competência não recebe nada nela', () => {
    const p = proporcaoDoNovato(AGOSTO, '2026-09-15')
    expect(p?.fracao).toBe(0)
    expect(p?.dias).toBe(0)
  })
})
