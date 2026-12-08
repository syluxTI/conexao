/// <reference types="node" />
// A referência fica aqui pelo mesmo motivo de `migracoes-numeradas.test.ts`.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * A METADE CSS DE "A LISTA DENTRO DE UM MODAL" (ver `Select.test.tsx`).
 *
 * O componente marca o menu com `.dd-menu-em-modal` quando o gatilho está num
 * `.modal`; quem o põe por cima do diálogo é o z-index do index.css. Lido do
 * arquivo porque, nos testes, o Vitest não processa CSS — um `?raw` volta vazio.
 */

function raizDoFrontend(): string {
  let atual = process.cwd()
  for (let i = 0; i < 8; i += 1) {
    if (existsSync(join(atual, 'src', 'index.css'))) return atual
    if (existsSync(join(atual, 'frontend', 'src', 'index.css'))) return join(atual, 'frontend')
    const acima = dirname(atual)
    if (acima === atual) break
    atual = acima
  }
  throw new Error(`Não encontrei frontend/src/index.css a partir de ${process.cwd()}.`)
}

const ESTILOS = readFileSync(join(raizDoFrontend(), 'src', 'index.css'), 'utf8')

/** O z-index do bloco cujo seletor é EXATAMENTE este, no começo da linha. */
function zIndexDe(seletor: string): number {
  const escapado = seletor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const bloco = new RegExp(`(^|\\n)${escapado}\\s*\\{([^}]*)\\}`).exec(ESTILOS)
  const z = bloco == null ? null : /z-index:\s*(\d+)/.exec(bloco[2])
  if (z == null) throw new Error(`Sem z-index para ${seletor} no index.css.`)
  return Number(z[1])
}

describe('a lista suspensa e o modal', () => {
  it('o menu de um campo dentro do modal fica acima do modal', () => {
    expect(zIndexDe('.dd-menu.dd-menu-em-modal')).toBeGreaterThan(zIndexDe('.modal'))
  })

  it('o menu de um campo da página fica abaixo, para o modal cobri-lo', () => {
    expect(zIndexDe('.dd-menu')).toBeLessThan(zIndexDe('.modal'))
  })
})
