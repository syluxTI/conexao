import { describe, expect, it } from 'vitest'

import { MAX_ORIGENS_NA_CELULA, origensVisiveis } from '../lib'
import { MOTIVOS_DIARIA } from '../../../shared/lib/diarias'

/**
 * AS DIÁRIAS ABERTAS DENTRO DA CÉLULA DA FOLHA.
 *
 * A coluna Diárias mostrava só o total, e o detalhe de cada lançamento vivia no
 * `title` — invisível para quem confere a folha lado a lado com a aba de
 * Diárias. Estes testes seguram o que a célula lista e o que ela resume.
 */

function item(id: string, valor: number, motivo: string | null) {
  return { id, valor, motivo, descricao: null }
}

describe('origens visíveis de um lançamento da folha', () => {
  it('traz valor e motivo de cada diária, na ordem em que vieram', () => {
    const { visiveis, restantes } = origensVisiveis(
      { valor: 275, itens: [item('d1', 125, 'turbo'), item('d2', 150, 'focus')] },
      MOTIVOS_DIARIA,
    )
    expect(restantes).toBe(0)
    expect(visiveis.map((v) => v.texto)).toEqual([
      expect.stringMatching(/^R\$.125,00 · Turbo$/),
      expect.stringMatching(/^R\$.150,00 · Focus$/),
    ])
  })

  it('usa o rótulo do catálogo, e não a chave gravada no banco', () => {
    // 'sallus' é a chave antiga de "Salus": a folha tem que ler como a aba lê.
    const { visiveis } = origensVisiveis({ valor: 125, itens: [item('d1', 125, 'sallus')] }, MOTIVOS_DIARIA)
    expect(visiveis[0].texto).toContain('Salus')
    expect(visiveis[0].texto).not.toContain('sallus')
  })

  it('mostra só o valor quando a diária não tem motivo', () => {
    const { visiveis } = origensVisiveis({ valor: 125, itens: [item('d1', 125, null)] }, MOTIVOS_DIARIA)
    expect(visiveis[0].texto).toMatch(/^R\$.125,00$/)
  })

  it('resume o que passa do limite em vez de esticar a linha da folha', () => {
    const itens = Array.from({ length: MAX_ORIGENS_NA_CELULA + 2 }, (_, i) =>
      item(`d${i}`, 125, 'turbo'),
    )
    const { visiveis, restantes } = origensVisiveis({ valor: 125 * itens.length, itens }, MOTIVOS_DIARIA)
    expect(visiveis).toHaveLength(MAX_ORIGENS_NA_CELULA)
    expect(restantes).toBe(2)
  })

  it('não lista nada quando o lançamento não veio de solicitação nenhuma', () => {
    const { visiveis, restantes } = origensVisiveis({ valor: 0, itens: [] }, MOTIVOS_DIARIA)
    expect(visiveis).toEqual([])
    expect(restantes).toBe(0)
  })
})
