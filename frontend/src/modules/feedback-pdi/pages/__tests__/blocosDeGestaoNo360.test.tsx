import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

/**
 * Quem é colaborador não vê os blocos de gestão da Avaliação 360.
 *
 * "Consolidado do ciclo", "Liderança por líder" e "O que disseram de você" são
 * leitura de quem conduz o ciclo. Os dois primeiros já saíam do papel
 * VERDADEIRO, e por isso continuavam na tela quando o RH usava a prévia
 * "ver como colaborador" — que existe justamente para mostrar o que cada papel
 * enxerga. O terceiro aparecia para todo mundo.
 */

const { apiFetch, auth } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  auth: { role: 'colaborador', realRole: 'colaborador', session: { user: { id: 'u-1' } } },
}))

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
  supabase: {
    from: () => consulta(),
    rpc: () => consulta(),
  },
}))

vi.mock('../../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../../auth/useAuth', () => ({ useAuth: () => auth }))

import FeedbackPdiPage from '../FeedbackPdiPage'

/** Mesmo motivo do teste da liderança: a página inteira monta aqui dentro. */
const ESPERA = { timeout: 5000 }

const CICLO = { id: 'c-1', titulo: '2º semestre de 2026', aberto: true, created_at: '2026-07-01' }

const CONSOLIDADO = {
  ciclo: '2º semestre de 2026',
  respondentes: 4,
  pendentes: 1,
  auto: [4, 4, 4, 4, 4, 4],
  empresa: [4, 4, 4, 4, 4, 4],
  enps: 9,
  minhaLideranca: { respostas: 0, medias: null, liberado: false },
  meusPares: { respostas: 0, medias: null, liberado: false },
}

const LIDERES = [{ lider_id: 'l-1', nome: 'Marina Souza', respostas: 2, media: 4.2 }]

beforeEach(() => {
  auth.role = 'colaborador'
  auth.realRole = 'colaborador'
  apiFetch.mockReset()
  apiFetch.mockImplementation((url: string) => {
    if (url.startsWith('/api/feedback-pdi/a360/ciclo')) return Promise.resolve({ ciclo: CICLO })
    if (url.startsWith('/api/feedback-pdi/a360/consolidado')) {
      return Promise.resolve({ consolidado: CONSOLIDADO })
    }
    if (url === '/api/feedback-pdi/a360/auto') return Promise.resolve({ autoavaliacoes: [] })
    if (url === '/api/feedback-pdi/a360/lideres') return Promise.resolve({ lideres: LIDERES })
    if (url.startsWith('/api/feedback-pdi/a360/respondentes')) {
      return Promise.resolve({ respondentes: [] })
    }
    return Promise.resolve({})
  })
})

/** Abre a aba e espera o formulário do ciclo — a prova de que o 360 carregou. */
async function abrirA360() {
  render(<FeedbackPdiPage />)
  fireEvent.click(screen.getByRole('button', { name: 'Avaliação 360' }))
  await screen.findByText('1. Autoavaliação', undefined, ESPERA)
}

describe('Avaliação 360 — blocos de gestão', () => {
  it('não mostra consolidado, liderança por líder nem o que disseram de você ao colaborador', async () => {
    await abrirA360()

    expect(screen.queryByText('Consolidado do ciclo')).not.toBeInTheDocument()
    expect(screen.queryByText('Liderança por líder')).not.toBeInTheDocument()
    expect(screen.queryByText('O que disseram de você')).not.toBeInTheDocument()
  })

  it('esconde os mesmos blocos do RH que está na prévia de colaborador', async () => {
    auth.realRole = 'rh'
    await abrirA360()

    expect(screen.queryByText('Consolidado do ciclo')).not.toBeInTheDocument()
    expect(screen.queryByText('Liderança por líder')).not.toBeInTheDocument()
    expect(screen.queryByText('O que disseram de você')).not.toBeInTheDocument()
  })

  it('mantém os três blocos para o RH fora da prévia', async () => {
    auth.role = 'rh'
    auth.realRole = 'rh'
    await abrirA360()

    expect(await screen.findByText('Consolidado do ciclo', undefined, ESPERA)).toBeInTheDocument()
    expect(screen.getByText('Liderança por líder')).toBeInTheDocument()
    expect(screen.getByText('O que disseram de você')).toBeInTheDocument()
  })
})
