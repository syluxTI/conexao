import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { lancamento } from '../lib'

/**
 * O ADIANTAMENTO NA FOLHA.
 *
 * O desconto sempre existiu: a folha subtrai do líquido os adiantamentos
 * `agendado` cuja `competencia_desconto` é a da folha. O que não existia era a
 * CONTA — a coluna trazia um número seco, sem dizer qual pedido o formou, e o
 * adiantamento ainda `solicitado` não aparecia em lugar nenhum.
 *
 * Daí a pergunta que trouxe este código à tona: "pedi e não vejo nada na
 * folha". Duas respostas possíveis, e a tela não dava nenhuma — ou o pedido
 * ainda não foi liberado, ou foi liberado para descontar em outro mês.
 *
 * Regra que NÃO muda: `solicitado` não desconta. Ninguém decidiu aquilo, e
 * descontar o que não foi aprovado erra a favor da empresa. É a mesma regra que
 * a aba de Rescisões já aplica.
 */

const { visao, apiFetch, folha } = vi.hoisted(() => ({
  visao: { atual: 'rh' as string },
  apiFetch: vi.fn(),
  folha: { atual: null as unknown },
}))

function consulta() {
  const passo: Record<string, unknown> = {
    select: () => passo, eq: () => passo, in: () => passo, order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: [], error: null }).then(ok),
  }
  return passo
}
vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: () => consulta(), rpc: () => consulta() },
}))
vi.mock('../../../shared/services/api', () => ({ apiFetch }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({ role: visao.atual, realRole: visao.atual, funcao: null, session: { user: { id: 'u-rh' } } }),
}))

const { default: FinanceiroPage } = await import('../pages/FinanceiroPage')

const VAZIO = { valor: 0, itens: [] }

function linha(over: Record<string, unknown> = {}) {
  return {
    user_id: 'u1', nome: 'Anderson Lima', setor: 'Comercial', cargo: 'Analista',
    base: 5000, minimo: null, origem: 'salario',
    adiantamentos: VAZIO, adiantamentos_pendentes: 0,
    beneficios: 0, descontos: 0, faltas: { dias: 0, valor: 0, periodos: [] },
    diarias: VAZIO, comissoes: VAZIO,
    liquido: 5000, ajuste: null,
    ...over,
  }
}

function folhaCom(linhas: Record<string, unknown>[]) {
  return {
    competencia: '2026-08-01', status: 'aberta', linhas,
    totais: { base: 0, adiantamentos: 0, beneficios: 0, descontos: 0, faltas: 0,
      diarias: 0, comissoes: 0, liquido: 0 },
  }
}

async function abrirPagamentos() {
  render(<FinanceiroPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Folha de Pagamentos' }))
  /*
   * A TABELA NASCE COM O ESQUELETO da folha, e é por isso que esperar por
   * `findByRole('table')` não basta mais: a tabela existe antes das linhas.
   *
   * Espera-se o osso SUMIR, e não um nome aparecer: cada `describe` daqui monta
   * uma folha diferente, e um nome fixo no helper amarraria todos eles a um
   * cenário só.
   */
  await waitFor(() => expect(document.querySelector('.skel')).toBeNull())
  return within(await screen.findByRole('table'))
}

const linhaDe = (t: ReturnType<typeof within>, nome: string) =>
  within(t.getByText(nome).closest('tr') as HTMLElement)

describe('o adiantamento liberado, na folha', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    apiFetch.mockReset()
    folha.atual = folhaCom([
      linha({
        adiantamentos: {
          valor: 800,
          itens: [{ id: 'a1', valor: 800, motivo: 'despesa_emergencial', descricao: 'pago em 10/08/2026' }],
        },
        liquido: 4200,
      }),
    ])
    apiFetch.mockImplementation(() => Promise.resolve(folha.atual))
  })

  it('a coluna abre em lançamentos, como diária e comissão já abrem', async () => {
    // Número que o RH não lançou precisa dizer de onde veio — é a mesma regra
    // que vale para as outras colunas derivadas desta tabela.
    const tabela = await abrirPagamentos()
    const celula = linhaDe(tabela, 'Anderson Lima').getAllByRole('cell')[3]
    expect(celula).toHaveTextContent('R$ 800,00')
    expect(celula).toHaveTextContent(/1 lan[çc]amento/i)
  })

  it('o detalhe traz o motivo e o valor de cada pedido', async () => {
    const tabela = await abrirPagamentos()
    const detalhe = linhaDe(tabela, 'Anderson Lima').getByText(/1 lan[çc]amento/i)
    fireEvent.focus(detalhe)

    const painel = await screen.findByRole('tooltip')
    expect(painel).toHaveTextContent('Despesa emergencial')
    // Sem o 'R$ ' no literal: o `formatarBRL` usa `toLocaleString('pt-BR')`, que
    // separa o símbolo com espaço NÃO-QUEBRÁVEL — comparar com espaço normal
    // falha, e é a armadilha que o CLAUDE.md documenta.
    expect(painel).toHaveTextContent('800,00')
  })

  it('o leitor de tela recebe a mesma conta pelo rótulo acessível', async () => {
    const tabela = await abrirPagamentos()
    const detalhe = linhaDe(tabela, 'Anderson Lima').getByText(/1 lan[çc]amento/i)
    expect(detalhe.getAttribute('aria-label')).toMatch(/1 lan.amento/)
    expect(detalhe.getAttribute('aria-label')).toMatch(/800,00/)
  })
})

describe('o adiantamento ainda não liberado', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    apiFetch.mockReset()
    folha.atual = folhaCom([linha({ adiantamentos_pendentes: 1 })])
    apiFetch.mockImplementation(() => Promise.resolve(folha.atual))
  })

  it('aparece como pendência na linha, para ninguém fechar a folha sem saber', async () => {
    const tabela = await abrirPagamentos()
    expect(linhaDe(tabela, 'Anderson Lima').getByText(/a decidir/i)).toBeInTheDocument()
  })

  it('mas NÃO desconta — ninguém aprovou aquilo ainda', async () => {
    const tabela = await abrirPagamentos()
    const celulas = linhaDe(tabela, 'Anderson Lima').getAllByRole('cell')
    expect(celulas[3]).toHaveTextContent('R$ 0,00')
    // Líquido intacto: a pendência é aviso, não lançamento.
    // Índice 8, e não 9: a coluna Reembolsos saiu da folha (pago por fora).
    expect(celulas[8]).toHaveTextContent('R$ 5.000,00')
  })

  it('quem não tem pedido pendente não ganha aviso', async () => {
    folha.atual = folhaCom([linha()])
    const tabela = await abrirPagamentos()
    expect(linhaDe(tabela, 'Anderson Lima').queryByText(/a decidir/i)).toBeNull()
  })
})

describe('a janela de deploy, com a folha antiga', () => {
  /*
   * `adiantamentos` era um NÚMERO. A Netlify publica o frontend antes da Edge
   * Function, então a tela nova recebe `adiantamentos: 800` e um `.valor` ali
   * derruba a aba inteira para o RH, o C-Level e o Financeiro.
   */
  it('lancamento() aceita o número da folha antiga e não perde o valor', () => {
    expect(lancamento(800 as never)).toEqual({ valor: 800, itens: [] })
    expect(lancamento(undefined)).toEqual({ valor: 0, itens: [] })
    expect(lancamento({ valor: 12, itens: [] })).toEqual({ valor: 12, itens: [] })
  })

  it('a folha antiga continua mostrando o desconto, sem tela branca', async () => {
    visao.atual = 'rh'
    apiFetch.mockReset()
    const antiga = linha({ adiantamentos: 800, liquido: 4200 }) as Record<string, unknown>
    delete antiga.adiantamentos_pendentes
    folha.atual = folhaCom([antiga])
    apiFetch.mockImplementation(() => Promise.resolve(folha.atual))

    const tabela = await abrirPagamentos()
    expect(linhaDe(tabela, 'Anderson Lima').getAllByRole('cell')[3]).toHaveTextContent('R$ 800,00')
    expect(linhaDe(tabela, 'Anderson Lima').queryByText(/a decidir/i)).toBeNull()
  })
})
