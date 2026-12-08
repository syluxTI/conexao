import { describe, expect, it } from 'vitest'
import { ehEmail, normalizarDocumento } from '../documento'

describe('normalizar o documento digitado no login', () => {
  it('tira a pontuação do CNPJ', () => {
    expect(normalizarDocumento('65.867.249/0001-44')).toEqual({
      digitos: '65867249000144', tipo: 'cnpj',
    })
  })

  it('tira a pontuação do CPF', () => {
    expect(normalizarDocumento('077.797.131-30')).toEqual({ digitos: '07779713130', tipo: 'cpf' })
  })

  it('aceita CPF pontuado errado, com ponto no lugar do traço', () => {
    // está assim numa ficha de verdade: "011.820.631.10"
    expect(normalizarDocumento('011.820.631.10')).toEqual({ digitos: '01182063110', tipo: 'cpf' })
  })

  it('desfaz o ".0" que o Excel gruda em número', () => {
    // "70437003108.0" viraria 12 dígitos se a gente só tirasse a pontuação
    expect(normalizarDocumento('70437003108.0')).toEqual({ digitos: '70437003108', tipo: 'cpf' })
  })

  it('recupera o zero à esquerda que a planilha comeu', () => {
    // CPF virou número na planilha e perdeu o zero inicial
    expect(normalizarDocumento('3475739160')).toEqual({ digitos: '03475739160', tipo: 'cpf' })
    expect(normalizarDocumento('5867249000144')).toEqual({ digitos: '05867249000144', tipo: 'cnpj' })
  })

  it('recusa o que não é documento', () => {
    // duas fichas trazem isto no campo de CNPJ
    expect(normalizarDocumento('Não possuo.')).toBeNull()
    expect(normalizarDocumento('não possuo')).toBeNull()
    expect(normalizarDocumento('')).toBeNull()
    expect(normalizarDocumento('123')).toBeNull()
    expect(normalizarDocumento(null)).toBeNull()
  })
})

describe('distinguir e-mail de documento no mesmo campo', () => {
  it('reconhece e-mail pelo arroba', () => {
    expect(ehEmail('khaled.ahmed.1022@gmail.com')).toBe(true)
    expect(ehEmail(' Bia@GMAIL.com ')).toBe(true)
  })

  it('não confunde documento com e-mail', () => {
    expect(ehEmail('65.867.249/0001-44')).toBe(false)
    expect(ehEmail('07779713130')).toBe(false)
    expect(ehEmail('')).toBe(false)
  })
})
