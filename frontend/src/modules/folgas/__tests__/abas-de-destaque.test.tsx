import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'

const { estado } = vi.hoisted(() => ({
  estado: {
    role: 'colaborador' as string,
    funcao: null as string | null,
  },
}))

function consulta() {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    gte: () => passo,
    lte: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: [], error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: () => consulta(), rpc: () => consulta() },
}))
vi.mock('../../../shared/services/api', () => ({ apiFetch: vi.fn() }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: estado.role,
    realRole: estado.role,
    funcao: estado.funcao,
    session: { user: { id: 'u-eu' } },
  }),
}))

const { default: FolgasPage } = await import('../pages/FolgasPage')

function entrarEm(busca: string) {
  window.history.replaceState({}, '', `/folgas${busca}`)
}

function abaAtiva(): string | null {
  const ativo = document.querySelector('.ftabs .gtab.active')
  return ativo?.textContent ?? null
}

describe('Destaques saiu de Folgas & recessos', () => {
  beforeEach(() => {
    estado.role = 'colaborador'
    estado.funcao = null
    entrarEm('')
  })

  it.each([
    ['o líder', 'lider', null],
    ['o RH', 'rh', null],
    ['o CFO, pela função', 'colaborador', 'aprovador_financeiro'],
  ])('%s não encontra mais a aba Destaques aqui — ela mora em Cultura', async (_rotulo, papel, funcao) => {
    estado.role = papel
    estado.funcao = funcao
    render(<FolgasPage />)
    expect(await screen.findByRole('button', { name: 'Mapa do time' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Destaques' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Premiações' })).toBeNull()
  })

  it('o link antigo ?aba=destaques cai em Solicitar em vez de abrir uma aba vazia', async () => {
    estado.role = 'lider'
    entrarEm('?aba=destaques')
    render(<FolgasPage />)
    await waitFor(() => expect(abaAtiva()).toBe('Solicitar'))
    expect(screen.queryByText('Indicar destaque')).toBeNull()
  })

  it('cai em Solicitar quando o colaborador pede a aba de aprovações', async () => {
    entrarEm('?aba=aprov')
    render(<FolgasPage />)
    await waitFor(() => expect(abaAtiva()).toBe('Solicitar'))
  })
})
