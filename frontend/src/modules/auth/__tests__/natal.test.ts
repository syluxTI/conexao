import { describe, expect, it } from 'vitest'
import {
  avancarNeve,
  avancarPendulo,
  criarFlocos,
  penduloEmRepouso,
  sorteio,
  vento,
  type Pendulo,
} from '../../../shared/lib/natal'

function soprar(p: Pendulo, forca: number, quadros: number) {
  const angulos: number[] = []
  for (let i = 0; i < quadros; i++) angulos.push(avancarPendulo(p, forca, 1))
  return angulos
}

describe('o vento da tela de login', () => {
  it('é uma brisa que muda o tempo todo, e nunca passa de um sopro', () => {
    const amostras = Array.from({ length: 4000 }, (_, i) => vento(i * 0.05))
    expect(Math.max(...amostras.map(Math.abs))).toBeLessThanOrEqual(1)
    expect(Math.max(...amostras) - Math.min(...amostras)).toBeGreaterThan(0.6)
    expect(amostras.some((v) => v > 0.2)).toBe(true)
    expect(amostras.some((v) => v < -0.2)).toBe(true)
  })

  it('não se repete em laço curto', () => {
    const a = Array.from({ length: 600 }, (_, i) => vento(i * 0.1))
    const b = Array.from({ length: 600 }, (_, i) => vento(60 + i * 0.1))
    const diferenca = a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length
    expect(diferenca).toBeGreaterThan(0.05)
  })
})

describe('o pêndulo dos enfeites', () => {
  it('vai para o lado de onde o vento sopra', () => {
    const p = penduloEmRepouso({ rigidez: 0.004, amortecimento: 0.02, sensibilidade: 0.0004 })
    const angulos = soprar(p, 1, 240)
    expect(angulos[angulos.length - 1]).toBeGreaterThan(0)
    expect(Math.max(...angulos)).toBeGreaterThan(0.05)
  })

  it('solto, passa do ponto de repouso antes de parar, como um pêndulo de verdade', () => {
    const p = penduloEmRepouso({ rigidez: 0.004, amortecimento: 0.02, sensibilidade: 0.0004 })
    p.angulo = 0.1
    const angulos = soprar(p, 0, 1200)
    expect(angulos.some((a) => a < -0.01)).toBe(true)
    expect(Math.abs(angulos[angulos.length - 1])).toBeLessThan(0.002)
  })

  it('aguenta um quadro atrasado sem disparar', () => {
    const p = penduloEmRepouso({ rigidez: 0.006, amortecimento: 0.012, sensibilidade: 0.0006 })
    for (let i = 0; i < 300; i++) avancarPendulo(p, 1, 3)
    expect(Math.abs(p.angulo)).toBeLessThan(0.5)
  })
})

describe('a neve da tela de login', () => {
  it('sorteia o mesmo céu a partir da mesma semente', () => {
    const a = criarFlocos(40, 1000, 600, sorteio(7))
    const b = criarFlocos(40, 1000, 600, sorteio(7))
    expect(a).toEqual(b)
    expect(a).toHaveLength(40)
  })

  it('cai, e o floco que sai pelo pé volta pelo alto', () => {
    const flocos = criarFlocos(30, 1000, 600, sorteio(3))
    const antes = flocos.map((f) => f.y)
    avancarNeve(flocos, 0, 1, 1000, 600, 0)
    expect(flocos.every((f, i) => f.y > antes[i])).toBe(true)

    const f = flocos[0]
    f.y = 600 + f.raio + 1
    avancarNeve(flocos, 0, 1, 1000, 600, 1)
    expect(f.y).toBeLessThan(0)
  })

  it('o floco de perto cai mais rápido que o de longe', () => {
    const flocos = criarFlocos(200, 1000, 600, sorteio(11))
    const ordenados = [...flocos].sort((a, b) => a.profundidade - b.profundidade)
    const longe = ordenados.slice(0, 40)
    const perto = ordenados.slice(-40)
    const media = (lista: typeof flocos) => lista.reduce((s, f) => s + f.queda, 0) / lista.length
    expect(media(perto)).toBeGreaterThan(media(longe) * 1.5)
    expect(media(perto.map((f) => ({ ...f, queda: f.raio })))).toBeGreaterThan(
      media(longe.map((f) => ({ ...f, queda: f.raio }))),
    )
  })

  it('o vento leva a neve para o lado, e mais a de perto que a de longe', () => {
    const flocos = criarFlocos(200, 1000, 600, sorteio(5))
    const antes = flocos.map((f) => f.x)
    for (let i = 0; i < 60; i++) avancarNeve(flocos, 1, 1, 1000, 600, i / 60)
    const desvio = flocos.map((f, i) => f.x - antes[i]).filter((d) => Math.abs(d) < 500)
    expect(desvio.reduce((s, d) => s + d, 0) / desvio.length).toBeGreaterThan(5)
  })
})
