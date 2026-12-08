import { describe, expect, it } from 'vitest'
import { rotuloDaSemana } from '../lib'

describe('rotuloDaSemana', () => {
  it('mesma quinzena do mesmo mês: cita o mês uma vez só', () => {
    // O formato do original: "Semana de 6 a 12 de julho".
    expect(rotuloDaSemana('2026-07-06', '2026-07-12')).toBe('Semana de 6 a 12 de julho')
  })

  it('semana que atravessa o mês nomeia os dois meses', () => {
    // "de 29 a 5 de julho" esconderia que a semana começou em junho.
    expect(rotuloDaSemana('2026-06-29', '2026-07-05')).toBe(
      'Semana de 29 de junho a 5 de julho',
    )
  })

  it('semana que atravessa o ano também nomeia os dois meses', () => {
    expect(rotuloDaSemana('2026-12-28', '2027-01-03')).toBe(
      'Semana de 28 de dezembro a 3 de janeiro',
    )
  })

  it('não zera o dia à esquerda', () => {
    // "Semana de 06 a 12" ficaria com cara de data de sistema.
    expect(rotuloDaSemana('2026-03-02', '2026-03-08')).toBe('Semana de 2 a 8 de março')
  })

  it('cobre os doze meses em português', () => {
    const meses = Array.from({ length: 12 }, (_, i) => {
      const mes = String(i + 1).padStart(2, '0')
      return rotuloDaSemana(`2026-${mes}-05`, `2026-${mes}-11`)
    })
    expect(meses).toEqual([
      'Semana de 5 a 11 de janeiro',
      'Semana de 5 a 11 de fevereiro',
      'Semana de 5 a 11 de março',
      'Semana de 5 a 11 de abril',
      'Semana de 5 a 11 de maio',
      'Semana de 5 a 11 de junho',
      'Semana de 5 a 11 de julho',
      'Semana de 5 a 11 de agosto',
      'Semana de 5 a 11 de setembro',
      'Semana de 5 a 11 de outubro',
      'Semana de 5 a 11 de novembro',
      'Semana de 5 a 11 de dezembro',
    ])
  })
})
