import { describe, expect, it } from 'vitest'
import { historicoDeAvaliacoes, rotuloDaCompetencia, itensDeLinha } from '../lib'
import type { AvaliacaoSquad } from '../lib'

/**
 * O que a janela "Ver squad" precisa calcular: o histórico na ordem certa, o
 * rótulo do mês e a quebra dos campos multilinha em chips.
 */

function aval(competencia: string, notas: number[] = [8, 8, 8]): AvaliacaoSquad {
  return {
    id: competencia,
    squad_id: 'sq',
    competencia,
    notas,
    destaque: null,
    conquistas: null,
    dificuldades: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  }
}

describe('rotuloDaCompetencia', () => {
  it('mostra o mês por extenso', () => {
    expect(rotuloDaCompetencia('2026-08-01')).toBe('Agosto de 2026')
    expect(rotuloDaCompetencia('2026-01-01')).toBe('Janeiro de 2026')
  })

  it('não passa por Date — o dia 01 em UTC vira o mês anterior no Brasil', () => {
    // Com `new Date('2026-03-01')` e fuso -03, isto viraria "Fevereiro".
    expect(rotuloDaCompetencia('2026-03-01')).toBe('Março de 2026')
  })

  it('devolve o valor cru quando o formato não é o esperado', () => {
    expect(rotuloDaCompetencia('sei lá')).toBe('sei lá')
  })
})

describe('historicoDeAvaliacoes', () => {
  it('ordena do mês mais recente para o mais antigo', () => {
    const h = historicoDeAvaliacoes([aval('2026-06-01'), aval('2026-08-01'), aval('2026-07-01')])
    expect(h.map((a) => a.competencia)).toEqual(['2026-08-01', '2026-07-01', '2026-06-01'])
  })

  it('vira lista vazia quando não há avaliação — e não quebra', () => {
    expect(historicoDeAvaliacoes([])).toEqual([])
    expect(historicoDeAvaliacoes(undefined)).toEqual([])
  })

  it('atravessa a virada de ano na ordem certa', () => {
    const h = historicoDeAvaliacoes([aval('2025-12-01'), aval('2026-01-01')])
    expect(h.map((a) => a.competencia)).toEqual(['2026-01-01', '2025-12-01'])
  })
})

describe('itensDeLinha', () => {
  it('quebra o texto multilinha em itens', () => {
    expect(itensDeLinha('Cooperação\nConfiança\nRespeito')).toEqual([
      'Cooperação',
      'Confiança',
      'Respeito',
    ])
  })

  it('descarta linha em branco e espaço solto', () => {
    expect(itensDeLinha('  Um  \n\n\n  Dois ')).toEqual(['Um', 'Dois'])
  })

  it('texto vazio ou nulo vira lista vazia', () => {
    expect(itensDeLinha(null)).toEqual([])
    expect(itensDeLinha('   ')).toEqual([])
  })
})
