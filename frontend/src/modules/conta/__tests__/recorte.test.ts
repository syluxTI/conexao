import { describe, expect, it } from 'vitest'
import { areaFonte, escalaMinima, limitarDeslocamento } from '../recorte'

const LADO = 300

describe('escalaMinima', () => {
  it('cobre o quadrado pelo lado menor de uma imagem deitada', () => {
    // 600×400: o lado curto é a altura, e é ela que precisa alcançar 300.
    expect(escalaMinima(600, 400, LADO)).toBeCloseTo(0.75)
  })

  it('cobre o quadrado pelo lado menor de uma imagem em pé', () => {
    expect(escalaMinima(400, 600, LADO)).toBeCloseTo(0.75)
  })

  it('amplia a imagem menor que o quadrado, em vez de deixar buraco', () => {
    expect(escalaMinima(150, 150, LADO)).toBeCloseTo(2)
  })

  it('devolve 1 para imagem sem dimensão, em vez de dividir por zero', () => {
    expect(escalaMinima(0, 0, LADO)).toBe(1)
  })
})

describe('limitarDeslocamento', () => {
  // 600×400 na escala mínima (0.75) → 450×300: sobra só na horizontal.
  const larg = 600
  const alt = 400
  const escala = 0.75

  it('não deixa arrastar para além da borda esquerda da imagem', () => {
    expect(limitarDeslocamento({ x: 80, y: 0 }, larg, alt, escala, LADO).x).toBe(0)
  })

  it('não deixa arrastar para além da borda direita da imagem', () => {
    // 450 de largura menos os 300 do quadrado = 150 de curso possível.
    expect(limitarDeslocamento({ x: -400, y: 0 }, larg, alt, escala, LADO).x).toBe(-150)
  })

  it('trava o eixo sem folga — aqui a altura casa exatamente com o quadrado', () => {
    expect(limitarDeslocamento({ x: 0, y: -50 }, larg, alt, escala, LADO).y).toBe(0)
    expect(limitarDeslocamento({ x: 0, y: 50 }, larg, alt, escala, LADO).y).toBe(0)
  })

  it('deixa em paz o deslocamento que já está dentro do curso', () => {
    expect(limitarDeslocamento({ x: -70, y: 0 }, larg, alt, escala, LADO)).toEqual({ x: -70, y: 0 })
  })

  it('libera os dois eixos quando o zoom passa do mínimo', () => {
    // escala 1 → 600×400: sobram 300 na horizontal e 100 na vertical.
    const d = limitarDeslocamento({ x: -999, y: -999 }, larg, alt, 1, LADO)
    expect(d).toEqual({ x: -300, y: -100 })
  })
})

describe('areaFonte', () => {
  it('converte o deslocamento da tela em pixels da imagem original', () => {
    // Arrastado 150px para a esquerda numa escala de 0.75 → 200px da origem.
    const a = areaFonte({ x: -150, y: 0 }, 0.75, LADO)
    expect(a.sx).toBeCloseTo(200)
    expect(a.sy).toBeCloseTo(0)
    expect(a.tamanho).toBeCloseTo(400)
  })

  it('sem deslocamento, recorta a partir do canto da imagem', () => {
    const a = areaFonte({ x: 0, y: 0 }, 2, LADO)
    expect(a).toEqual({ sx: 0, sy: 0, tamanho: 150 })
  })
})
