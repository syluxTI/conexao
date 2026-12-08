import { describe, expect, it } from 'vitest'
import {
  MOTIVOS_DIARIA,
  contextoDaDiaria,
  ehEvento,
  ehEventoDentroDaBrl,
  ehEventoDentroEFora,
  opcoesDeMotivoDaDiaria,
  rotuloDoMotivo,
} from '../diarias'

describe('o Iron na lista de motivos', () => {
  it('está entre os motivos, com nome próprio', () => {
    expect(MOTIVOS_DIARIA.map((m) => m.chave)).toContain('iron')
    expect(rotuloDoMotivo(MOTIVOS_DIARIA, 'iron')).toBe('Iron')
  })

  it('vem antes de "Outros", que continua fechando a lista', () => {
    const chaves = MOTIVOS_DIARIA.map((m) => m.chave)
    expect(chaves.indexOf('iron')).toBeLessThan(chaves.indexOf('outros'))
    expect(chaves[chaves.length - 1]).toBe('outros')
  })

  it('é evento: passa pelo CRO antes do CFO', () => {
    expect(ehEvento('iron')).toBe(true)
    expect(ehEventoDentroEFora('iron')).toBe(true)
  })

  it('mas não é evento de local fixo — quem lança diz onde ele aconteceu', () => {
    expect(ehEventoDentroDaBrl('iron')).toBe(false)
    expect(contextoDaDiaria('iron', 'dentro')).toBe('interno_dia_util')
    expect(contextoDaDiaria('iron', 'fora')).toBe('externo_ou_fds')
  })

  it('a lista o anuncia como evento dentro e fora da BRL', () => {
    const iron = opcoesDeMotivoDaDiaria().find((o) => o.valor === 'iron')
    expect(iron?.label).toBe('Iron · evento dentro e fora da BRL')
  })
})

describe('os motivos de antes não mudaram', () => {
  it('Turbo, Focus, Salus, Fechamento e Match seguem presos ao espaço interno', () => {
    for (const motivo of ['turbo', 'focus', 'sallus', 'fechamento', 'match']) {
      expect(ehEvento(motivo)).toBe(true)
      expect(ehEventoDentroDaBrl(motivo)).toBe(true)
      expect(contextoDaDiaria(motivo, 'fora')).toBe('interno_dia_util')
    }
  })

  it('Jantar, Experience e Outros seguem sem passar pelo CRO', () => {
    for (const motivo of ['jantar', 'experience', 'outros']) {
      expect(ehEvento(motivo)).toBe(false)
      expect(contextoDaDiaria(motivo, 'fora')).toBe('externo_ou_fds')
    }
  })
})
