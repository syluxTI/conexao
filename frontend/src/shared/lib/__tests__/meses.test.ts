import { describe, expect, it } from 'vitest'
import { MESES_LONGOS, mesNoFusoDaEmpresa, rotuloDoMes } from '../meses'

/**
 * O NOME DO MÊS, num lugar só.
 *
 * A lista estava copiada em quatro arquivos (`folgas/lib`, `financeiro/lib`,
 * `competenciaDoHistorico` e, quase, no filtro da 360). Copiada, ela diverge no
 * primeiro acento que alguém corrige — e "Marco" numa tela e "Março" noutra é
 * o tipo de diferença que faz duvidar das duas.
 */

describe('MESES_LONGOS', () => {
  it('são doze, de janeiro a dezembro', () => {
    expect(MESES_LONGOS).toHaveLength(12)
    expect(MESES_LONGOS[0]).toBe('Janeiro')
    expect(MESES_LONGOS[11]).toBe('Dezembro')
  })

  it('março leva cedilha — é o acento que mais se perde em cópia', () => {
    expect(MESES_LONGOS[2]).toBe('Março')
  })
})

describe('rotuloDoMes', () => {
  it('AAAA-MM vira "Mês de ano"', () => {
    expect(rotuloDoMes('2026-09')).toBe('Setembro de 2026')
  })

  it('aceita a data inteira também, para servir à competência da folha', () => {
    expect(rotuloDoMes('2026-07-01')).toBe('Julho de 2026')
  })

  it('o mês 12 é dezembro, e não estoura o fim da lista', () => {
    expect(rotuloDoMes('2026-12')).toBe('Dezembro de 2026')
  })

  it('o mês 01 é janeiro — o off-by-one clássico do índice', () => {
    expect(rotuloDoMes('2026-01')).toBe('Janeiro de 2026')
  })

  it('texto que não é mês devolve ele mesmo, em vez de "undefined de "', () => {
    expect(rotuloDoMes('')).toBe('')
    expect(rotuloDoMes('qualquer coisa')).toBe('qualquer coisa')
  })
})

describe('mesNoFusoDaEmpresa', () => {
  it('um instante comum cai no mês dele', () => {
    expect(mesNoFusoDaEmpresa('2026-09-15T13:00:00.000Z')).toBe('2026-09')
  })

  it('22h do último dia do mês em São Paulo NÃO escorrega para o mês seguinte', () => {
    // Em UTC isso é 01/10 às 01:00; `slice(0, 7)` diria '2026-10' e o filtro
    // de setembro perderia justamente quem deixou para o último dia.
    expect(mesNoFusoDaEmpresa('2026-10-01T01:00:00.000Z')).toBe('2026-09')
  })

  it('1º de janeiro de madrugada em São Paulo é janeiro, e o ano vira junto', () => {
    expect(mesNoFusoDaEmpresa('2027-01-01T04:00:00.000Z')).toBe('2027-01')
    // 21h de 31/12 em SP = 00h de 01/01 em UTC: ainda é dezembro aqui.
    expect(mesNoFusoDaEmpresa('2027-01-01T00:00:00.000Z')).toBe('2026-12')
  })

  it('o mês vem com dois dígitos, para ordenar como texto', () => {
    expect(mesNoFusoDaEmpresa('2026-03-10T12:00:00.000Z')).toBe('2026-03')
  })

  it('o resultado alimenta rotuloDoMes sem conversão no meio', () => {
    expect(rotuloDoMes(mesNoFusoDaEmpresa('2026-09-15T13:00:00.000Z'))).toBe('Setembro de 2026')
  })
})
