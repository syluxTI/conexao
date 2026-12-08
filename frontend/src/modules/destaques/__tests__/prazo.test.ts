import { describe, expect, it } from 'vitest'
import { CATEGORIA_LABEL, CATEGORIAS, textoDoPrazo, ultimoDiaUtil } from '../lib'

describe('prazo dos destaques do mês', () => {
  it('conta os dias que faltam até o prazo', () => {
    // 03/07/2026 → prazo em 31/07/2026 (sexta): faltam 28 dias
    expect(textoDoPrazo(new Date(2026, 6, 3), ultimoDiaUtil(2026, 6))).toBe('faltam 28 dias')
  })

  it('avisa no singular quando falta um dia só', () => {
    expect(textoDoPrazo(new Date(2026, 6, 30), ultimoDiaUtil(2026, 6))).toBe('falta 1 dia')
  })

  it('diz que é o último dia útil, em vez de "faltam 0 dias"', () => {
    expect(textoDoPrazo(new Date(2026, 6, 31), ultimoDiaUtil(2026, 6))).toBe('último dia útil')
  })

  it('avisa quando o prazo já passou', () => {
    // 31/05/2026 é domingo → o prazo de maio recua para sexta, 29/05
    expect(textoDoPrazo(new Date(2026, 4, 30), ultimoDiaUtil(2026, 4))).toBe('prazo encerrado')
  })

  it('ignora a hora do dia ao contar — nunca deve variar conforme a hora', () => {
    const prazo = ultimoDiaUtil(2026, 6)
    const cedo = textoDoPrazo(new Date(2026, 6, 3, 0, 1), prazo)
    const tarde = textoDoPrazo(new Date(2026, 6, 3, 23, 59), prazo)
    expect(cedo).toBe(tarde)
  })

  it('recua o prazo do fim de semana para a sexta anterior', () => {
    // 31/05/2026 é domingo
    expect(ultimoDiaUtil(2026, 4).getDate()).toBe(29)
    // 31/07/2026 é sexta: fica no dia
    expect(ultimoDiaUtil(2026, 6).getDate()).toBe(31)
  })
})

describe('categorias do destaque', () => {
  it('tem as quatro do original, com rótulo para cada uma', () => {
    expect(CATEGORIAS).toEqual(['desempenho', 'valores', 'superacao', 'colaboracao'])
    for (const c of CATEGORIAS) expect(CATEGORIA_LABEL[c]).toBeTruthy()
  })
})
