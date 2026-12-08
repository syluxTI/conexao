/// <reference types="node" />
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

const RAIZ = (() => {
  let d = process.cwd()
  for (let i = 0; i < 6; i++) {
    if (readdirSync(d).includes('supabase')) return d
    d = dirname(d)
  }
  throw new Error('raiz do repositório não encontrada')
})()

function ler(caminho: string): string {
  return readFileSync(join(RAIZ, caminho), 'utf8').replace(/\r\n/g, '\n')
}

const ROTAS = {
  backend: ler('backend/src/modules/tempoDeCasa/tempoDeCasa.routes.ts'),
  edge: ler('supabase/functions/api/modules/tempoDeCasa/tempoDeCasa.routes.ts'),
}

describe('o cronograma de tempo de casa é do RH nas duas pontas', () => {
  for (const [ponta, fonte] of Object.entries(ROTAS)) {
    it(`${ponta}: o cronograma exige o papel RH, e não apenas sessão`, () => {
      expect(fonte).toContain('requireRole')
      expect(fonte).toMatch(/get\(\s*'\/cronograma',\s*requireAuth,\s*requireRole\('rh'\)/)
    })
  }
})
