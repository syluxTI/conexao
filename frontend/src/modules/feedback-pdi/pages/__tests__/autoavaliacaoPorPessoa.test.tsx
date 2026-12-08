import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

/**
 * "Consolidado do ciclo" — o RH vê quem está por trás da média.
 *
 * As barras da autoavaliação do time são a média do grupo; para conduzir o PDI
 * o RH precisa saber de quem veio cada nota e o que a pessoa escreveu sobre si.
 * O dado já era acessível um a um em "Resultados por colaborador" — aqui ele
 * aparece na lista, sem quarenta cliques. O teste protege o caminho inteiro:
 * a linha existe com nome, o texto só vem depois do clique, e volta a sumir.
 */

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))

/** Encadeamento mínimo do supabase-js: todo passo devolve um thenable vazio. */
function consulta() {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    limit: () => passo,
    maybeSingle: () => passo,
    single: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: [], error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../../shared/services/supabaseClient', () => ({
  supabase: { from: () => consulta(), rpc: () => consulta() },
}))

vi.mock('../../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../../auth/useAuth', () => ({
  useAuth: () => ({ role: 'rh', realRole: 'rh', session: { user: { id: 'u-rh' } } }),
}))

import FeedbackPdiPage from '../FeedbackPdiPage'

/**
 * O padrão do findBy é 1s, e a página inteira monta dentro deste teste — com
 * a suíte rodando em paralelo o mount sozinho passa disso e o teste falha por
 * relógio, não por regressão.
 */
const ESPERA = { timeout: 5000 }

const CICLO = { id: 'c-1', titulo: '2º semestre de 2026', aberto: true, created_at: '2026-07-01' }

const CONSOLIDADO = {
  ciclo: '2º semestre de 2026',
  respondentes: 2,
  pendentes: 1,
  auto: [4, 4, 4, 4, 4, 4],
  empresa: [4, 4, 4, 4, 4, 4],
  enps: 9,
  minhaLideranca: { respostas: 0, medias: null, liberado: false },
  meusPares: { respostas: 0, medias: null, liberado: false },
}

const AUTOAVALIACOES = [
  {
    user_id: 'p-1',
    nome: 'Bruna Lima',
    notas: [5, 4, 4, 3, 5, 5],
    media: 4.3,
    fortes: 'Fecho o mês sem atraso e ajudo o time no aperto',
    desenvolver: 'Pedir ajuda antes de a entrega virar urgência',
  },
  {
    user_id: 'p-2',
    nome: 'Caio Prado',
    notas: [3, 5, 4, 4, 4, 5],
    media: 4.2,
    fortes: null,
    desenvolver: null,
  },
]

beforeEach(() => {
  apiFetch.mockReset()
  apiFetch.mockImplementation((url: string) => {
    if (url.startsWith('/api/feedback-pdi/a360/ciclo')) return Promise.resolve({ ciclo: CICLO })
    if (url.startsWith('/api/feedback-pdi/a360/consolidado')) {
      return Promise.resolve({ consolidado: CONSOLIDADO })
    }
    if (url === '/api/feedback-pdi/a360/auto') {
      return Promise.resolve({ autoavaliacoes: AUTOAVALIACOES })
    }
    if (url === '/api/feedback-pdi/a360/lideres') return Promise.resolve({ lideres: [] })
    if (url.startsWith('/api/feedback-pdi/a360/respondentes')) {
      return Promise.resolve({ respondentes: [] })
    }
    return Promise.resolve({})
  })
})

async function abrirO360() {
  render(<FeedbackPdiPage />)
  fireEvent.click(screen.getByRole('button', { name: 'Avaliação 360' }))
  return await screen.findByRole('button', { name: /Bruna Lima/ }, ESPERA)
}

describe('Consolidado do ciclo — autoavaliação pessoa a pessoa', () => {
  it('lista quem respondeu, com as notas da própria autoavaliação', async () => {
    await abrirO360()

    expect(screen.getByRole('button', { name: /Caio Prado/ })).toBeInTheDocument()
    // A primeira competência da Bruna é 5, a do Caio é 3 — as notas são de cada
    // uma, não a média do time.
    expect(screen.getByTitle(/^1\. Entrego meu trabalho.+nota 5$/)).toBeInTheDocument()
    expect(screen.getByTitle(/^1\. Entrego meu trabalho.+nota 3$/)).toBeInTheDocument()
  })

  it('o que a pessoa escreveu de si só aparece depois do clique', async () => {
    const linha = await abrirO360()
    expect(screen.queryByText(/Fecho o mês sem atraso/)).toBeNull()

    fireEvent.click(linha)
    expect(screen.getByText(/Fecho o mês sem atraso e ajudo o time no aperto/)).toBeInTheDocument()
    expect(
      screen.getByText(/Pedir ajuda antes de a entrega virar urgência/),
    ).toBeInTheDocument()

    fireEvent.click(linha)
    expect(screen.queryByText(/Fecho o mês sem atraso/)).toBeNull()
  })

  it('quem respondeu só as notas não vira cartão vazio', async () => {
    await abrirO360()

    fireEvent.click(screen.getByRole('button', { name: /Caio Prado/ }))
    expect(screen.getByText(/Respondeu só as notas, sem escrever/)).toBeInTheDocument()
  })
})
