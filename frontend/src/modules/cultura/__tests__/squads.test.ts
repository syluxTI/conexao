import { describe, expect, it } from 'vitest'
import { PROJETO_SQUADS, prazoDaAvaliacao } from '../lib'

describe('PROJETO_SQUADS', () => {
  it('tem as 14 seções do projeto, numeradas de 1 a 14', () => {
    expect(PROJETO_SQUADS).toHaveLength(14)
    expect(PROJETO_SQUADS.map((s) => s.numero)).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14,
    ])
  })

  it('toda seção tem título e algum conteúdo', () => {
    for (const secao of PROJETO_SQUADS) {
      expect(secao.titulo.trim(), `seção ${secao.numero}`).not.toBe('')
      const conteudo = (secao.paragrafos?.length ?? 0) + (secao.itens?.length ?? 0)
      expect(conteudo, `seção ${secao.numero}`).toBeGreaterThan(0)
    }
  })
})

describe('prazoDaAvaliacao', () => {
  it('é o último dia do mês quando cai em dia útil', () => {
    // 31/07/2026 é uma sexta-feira.
    expect(prazoDaAvaliacao(new Date(2026, 6, 10))).toBe('2026-07-31')
  })

  it('recua para a sexta quando o último dia cai no fim de semana', () => {
    // 31/05/2026 é domingo — o prazo é sexta, 29/05.
    expect(prazoDaAvaliacao(new Date(2026, 4, 10))).toBe('2026-05-29')
  })

  it('recua da mesma forma quando o último dia é sábado', () => {
    // 31/01/2026 é sábado — o prazo é sexta, 30/01.
    expect(prazoDaAvaliacao(new Date(2026, 0, 5))).toBe('2026-01-30')
  })

  it('acerta fevereiro de ano bissexto', () => {
    // 29/02/2028 é uma terça-feira.
    expect(prazoDaAvaliacao(new Date(2028, 1, 3))).toBe('2028-02-29')
  })

  it('usa o mês da data recebida, não o mês seguinte', () => {
    // Chamado no último dia do mês, o prazo ainda é daquele mês.
    expect(prazoDaAvaliacao(new Date(2026, 6, 31))).toBe('2026-07-31')
  })
})
