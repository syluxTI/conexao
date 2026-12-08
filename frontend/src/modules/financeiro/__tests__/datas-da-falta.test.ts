import { describe, expect, it } from 'vitest'
import { recortarNaCompetencia, rotuloDosDiasDeFalta } from '../lib'

/**
 * QUANDO a pessoa faltou, na linha da folha.
 *
 * Antes, a linha vermelha repetia o valor que já estava logo acima ("1 dia de
 * falta · R$ 166,67" embaixo de "R$ 166,67"). O número que o RH não tem é a
 * DATA: é ela que ele confere contra o registro em Folgas.
 */
describe('rotuloDosDiasDeFalta', () => {
  it('um dia sozinho aparece como a data', () => {
    expect(rotuloDosDiasDeFalta([{ inicio: '2026-08-12', fim: '2026-08-12' }])).toBe('12/08')
  })

  it('um intervalo aparece como início a fim', () => {
    expect(rotuloDosDiasDeFalta([{ inicio: '2026-08-12', fim: '2026-08-14' }])).toBe(
      '12/08 a 14/08',
    )
  })

  /** Faltou sexta e segunda: dois lançamentos, duas datas, sem virar intervalo. */
  it('dias soltos ficam separados, e não viram um intervalo', () => {
    expect(
      rotuloDosDiasDeFalta([
        { inicio: '2026-08-14', fim: '2026-08-14' },
        { inicio: '2026-08-17', fim: '2026-08-17' },
      ]),
    ).toBe('14/08 · 17/08')
  })

  it('mistura data solta e intervalo na mesma linha', () => {
    expect(
      rotuloDosDiasDeFalta([
        { inicio: '2026-08-03', fim: '2026-08-03' },
        { inicio: '2026-08-19', fim: '2026-08-21' },
      ]),
    ).toBe('03/08 · 19/08 a 21/08')
  })

  it('sem falta, sem rótulo', () => {
    expect(rotuloDosDiasDeFalta([])).toBe('')
  })

  /**
   * Muitos lançamentos não podem esticar a coluna. A partir do quarto, o rótulo
   * resume — quem precisa do detalhe abre o módulo de Folgas.
   */
  it('resume quando são muitos lançamentos', () => {
    const cinco = ['05', '07', '11', '19', '26'].map((d) => ({
      inicio: `2026-08-${d}`,
      fim: `2026-08-${d}`,
    }))
    expect(rotuloDosDiasDeFalta(cinco)).toBe('05/08 · 07/08 · 11/08 +2')
  })
})

describe('recortarNaCompetencia', () => {
  it('não mexe no que já cabe no mês', () => {
    expect(recortarNaCompetencia('2026-08-01', '2026-08-10', '2026-08-12')).toEqual({
      inicio: '2026-08-10',
      fim: '2026-08-12',
    })
  })

  /** A folha de outubro mostra os dias de outubro, não os quatro do intervalo. */
  it('corta a falta que vem do mês anterior', () => {
    expect(recortarNaCompetencia('2026-10-01', '2026-09-30', '2026-10-02')).toEqual({
      inicio: '2026-10-01',
      fim: '2026-10-02',
    })
  })

  it('corta a falta que avança para o mês seguinte', () => {
    expect(recortarNaCompetencia('2026-09-01', '2026-09-30', '2026-10-02')).toEqual({
      inicio: '2026-09-30',
      fim: '2026-09-30',
    })
  })

  it('o recorte respeita o último dia de cada mês', () => {
    expect(recortarNaCompetencia('2026-02-01', '2026-02-20', '2026-03-05').fim).toBe('2026-02-28')
    expect(recortarNaCompetencia('2024-02-01', '2024-02-20', '2024-03-05').fim).toBe('2024-02-29')
  })
})
