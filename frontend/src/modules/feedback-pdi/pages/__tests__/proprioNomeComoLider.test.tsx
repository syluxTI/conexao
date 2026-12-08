import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'

/**
 * O LÍDER SE VÊ NO SELECT DE LÍDER.
 *
 * O formulário escondia de cada pessoa o próprio nome nos dois selects da 360.
 * No de pares isso está certo — ninguém é par de si mesmo. No de liderança,
 * não: quem lidera também responde o ciclo, e a leitura que ele faz da própria
 * atuação como líder é a que faltava no consolidado dele.
 *
 * A lista continua sendo a dos LÍDERES (ver `lideresAvaliaveis`); o que mudou é
 * que a própria pessoa deixou de ser retirada antes do filtro. Quem não lidera
 * ninguém continua sem se ver, e é o mesmo filtro que garante as duas coisas.
 */

const { apiFetch, ELENCO } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  /** O que `a360_pessoas_avaliaveis()` devolve desde a 0083: a lista COM quem chamou. */
  ELENCO: [
    {
      id: 'u-thiago',
      nome: 'Thiago Valentin',
      cargo: 'Coordenador',
      setor: 'TI',
      papel: 'lider',
      lidera_alguem: true,
    },
    {
      id: 'u-dulce',
      nome: 'Dulce Ribeiro',
      cargo: 'Diretora de RH',
      setor: 'RH',
      papel: 'rh',
      lidera_alguem: true,
    },
    {
      id: 'u-victoria',
      nome: 'Victoria Rodrigues',
      cargo: 'Assistente de RH',
      setor: 'RH',
      papel: 'rh',
      lidera_alguem: false,
    },
  ],
}))

/** Encadeamento mínimo do supabase-js: todo passo devolve um thenable. */
function consulta(dados: unknown[] = []) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    limit: () => passo,
    maybeSingle: () => passo,
    single: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: dados, error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../../shared/services/supabaseClient', () => ({
  supabase: {
    from: () => consulta(),
    rpc: (nome: string) => consulta(nome === 'a360_pessoas_avaliaveis' ? ELENCO : []),
  },
}))

vi.mock('../../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../../auth/useAuth', () => ({
  useAuth: () => ({
    role: 'lider',
    realRole: 'lider',
    session: { user: { id: 'u-thiago' } },
  }),
}))

import FeedbackPdiPage from '../FeedbackPdiPage'

/** O padrão do findBy é 1s, e a página inteira monta dentro deste teste. */
const ESPERA = { timeout: 5000 }

const CICLO = { id: 'c-1', titulo: '2º semestre de 2026', aberto: true, created_at: '2026-07-01' }

const CONSOLIDADO = {
  ciclo: '2º semestre de 2026',
  respondentes: 2,
  pendentes: null,
  auto: null,
  empresa: null,
  enps: null,
  minhaLideranca: { respostas: 0, medias: null, liberado: false },
  meusPares: { respostas: 0, medias: null, liberado: false },
}

beforeEach(() => {
  apiFetch.mockReset()
  apiFetch.mockImplementation((url: string) => {
    if (url.startsWith('/api/feedback-pdi/a360/ciclo')) return Promise.resolve({ ciclo: CICLO })
    if (url.startsWith('/api/feedback-pdi/a360/consolidado')) {
      return Promise.resolve({ consolidado: CONSOLIDADO })
    }
    return Promise.resolve({})
  })
})

/** Abre a aba e devolve o select de líder do primeiro bloco. */
async function selectDeLider(): Promise<HTMLElement> {
  render(<FeedbackPdiPage />)
  fireEvent.click(screen.getByRole('button', { name: 'Avaliação 360' }))
  return await screen.findByRole('combobox', { name: /Qual líder você está avaliando/ }, ESPERA)
}

describe('o próprio nome no select de líder', () => {
  it('oferece ao líder o próprio nome, para ele avaliar a própria liderança', async () => {
    const select = await selectDeLider()
    expect(
      within(select).getByRole('option', { name: 'Thiago Valentin · TI' }),
    ).toBeInTheDocument()
  })

  it('continua oferecendo os outros líderes', async () => {
    const select = await selectDeLider()
    expect(within(select).getByRole('option', { name: 'Dulce Ribeiro · RH' })).toBeInTheDocument()
  })

  it('não oferece quem não lidera ninguém — a lista é a dos líderes', async () => {
    const select = await selectDeLider()
    expect(within(select).queryByRole('option', { name: /Victoria Rodrigues/ })).toBeNull()
  })

  it('deixa o próprio nome fora da lista de pares', async () => {
    // O select de colegas não mudou, e é o ponto em que retirar a própria
    // pessoa continua certo: ninguém avalia a si mesmo como par.
    await selectDeLider()
    const colegas = screen.getByRole('combobox', { name: 'Adicionar colega' })
    expect(within(colegas).queryByRole('option', { name: /Thiago Valentin/ })).toBeNull()
    expect(within(colegas).getByRole('option', { name: /Victoria Rodrigues/ })).toBeInTheDocument()
  })
})
