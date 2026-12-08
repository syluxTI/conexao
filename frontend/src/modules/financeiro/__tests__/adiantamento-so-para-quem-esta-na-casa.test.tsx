import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'

/**
 * O SELETOR DE COLABORADOR DO ADIANTAMENTO SÓ OFERECE QUEM TEM FOLHA.
 *
 * Duas exclusões, pelo mesmo motivo — adiantamento é DESCONTO EM FOLHA:
 *
 *   · o DESLIGADO. `profiles` devolve quem saiu também — e tem que devolver,
 *     senão a fila e o histórico perderiam o nome de quem pediu antes de sair.
 *     Quem separa os dois é `desligados_ids` (0049);
 *   · a conta FORA DA FOLHA (`profiles.fora_da_folha`, 0100): a conta de TI que
 *     administra o portal tem perfil, tem papel e não tem desligamento — e por
 *     isso aparecia no seletor (02/11/2026) como se fosse alguém a quem pagar.
 *     Ela já fica fora da folha derivada (`computarFolha`); aqui é o mesmo corte.
 *
 * O servidor recusa os dois de novo (`conferirQuemRecebe`); este é o atalho.
 */

const { visao } = vi.hoisted(() => ({ visao: { atual: 'rh' as string } }))

const PERFIS = [
  { id: 'urh', nome: 'Rita do RH', setor: 'RH', gestor_id: null, fora_da_folha: false },
  { id: 'u1', nome: 'Ana Ativa', setor: 'Comercial', gestor_id: null, fora_da_folha: false },
  { id: 'u9', nome: 'Bruno Desligado', setor: 'Comercial', gestor_id: null, fora_da_folha: false },
  { id: 'u7', nome: 'ti.portal@exemplo.com', setor: 'Diretoria', gestor_id: null, fora_da_folha: true },
]
/** As colunas pedidas a cada tabela — para conferir que `fora_da_folha` vem junto. */
const colunas: Record<string, string> = {}
const DESLIGADOS = [{ user_id: 'u9' }]

function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: (cols: string) => {
      colunas[tabela] = cols
      return passo
    },
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) => {
      const data = tabela === 'profiles' ? PERFIS : tabela === 'desligados_ids' ? DESLIGADOS : []
      return Promise.resolve({ data, error: null }).then(ok)
    },
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (t: string) => consulta(t), rpc: (f: string) => consulta(f) },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch: vi.fn() }))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: visao.atual,
    funcao: null,
    session: { user: { id: 'urh' } },
  }),
}))

const { default: FinanceiroPage } = await import('../pages/FinanceiroPage')

/**
 * O card "Solicitar adiantamento" nasce FECHADO (sanfona, 05/11/2026): o
 * seletor só entra no documento depois do clique no cabeçalho.
 */
async function abrirSolicitacao() {
  render(<FinanceiroPage />)
  fireEvent.click(await screen.findByRole('button', { name: /Solicitar adiantamento/ }))
}

describe('adiantamento aberto pelo RH — o seletor de colaborador', () => {
  beforeEach(() => {
    visao.atual = 'rh'
  })

  it('oferece quem está na casa e esconde quem foi desligado', async () => {
    await abrirSolicitacao()
    const seletor = await screen.findByLabelText(/^Colaborador/)
    const nomes = within(seletor)
      .getAllByRole('option')
      .map((o) => o.textContent)
      .filter((n) => n !== 'Selecione…')
    expect(nomes.join(' | ')).toContain('Ana Ativa')
    expect(nomes.join(' | ')).not.toContain('Bruno Desligado')
  })

  it('esconde a conta fora da folha — não há folha onde descontar', async () => {
    await abrirSolicitacao()
    const seletor = await screen.findByLabelText(/^Colaborador/)
    const nomes = within(seletor)
      .getAllByRole('option')
      .map((o) => o.textContent)
    expect(nomes.join(' | ')).toContain('Rita do RH')
    expect(nomes.join(' | ')).not.toContain('ti.portal@exemplo.com')
    // O corte depende da coluna vir no select: sem ela, `undefined` passa como
    // "está na folha" (ver `!== true` em computarFolha) e a conta volta.
    expect(colunas['profiles']).toContain('fora_da_folha')
  })
})
