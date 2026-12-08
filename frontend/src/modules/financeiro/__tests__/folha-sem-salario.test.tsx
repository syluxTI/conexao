import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'

/**
 * QUEM ESTÁ ATIVO E NÃO TEM SALÁRIO CADASTRADO.
 *
 * A folha exigia linha em `fichas` para entrar na lista. Quem não tinha
 * simplesmente NÃO APARECIA — nem com aviso, nem no total, nem como pendência.
 * A folha fechava bonita, com uma pessoa a menos, e ninguém tinha como
 * descobrir olhando a tela.
 *
 * Agora ela aparece, e a tela precisa fazer duas coisas que estes testes
 * seguram: NÃO mostrar R$ 0,00 (que é indistinguível de um salário de zero) e
 * oferecer o caminho para consertar.
 *
 * O segundo bloco é a outra metade do mesmo defeito: quando a base vem do
 * mínimo garantido, editar o salário no Cadastro não muda a folha — e a tela
 * tem de dizer isso, senão o RH edita de novo achando que não salvou.
 */

const { visao, apiFetch, folha } = vi.hoisted(() => ({
  visao: { atual: 'rh' as string },
  apiFetch: vi.fn(),
  folha: { atual: null as unknown },
}))

function consulta() {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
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
  useAuth: () => ({
    role: visao.atual, realRole: visao.atual, funcao: null,
    session: { user: { id: 'u-rh' } },
  }),
}))

const { default: FinanceiroPage } = await import('../pages/FinanceiroPage')

const SEM_LANCAMENTO = { valor: 0, itens: [] }

function linha(over: Record<string, unknown>) {
  return {
    user_id: 'u1', nome: 'Bruno Silva', setor: 'Comercial', cargo: 'Analista',
    base: 5000, minimo: null, origem: 'salario', adiantamentos: 0, beneficios: 0,
    descontos: 0, faltas: { dias: 0, valor: 0, periodos: [] },
    diarias: SEM_LANCAMENTO, comissoes: SEM_LANCAMENTO,
    liquido: 5000, ajuste: null,
    ...over,
  }
}

function folhaCom(linhas: Record<string, unknown>[]) {
  return {
    competencia: '2026-08-01',
    status: 'aberta',
    linhas,
    totais: {
      base: 0, adiantamentos: 0, beneficios: 0, descontos: 0, faltas: 0,
      diarias: 0, comissoes: 0, liquido: 0,
    },
  }
}

async function abrirPagamentos() {
  render(<FinanceiroPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Folha de Pagamentos' }))
  return within(await screen.findByRole('table'))
}

/** A linha da pessoa, pelo nome. */
function linhaDe(tabela: ReturnType<typeof within>, nome: string) {
  return within(tabela.getByText(nome).closest('tr') as HTMLElement)
}

describe('prestador ativo sem salário cadastrado', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    apiFetch.mockReset()
    folha.atual = folhaCom([
      linha({ user_id: 'u-ravell', nome: 'Ravell Nava', cargo: 'Diretor',
        base: 0, origem: 'sem_salario', liquido: 0 }),
      linha({}),
    ])
    apiFetch.mockImplementation(() => Promise.resolve(folha.atual))
  })

  it('aparece na folha, em vez de sumir dela', async () => {
    const tabela = await abrirPagamentos()
    expect(tabela.getByText('Ravell Nava')).toBeInTheDocument()
  })

  it('a base NÃO sai como R$ 0,00 — zero calado é igual a salário zero', async () => {
    /*
     * Só a célula da BASE. As outras colunas da linha (adiantamentos,
     * benefícios, descontos, líquido) são R$ 0,00 de verdade, e devem
     * continuar sendo — quem não tem salário também não tem desconto.
     */
    const tabela = await abrirPagamentos()
    const celulas = linhaDe(tabela, 'Ravell Nava').getAllByRole('cell')
    expect(celulas[1]).not.toHaveTextContent('R$ 0,00')
    // E a mesma célula continua sendo dinheiro para quem tem salário.
    expect(linhaDe(tabela, 'Bruno Silva').getAllByRole('cell')[1]).toHaveTextContent('R$ 5.000,00')
  })

  it('a linha diz o que falta, com essas palavras', async () => {
    const tabela = await abrirPagamentos()
    expect(linhaDe(tabela, 'Ravell Nava').getByText(/sem sal[áa]rio cadastrado/i)).toBeInTheDocument()
  })

  it('oferece o caminho para consertar, e não só o aviso', async () => {
    const tabela = await abrirPagamentos()
    const botao = linhaDe(tabela, 'Ravell Nava').getByRole('link', { name: /completar cadastro/i })
    // Abre a ficha DELE, e não a lista inteira para o RH procurar.
    expect(botao).toHaveAttribute('href', '/cadastro?ficha=u-ravell')
  })

  it('quem tem salário não ganha aviso nenhum', async () => {
    const tabela = await abrirPagamentos()
    const bruno = linhaDe(tabela, 'Bruno Silva')
    expect(bruno.queryByText(/sem sal[áa]rio cadastrado/i)).toBeNull()
    expect(bruno.queryByRole('link', { name: /completar cadastro/i })).toBeNull()
  })
})

describe('quando a base vem do mínimo garantido', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    apiFetch.mockReset()
    folha.atual = folhaCom([
      linha({ nome: 'Carla Dias', base: 3000, minimo: 3000, origem: 'minimo', liquido: 3000 }),
    ])
    apiFetch.mockImplementation(() => Promise.resolve(folha.atual))
  })

  it('a linha diz que o valor veio do acordo, e não do contrato', async () => {
    /*
     * É a explicação que faltava. Sem ela o RH reajusta o salário no Cadastro,
     * volta aqui, vê o mesmo número e conclui que o portal não salvou.
     */
    const tabela = await abrirPagamentos()
    expect(linhaDe(tabela, 'Carla Dias').getByText(/m[íi]nimo garantido/i)).toBeInTheDocument()
  })

  it('quando é o salário que paga, não há explicação a dar', async () => {
    folha.atual = folhaCom([linha({ nome: 'Carla Dias', base: 4000, minimo: 3000, origem: 'salario' })])
    const tabela = await abrirPagamentos()
    expect(linhaDe(tabela, 'Carla Dias').queryByText(/veio do m[íi]nimo/i)).toBeNull()
  })
})

describe('a janela de deploy, com a folha antiga', () => {
  /*
   * O frontend sai pela Netlify e a Edge Function pelo workflow do Supabase —
   * deploys independentes, e o frontend chega primeiro. Entre um e outro, a
   * tela NOVA recebe a folha ANTIGA, sem o campo `origem`.
   *
   * O que não pode acontecer é a tela decidir que todo mundo está sem salário e
   * cobrir a folha inteira de aviso. Campo ausente é a folha de sempre.
   */
  beforeEach(() => {
    visao.atual = 'rh'
    apiFetch.mockReset()
    const antiga = linha({}) as Record<string, unknown>
    delete antiga.origem
    folha.atual = folhaCom([antiga])
    apiFetch.mockImplementation(() => Promise.resolve(folha.atual))
  })

  it('sem o campo novo, a folha aparece como sempre apareceu', async () => {
    const tabela = await abrirPagamentos()
    expect(linhaDe(tabela, 'Bruno Silva').getAllByRole('cell')[1]).toHaveTextContent('R$ 5.000,00')
    expect(tabela.queryByText(/sem sal[áa]rio cadastrado/i)).toBeNull()
    expect(tabela.queryByRole('link', { name: /completar cadastro/i })).toBeNull()
  })
})
