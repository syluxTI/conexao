import { describe, expect, it } from 'vitest'

/**
 * DIAS CORRIDOS — a moeda do vencimento do distrato.
 *
 * "Corridos" é o oposto de "úteis", e é a única coisa que estes testes
 * afirmam: a conta não pula sábado, não pula domingo e não pula feriado. O dia
 * seguinte ao dia 30 de um acordo de 30 dias é sempre o mesmo, independente do
 * calendário de quem lê.
 *
 * O segundo perigo é o fuso. `new Date('2026-03-01')` é meia-noite UTC e, em
 * -03:00, volta para 28 de fevereiro — a cicatriz que o cabeçalho de `datas.ts`
 * já registra. O teste da virada de mês é o que segura isso.
 */

import { mesesCompletos, somarDiasCorridos } from '../datas'

describe('somar dias corridos', () => {
  it('atravessa o fim de semana sem pular — é o sentido de "corridos"', () => {
    // 11/09/2026 é uma sexta. Três dias corridos caem na segunda, dia 14.
    expect(somarDiasCorridos('2026-09-11', 3)).toBe('2026-09-14')
  })

  it('trinta dias corridos após uma saída de setembro caem em outubro', () => {
    expect(somarDiasCorridos('2026-09-20', 30)).toBe('2026-10-20')
  })

  it('vira o ano', () => {
    expect(somarDiasCorridos('2026-12-20', 30)).toBe('2027-01-19')
  })

  it('conta o 29 de fevereiro em ano bissexto', () => {
    expect(somarDiasCorridos('2028-02-27', 3)).toBe('2028-03-01')
  })

  it('e NÃO o conta em ano comum', () => {
    expect(somarDiasCorridos('2027-02-27', 3)).toBe('2027-03-02')
  })

  it('o primeiro dia do mês não recua para o mês anterior', () => {
    // O caso que mata `new Date(iso)` em fuso negativo: somar zero teria de
    // devolver a própria data, e devolvia o dia anterior.
    expect(somarDiasCorridos('2026-03-01', 0)).toBe('2026-03-01')
  })

  it('a virada do horário de verão não come nem inventa um dia', () => {
    // Datas em torno de uma virada de DST no hemisfério sul. Em hora local, a
    // soma de 24h em 24h erraria; em UTC, não há hora envolvida.
    expect(somarDiasCorridos('2026-10-17', 2)).toBe('2026-10-19')
  })
})

describe('meses completos', () => {
  it('o mês só conta quando o dia passa — 10/01 a 09/07 são cinco', () => {
    expect(mesesCompletos('2026-01-10', '2026-07-09')).toBe(5)
  })

  it('e seis no dia seguinte', () => {
    expect(mesesCompletos('2026-01-10', '2026-07-10')).toBe(6)
  })

  it('data de fim anterior à de início não devolve negativo', () => {
    expect(mesesCompletos('2026-07-10', '2026-01-10')).toBe(0)
  })
})
