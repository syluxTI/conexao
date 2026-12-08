import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'

const { visao, apiFetch } = vi.hoisted(() => ({
  visao: { atual: 'rh' as string },
  apiFetch: vi.fn(),
}))

const PERFIS = [
  {
    id: 'p1', nome: 'Ana Souza', papel: 'colaborador', funcao_especifica: null,
    setor: 'Comercial', cargo: 'Coordenadora', gestor_id: null, data_contrato: '2018-11-28',
  },
  {
    id: 'p2', nome: 'Bruno Alves', papel: 'colaborador', funcao_especifica: null,
    setor: 'Marketing', cargo: 'Analista', gestor_id: null, data_contrato: '2024-01-10',
  },
  {
    id: 'p3', nome: 'Carla Dias', papel: 'colaborador', funcao_especifica: null,
    setor: 'Comercial', cargo: 'Consultora', gestor_id: null, data_contrato: '2025-06-01',
  },
]

function consulta(alvo: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    order: () => passo,
    maybeSingle: () => Promise.resolve({ data: null, error: null }),
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: alvo === 'profiles' ? PERFIS : [], error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (t: string) => consulta(t), rpc: (f: string) => consulta(f) },
}))
vi.mock('../../../shared/services/api', () => ({ apiFetch }))
vi.mock('../gerarDocumento', () => ({ gerarDocumento: vi.fn() }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: visao.atual,
    funcao: null,
    session: { user: { id: 'ueu', email: 'rh@brleducacao.com.br' } },
  }),
}))

const { default: CadastroPage } = await import('../pages/CadastroPage')

async function abrirContrato() {
  render(<CadastroPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Contrato' }))
  await screen.findByText('Ana Souza')
  return screen.getByRole('table')
}

const nomesNaTabela = (tabela: HTMLElement) =>
  within(tabela)
    .getAllByRole('row')
    .slice(1)
    .map((linha) => within(linha).getAllByRole('cell')[0].textContent)

describe('busca e filtros da aba Contrato', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    apiFetch.mockReset()
  })

  it('a pílula pesquisa só pelo nome: não há dropdown de coluna', async () => {
    await abrirContrato()
    expect(screen.getByRole('searchbox', { name: 'Pesquisar por prestador' })).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Coluna onde pesquisar' })).toBeNull()
  })

  it('digitar um pedaço do nome deixa só quem casa', async () => {
    const tabela = await abrirContrato()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'bru' } })
    expect(nomesNaTabela(tabela)).toEqual(['Bruno Alves'])
  })

  it('o filtro de setor oferece os setores dos ativos e recorta por um deles', async () => {
    const tabela = await abrirContrato()
    const filtro = screen.getByRole('combobox', { name: 'Filtrar por setor' })
    const opcoes = within(filtro).getAllByRole('option').map((o) => o.textContent)
    expect(opcoes).toContain('Comercial')
    expect(opcoes).toContain('Marketing')
    fireEvent.change(filtro, { target: { value: 'Comercial' } })
    expect(nomesNaTabela(tabela)).toEqual(['Ana Souza', 'Carla Dias'])
  })

  it('o filtro de data recorta pelo mês da data de contrato', async () => {
    const tabela = await abrirContrato()
    const filtro = screen.getByRole('combobox', { name: 'Filtrar por data de contrato' })
    fireEvent.change(filtro, { target: { value: '2025-06' } })
    expect(nomesNaTabela(tabela)).toEqual(['Carla Dias'])
  })

  it('só esses: sem filtro de status e sem pastilha de valor', async () => {
    await abrirContrato()
    expect(screen.queryByRole('combobox', { name: 'Filtrar por status' })).toBeNull()
    expect(screen.queryByRole('button', { name: /ordenar por valor/i })).toBeNull()
  })

  it('tabela zerada pelos filtros diz isso e oferece limpar', async () => {
    const tabela = await abrirContrato()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zzz' } })
    expect(within(tabela).getByText(/Nenhum prestador encontrado/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Limpar filtros/i }))
    expect(nomesNaTabela(tabela)).toHaveLength(3)
  })
})
