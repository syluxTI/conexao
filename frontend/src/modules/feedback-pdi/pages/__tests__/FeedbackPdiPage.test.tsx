import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

/**
 * Troca de aba não pode apagar o que a pessoa já escreveu.
 *
 * Alguém escreveu um feedback inteiro para um colaborador, deu uma passada na
 * aba "Metas" e, ao voltar, tinha perdido tudo — sem aviso e sem como
 * recuperar. A causa era `{aba === 'x' && <AbaX/>}`: renderização condicional
 * DESMONTA o componente, e o React descarta todo o `useState` do que desmonta.
 *
 * PRIMEIRO `vi.mock` DO REPOSITÓRIO, e é por necessidade: cada aba desta página
 * consulta o Supabase no próprio mount, e o objetivo aqui é justamente contar
 * QUEM montou. Sem interceptar o client, o teste viraria uma medição de rede.
 */

const { tabelasLidas, apiFetch } = vi.hoisted(() => ({
  tabelasLidas: [] as string[],
  apiFetch: vi.fn(),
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
    from: (tabela: string) => {
      tabelasLidas.push(tabela)
      return consulta()
    },
    rpc: (nome: string) => {
      tabelasLidas.push(`rpc:${nome}`)
      return consulta()
    },
  },
}))

vi.mock('../../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../../auth/useAuth', () => ({
  useAuth: () => ({
    role: 'rh',
    realRole: 'rh',
    session: { user: { id: 'u-rh' } },
  }),
}))

import FeedbackPdiPage from '../FeedbackPdiPage'

/** O placeholder da textarea "Situação" — o primeiro campo do SBI. */
const SITUACAO = 'Na reunião de segunda-feira…'
const RASCUNHO = 'Na daily de terça, sobre o relatório do cliente.'

beforeEach(() => {
  tabelasLidas.length = 0
  apiFetch.mockReset()
  apiFetch.mockResolvedValue({ ciclo: null, consolidado: null, lideres: [], respondentes: [] })
})

describe('Feedback & PDI — trocar de aba', () => {
  it('o feedback já escrito sobrevive a uma passada pela aba Metas', async () => {
    render(<FeedbackPdiPage />)

    fireEvent.click(screen.getByRole('button', { name: 'Feedback' }))
    fireEvent.change(await screen.findByPlaceholderText(SITUACAO), {
      target: { value: RASCUNHO },
    })

    fireEvent.click(screen.getByRole('button', { name: 'Metas' }))
    fireEvent.click(screen.getByRole('button', { name: 'Feedback' }))

    expect(screen.getByPlaceholderText(SITUACAO)).toHaveValue(RASCUNHO)
  })

  it('abrir a página consulta só a aba inicial — as outras quatro nem montam', async () => {
    // Permanência não pode virar montagem ansiosa: as cinco abas juntas
    // transformariam a abertura da página em cinco vezes mais consultas.
    render(<FeedbackPdiPage />)
    await waitFor(() => expect(tabelasLidas.length).toBeGreaterThan(0))

    expect(tabelasLidas).not.toContain('feedbacks')
    expect(tabelasLidas).not.toContain('metas')
    expect(tabelasLidas).not.toContain('atas_reuniao')
  })

  it('com as abas visitadas montadas juntas, nenhum id e nenhum grupo de rádio se repete', async () => {
    // Guarda de regressão, não prova do conserto: hoje não há colisão porque os
    // ids já nascem prefixados por aba (`a3-`, `ata-`), mas isso é ACIDENTAL —
    // ninguém prefixou para permitir coexistência. Dois grupos de rádio com o
    // mesmo `name` viram um grupo só, e marcar num limpa o outro, sem erro e
    // sem log. É a primeira armadilha ao aplicar isto às outras telas.
    const { container } = render(<FeedbackPdiPage />)

    for (const nome of ['Feedback', 'Metas', 'Avaliação 360', 'Atas de reuniões', 'PDI']) {
      fireEvent.click(screen.getByRole('button', { name: nome }))
      await waitFor(() => expect(screen.getByRole('button', { name: nome })).toBeInTheDocument())
    }

    const ids = [...container.querySelectorAll('[id]')].map((e) => e.id)
    expect([...new Set(ids)]).toHaveLength(ids.length)

    const painelDoNome = new Map<string, string>()
    for (const radio of container.querySelectorAll<HTMLInputElement>('input[type="radio"]')) {
      const painel = radio.closest('[data-aba]')?.getAttribute('data-aba') ?? 'sem-painel'
      expect(painelDoNome.get(radio.name) ?? painel).toBe(painel)
      painelDoNome.set(radio.name, painel)
    }
  })
})
