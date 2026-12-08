import { describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

/**
 * O INÍCIO COM O ACESSO DO FINANCEIRO ATIVO.
 *
 * Dois riscos, os dois reais.
 *
 * O primeiro é quebrar: `montarDashboard` indexa três mapas direto por papel
 * (`ACOES[ctx.papel]`, `ACOES_TODO[ctx.papel]`, `SUBTITULOS[ctx.papel]`), e um
 * `push(...undefined)` deixaria a tela de Início em branco. Hoje quem impede
 * isso é o tipo — `papelDoPainel` devolve `Role | null` —, mas tipo não roda em
 * produção e a chamada é indireta demais para se confiar só na leitura.
 *
 * O segundo é mentir: a pílula "Prévia de layout do papel X" existe para avisar
 * o RH de que os números continuam sendo os dele. Para quem tem função
 * específica não há prévia nenhuma — o acesso é real —, e mostrar esse aviso
 * sugeriria que o acesso é de mentira.
 */

const { visao } = vi.hoisted(() => ({ visao: { atual: 'colaborador' as string } }))

function consulta() {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    limit: () => passo,
    gte: () => passo,
    lte: () => passo,
    then: (ok: (r: { data: unknown[]; error: null; count: number }) => unknown) =>
      Promise.resolve({ data: [], error: null, count: 0 }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: () => consulta(), rpc: () => consulta() },
}))

vi.mock('../../../modules/auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: visao.atual === 'financeiro' ? 'colaborador' : visao.atual,
    funcao: visao.atual === 'financeiro' ? 'financeiro' : null,
    viewAsRole: visao.atual === 'financeiro' ? 'financeiro' : null,
    session: { user: { id: 'u1' } },
  }),
}))

const { default: HomePage } = await import('../../pages/HomePage')

function montar() {
  return render(
    <MemoryRouter>
      <HomePage />
    </MemoryRouter>,
  )
}

describe('a tela de Início com o acesso do financeiro', () => {
  it('desenha o painel do papel da pessoa, sem estourar', async () => {
    visao.atual = 'financeiro'
    montar()
    // Se `montarDashboard` recebesse 'financeiro', o `push(...undefined)` de
    // ACOES_TODO derrubaria a árvore antes de chegar aqui.
    await waitFor(() => expect(screen.getByText('Início')).toBeInTheDocument())
  })

  it('não chama de "prévia" um acesso que é real', async () => {
    visao.atual = 'financeiro'
    montar()
    await waitFor(() => expect(screen.getByText('Início')).toBeInTheDocument())
    expect(screen.queryByText(/Prévia de layout do papel/)).not.toBeInTheDocument()
  })

  it('o colaborador sem acesso continua vendo o mesmo Início de sempre', async () => {
    visao.atual = 'colaborador'
    montar()
    await waitFor(() => expect(screen.getByText('Início')).toBeInTheDocument())
    expect(screen.queryByText(/Prévia de layout do papel/)).not.toBeInTheDocument()
  })
})
