/// <reference types="node" />
// A referência fica aqui pelo mesmo motivo de `migracoes-numeradas.test.ts`.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * AS TRAVAS DA 0102 (o líder enxerga os colaboradores do PRÓPRIO setor).
 *
 * O time do líder mora numa função só, `public.lidera` — é dela que saem o
 * `meu_time()` das telas, o `eh_do_meu_time()` das policies e o `lidera` que o
 * servidor pergunta antes de gravar. Até a 0101 ela só conhecia o gestor direto
 * e a squad; o líder cujo setor não virou squad, ou cuja squad tem lista de
 * integrantes incompleta, via só parte do setor em PDI, Feedback, Financeiro e
 * testes. O comportamento foi conferido num banco de verdade; o que se fixa
 * aqui são as decisões que uma edição distraída desfaria.
 */

function raizDoRepo(): string {
  let atual = process.cwd()
  for (let i = 0; i < 6; i++) {
    if (['frontend', 'backend', 'supabase'].every((pasta) => existsSync(join(atual, pasta)))) {
      return atual
    }
    atual = dirname(atual)
  }
  throw new Error('raiz do repositório não encontrada')
}

const SQL = readFileSync(
  join(raizDoRepo(), 'supabase', 'migrations', '0102_lider_ve_o_proprio_setor.sql'),
  'utf8',
)
// Sem os comentários: eles citam `ausencias` e `is_gestor` para explicar o que NÃO muda.
const CODIGO = SQL.split('\n')
  .filter((linha) => !linha.trimStart().startsWith('--'))
  .join('\n')

describe('0102 · o líder enxerga o próprio setor', () => {
  it('o time passa a incluir quem é do setor do líder, com a grafia normalizada', () => {
    expect(CODIGO).toMatch(/create or replace function public\.lidera\(p_lider uuid, p_colaborador uuid\)/)
    expect(CODIGO).toMatch(/lower\(btrim\(c\.setor\)\) = lower\(btrim\(l\.setor\)\)/)
  })

  it('só o PAPEL líder ganha o setor — colaborador que é gestor de alguém não', () => {
    // Sem isto, todo colaborador "lideraria" os colegas do mesmo setor e leria
    // o PDI deles pela policy.
    expect(CODIGO).toMatch(/l\.papel = 'lider'/)
  })

  it('pelo setor entram os colaboradores — não o RH, o C-Level nem outro líder', () => {
    expect(CODIGO).toMatch(/c\.papel = 'colaborador'/)
  })

  it('setor em branco não é o time de ninguém', () => {
    expect(CODIGO).toMatch(/nullif\(btrim\(l\.setor\), ''\) is not null/)
  })

  it('é soma: o gestor direto e a squad continuam valendo', () => {
    expect(CODIGO).toMatch(/c\.gestor_id = p_lider/)
    expect(CODIGO).toMatch(/s\.lider_id = p_lider/)
    expect(CODIGO).toMatch(/public\.squad_integrantes/)
  })

  it('lidera(líder, colaborador) continua fechada ao navegador', () => {
    expect(CODIGO).toMatch(
      /revoke all on function public\.lidera\(uuid, uuid\) from public, anon, authenticated/,
    )
    expect(CODIGO).toMatch(/grant execute on function public\.lidera\(uuid, uuid\) to service_role;/)
    expect(CODIGO).not.toMatch(/grant execute on function public\.lidera\(uuid, uuid\) to [^;]*authenticated/)
  })

  it('não mexe nas folgas nem nas policies — elas já perguntam ao `lidera`', () => {
    expect(CODIGO).not.toMatch(/on public\.ausencias/)
    expect(CODIGO).not.toMatch(/function public\.is_gestor/)
    expect(CODIGO).not.toMatch(/create policy/)
  })
})
