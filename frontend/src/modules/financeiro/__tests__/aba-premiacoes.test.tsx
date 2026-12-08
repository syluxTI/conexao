import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

/**
 * A ABA PREMIAÇÕES MUDOU DE FOLGAS & RECESSOS PARA O FINANCEIRO (28/10/2026).
 *
 * Premiação é pedido de dinheiro: nasce aqui, passa pela mesa do CFO e aparece
 * no Histórico desta mesma tela. Em Folgas ela morava ao lado de Destaques por
 * terem vindo juntas do módulo antigo — o formulário continua sendo o do
 * `PainelDestaques`, só a moldura mudou.
 *
 * O QUE ESTE ARQUIVO PRENDE:
 *
 *   1. a aba existe aqui, e só para quem alcança o módulo `destaques` do
 *      registro — o MESMO gate que valia em Folgas. O Financeiro é
 *      `roles: ALL`, e sem o gate todo colaborador veria o formulário de
 *      premiação, que o backend recusaria só depois de preenchido;
 *   2. o CRO alcança o Financeiro pela função e NÃO ganha a aba: ele não
 *      assina premiação;
 *   3. quem chega pela função recebe o painel inteiro, com o crachá no nome
 *      dele — a armadilha de `visaoQueAlcanca`, que já valia em Folgas.
 */

const { quem } = vi.hoisted(() => ({
  quem: { visao: 'colaborador' as string, funcao: null as string | null },
}))

function consulta() {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    gte: () => passo,
    lte: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: [], error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: () => consulta(), rpc: () => consulta() },
}))

vi.mock('../../../shared/services/api', () => ({
  apiFetch: (caminho: string) => {
    if (caminho.startsWith('/api/financeiro/rescisoes')) return Promise.resolve({ rescisoes: [] })
    return Promise.resolve({})
  },
}))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: quem.visao,
    realRole: quem.visao,
    funcao: quem.funcao,
    viewAsRole: null,
    session: { user: { id: 'ueu' } },
  }),
}))

const { default: FinanceiroPage } = await import('../pages/FinanceiroPage')

const aba = (nome: string) => screen.queryByRole('button', { name: nome })

async function abrir() {
  render(<FinanceiroPage />)
  await screen.findByRole('button', { name: 'Adiantamento' })
}

beforeEach(() => {
  cleanup()
  quem.visao = 'colaborador'
  quem.funcao = null
})

describe('quem recebe a aba Premiações no Financeiro', () => {
  it.each([
    ['o líder, que pede para o time dele', 'lider', null],
    ['o RH', 'rh', null],
    ['o C-Level', 'cfo', null],
    ['o CFO, pela função', 'colaborador', 'aprovador_financeiro'],
    ['o Financeiro, pela função', 'colaborador', 'financeiro'],
  ])('%s recebe a aba', async (_rotulo, papel, funcao) => {
    quem.visao = papel
    quem.funcao = funcao
    await abrir()
    expect(aba('Premiações')).toBeInTheDocument()
  })

  it('o colaborador comum não recebe — premiar não é de todo mundo', async () => {
    await abrir()
    expect(aba('Premiações')).toBeNull()
  })

  it('o CRO alcança o Financeiro pela função e não recebe — ele não assina premiação', async () => {
    quem.funcao = 'aprovador_cro'
    await abrir()
    expect(aba('Diárias')).toBeInTheDocument()
    expect(aba('Premiações')).toBeNull()
  })
})

describe('a aba aberta', () => {
  it('mostra o formulário de solicitar premiação e a lista do que já foi pedido', async () => {
    quem.visao = 'lider'
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Premiações' }))
    expect(await screen.findByText('Solicitar premiação')).toBeInTheDocument()
    expect(screen.getByText('Visão do líder')).toBeInTheDocument()
  })

  it('o CFO chega pela função e recebe o painel inteiro, com o crachá no nome dele', async () => {
    // Papel 'colaborador' DE PROPÓSITO: o Financeiro é `roles: ALL`, então a
    // visão é o papel e a função só abre a porta — se o painel lesse `role`,
    // o CFO veria a aba sem formulário e com "Visão do RH" escrito em cima.
    quem.visao = 'colaborador'
    quem.funcao = 'aprovador_financeiro'
    await abrir()
    fireEvent.click(screen.getByRole('button', { name: 'Premiações' }))
    expect(await screen.findByText('Solicitar premiação')).toBeInTheDocument()
    expect(screen.getAllByText('Visão do CFO').length).toBeGreaterThan(0)
    expect(screen.queryByText('Visão do RH')).toBeNull()
  })

  it('trocar de aba e voltar não perde o formulário — o painel esconde, não desmonta', async () => {
    quem.visao = 'lider'
    const { container } = await (async () => {
      const r = render(<FinanceiroPage />)
      await screen.findByRole('button', { name: 'Adiantamento' })
      return r
    })()
    fireEvent.click(screen.getByRole('button', { name: 'Premiações' }))
    await screen.findByText('Solicitar premiação')
    fireEvent.click(screen.getByRole('button', { name: 'Reembolso' }))
    expect(container.querySelector('[data-aba="premiacoes"]')).not.toBeNull()
  })
})
