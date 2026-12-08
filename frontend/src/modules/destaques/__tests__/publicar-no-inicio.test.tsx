import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { primeiroDiaDoMes } from '../lib'

/**
 * A 0006 proíbe o destacado de ver a própria indicação: a divulgação é decisão
 * do RH. O quadro do Início não relaxa isso — ele depende de o RH PUBLICAR.
 * Estes testes prendem quem pode publicar e o que a publicação manda ao
 * servidor; o recorte do que a empresa lê depois é do banco (0145).
 */

const { apiFetch, estado, tabelas } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  estado: { role: 'rh' as string, funcao: null as string | null },
  tabelas: { destaques: [] as unknown[], profiles: [] as unknown[] },
}))

function resposta(data: unknown[]) {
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
      Promise.resolve({ data, error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: {
    from: (tabela: string) =>
      resposta(
        tabela === 'destaques'
          ? tabelas.destaques
          : tabela === 'profiles'
            ? tabelas.profiles
            : [],
      ),
    rpc: () => resposta([]),
  },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: estado.role,
    realRole: estado.role,
    funcao: estado.funcao,
    viewAsRole: null,
    session: { user: { id: 'u-eu' } },
  }),
}))

import { PainelDestaques } from '../components/PainelDestaques'

const COMPETENCIA = primeiroDiaDoMes()

function destaque(over: Record<string, unknown> = {}) {
  return {
    id: 'd-1',
    user_id: 'u-ana',
    autor_id: 'u-lider',
    categoria: 'desempenho',
    setor: 'Customer Success',
    justificativa: 'Melhor nota de satisfação do mês.',
    competencia: COMPETENCIA,
    publicado_em: null,
    created_at: '2026-12-01T12:00:00Z',
    ...over,
  }
}

async function abrir() {
  render(<PainelDestaques aba="destaques" />)
  await screen.findByText('Consolidado do RH')
}

beforeEach(() => {
  apiFetch.mockReset()
  apiFetch.mockResolvedValue({ ok: true })
  estado.role = 'rh'
  estado.funcao = null
  tabelas.destaques = [destaque()]
  tabelas.profiles = [
    { id: 'u-ana', nome: 'Ana Santos', setor: 'Customer Success', gestor_id: 'u-lider' },
    { id: 'u-lider', nome: 'Letícia Oliveira', setor: 'Customer Success', gestor_id: null },
  ]
})

describe('Publicar os destaques no Início', () => {
  it('o RH recebe o botão de publicar no consolidado', async () => {
    await abrir()
    expect(screen.getByRole('button', { name: /Publicar no Início/ })).toBeInTheDocument()
  })

  it('cada linha do consolidado diz se já saiu do mundo da gestão', async () => {
    await abrir()
    expect(screen.getByText('Interno')).toBeInTheDocument()
  })

  it('publicar manda a competência inteira, e não um destaque por vez', async () => {
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: /Publicar no Início/ }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const [rota, opcoes] = apiFetch.mock.calls[0] as [string, { method: string; body: string }]
    expect(rota).toBe('/api/destaques/publicar')
    expect(opcoes.method).toBe('POST')
    expect(JSON.parse(opcoes.body)).toEqual({ competencia: COMPETENCIA, publicar: true })
  })

  it('mês já publicado oferece tirar do Início, e não publicar de novo', async () => {
    tabelas.destaques = [destaque({ publicado_em: '2026-12-02T09:00:00Z' })]
    await abrir()

    expect(screen.getByText('Publicado')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Tirar do Início/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Publicar no Início/ })).toBeNull()
  })

  it('tirar do Início manda publicar false', async () => {
    tabelas.destaques = [destaque({ publicado_em: '2026-12-02T09:00:00Z' })]
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: /Tirar do Início/ }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const [, opcoes] = apiFetch.mock.calls[0] as [string, { body: string }]
    expect(JSON.parse(opcoes.body)).toEqual({ competencia: COMPETENCIA, publicar: false })
  })

  it('mês parcialmente publicado oferece os dois caminhos e diz a conta', async () => {
    tabelas.destaques = [
      destaque({ id: 'd-1', publicado_em: '2026-12-02T09:00:00Z' }),
      destaque({ id: 'd-2', categoria: 'valores', publicado_em: null }),
    ]
    await abrir()

    expect(screen.getByText('1 de 2 no Início')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Publicar no Início/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Tirar do Início/ })).toBeInTheDocument()
  })

  it('o CFO lê o consolidado, mas não decide a divulgação', async () => {
    estado.role = 'cfo'
    await abrir()
    expect(screen.queryByRole('button', { name: /Publicar no Início/ })).toBeNull()
  })

  it('o Financeiro também lê sem publicar', async () => {
    estado.role = 'colaborador'
    estado.funcao = 'financeiro'
    await abrir()
    expect(screen.queryByRole('button', { name: /Publicar no Início/ })).toBeNull()
  })

  it('mês sem nenhuma indicação não oferece publicação', async () => {
    tabelas.destaques = []
    await abrir()
    expect(screen.queryByRole('button', { name: /Publicar no Início/ })).toBeNull()
  })

  it('falha ao publicar vira aviso, e não silêncio', async () => {
    apiFetch.mockRejectedValue(new Error('Erro 403 ao falar com o servidor.'))
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: /Publicar no Início/ }))

    expect(await screen.findByText('Erro 403 ao falar com o servidor.')).toBeInTheDocument()
  })
})
