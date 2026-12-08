import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

/**
 * A barra de abas de Feedback & PDI.
 *
 * São CINCO. "Metas por setor" era a sexta, logo depois de "Metas", e saiu na
 * 0105: a meta do setor virou um tipo de meta objetiva, escolhido por dois
 * botões dentro da própria aba Metas — ver
 * `pages/__tests__/metaIndividualOuDoSetor.test.tsx`.
 *
 * O link `?aba=` continua existindo e continua caindo no PDI quando o valor não
 * é de nenhuma aba. `?aba=metas_setor`, o link que o Início usava, é hoje um
 * desses valores desconhecidos — e é justamente por isso que o teste dele
 * ficou: um link antigo guardado por alguém não pode quebrar a página.
 */

function vazio() {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    range: () => passo,
    limit: () => passo,
    maybeSingle: () => Promise.resolve({ data: null, error: null }),
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: [], error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: () => vazio(), rpc: () => vazio() },
}))
vi.mock('../../../shared/services/api', () => ({ apiFetch: vi.fn(() => Promise.resolve({})) }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({ role: 'rh', realRole: 'rh', funcao: null, session: { user: { id: 'u-rh' } } }),
}))

const { default: FeedbackPdiPage } = await import('../pages/FeedbackPdiPage')

describe('as abas de Feedback & PDI', () => {
  it('são cinco, nesta ordem — "Metas por setor" não é mais uma delas', () => {
    const { container } = render(<FeedbackPdiPage />)
    const abas = [...container.querySelectorAll('.ftabs > button')].map((b) => b.textContent)
    expect(abas).toEqual(['PDI', 'Feedback', 'Metas', 'Avaliação 360', 'Atas de reuniões'])
  })

  it('o link `?aba=` abre a página na aba pedida', () => {
    window.history.pushState({}, '', '/feedback-pdi?aba=atas')
    try {
      render(<FeedbackPdiPage />)
      expect(screen.getByRole('button', { name: 'Atas de reuniões' })).toHaveClass('active')
    } finally {
      window.history.pushState({}, '', '/')
    }
  })

  it('aba desconhecida no link cai na primeira, sem quebrar a página', () => {
    window.history.pushState({}, '', '/feedback-pdi?aba=nao-existe')
    try {
      render(<FeedbackPdiPage />)
      expect(screen.getByRole('button', { name: 'PDI' })).toHaveClass('active')
    } finally {
      window.history.pushState({}, '', '/')
    }
  })

  it('o link antigo `?aba=metas_setor` não acha a aba e cai no PDI, sem erro', () => {
    window.history.pushState({}, '', '/feedback-pdi?aba=metas_setor')
    try {
      render(<FeedbackPdiPage />)
      expect(screen.getByRole('button', { name: 'PDI' })).toHaveClass('active')
      expect(screen.queryByRole('button', { name: 'Metas por setor' })).not.toBeInTheDocument()
    } finally {
      window.history.pushState({}, '', '/')
    }
  })

  it('a aba Metas abre o formulário com os dois tipos de meta', async () => {
    render(<FeedbackPdiPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Metas' }))
    expect(await screen.findByRole('button', { name: 'Meta individual' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Meta setor' })).toBeInTheDocument()
  })
})
