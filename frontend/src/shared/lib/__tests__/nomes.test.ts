import { describe, expect, it } from 'vitest'
import { nomeCurto } from '../nomes'

describe('nomeCurto', () => {
  it('mantém o primeiro nome e o último sobrenome', () => {
    expect(nomeCurto('Ana Maria Souza')).toBe('Ana Souza')
  })

  it('descarta as partículas do meio junto com os nomes do meio', () => {
    expect(nomeCurto('Maria Clara de Souza Lima')).toBe('Maria Lima')
  })

  it('devolve o nome inteiro quando não há sobrenome', () => {
    expect(nomeCurto('Ana')).toBe('Ana')
  })

  it('não quebra com nome vazio nem com espaço sobrando', () => {
    expect(nomeCurto('')).toBe('')
    expect(nomeCurto(null)).toBe('')
    expect(nomeCurto(undefined)).toBe('')
    expect(nomeCurto('   Ana   Maria   Souza  ')).toBe('Ana Souza')
  })

  it('leva o sobrenome junto do sufixo de geração — "Carlos Júnior" não diz quem é', () => {
    expect(nomeCurto('Carlos Eduardo da Silva Júnior')).toBe('Carlos Silva Júnior')
    expect(nomeCurto('José Pereira Neto')).toBe('José Pereira Neto')
  })

  it('aceita o sufixo abreviado e sem acento, que é como o Cadastro recebe', () => {
    expect(nomeCurto('Carlos Eduardo Silva Jr.')).toBe('Carlos Silva Jr.')
    expect(nomeCurto('Carlos Eduardo Silva JUNIOR')).toBe('Carlos Silva JUNIOR')
  })

  it('deixa o sufixo sozinho quando não há sobrenome antes dele', () => {
    expect(nomeCurto('Carlos Júnior')).toBe('Carlos Júnior')
  })

  it('ignora a partícula largada no fim do cadastro', () => {
    expect(nomeCurto('Ana da Silva de')).toBe('Ana Silva')
  })

  it('preserva o travessão da ficha sem nome em vez de devolver vazio', () => {
    expect(nomeCurto('—')).toBe('—')
  })
})
