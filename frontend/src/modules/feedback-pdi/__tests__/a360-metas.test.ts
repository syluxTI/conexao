import { describe, expect, it } from 'vitest'
import { A360_AUTO_CURTO, A360_AUTO_META, metasGeradasDa360 } from '../lib'

describe('metas de PDI geradas pela autoavaliação 360', () => {
  it('gera meta para cada competência com nota até 3', () => {
    // notas: [5, 2, 4, 3, 5, 5] → só a 2ª e a 4ª entram
    const metas = metasGeradasDa360([5, 2, 4, 3, 5, 5])
    expect(metas.map((m) => m.competencia)).toEqual([A360_AUTO_CURTO[1], A360_AUTO_CURTO[3]])
  })

  it('não gera nada quando tudo está em 4 ou 5', () => {
    expect(metasGeradasDa360([4, 5, 4, 5, 4, 4])).toEqual([])
  })

  it('põe a nota mais baixa primeiro — é por onde o PDI começa', () => {
    const metas = metasGeradasDa360([3, 1, 2, 5, 5, 5])
    expect(metas.map((m) => m.nota)).toEqual([1, 2, 3])
  })

  it('descreve a meta a partir da competência e registra a nota de origem', () => {
    const [meta] = metasGeradasDa360([2, 5, 5, 5, 5, 5])
    expect(meta.competencia).toBe('Entregas e prazo')
    expect(meta.descricao).toContain(A360_AUTO_META[0])
    // a nota precisa aparecer no texto: sem ela, o líder não sabe o quanto a
    // pessoa se cobrou naquele item ao ler a meta na ficha
    expect(meta.descricao).toContain('2/5')
  })

  it('ignora resposta incompleta em vez de inventar competência', () => {
    // array menor que o esperado não pode gerar meta de índice inexistente
    expect(metasGeradasDa360([2, 3])).toHaveLength(2)
    expect(metasGeradasDa360([])).toEqual([])
  })

  it('tem uma frase de meta para cada competência da autoavaliação', () => {
    expect(A360_AUTO_META).toHaveLength(A360_AUTO_CURTO.length)
  })
})
