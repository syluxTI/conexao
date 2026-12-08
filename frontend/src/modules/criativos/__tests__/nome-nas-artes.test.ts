import { describe, expect, it } from 'vitest'
import { svgAscensao, svgBirthday, svgWelcome } from '../svg'

const NOME = 'Maria Clara de Souza Lima'

describe('nome nas artes de RH', () => {
  it('a arte de boas-vindas leva primeiro nome e último sobrenome', () => {
    const svg = svgWelcome(NOME, 'Analista', 'data:image/png;base64,x', null)
    expect(svg).toContain('MARIA LIMA')
    expect(svg).not.toContain('MARIA CLARA DE SOUZA LIMA')
  })

  it('a arte de ascensão leva primeiro nome e último sobrenome', () => {
    const svg = svgAscensao(NOME, 'Coordenadora', 'data:image/png;base64,x', null)
    expect(svg).toContain('MARIA LIMA')
    expect(svg).not.toContain('MARIA CLARA DE SOUZA LIMA')
  })

  it('a arte de aniversário leva primeiro nome e último sobrenome, e não o nome completo', () => {
    const svg = svgBirthday(NOME, 'data:image/png;base64,x', null)
    expect(svg).toContain('>Maria Lima<')
    expect(svg).not.toContain(NOME)
  })

  it('o placeholder de quem não tem foto continua com as duas iniciais', () => {
    expect(svgBirthday(NOME, 'data:image/png;base64,x', null)).toContain('>ML<')
  })
})
