import { describe, expect, it } from 'vitest'
import {
  INDICADORES_SQUAD,
  mediaDaAvaliacao,
  squadDestaqueDoMes,
} from '../lib'

describe('avaliação mensal da squad', () => {
  it('tem os nove indicadores do original, na ordem em que as notas são gravadas', () => {
    expect(INDICADORES_SQUAD).toHaveLength(9)
    expect(INDICADORES_SQUAD[0]).toBe('Produtividade')
    expect(INDICADORES_SQUAD[8]).toBe('Redução de retrabalho')
  })

  it('calcula a média das notas com uma casa', () => {
    expect(mediaDaAvaliacao([10, 9, 8, 10, 9, 10, 9, 8, 9])).toBe(9.1)
    expect(mediaDaAvaliacao([0, 0, 0, 0, 0, 0, 0, 0, 0])).toBe(0)
  })

  it('devolve nulo quando não há notas', () => {
    // nulo e não zero: "sem avaliação" não é "média zero", e a diferença
    // decide se a squad aparece disputando o destaque do mês
    expect(mediaDaAvaliacao([])).toBeNull()
    expect(mediaDaAvaliacao(null)).toBeNull()
  })

  it('elege como destaque a squad de maior média', () => {
    const d = squadDestaqueDoMes([
      { nome: 'Águias', notas: [8, 8, 8, 8, 8, 8, 8, 8, 8] },
      { nome: 'Impacto', notas: [9, 9, 9, 9, 9, 9, 9, 9, 9] },
    ])
    expect(d).toEqual({ nome: 'Impacto', media: 9 })
  })

  it('ignora squad sem avaliação em vez de tratá-la como zero', () => {
    const d = squadDestaqueDoMes([
      { nome: 'Águias', notas: [7, 7, 7, 7, 7, 7, 7, 7, 7] },
      { nome: 'Impacto', notas: null },
    ])
    expect(d).toEqual({ nome: 'Águias', media: 7 })
  })

  it('não elege ninguém quando nenhuma squad foi avaliada', () => {
    expect(squadDestaqueDoMes([{ nome: 'Águias', notas: null }])).toBeNull()
    expect(squadDestaqueDoMes([])).toBeNull()
  })
})
