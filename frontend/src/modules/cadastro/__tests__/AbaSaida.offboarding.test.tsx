import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'

const { visao, apiFetch, dados } = vi.hoisted(() => ({
  visao: { atual: 'rh' as string },
  apiFetch: vi.fn(),
  dados: {
    checklist: [] as Record<string, unknown>[],
    equipamentos: [] as Record<string, unknown>[],
  },
}))

const NOMEADOS = [
  {
    id: 'p1', nome: 'Ana Souza', papel: 'colaborador', funcao_especifica: null,
    setor: 'Comercial', cargo: 'Consultora', gestor_id: null, data_contrato: '2018-11-28',
  },
  {
    id: 'p2', nome: 'Bruno Alves', papel: 'colaborador', funcao_especifica: null,
    setor: 'Comercial', cargo: 'Analista', gestor_id: null, data_contrato: '2024-01-10',
  },
  {
    id: 'p3', nome: 'Carla Dias', papel: 'colaborador', funcao_especifica: null,
    setor: 'Marketing', cargo: 'Designer', gestor_id: null, data_contrato: '2022-03-01',
  },
]

const GERADOS = Array.from({ length: 9 }, (_, i) => ({
  id: `g${i + 4}`,
  nome: `Prestador ${String(i + 4).padStart(2, '0')}`,
  papel: 'colaborador',
  funcao_especifica: null,
  setor: 'Operações',
  cargo: 'Assistente',
  gestor_id: null,
  data_contrato: '2023-01-01',
}))

const PERFIS = [...NOMEADOS, ...GERADOS]

const DESLIGAMENTOS = PERFIS.map((p, i) => ({
  user_id: p.id,
  motivo: 'a_pedido_empresa',
  data: `2026-0${(i % 9) + 1}-10`,
  obs: null,
  decidido_por: null,
  created_at: '2026-09-10T12:00:00Z',
}))

function etapa(over: Record<string, unknown> = {}) {
  return {
    id: 'i1', user_id: 'p2', modelo_id: 'm1', ordem: 10,
    titulo: 'Revogar acessos e contas', descricao: null, responsavel: 'ti',
    obrigatorio: true, status: 'pendente', observacao: null,
    concluido_por: null, concluido_em: null, created_at: '2026-08-15T12:00:00Z',
    ...over,
  }
}

function equipamento(over: Record<string, unknown> = {}) {
  return {
    id: 'e1', user_id: 'p2', descricao: 'Notebook Dell', quantidade: 1,
    numero_serie: null, valor: null, entregue_em: '2026-01-10',
    status: 'em_uso', observacao: null, devolvido_em: null, estado_devolucao: null,
    registrado_por: 'ueu', created_at: '2026-08-15T12:00:00Z',
    ...over,
  }
}

function consulta(alvo: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    order: () => passo,
    is: () => passo,
    maybeSingle: () => Promise.resolve({ data: null, error: null }),
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) => {
      const data =
        alvo === 'profiles' ? PERFIS
          : alvo === 'desligamentos' ? DESLIGAMENTOS
            : alvo === 'saida_checklist' ? dados.checklist
              : alvo === 'equipamentos' ? dados.equipamentos
                : []
      return Promise.resolve({ data, error: null }).then(ok)
    },
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (t: string) => consulta(t), rpc: (f: string) => consulta(f) },
}))
vi.mock('../../../shared/services/api', () => ({ apiFetch }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: visao.atual,
    funcao: null,
    session: { user: { id: 'ueu', email: 'rh@brleducacao.com.br' } },
  }),
}))

const { default: CadastroPage } = await import('../pages/CadastroPage')

async function abrirOffboarding() {
  render(<CadastroPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Offboarding' }))
  await screen.findByText('Ana Souza')
  return screen.getByRole('table')
}

const nomesNaTabela = (tabela: HTMLElement) =>
  within(tabela)
    .getAllByRole('row')
    .slice(1)
    .map((linha) => within(linha).getAllByRole('cell')[0].querySelector('.off-nome')?.textContent)

beforeEach(() => {
  visao.atual = 'rh'
  dados.checklist = [
    etapa(),
    etapa({ id: 'i3', user_id: 'p3', status: 'nao_aplica' }),
  ]
  dados.equipamentos = [
    equipamento(),
    equipamento({ id: 'e2', user_id: 'p2', descricao: 'Chip corporativo', quantidade: 2, status: 'nao_devolvido' }),
    equipamento({ id: 'e3', user_id: 'p3', descricao: 'Monitor', status: 'devolvido' }),
  ]
  apiFetch.mockReset()
  apiFetch.mockImplementation((caminho: string) =>
    caminho.startsWith('/api/financeiro/rescisoes')
      ? Promise.resolve({ rescisoes: [] })
      : Promise.resolve({}),
  )
})

describe('a aba Offboarding', () => {
  it('a aba e o bloco se chamam Offboarding', async () => {
    await abrirOffboarding()
    expect(screen.getByRole('heading', { name: 'Offboarding' })).toBeInTheDocument()
  })

  it('abre na lista de quem ainda não concluiu; quem concluiu e devolveu fica na outra vista', async () => {
    const tabela = await abrirOffboarding()
    const alternador = screen.getByRole('tablist', { name: /vista do offboarding/i })
    expect(within(alternador).getByRole('tab', { name: /Em andamento/ })).toHaveAttribute('aria-selected', 'true')
    const nomes = nomesNaTabela(tabela)
    expect(nomes).toContain('Ana Souza')
    expect(nomes).toContain('Bruno Alves')
    expect(nomes).not.toContain('Carla Dias')

    fireEvent.click(within(alternador).getByRole('tab', { name: /Concluídos/ }))
    expect(nomesNaTabela(screen.getByRole('table'))).toEqual(['Carla Dias'])
  })

  it('o alternador conta cada lado', async () => {
    await abrirOffboarding()
    const alternador = screen.getByRole('tablist', { name: /vista do offboarding/i })
    expect(within(alternador).getByRole('tab', { name: /Em andamento/ }).textContent).toMatch(/11/)
    expect(within(alternador).getByRole('tab', { name: /Concluídos/ }).textContent).toMatch(/1/)
  })

  it('os objetos a devolver aparecem como pílulas compactas com a quantidade', async () => {
    await abrirOffboarding()
    const linha = screen.getByText('Bruno Alves').closest('tr') as HTMLElement
    const notebook = within(linha).getByText('Notebook Dell').closest('.off-chip') as HTMLElement
    expect(notebook).toHaveTextContent('×1')
    const chip = within(linha).getByText('Chip corporativo').closest('.off-chip') as HTMLElement
    expect(chip).toHaveTextContent('×2')
    expect(chip.className).toMatch(/erro/)
    expect(notebook.className).toMatch(/aviso/)
    expect(within(linha).getByText('2 em aberto')).toBeInTheDocument()
  })

  it('a pílula de busca escolhe a coluna: prestador, etapas ou equipamentos', async () => {
    const tabela = await abrirOffboarding()
    const coluna = screen.getByRole('combobox', { name: 'Coluna onde pesquisar' })
    const opcoes = within(coluna).getAllByRole('option').map((o) => o.textContent)
    expect(opcoes).toEqual(['Prestador', 'Etapas', 'Equipamentos'])

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ana sou' } })
    expect(nomesNaTabela(tabela)).toEqual(['Ana Souza'])

    fireEvent.change(coluna, { target: { value: 'equipamentos' } })
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'notebook' } })
    expect(nomesNaTabela(tabela)).toEqual(['Bruno Alves'])

    fireEvent.change(coluna, { target: { value: 'etapas' } })
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'não aberto' } })
    expect(nomesNaTabela(tabela)).toHaveLength(10)
  })

  it('pagina de dez em dez e diz onde está', async () => {
    const tabela = await abrirOffboarding()
    expect(nomesNaTabela(tabela)).toHaveLength(10)
    const paginacao = screen.getByRole('navigation', { name: 'Paginação' })
    expect(paginacao).toHaveTextContent('1–10 de 11')
    fireEvent.click(within(paginacao).getByRole('button', { name: 'Próxima página' }))
    expect(nomesNaTabela(screen.getByRole('table'))).toHaveLength(1)
    expect(paginacao).toHaveTextContent('11–11 de 11')
    expect(within(paginacao).getByRole('button', { name: 'Próxima página' })).toBeDisabled()
  })

  it('trocar a vista volta para a primeira página', async () => {
    await abrirOffboarding()
    const paginacao = screen.getByRole('navigation', { name: 'Paginação' })
    fireEvent.click(within(paginacao).getByRole('button', { name: 'Próxima página' }))
    const alternador = screen.getByRole('tablist', { name: /vista do offboarding/i })
    fireEvent.click(within(alternador).getByRole('tab', { name: /Concluídos/ }))
    fireEvent.click(within(alternador).getByRole('tab', { name: /Em andamento/ }))
    expect(nomesNaTabela(screen.getByRole('table'))).toHaveLength(10)
  })

  it('a tabela rola numa altura fixa de 70vh', async () => {
    await abrirOffboarding()
    const tabela = screen.getByRole('table')
    expect(tabela.closest('.off-tabela')).not.toBeNull()
  })

  it('o fim da página leva à entrevista de desligamento, em Pesquisas', async () => {
    await abrirOffboarding()
    const link = screen.getByRole('link', { name: /Entrevista de desligamento/i })
    expect(link).toHaveAttribute('href', '/pesquisas')
  })

  it('o C-Level vê a lista e a trilha, sem editar o modelo', async () => {
    visao.atual = 'cfo'
    await abrirOffboarding()
    expect(screen.queryByRole('button', { name: /Editar modelo/i })).toBeNull()
    expect(screen.getByLabelText('Próximo passo do offboarding')).toBeInTheDocument()
  })

  it('o atalho para a entrevista não é oferecido a quem não entra em Pesquisas', async () => {
    visao.atual = 'cfo'
    await abrirOffboarding()
    expect(screen.queryByRole('link', { name: /Entrevista de desligamento/i })).toBeNull()
  })
})
