import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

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
    limit: () => passo,
    gte: () => passo,
    lte: () => passo,
    maybeSingle: () => passo,
    single: () => passo,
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

const { default: CulturaPage } = await import('../pages/CulturaPage')

function entrarEm(busca: string) {
  window.history.replaceState({}, '', `/cultura${busca}`)
}

function botao(nome: string) {
  return screen.queryByRole('button', { name: nome })
}

function abaAtiva(): string | null {
  const ativo = document.querySelector('.ftabs .gtab.active')
  return ativo?.textContent ?? null
}

describe('a aba Destaques dentro de Cultura organizacional', () => {
  beforeEach(() => {
    estado.role = 'colaborador'
    estado.funcao = null
    entrarEm('')
  })

  it('o colaborador comum não recebe a aba de reconhecimento', async () => {
    render(<CulturaPage />)
    expect(await screen.findByRole('button', { name: 'Squads' })).toBeInTheDocument()
    expect(botao('Destaques')).toBeNull()
  })

  it('o líder, que elege o destaque do mês, recebe a aba por último', async () => {
    estado.role = 'lider'
    render(<CulturaPage />)
    expect(await screen.findByRole('button', { name: 'Destaques' })).toBeInTheDocument()
    const abas = [...document.querySelectorAll('.ftabs .gtab')].map((b) => b.textContent)
    expect(abas[abas.length - 1]).toBe('Destaques')
  })

  it.each([
    ['o RH, que apura', 'rh', null],
    ['o C-Level, que também premia', 'cfo', null],
    ['o CFO, pela função', 'colaborador', 'aprovador_financeiro'],
    ['o Financeiro, pela função', 'colaborador', 'financeiro'],
  ])('%s recebe a aba Destaques', async (_rotulo, papel, funcao) => {
    estado.role = papel
    estado.funcao = funcao
    render(<CulturaPage />)
    expect(await screen.findByRole('button', { name: 'Destaques' })).toBeInTheDocument()
  })

  it('clicar em Destaques abre o painel com o formulário de indicar', async () => {
    estado.role = 'lider'
    render(<CulturaPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Destaques' }))
    expect(await screen.findByText('Indicar destaque')).toBeInTheDocument()
  })

  it.each([
    ['o CFO', 'aprovador_financeiro', 'Visão do CFO'],
    ['o Financeiro', 'financeiro', 'Visão do Financeiro'],
  ])('%s chega pela função e recebe o painel inteiro, com o crachá no nome dele', async (
    _rotulo,
    funcao,
    cracha,
  ) => {
    estado.role = 'colaborador'
    estado.funcao = funcao
    render(<CulturaPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Destaques' }))
    expect(await screen.findByText('Indicar destaque')).toBeInTheDocument()
    expect(screen.getByText('Consolidado do RH')).toBeInTheDocument()
    expect(screen.getAllByText(cracha).length).toBeGreaterThan(0)
    expect(screen.queryByText('Visão do RH')).toBeNull()
  })

  it('o RH com função do financeiro continua lendo "Visão do RH"', async () => {
    estado.role = 'rh'
    estado.funcao = 'financeiro'
    render(<CulturaPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Destaques' }))
    expect(await screen.findByText('Indicar destaque')).toBeInTheDocument()
    expect(screen.getAllByText('Visão do RH').length).toBeGreaterThan(0)
    expect(screen.queryByText('Visão do Financeiro')).toBeNull()
  })
})

describe('a aba pedida pela URL', () => {
  beforeEach(() => {
    estado.role = 'colaborador'
    estado.funcao = null
    entrarEm('')
  })

  it('abre em Destaques para quem alcança o assunto', async () => {
    estado.role = 'lider'
    entrarEm('?aba=destaques')
    render(<CulturaPage />)
    expect(await screen.findByText('Indicar destaque')).toBeInTheDocument()
    expect(abaAtiva()).toBe('Destaques')
  })

  it('cai em Cultura quando quem pede a aba não a alcança', async () => {
    entrarEm('?aba=destaques')
    render(<CulturaPage />)
    await waitFor(() => expect(abaAtiva()).toBe('Cultura'))
    expect(screen.queryByText('Indicar destaque')).toBeNull()
  })

  it('ignora aba que não existe', async () => {
    estado.role = 'lider'
    entrarEm('?aba=inventada')
    render(<CulturaPage />)
    await waitFor(() => expect(abaAtiva()).toBe('Cultura'))
  })
})
