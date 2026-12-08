import { describe, expect, it } from 'vitest'
import { metadeDaDiaria, valorDaDiaria, valorDoPeriodo } from '../diarias'

const SEXTA = '2026-09-04'
const SABADO = '2026-09-05'
const DOMINGO = '2026-09-06'

describe('a meia diária', () => {
  it('paga metade do que a tabela manda no dia útil', () => {
    expect(valorDaDiaria('operacao', 'interno_dia_util', SEXTA, true)).toBe(62.5)
    expect(valorDaDiaria('lideranca', 'interno_dia_util', SEXTA, true)).toBe(75)
    expect(valorDaDiaria('producao', 'interno_dia_util', SEXTA, true)).toBe(125)
    expect(valorDaDiaria('limpeza', 'interno_dia_util', SEXTA, true)).toBe(50)
  })

  it('existe também no sábado e no domingo, sobre o valor de fim de semana', () => {
    expect(valorDaDiaria('operacao', 'interno_dia_util', SABADO, true)).toBe(125)
    expect(valorDaDiaria('operacao', 'interno_dia_util', DOMINGO, true)).toBe(125)
    expect(valorDaDiaria('producao', 'interno_dia_util', DOMINGO, true)).toBe(250)
  })

  it('não rebaixa o fim de semana para a metade do dia útil', () => {
    expect(valorDaDiaria('operacao', 'interno_dia_util', DOMINGO, true)).not.toBe(62.5)
  })

  it('vale na viagem, que a regra de calendário não mexe', () => {
    expect(valorDaDiaria('lideranca', 'viagem', SABADO, true)).toBe(300)
    expect(valorDaDiaria('producao', 'viagem', SEXTA, true)).toBe(450)
  })

  it('não inventa valor para o par que a tabela não prevê', () => {
    expect(valorDaDiaria('limpeza', 'viagem', SEXTA, true)).toBeNull()
  })

  it('sem a chave ligada, a diária continua inteira', () => {
    expect(valorDaDiaria('operacao', 'interno_dia_util', SEXTA)).toBe(125)
    expect(valorDaDiaria('operacao', 'interno_dia_util', SEXTA, false)).toBe(125)
  })

  it('arredonda a centavos, para o banco não receber dízima', () => {
    expect(metadeDaDiaria(125)).toBe(62.5)
    expect(metadeDaDiaria(0.05)).toBe(0.03)
    expect(metadeDaDiaria(100)).toBe(50)
  })
})

describe('o período inteiro lançado pela metade', () => {
  it('divide cada dia e soma as metades', () => {
    const periodo = valorDoPeriodo('operacao', 'interno_dia_util', SEXTA, DOMINGO, true)
    expect(periodo.dias.map((d) => d.valor)).toEqual([62.5, 125, 125])
    expect(periodo.total).toBe(312.5)
  })

  it('é a metade exata do mesmo período inteiro', () => {
    const inteiro = valorDoPeriodo('operacao', 'interno_dia_util', SEXTA, DOMINGO)
    const meio = valorDoPeriodo('operacao', 'interno_dia_util', SEXTA, DOMINGO, true)
    expect(meio.total).toBe((inteiro.total ?? 0) / 2)
  })

  it('continua sem total quando algum dia não cabe na tabela', () => {
    expect(valorDoPeriodo('limpeza', 'viagem', SEXTA, DOMINGO, true).total).toBeNull()
  })
})
