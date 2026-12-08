import { describe, expect, it } from 'vitest'
import { LIMITE_SUGERIDO_PCT, acimaDoLimiteSugerido } from '../lib'

describe('limite sugerido do adiantamento', () => {
  it('é de 30% do salário base', () => {
    expect(LIMITE_SUGERIDO_PCT).toBe(30)
  })

  it('acusa o pedido que passa do limite', () => {
    expect(acimaDoLimiteSugerido(30.01)).toBe(true)
    expect(acimaDoLimiteSugerido(45)).toBe(true)
  })

  it('não acusa quem está no limite ou abaixo', () => {
    // exatamente 30% está DENTRO do sugerido — o aviso é para quem passa
    expect(acimaDoLimiteSugerido(30)).toBe(false)
    expect(acimaDoLimiteSugerido(12.5)).toBe(false)
  })

  it('não acusa quando não há percentual', () => {
    // ficha sem valor_mensal: o backend grava percentual nulo, e um aviso
    // aqui seria alarme sobre uma conta que não existe
    expect(acimaDoLimiteSugerido(null)).toBe(false)
    expect(acimaDoLimiteSugerido(undefined)).toBe(false)
  })
})
