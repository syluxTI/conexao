/// <reference types="node" />
// A referência fica aqui pelo mesmo motivo de `blog/__tests__/copias-gemeas.test.ts`.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * AS DUAS CÓPIAS DAS REGRAS DE EQUIPAMENTO, PROVADAS IGUAIS.
 *
 * `equipamentos.regras.ts` não tem import nenhum justamente para poder ser
 * idêntico nos dois backends. O de `supabase/` é o que roda em produção, e o
 * `regras.test.ts` só exercita o de `backend/` — sem esta prova, apertar uma
 * regra num e esquecer o outro deixaria produção frouxa, calada.
 */

function raizDoRepo(): string {
  let atual = process.cwd()
  for (let i = 0; i < 8; i += 1) {
    if (['frontend', 'backend', 'supabase'].every((pasta) => existsSync(join(atual, pasta)))) {
      return atual
    }
    const acima = dirname(atual)
    if (acima === atual) break
    atual = acima
  }
  throw new Error(`Não encontrei a raiz do monorepo a partir de ${process.cwd()}.`)
}

const RAIZ = raizDoRepo()

describe('as regras de equipamento', () => {
  it('são idênticas no backend de desenvolvimento e no de produção', () => {
    const dev = readFileSync(
      join(RAIZ, 'backend/src/modules/equipamentos/equipamentos.regras.ts'),
      'utf8',
    )
    const producao = readFileSync(
      join(RAIZ, 'supabase/functions/api/modules/equipamentos/equipamentos.regras.ts'),
      'utf8',
    )
    expect(producao).toBe(dev)
  })
})
