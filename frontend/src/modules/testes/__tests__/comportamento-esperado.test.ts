import { describe, expect, it } from 'vitest'
import { TESTS, calcularIe, modo } from '../lib'
import type { ResultadoRadar } from '../lib'

const ieAntigaDeCincoDominios: ResultadoRadar = {
  chart: 'radar',
  dims: ['Autoconsciência', 'Autocontrole', 'Empatia', 'Habilidades sociais', 'Motivação'],
  vals: { Autoconsciência: 78, Autocontrole: 65, Empatia: 85, 'Habilidades sociais': 80, Motivação: 72 },
  top: 'Empatia',
  overall: 76,
}

function texto(ie: ResultadoRadar): string {
  return modo({ ie }).frases.join(' ')
}

describe('o comportamento esperado a partir da inteligência emocional', () => {
  it('lê a IE nova, de 15 facetas, no teto', () => {
    const ie = calcularIe(TESTS.ie.q.map(([, , invertida]) => (invertida ? 1 : 5)))
    const frases = texto(ie)
    expect(frases).toContain('lê bem o clima')
    expect(frases).toContain('mantém o equilíbrio')
    expect(frases).toContain('metas e superação')
  })

  it('lê a IE nova, de 15 facetas, no piso', () => {
    const ie = calcularIe(TESTS.ie.q.map(([, , invertida]) => (invertida ? 5 : 1)))
    const frases = texto(ie)
    expect(frases).toContain('orientado à tarefa')
    expect(frases).toContain('reagir no impulso')
    expect(frases).toContain('reconhecimento e propósito')
  })

  it('continua lendo a IE antiga, de cinco domínios, já gravada no banco', () => {
    const frases = texto(ieAntigaDeCincoDominios)
    expect(frases).toContain('lê bem o clima')
    expect(frases).toContain('mantém o equilíbrio')
    expect(frases).toContain('metas e superação')
  })
})
