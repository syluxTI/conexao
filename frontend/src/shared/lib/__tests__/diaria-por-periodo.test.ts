import { describe, expect, it } from 'vitest'
import {
  EVENTOS_DENTRO_DA_BRL,
  contextoDaDiaria,
  diasDoPeriodo,
  ehEventoDentroDaBrl,
  opcoesDeMotivoDaDiaria,
  valorDoPeriodo,
} from '../diarias'

describe('o período da diária', () => {
  it('um dia só é um período de um dia', () => {
    expect(diasDoPeriodo('2026-08-10', '')).toEqual(['2026-08-10'])
    expect(diasDoPeriodo('2026-08-10', '2026-08-10')).toEqual(['2026-08-10'])
  })

  it('conta todos os dias entre o início e o fim, inclusive', () => {
    expect(diasDoPeriodo('2026-08-10', '2026-08-12')).toEqual(['2026-08-10', '2026-08-11', '2026-08-12'])
  })

  it('aceita o fim antes do início — o clique no calendário não tem ordem', () => {
    expect(diasDoPeriodo('2026-08-12', '2026-08-10')).toEqual(['2026-08-10', '2026-08-11', '2026-08-12'])
  })

  it('atravessa a virada do mês sem perder dia', () => {
    expect(diasDoPeriodo('2026-08-30', '2026-09-02')).toEqual([
      '2026-08-30',
      '2026-08-31',
      '2026-09-01',
      '2026-09-02',
    ])
  })

  it('sem início, não há dias', () => {
    expect(diasDoPeriodo('', '')).toEqual([])
  })
})

describe('o valor do período soma a cobrança de cada dia', () => {
  it('três dias úteis de Operação dentro da BRL são três vezes 125', () => {
    const v = valorDoPeriodo('operacao', 'interno_dia_util', '2026-08-10', '2026-08-12')
    expect(v.dias.map((d) => d.valor)).toEqual([125, 125, 125])
    expect(v.total).toBe(375)
  })

  it('o sábado e o domingo do período pagam a linha de fim de semana', () => {
    const v = valorDoPeriodo('operacao', 'interno_dia_util', '2026-08-14', '2026-08-16')
    expect(v.dias.map((d) => d.valor)).toEqual([125, 250, 250])
    expect(v.total).toBe(625)
  })

  it('um par sem valor na tabela derruba o total inteiro — nunca soma por baixo', () => {
    const v = valorDoPeriodo('limpeza', 'viagem', '2026-08-10', '2026-08-11')
    expect(v.total).toBeNull()
  })

  it('sem dias, não há total', () => {
    expect(valorDoPeriodo('operacao', 'interno_dia_util', '', '').total).toBeNull()
  })
})

describe('o motivo diz onde a diária acontece', () => {
  it('Turbo, Focus, Salus, Fechamento e Match são eventos dentro do espaço BRL', () => {
    expect(EVENTOS_DENTRO_DA_BRL).toEqual(['turbo', 'focus', 'sallus', 'fechamento', 'match'])
    for (const m of EVENTOS_DENTRO_DA_BRL) expect(ehEventoDentroDaBrl(m)).toBe(true)
    expect(ehEventoDentroDaBrl('jantar')).toBe(false)
    expect(ehEventoDentroDaBrl('outros')).toBe(false)
  })

  it('nos eventos da BRL o contexto é o espaço interno, não importa o local escolhido', () => {
    expect(contextoDaDiaria('turbo', 'fora')).toBe('interno_dia_util')
    expect(contextoDaDiaria('match', 'dentro')).toBe('interno_dia_util')
  })

  it('nos outros motivos o local escolhido decide o contexto', () => {
    expect(contextoDaDiaria('jantar', 'dentro')).toBe('interno_dia_util')
    expect(contextoDaDiaria('jantar', 'fora')).toBe('externo_ou_fds')
    expect(contextoDaDiaria('outros', 'fora')).toBe('externo_ou_fds')
  })

  it('a lista de motivos já diz quais são eventos dentro da BRL', () => {
    const opcoes = opcoesDeMotivoDaDiaria()
    expect(opcoes.find((o) => o.valor === 'turbo')?.label).toBe('Turbo · evento dentro da BRL')
    expect(opcoes.find((o) => o.valor === 'jantar')?.label).toBe('Jantar')
  })
})
