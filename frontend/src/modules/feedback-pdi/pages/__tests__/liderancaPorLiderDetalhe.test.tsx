import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

/**
 * "Liderança por líder" — o RH abre o líder e vê quem opinou e o que escreveu.
 *
 * A listagem mostrava só a média. Para conduzir a conversa de desenvolvimento
 * com o líder, o RH precisa do texto — e de quem veio. Este teste protege o
 * caminho inteiro: a linha é clicável, a chamada leva o id do líder e o que
 * volta aparece na tela, nota a nota e texto a texto.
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
  supabase: {
    from: () => consulta(),
    rpc: () => consulta(),
  },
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
  respondentes: 4,
  pendentes: 1,
  auto: [4, 4, 4, 4, 4, 4],
  empresa: [4, 4, 4, 4, 4, 4],
  enps: 9,
  minhaLideranca: { respostas: 0, medias: null, liberado: false },
  meusPares: { respostas: 0, medias: null, liberado: false },
}

const LIDERES = [{ lider_id: 'l-1', nome: 'Marina Souza', respostas: 2, media: 4.2 }]

const AVALIACOES = [
  {
    respondente_id: 'p-1',
    nome: 'Caio Prado',
    notas: [5, 4, 5, 4, 3, 5],
    media: 4.3,
    manter: 'As dailies curtas de segunda',
    melhorar: 'Avisar a mudança de prioridade antes de virar urgência',
    comentario: null,
  },
]

beforeEach(() => {
  apiFetch.mockReset()
  apiFetch.mockImplementation((url: string) => {
    if (url.startsWith('/api/feedback-pdi/a360/ciclo')) return Promise.resolve({ ciclo: CICLO })
    if (url.startsWith('/api/feedback-pdi/a360/consolidado')) {
      return Promise.resolve({ consolidado: CONSOLIDADO })
    }
    if (url === '/api/feedback-pdi/a360/auto') return Promise.resolve({ autoavaliacoes: [] })
    if (url === '/api/feedback-pdi/a360/lideres') return Promise.resolve({ lideres: LIDERES })
    if (url.startsWith('/api/feedback-pdi/a360/lideres/')) {
      return Promise.resolve({ avaliacoes: AVALIACOES })
    }
    if (url.startsWith('/api/feedback-pdi/a360/respondentes')) {
      return Promise.resolve({ respondentes: [] })
    }
    return Promise.resolve({})
  })
})

async function abrirALideranca() {
  render(<FeedbackPdiPage />)
  fireEvent.click(screen.getByRole('button', { name: 'Avaliação 360' }))
  fireEvent.click(await screen.findByRole('button', { name: /Marina Souza/ }, ESPERA))
}

describe('Liderança por líder — detalhe para o RH', () => {
  it('abre o líder e mostra quem opinou, com o que escreveu', async () => {
    await abrirALideranca()

    expect(await screen.findByText('Caio Prado', undefined, ESPERA)).toBeInTheDocument()
    expect(screen.getByText(/As dailies curtas de segunda/)).toBeInTheDocument()
    expect(
      screen.getByText(/Avisar a mudança de prioridade antes de virar urgência/),
    ).toBeInTheDocument()
  })

  it('pede o detalhe pelo id do líder, e só depois do clique', async () => {
    render(<FeedbackPdiPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Avaliação 360' }))
    const linha = await screen.findByRole('button', { name: /Marina Souza/ }, ESPERA)

    const detalhe = () =>
      apiFetch.mock.calls.filter((c: unknown[]) => String(c[0]).includes('/a360/lideres/'))
    expect(detalhe()).toHaveLength(0)

    fireEvent.click(linha)
    await screen.findByText('Caio Prado', undefined, ESPERA)
    expect(String(detalhe()[0][0])).toContain('l-1')
  })

  it('fecha o detalhe ao clicar de novo no mesmo líder', async () => {
    await abrirALideranca()
    await screen.findByText('Caio Prado', undefined, ESPERA)

    fireEvent.click(screen.getByRole('button', { name: /Marina Souza/ }))
    expect(screen.queryByText('Caio Prado')).toBeNull()
  })
})
