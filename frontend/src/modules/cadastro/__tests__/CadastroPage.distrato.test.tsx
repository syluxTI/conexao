import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const { visao, apiFetch, gerar } = vi.hoisted(() => ({
  visao: { atual: 'rh' as string },
  apiFetch: vi.fn(),
  gerar: vi.fn(),
}))

const PERFIS = [
  {
    id: 'p1', nome: 'Ana Souza', papel: 'colaborador', funcao_especifica: null,
    setor: 'Comercial', cargo: 'Coordenadora', gestor_id: null, data_contrato: '2018-11-28',
  },
  {
    id: 'p2', nome: 'Bruno Alves', papel: 'colaborador', funcao_especifica: null,
    setor: 'Comercial', cargo: 'Analista', gestor_id: null, data_contrato: '2024-01-10',
  },
  {
    id: 'p3', nome: 'Carla Dias', papel: 'colaborador', funcao_especifica: null,
    setor: 'Marketing', cargo: 'Consultora', gestor_id: null, data_contrato: '2025-06-01',
  },
  {
    id: 'p4', nome: 'Diego Rocha', papel: 'colaborador', funcao_especifica: null,
    setor: 'Produto', cargo: 'Designer', gestor_id: null, data_contrato: '2025-02-03',
  },
]

const FICHAS = [
  {
    user_id: 'p2', cpf: '98765432100', cnpj: null, celular: '11912345678',
    pix: 'bruno@exemplo.com', endereco: 'Rua 7, 100', cidade: 'Goiânia',
    estado: 'GO', cep: '74000000', nascimento: '1988-03-11', valor_mensal: 3000,
  },
  {
    user_id: 'p3', cpf: '12345678909', cnpj: null, celular: null,
    pix: null, endereco: 'Av. Central, 50', cidade: 'Brasília',
    estado: 'DF', cep: null, nascimento: null, valor_mensal: 5000,
  },
]

const DESLIGAMENTOS = [
  { user_id: 'p2', motivo: 'a_pedido_prestador', data: '2026-08-15', obs: null,
    decidido_por: null, created_at: '2026-08-15T12:00:00Z' },
  { user_id: 'p3', motivo: 'a_pedido_empresa', data: '2026-09-03', obs: 'Fim do projeto.',
    decidido_por: null, created_at: '2026-09-03T12:00:00Z' },
  { user_id: 'p4', motivo: 'pendente', data: '2026-09-20', obs: null,
    decidido_por: null, created_at: '2026-09-20T12:00:00Z' },
]

function consulta(alvo: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    order: () => passo,
    maybeSingle: () => Promise.resolve({ data: null, error: null }),
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) => {
      const data =
        alvo === 'profiles' ? PERFIS
          : alvo === 'fichas' ? FICHAS
            : alvo === 'desligamentos' ? DESLIGAMENTOS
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
vi.mock('../gerarDocumento', () => ({ gerarDocumento: gerar }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: visao.atual,
    funcao: null,
    session: { user: { id: 'ueu', email: 'rh@brleducacao.com.br' } },
  }),
}))

const { default: CadastroPage } = await import('../pages/CadastroPage')

async function abrirDistrato() {
  render(<CadastroPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Distrato' }))
  await screen.findByText('Bruno Alves')
  return screen.getByRole('table')
}

const linhaDe = (nome: string) => screen.getByText(nome).closest('tr') as HTMLElement

const botaoDa = (linha: HTMLElement) => within(linha).queryByRole('button', { name: /Baixar/i })

const nomesNaTabela = (tabela: HTMLElement) =>
  within(tabela)
    .getAllByRole('row')
    .slice(1)
    .map((linha) => within(linha).getAllByRole('cell')[0].textContent)

describe('a aba Distrato e quitação', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    apiFetch.mockReset()
    gerar.mockReset()
    gerar.mockResolvedValue(undefined)
  })

  it('todo desligado tem o Baixar habilitado, com ficha incompleta ou sem ficha nenhuma', async () => {
    await abrirDistrato()
    for (const nome of ['Bruno Alves', 'Carla Dias', 'Diego Rocha']) {
      const botao = botaoDa(linhaDe(nome))
      expect(botao, nome).toBeInTheDocument()
      expect(botao, nome).not.toBeDisabled()
    }
  })

  it('quem não tem ficha gera mesmo assim, e o que faltar é o gerador que diz', async () => {
    gerar.mockRejectedValue(new Error('Não dá para gerar: falta o CPF ou o CNPJ na ficha.'))
    await abrirDistrato()
    fireEvent.click(botaoDa(linhaDe('Diego Rocha')) as HTMLElement)
    fireEvent.click(screen.getByRole('menuitem', { name: /Word/ }))
    await waitFor(() => expect(gerar).toHaveBeenCalledTimes(1))
    expect(await screen.findByText(/falta o CPF ou o CNPJ/i)).toBeInTheDocument()
  })

  it('clicar no nome abre o balão com o resumo da saída', async () => {
    await abrirDistrato()
    fireEvent.click(screen.getByRole('button', { name: 'Bruno Alves' }))
    const balao = screen.getByRole('dialog', { name: /Bruno Alves/ })
    expect(within(balao).getByText('Analista')).toBeInTheDocument()
    expect(within(balao).getByText('987.654.321-00')).toBeInTheDocument()
    expect(within(balao).getByText('10/01/2024')).toBeInTheDocument()
    expect(within(balao).getByText('15/08/2026')).toBeInTheDocument()
    expect(within(balao).getByText('A pedido do prestador')).toBeInTheDocument()
    expect(within(balao).getByText(/pronto para o termo/i)).toBeInTheDocument()
  })

  it('o balão mostra a observação da saída e avisa o que falta para o termo', async () => {
    await abrirDistrato()
    fireEvent.click(screen.getByRole('button', { name: 'Diego Rocha' }))
    const balao = screen.getByRole('dialog', { name: /Diego Rocha/ })
    expect(within(balao).getByText(/falta/i).textContent).toMatch(/CPF ou o CNPJ/)
    expect(within(balao).getByText(/falta/i).textContent).toMatch(/endereço/)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog', { name: /Resumo da saída/ })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Carla Dias' }))
    const daCarla = screen.getByRole('dialog', { name: /Carla Dias/ })
    expect(within(daCarla).getByText('Fim do projeto.')).toBeInTheDocument()
  })

  it('um balão de cada vez: abrir o segundo fecha o primeiro', async () => {
    await abrirDistrato()
    fireEvent.click(screen.getByRole('button', { name: 'Bruno Alves' }))
    fireEvent.mouseDown(screen.getByRole('button', { name: 'Carla Dias' }))
    fireEvent.click(screen.getByRole('button', { name: 'Carla Dias' }))
    expect(screen.getAllByRole('dialog', { name: /Resumo da saída/ })).toHaveLength(1)
    expect(screen.getByRole('dialog', { name: /Carla Dias/ })).toBeInTheDocument()
  })

  it('a pílula pesquisa só pelo nome: não há dropdown de coluna', async () => {
    const tabela = await abrirDistrato()
    expect(screen.getByRole('searchbox', { name: 'Pesquisar por prestador' })).toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: 'Coluna onde pesquisar' })).toBeNull()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'car' } })
    expect(nomesNaTabela(tabela)).toEqual(['Carla Dias'])
  })

  it('o filtro de data recorta pelo mês da saída', async () => {
    const tabela = await abrirDistrato()
    const filtro = screen.getByRole('combobox', { name: 'Filtrar por saída' })
    fireEvent.change(filtro, { target: { value: '2026-09' } })
    expect(nomesNaTabela(tabela)).toEqual(['Carla Dias', 'Diego Rocha'])
  })

  it('o filtro de motivo oferece só os motivos presentes e recorta por um deles', async () => {
    const tabela = await abrirDistrato()
    const filtro = screen.getByRole('combobox', { name: 'Filtrar por motivo' })
    const opcoes = within(filtro).getAllByRole('option').map((o) => o.textContent)
    expect(opcoes).toContain('A pedido da empresa')
    expect(opcoes).toContain('Pendente')
    fireEvent.change(filtro, { target: { value: 'A pedido da empresa' } })
    expect(nomesNaTabela(tabela)).toEqual(['Carla Dias'])
  })

  it('sem filtro de setor e sem pastilha de valor: a tabela não tem essas colunas', async () => {
    await abrirDistrato()
    expect(screen.queryByRole('combobox', { name: 'Filtrar por setor' })).toBeNull()
    expect(screen.queryByRole('button', { name: /ordenar por valor/i })).toBeNull()
  })

  it('tabela zerada pelos filtros diz isso e oferece limpar', async () => {
    const tabela = await abrirDistrato()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zzz' } })
    expect(within(tabela).getByText(/Nenhum prestador encontrado/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Limpar filtros/i }))
    expect(nomesNaTabela(tabela)).toHaveLength(3)
  })

  it('o C-Level lê a lista e abre o balão, mas não gera o termo', async () => {
    visao.atual = 'cfo'
    await abrirDistrato()
    expect(botaoDa(linhaDe('Bruno Alves'))).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Bruno Alves' }))
    expect(screen.getByRole('dialog', { name: /Bruno Alves/ })).toBeInTheDocument()
  })
})
