import { describe, expect, it } from 'vitest'
import { adesaoDa360, mediaGeral } from '../lib'

describe('KPIs do consolidado da 360', () => {
  it('calcula a adesão sobre o total de pessoas do ciclo', () => {
    // 9 responderam, 28 pendentes → 9 de 37
    expect(adesaoDa360(9, 28)).toBe(24)
  })

  it('devolve 100% quando todo mundo respondeu', () => {
    expect(adesaoDa360(37, 0)).toBe(100)
  })

  it('devolve nulo quando não há ninguém no ciclo', () => {
    // 0 de 0 não é 0% nem 100%: é uma divisão por zero, e mostrar "0%"
    // faria o RH cobrar adesão de um time que não existe
    expect(adesaoDa360(0, 0)).toBeNull()
  })

  it('não sabe a adesão sem a contagem de pendentes', () => {
    // `pendentes` só vem para RH/C-Level; para os demais é null
    expect(adesaoDa360(9, null)).toBeNull()
  })

  it('tira a média geral ignorando pergunta sem resposta', () => {
    expect(mediaGeral([4, 5, 3, null, 4, 4])).toBe(4)
    expect(mediaGeral([5, 5, 5, 5, 5, 5])).toBe(5)
  })

  it('devolve nulo quando não há nenhuma média por pergunta', () => {
    expect(mediaGeral([null, null])).toBeNull()
    expect(mediaGeral(null)).toBeNull()
  })
})
