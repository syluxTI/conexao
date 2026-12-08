import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

const PESQUISAS = [
  {
    id: 'p-clima',
    nome: 'Clima 2026',
    descricao: null,
    alvo: 'empresa',
    setor: null,
    data_expiracao: null,
    status: 'ativa',
    mensagem_inicial: null,
    mensagem_final: null,
    criado_por: null,
    created_at: '2026-01-01T00:00:00Z',
  },
]

const CRIADA = {
  id: 'p-nova',
  nome: 'eNPS 1º trimestre',
  descricao: null,
  alvo: 'empresa',
  setor: null,
  data_expiracao: null,
  status: 'ativa',
  mensagem_inicial: null,
  mensagem_final: null,
  criado_por: null,
  created_at: '2026-12-03T00:00:00Z',
}

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))

function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: tabela === 'pesquisas' ? PESQUISAS : [], error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (t: string) => consulta(t) },
}))
vi.mock('../../../shared/services/api', () => ({ apiFetch }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({ role: 'rh', realRole: 'rh', funcao: null, session: { user: { id: 'u1' } } }),
}))

vi.mock('../ModalEnvioDeFormulario', () => ({
  ModalEnvioDeFormulario: ({ pesquisa }: { pesquisa: { id: string } }) => (
    <div data-testid="modal-formulario">{pesquisa.id}</div>
  ),
}))
vi.mock('../ModalLinkDeSaida', () => ({
  ModalLinkDeSaida: () => <div data-testid="modal-saida" />,
}))

const { default: PesquisasPage } = await import('../pages/PesquisasPage')

async function abrirAba() {
  apiFetch.mockReset()
  apiFetch.mockImplementation((rota: string, init?: { method?: string }) => {
    if (rota === '/api/pesquisas' && init?.method === 'POST') {
      return Promise.resolve({ pesquisa: CRIADA, perguntas: [] })
    }
    return Promise.resolve({})
  })
  render(<PesquisasPage />)
  await screen.findByRole('button', { name: /Criar nova pesquisa/ })
}

function preencherESalvar(nome: string, rotulo: 'Criar formulário' | 'Salvar formulário') {
  fireEvent.change(screen.getByLabelText(/Nome do formulário/), { target: { value: nome } })
  fireEvent.click(screen.getByRole('button', { name: /Pergunta 1:/ }))
  fireEvent.change(screen.getByLabelText(/Enunciado/), {
    target: { value: 'O quanto você recomendaria a empresa?' },
  })
  fireEvent.click(screen.getByRole('button', { name: rotulo }))
}

describe('depois de criar uma pesquisa', () => {
  it('abre a lista de quem recebe o link, já na pesquisa que acabou de nascer', async () => {
    await abrirAba()
    fireEvent.click(screen.getByRole('button', { name: /Criar nova pesquisa/ }))
    preencherESalvar('eNPS 1º trimestre', 'Criar formulário')

    expect(await screen.findByTestId('modal-formulario')).toHaveTextContent('p-nova')
  })

  it('não dispara e-mail por ter salvado: o envio continua sendo um clique do RH', async () => {
    await abrirAba()
    fireEvent.click(screen.getByRole('button', { name: /Criar nova pesquisa/ }))
    preencherESalvar('eNPS 1º trimestre', 'Criar formulário')
    await screen.findByTestId('modal-formulario')

    const convites = apiFetch.mock.calls.filter((c) => String(c[0]).includes('/convites'))
    expect(convites).toEqual([])
  })

  it('fecha o construtor em vez de deixar os dois modais empilhados', async () => {
    await abrirAba()
    fireEvent.click(screen.getByRole('button', { name: /Criar nova pesquisa/ }))
    preencherESalvar('eNPS 1º trimestre', 'Criar formulário')
    await screen.findByTestId('modal-formulario')

    expect(screen.queryByRole('button', { name: 'Criar formulário' })).toBeNull()
  })
})

describe('depois de editar uma pesquisa que já existe', () => {
  it('não pede destinatários — os convites dela já saíram', async () => {
    await abrirAba()
    fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
    preencherESalvar('Clima 2026 · revisado', 'Salvar formulário')

    await screen.findByRole('button', { name: /Criar nova pesquisa/ })
    expect(screen.queryByTestId('modal-formulario')).toBeNull()
  })
})
