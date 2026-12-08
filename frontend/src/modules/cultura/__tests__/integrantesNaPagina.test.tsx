import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * INTEGRANTES DA SQUAD, DE PONTA A PONTA NA PÁGINA.
 *
 * O que os testes de `lib` e do campo não enxergam é a costura: o que a página
 * lê de `squad_integrantes`, o que ela manda no PUT e o que ela mostra depois.
 *
 * A regra mais importante é a do salvar: a lista só vai no corpo quando o RH
 * MEXEU no campo. Abrir a squad para trocar o slogan não pode regravar os
 * integrantes — com a lista mal carregada, esse save apagaria a escolha do RH
 * sem erro e sem log.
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

describe('integrantes da squad na página de Cultura', () => {
  it('salvar sem mexer nos integrantes não manda a lista', async () => {
    tabelas.atual.squad_integrantes = {
      data: [{ squad_id: 'sq1', user_id: 'ana' }],
      error: null,
    }
    const corpo = await editarESalvar()
    expect(corpo.nome).toBe('Águias')
    expect(corpo).not.toHaveProperty('integrantes')
  })

  it('vincular e desvincular manda a lista marcada', async () => {
    const corpo = await editarESalvar(() => {
      // Vem com o Comercial vinculado; tira a Bia e põe o Caio, do Marketing.
      fireEvent.click(screen.getByRole('checkbox', { name: /Bia Lima/ }))
      fireEvent.click(screen.getByRole('checkbox', { name: /Caio Dias/ }))
    })
    expect(corpo.integrantes).toEqual(['ana', 'caio'])
  })

  it('voltar a seguir o setor manda null', async () => {
    tabelas.atual.squad_integrantes = {
      data: [{ squad_id: 'sq1', user_id: 'caio' }],
      error: null,
    }
    const corpo = await editarESalvar(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Voltar a seguir o setor' }))
    })
    expect(corpo.integrantes).toBeNull()
  })

  it('não deixa salvar a squad sem ninguém vinculado', async () => {
    await abrirSquads()
    fireEvent.click(screen.getByRole('button', { name: 'Lançar informações' }))
    fireEvent.click(screen.getByRole('checkbox', { name: /Ana Souza/ }))
    fireEvent.click(screen.getByRole('checkbox', { name: /Bia Lima/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }))

    expect(await screen.findByText(/Marque ao menos um integrante/)).toBeInTheDocument()
    expect(corpoDoPut()).toBeUndefined()
  })

  it('"Ver squad" mostra os escolhidos pelo RH, e não o setor', async () => {
    tabelas.atual.squad_integrantes = {
      data: [
        { squad_id: 'sq1', user_id: 'ana' },
        { squad_id: 'sq1', user_id: 'caio' },
      ],
      error: null,
    }
    await abrirSquads()
    fireEvent.click(screen.getByRole('button', { name: 'Ver squad' }))

    const janela = await screen.findByRole('dialog', { name: 'Águias' })
    expect(within(janela).getByText('Comercial · 2 integrantes')).toBeInTheDocument()
    expect(within(janela).getByText('Caio Dias')).toBeInTheDocument()
    expect(within(janela).queryByText('Bia Lima')).toBeNull()
  })

  it('sem a tabela de integrantes, a squad segue o setor e o campo diz o que falta', async () => {
    // O frontend pode ir ao ar antes da 0088 — e o banco local de quem
    // desenvolve pode não ter recebido a migration. A tela tem de continuar de
    // pé, dizer o que falta e não deixar gravar por cima de uma lista que não leu.
    tabelas.atual.squad_integrantes = {
      data: null,
      error: {
        code: 'PGRST205',
        message: "Could not find the table 'public.squad_integrantes' in the schema cache",
      },
    }
    const corpo = await editarESalvar()
    const modal = screen.getByRole('dialog', { name: 'Editar squad' })
    expect(within(modal).getByText(/migration 0088/)).toBeInTheDocument()
    expect(within(modal).queryAllByRole('checkbox')).toHaveLength(0)
    expect(corpo).not.toHaveProperty('integrantes')

    fireEvent.click(screen.getByRole('button', { name: 'Ver squad' }))
    const janela = await screen.findByRole('dialog', { name: 'Águias' })
    expect(within(janela).getByText('Comercial · 2 integrantes')).toBeInTheDocument()
  })

  it('outra falha de leitura também trava o campo, com o aviso de recarregar', async () => {
    tabelas.atual.squad_integrantes = { data: null, error: { message: 'Failed to fetch' } }
    await abrirSquads()
    fireEvent.click(screen.getByRole('button', { name: 'Lançar informações' }))

    const modal = screen.getByRole('dialog', { name: 'Editar squad' })
    expect(within(modal).getByText(/Recarregue a página/)).toBeInTheDocument()
    expect(within(modal).queryAllByRole('checkbox')).toHaveLength(0)
  })
})
