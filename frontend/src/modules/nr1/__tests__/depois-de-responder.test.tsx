import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

/**
 * A ABA AUTOAVALIAÇÃO E O CARD DO QUE ACONTECE DEPOIS.
 *
 * O card responde à pergunta que faz alguém abandonar o questionário no meio —
 * "para onde isso vai?". Os testes fixam as duas coisas que o fazem responder:
 * os cinco passos estarem todos lá, e na ordem em que acontecem.
 *
 * O caminho é pela página, e não pelo componente: o que se quer garantir é que
 * o card seja o conteúdo DA ABA. Renderizar a função direto passaria verde com
 * a aba vazia, que é exatamente o estado que este trabalho veio corrigir.
 */

const { visao } = vi.hoisted(() => ({ visao: { atual: 'colaborador' as string } }))

/** Builder encadeável do supabase-js; a página só lê `nr1_ciclos`. */
function consulta() {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    gte: () => passo,
    lte: () => passo,
    maybeSingle: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: [], error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: () => consulta(), rpc: () => consulta() },
}))
vi.mock('../../../shared/services/api', () => ({ apiFetch: vi.fn() }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: visao.atual,
    funcao: null,
    session: { user: { id: 'u-1' } },
  }),
}))

const { default: Nr1Page } = await import('../pages/Nr1Page')

async function abrirAutoavaliacao() {
  render(<Nr1Page />)
  fireEvent.click(await screen.findByRole('button', { name: 'Autoavaliação' }))
}

describe('o card do que acontece depois de responder', () => {
  beforeEach(() => {
    visao.atual = 'colaborador'
  })

  it('é o que a aba Autoavaliação mostra', async () => {
    await abrirAutoavaliacao()
    expect(
      await screen.findByRole('heading', { name: /O que acontece depois que você responde/ }),
    ).toBeInTheDocument()
  })

  it('lista os cinco passos, na ordem em que acontecem', async () => {
    await abrirAutoavaliacao()
    await screen.findByRole('list')
    const titulos = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)
    expect(titulos).toEqual([
      'Fica anônimo',
      'Resultado na hora',
      'RH consolida e age',
      'Assédio é prioridade',
      'A empresa responde',
    ])
  })

  /** O anonimato é o primeiro porque é a dúvida que pesa na hora de responder. */
  it('começa pelo anonimato, e não pelo resultado', async () => {
    await abrirAutoavaliacao()
    await screen.findByRole('list')
    expect(screen.getAllByRole('heading', { level: 3 })[0]).toHaveTextContent('Fica anônimo')
  })

  it('numera de 1 a 5 na tela', async () => {
    await abrirAutoavaliacao()
    await screen.findByRole('list')
    const numeros = Array.from(document.querySelectorAll('.nr1-passo-num')).map(
      (n) => n.textContent,
    )
    expect(numeros).toEqual(['1', '2', '3', '4', '5'])
  })

  /**
   * A ordem é conteúdo, então mora numa <ol> — e é isso que faz o leitor de tela
   * anunciar "3 de 5" sem que nenhum texto diga. Uma pilha de <div> perderia
   * isso em silêncio, e o número na tela continuaria parecendo suficiente.
   */
  it('entrega os passos como lista ordenada, não como blocos soltos', async () => {
    await abrirAutoavaliacao()
    expect((await screen.findByRole('list')).tagName).toBe('OL')
    expect(screen.getAllByRole('listitem')).toHaveLength(5)
  })

  it('diz que o RH só enxerga os totais', async () => {
    await abrirAutoavaliacao()
    expect(await screen.findByText(/O RH enxerga apenas os totais/)).toBeInTheDocument()
  })

  /** A outra metade: o card é DESTA aba, e não um bloco fixo da página. */
  it('não aparece na aba Fatores de risco', async () => {
    render(<Nr1Page />)
    await screen.findByText('As 6 dimensões de risco psicossocial')
    expect(screen.queryByText(/O que acontece depois que você responde/)).toBeNull()
  })
})
