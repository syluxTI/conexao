/// <reference types="node" />
// A referência fica aqui pelo mesmo motivo de `migracoes-numeradas.test.ts`.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * A 0109 NÃO PODE DEPENDER DE `saida_equipamentos` EXISTIR.
 *
 * Em produção a 0079 está registrada no histórico, mas a tabela não existe —
 * e o primeiro deploy da 0109 (06/10/2026) abortou em
 * `relation "public.saida_equipamentos" does not exist`, levando junto o deploy
 * das edge functions. A cópia das linhas antigas só pode rodar se a tabela
 * estiver lá; fora do bloco que confere isso, nenhuma linha de código pode
 * citá-la.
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

const SQL = readFileSync(
  join(raizDoRepo(), 'supabase', 'migrations', '0109_controle_de_equipamentos.sql'),
  'utf8',
)

/** O código, sem as linhas de comentário — elas citam a tabela para explicar. */
const CODIGO = SQL.split('\n')
  .filter((linha) => !linha.trimStart().startsWith('--'))
  .join('\n')

describe('0109 · controle de equipamentos', () => {
  it('a cópia de saida_equipamentos só roda se a tabela existir', () => {
    expect(CODIGO).toMatch(/to_regclass\('public\.saida_equipamentos'\)/)
  })

  it('fora do bloco que confere a existência, ninguém cita saida_equipamentos', () => {
    const blocos = CODIGO.match(/do \$\$[\s\S]*?\$\$;/g) ?? []
    const guardado = blocos.find((b) => b.includes("to_regclass('public.saida_equipamentos')"))
    expect(guardado).toBeDefined()
    // Strings ('...') saem da conta: o comentário da tabela nova cita a antiga
    // por nome, e texto não é referência que o Postgres resolva.
    const resto = CODIGO.replace(guardado!, '').replace(/'(?:[^']|'')*'/g, "''")
    expect(resto).not.toMatch(/saida_equipamentos/)
  })
})
