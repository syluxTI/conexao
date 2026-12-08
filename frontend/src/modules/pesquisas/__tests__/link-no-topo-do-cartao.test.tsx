import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { ID_ENTREVISTA_DESLIGAMENTO } from '../lib'

function pesquisa(id: string, nome: string, status = 'ativa') {
  return {
    id,
    nome,
    descricao: null,
    alvo: 'empresa',
    setor: null,
    data_expiracao: null,
    status,
    mensagem_inicial: null,
    mensagem_final: null,
    criado_por: null,
    created_at: '2026-01-01T00:00:00Z',
  }
}

const CRIADA = pesquisa('p-nova', 'eNPS 1º trimestre')

let lista = [
  pesquisa(ID_ENTREVISTA_DESLIGAMENTO, 'Entrevista de Desligamento'),
  pesquisa('p-clima', 'Clima 2026'),
]

const { apiFetch, copiarTexto } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  copiarTexto: vi.fn(),
}))

function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: tabela === 'pesquisas' ? lista : [], error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (t: string) => consulta(t) },
}))
vi.mock('../../../shared/services/api', () => ({ apiFetch }))
vi.mock('../../../shared/lib/areaDeTransferencia', () => ({ copiarTexto }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({ role: 'rh', realRole: 'rh', funcao: null, session: { user: { id: 'u1' } } }),
}))

vi.mock('../ModalLinkDeSaida', () => ({
  ModalLinkDeSaida: () => <div data-testid="modal-saida" />,
}))
vi.mock('../ModalEnvioDeFormulario', () => ({
  ModalEnvioDeFormulario: () => <div data-testid="modal-formulario" />,
}))

const { default: PesquisasPage } = await import('../pages/PesquisasPage')

function cartao(nome: string): HTMLElement {
  const alvo = screen.getByRole('heading', { name: nome }).closest('.pq-card')
  if (alvo == null) throw new Error(`não achei o cartão de ${nome}`)
  return alvo as HTMLElement
}

async function abrirAba() {
  lista = [
    pesquisa(ID_ENTREVISTA_DESLIGAMENTO, 'Entrevista de Desligamento'),
    pesquisa('p-clima', 'Clima 2026'),
  ]
  apiFetch.mockReset()
  copiarTexto.mockReset()
  copiarTexto.mockResolvedValue(true)
  apiFetch.mockImplementation((rota: string, init?: { method?: string }) => {
    if (rota === '/api/pesquisas' && init?.method === 'POST') {
      lista = [CRIADA, ...lista]
      return Promise.resolve({ pesquisa: CRIADA, perguntas: [] })
    }
    return Promise.resolve({})
  })
  render(<PesquisasPage />)
  await screen.findByRole('heading', { name: 'Clima 2026' })
}

describe('o link de preenchimento no cartão da pesquisa', () => {
  it('mostra o endereço do formulário por escrito, pronto para copiar e colar', async () => {
    await abrirAba()

    const campo = within(cartao('Clima 2026')).getByLabelText('Link de preenchimento')
    expect(campo).toHaveValue(`${window.location.origin}/formulario/p-clima`)
    expect(campo).toHaveAttribute('readonly')
  })

  it('copia o mesmo endereço que mostra', async () => {
    await abrirAba()

    const clima = within(cartao('Clima 2026'))
    fireEvent.click(clima.getByRole('button', { name: /Copiar link/ }))

    expect(copiarTexto).toHaveBeenCalledWith(`${window.location.origin}/formulario/p-clima`)
  })

  it('a Entrevista de Desligamento também tem o link, com o aviso de que ele é coletivo', async () => {
    await abrirAba()

    const entrevista = within(cartao('Entrevista de Desligamento'))
    expect(entrevista.getByLabelText('Link de preenchimento')).toBeInTheDocument()
    const aviso = entrevista.getByText(/Link coletivo/)
    expect(aviso).toBeInTheDocument()
    expect(aviso.textContent).toMatch(/Link de saída/)
  })

  it('a pesquisa comum não leva o aviso de link coletivo — ali ele é o normal', async () => {
    await abrirAba()
    const comum = within(cartao('Clima 2026'))
    expect(comum.queryByText(/Link coletivo/)).toBeNull()
  })

  it('já traz o link da pesquisa que acabou de nascer', async () => {
    await abrirAba()
    fireEvent.click(screen.getByRole('button', { name: /Criar nova pesquisa/ }))
    fireEvent.change(screen.getByLabelText(/Nome do formulário/), {
      target: { value: 'eNPS 1º trimestre' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Pergunta 1:/ }))
    fireEvent.change(screen.getByLabelText(/Enunciado/), {
      target: { value: 'O quanto você recomendaria a empresa?' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Criar formulário' }))

    await screen.findByRole('heading', { name: 'eNPS 1º trimestre' })
    expect(
      within(cartao('eNPS 1º trimestre')).getByLabelText('Link de preenchimento'),
    ).toHaveValue(`${window.location.origin}/formulario/p-nova`)
  })
})
