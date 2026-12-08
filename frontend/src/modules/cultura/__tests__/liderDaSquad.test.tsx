import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

/**
 * O LÍDER DO TIME É UMA PESSOA (0098).
 *
 * É ele quem passa a ver o time da squad em PDI, Feedback e diárias, então o
 * campo deixa de ser nome digitado — texto não serve de credencial: cada pessoa
 * pode mudar o próprio nome no portal (0001), e um nome escrito diferente ou um
 * homônimo decidiriam quem lê o PDI de quem.
 */

type Resposta = { data: unknown; error: unknown }

const { apiFetch, tabelas } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  tabelas: { atual: {} as Record<string, Resposta> },
}))

function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    limit: () => passo,
    maybeSingle: () => passo,
    single: () => passo,
    then: (ok: (r: Resposta) => unknown, falha?: (e: unknown) => unknown) =>
      Promise.resolve(tabelas.atual[tabela] ?? { data: [], error: null }).then(ok, falha),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (tabela: string) => consulta(tabela), rpc: () => consulta('rpc') },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({ role: 'rh', realRole: 'rh', session: { user: { id: 'u-rh' } } }),
}))

import CulturaPage from '../pages/CulturaPage'

const PESSOAS = [
  { id: 'ana', nome: 'Ana Souza', cargo: 'Vendedora', setor: 'Comercial' },
  { id: 'bia', nome: 'Bia Lima', cargo: 'SDR', setor: 'Comercial' },
  { id: 'caio', nome: 'Caio Dias', cargo: 'Designer', setor: 'Marketing' },
]

const AGUIAS = {
  id: 'sq1',
  setor: 'Comercial',
  nome: 'Águias',
  slogan: 'Sempre à frente',
  cor: '#c0392b',
  missao: null,
  valores: null,
  postura: null,
  dna: null,
  grito: null,
  lider: null,
  vice: null,
  bandeira_path: null,
  ordem: 0,
  criado_por: null,
  created_at: '2026-01-01T00:00:00Z',
}

/** O corpo do PUT da identidade da squad, já parseado. */
function corpoDoPut(): Record<string, unknown> | undefined {
  const chamada = apiFetch.mock.calls.find(
    ([rota, init]) => rota === '/api/cultura/squads/sq1' && (init as RequestInit)?.method === 'PUT',
  )
  return chamada ? JSON.parse(String((chamada[1] as RequestInit).body)) : undefined
}

async function abrirSquads() {
  render(<CulturaPage />)
  fireEvent.click(screen.getByRole('button', { name: 'Squads' }))
  await screen.findByRole('button', { name: 'Lançar informações' })
}

async function editarESalvar(mexer: () => void = () => {}) {
  await abrirSquads()
  fireEvent.click(screen.getByRole('button', { name: 'Lançar informações' }))
  mexer()
  fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }))
  await screen.findByText('Squad atualizada.')
  await waitFor(() => expect(corpoDoPut()).toBeDefined())
  return corpoDoPut() as Record<string, unknown>
}

beforeEach(() => {
  tabelas.atual = {
    squads: { data: [AGUIAS], error: null },
    squad_integrantes: { data: [], error: null },
  }
  apiFetch.mockReset()
  apiFetch.mockImplementation((rota: string) =>
    String(rota).includes('/organograma')
      ? Promise.resolve({ pessoas: PESSOAS })
      : Promise.resolve({ squad: AGUIAS }),
  )
})

describe('o líder do time na página de Cultura', () => {
  it('é escolhido na lista de pessoas, e vai como lider_id junto com o nome', async () => {
    const corpo = await editarESalvar(() => {
      fireEvent.change(screen.getByLabelText(/^Líder/), { target: { value: 'bia' } })
    })
    expect(corpo.lider_id).toBe('bia')
    expect(corpo.lider).toBe('Bia Lima')
  })

  it('abre a squad com a pessoa que já lidera escolhida', async () => {
    tabelas.atual.squads = { data: [{ ...AGUIAS, lider: 'Ana Souza', lider_id: 'ana' }], error: null }
    await abrirSquads()
    fireEvent.click(screen.getByRole('button', { name: 'Lançar informações' }))
    expect(screen.getByLabelText(/^Líder/)).toHaveValue('ana')
  })

  it('squad antiga, com o líder só em texto, mostra o nome e pede a pessoa — e salvar sem mexer não apaga o nome', async () => {
    tabelas.atual.squads = { data: [{ ...AGUIAS, lider: 'Matheus Santana' }], error: null }
    const corpo = await editarESalvar(() => {
      expect(screen.getByRole('option', { name: 'Matheus Santana (escolha a pessoa na lista)' })).toBeInTheDocument()
    })
    expect(corpo.lider_id).toBeNull()
    expect(corpo.lider).toBe('Matheus Santana')
  })

  it('tirar o líder tira o nome junto', async () => {
    tabelas.atual.squads = { data: [{ ...AGUIAS, lider: 'Ana Souza', lider_id: 'ana' }], error: null }
    const corpo = await editarESalvar(() => {
      fireEvent.change(screen.getByLabelText(/^Líder/), { target: { value: '' } })
    })
    expect(corpo.lider_id).toBeNull()
    expect(corpo.lider).toBe('')
  })
})
