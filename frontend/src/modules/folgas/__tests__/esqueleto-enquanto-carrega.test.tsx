import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'

/**
 * ENQUANTO A LEITURA ESTÁ EM VOO, A TABELA NÃO DIZ QUE ESTÁ VAZIA.
 *
 * Era o estado mais comum do portal e o mais mal contado: `ausencias` nasce
 * `[]`, e `[]` é exatamente o que a tela desenha quando a pessoa nunca pediu
 * nada. Quem abria a tela num 3G lia "Você ainda não fez nenhuma solicitação de
 * ausência." sobre uma lista que estava chegando — e, na aba do líder, "Nenhuma
 * solicitação de ausência pendente." sobre uma fila com gente esperando.
 *
 * O teste prende a resposta do banco num `Promise` que só resolve quando ele
 * manda: é o único jeito de MEDIR a janela de carregamento. Com o mock
 * resolvendo na hora, ela passa dentro de um microtask e nenhuma asserção a
 * alcança — o teste nasceria verde sem medir nada.
 */

const { visao, apiFetch, portao } = vi.hoisted(() => {
  /** O portão: a consulta só responde quando o teste chamar `abrir`. */
  let liberar: (linhas: unknown[]) => void = () => undefined
  const portao = {
    espera: new Promise<unknown[]>((ok) => {
      liberar = ok
    }),
    abrir(linhas: unknown[] = []) {
      liberar(linhas)
    },
    reiniciar() {
      portao.espera = new Promise<unknown[]>((ok) => {
        liberar = ok
      })
    },
  }
  return { visao: { atual: 'colaborador' as string }, apiFetch: vi.fn(), portao }
})

function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    gte: () => passo,
    lte: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      // Só `ausencias` passa pelo portão: `profiles` responde na hora, como
      // sempre, para o teste medir a tabela e não o mapa de nomes.
      (tabela === 'ausencias'
        ? portao.espera
        : Promise.resolve([] as unknown[])
      ).then((data) => ok({ data, error: null })),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (tabela: string) => consulta(tabela), rpc: () => consulta('') },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: visao.atual,
    funcao: null,
    session: { user: { id: 'u1' } },
  }),
}))

const { default: FolgasPage } = await import('../pages/FolgasPage')

const VAZIO = 'Você ainda não fez nenhuma solicitação de ausência.'

function minhaAusencia() {
  return {
    id: 'a1',
    user_id: 'u1',
    tipo: 'recesso',
    data_inicio: '2026-10-05',
    data_fim: '2026-10-09',
    periodo: null,
    dias: 5,
    motivo: null,
    status: 'pendente',
    decidido_por: null,
    decidido_em: null,
    justificativa: null,
    origem: null,
    created_at: '2026-10-01T12:00:00.000Z',
  }
}

describe('a espera da primeira leitura', () => {
  beforeEach(() => {
    portao.reiniciar()
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ recessos: [] })
  })

  it('mostra esqueleto no lugar da tabela, e não a frase de lista vazia', async () => {
    render(<FolgasPage />)

    // O osso está no lugar das linhas…
    await waitFor(() => expect(document.querySelectorAll('.skel').length).toBeGreaterThan(0))
    // …e a frase que mente não está em lugar nenhum.
    expect(screen.queryByText(VAZIO)).toBeNull()

    portao.abrir([minhaAusencia()])
    expect(await screen.findByText('Recesso')).toBeInTheDocument()
    // Chegou o dado, foi-se o osso.
    await waitFor(() => expect(document.querySelector('.skel')).toBeNull())
  })

  it('o esqueleto sai de cena e dá lugar à frase quando a lista vem vazia', async () => {
    // O esqueleto NÃO pode esconder o vazio de verdade: quem nunca pediu nada
    // precisa ler que não pediu nada, e não ficar olhando ossos para sempre.
    render(<FolgasPage />)
    await waitFor(() => expect(document.querySelectorAll('.skel').length).toBeGreaterThan(0))

    portao.abrir([])
    expect(await screen.findByText(VAZIO)).toBeInTheDocument()
    expect(document.querySelector('.skel')).toBeNull()
  })

  it('o leitor de tela ouve "Carregando" uma vez, não um por osso', async () => {
    render(<FolgasPage />)

    const avisos = await screen.findAllByRole('status')
    // `role="status"` da espera: um só, com o rótulo da tabela que está vindo.
    const daEspera = avisos.filter((a) => /carregando/i.test(a.textContent ?? ''))
    expect(daEspera).toHaveLength(1)
    expect(daEspera[0]).toHaveTextContent('Carregando as suas ausências…')
    // Os ossos são decorativos — nenhum deles fala.
    for (const osso of document.querySelectorAll('.skel')) {
      expect(osso).toHaveAttribute('aria-hidden', 'true')
    }

    portao.abrir([])
    await screen.findByText(VAZIO)
  })
})
