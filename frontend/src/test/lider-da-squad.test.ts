/// <reference types="node" />
// A referência fica aqui pelo mesmo motivo de `migracoes-numeradas.test.ts`.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * AS TRAVAS DA 0098 (o time do líder passa a incluir a squad que ele lidera).
 *
 * O comportamento foi conferido num banco de verdade; o que se fixa aqui são as
 * decisões que uma edição distraída desfaria sem nenhum teste de tela perceber:
 *   · FOLGAS FICAM DE FORA: na 0045, quem vê as ausências é quem as decide, e
 *     quem decide o pedido de quem não tem gestor é o RH;
 *   · `lidera(líder, colaborador)` é do BACKEND: aberta ao navegador, diria
 *     quem é gestor de quem, que a policy de `profiles` esconde;
 *   · toda policy recriada usa a regra nova — nenhuma volta ao `is_gestor`.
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

const SQL = readFileSync(join(raizDoRepo(), 'supabase', 'migrations', '0098_lider_da_squad.sql'), 'utf8')
// Sem os comentários: eles citam `ausencias` e `is_gestor` para explicar o que NÃO muda.
const CODIGO = SQL.split('\n')
  .filter((linha) => !linha.trimStart().startsWith('--'))
  .join('\n')

describe('0098 · o time do líder pela squad', () => {
  it('não mexe nas folgas: nenhuma policy de ausências é recriada', () => {
    expect(CODIGO).not.toMatch(/on public\.ausencias/)
    expect(CODIGO).not.toMatch(/function public\.is_gestor/)
  })

  it('lidera(líder, colaborador) não é chamável pelo navegador', () => {
    expect(CODIGO).toMatch(/revoke all on function public\.lidera\(uuid, uuid\) from public, anon, authenticated/)
    expect(CODIGO).toMatch(/grant execute on function public\.lidera\(uuid, uuid\) to service_role;/)
    expect(CODIGO).not.toMatch(/grant execute on function public\.lidera\(uuid, uuid\) to [^;]*authenticated/)
  })

  it('toda policy recriada usa o time (eh_do_meu_time) e nenhuma volta ao is_gestor', () => {
    const policies = CODIGO.split(/create policy /).slice(1)
    expect(policies.length).toBeGreaterThanOrEqual(10)
    for (const p of policies) {
      expect(p).toContain('eh_do_meu_time')
      expect(p).not.toContain('is_gestor')
      expect(p).not.toMatch(/gestor_id = auth\.uid\(\)/)
    }
  })

  it('o líder da squad é gravado pela PESSOA, nunca pelo nome digitado', () => {
    expect(CODIGO).toMatch(/lider_id uuid references auth\.users \(id\) on delete set null/)
    expect(CODIGO).toMatch(/s\.lider_id = p_lider/)
  })
})
