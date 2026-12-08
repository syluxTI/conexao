import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'

/**
 * OS QUATRO FILTROS DA FILA DE ADIANTAMENTOS (26/10/2026).
 *
 * A pílula desta tabela é a única sem o seletor de coluna (`colunaFixa`): ela
 * procura sempre no Colaborador. Os filtros entram ao lado dele, e cada um
 * responde uma pergunta que a busca por nome não responde — "o que chegou esta
 * semana", "o que é do Marketing", "o que está esperando o CFO", "qual é o
 * maior valor".
 *
 * ⚠️ ELES SÃO OPT-IN NO COMPONENTE, e este teste é o que prova que ESTA tabela
 *    os ligou. As outras nove continuam com a pílula de antes — `BuscaNaColuna`
 *    não desenha filtro que a tabela não declarou, e `busca-nas-tabelas`
 *    guarda esse lado.
 *
 * ⚠️ AS OPÇÕES DE ÁREA SAEM DAS LINHAS, não de uma lista fixa: o RH cria setor
 *    novo sem avisar ninguém, e um catálogo cravado aqui ficaria velho no dia
 *    seguinte — oferecendo setor que não existe e escondendo o que existe.
 */

const { visao, apiFetch } = vi.hoisted(() => ({
  visao: { atual: 'rh' as string },
  apiFetch: vi.fn(),
}))

const PERFIS = [
  { id: 'u1', nome: 'Matheus Santana', setor: 'Comercial' },
  { id: 'u2', nome: 'Ana Souza', setor: 'Marketing' },
]

/** Duas linhas de setores diferentes e etapas diferentes — é o que os filtros recortam. */
const DA_GESTAO = [
  {
    id: 'a1',
    user_id: 'u1',
    valor: 1500,
    salario_base: 15000,
    percentual: 10,
    motivo: 'despesa_familiar',
    justificativa: null,
    recebimento_desejado: '2026-09-01',
    status: 'aguardando_cfo',
    data_pagamento: null,
    competencia_desconto: null,
    justificativa_rh: null,
    decidido_por: null,
    aprovado_cro_por: null,
    aprovado_cro_em: null,
    aprovado_cfo_por: null,
    aprovado_cfo_em: null,
    created_at: '2026-08-20T12:00:00Z',
  },
  {
    id: 'a2',
    user_id: 'u2',
    valor: 800,
    salario_base: 8000,
    percentual: 10,
    motivo: 'saude',
    justificativa: null,
    recebimento_desejado: '2026-09-01',
    status: 'aprovado_para_pagamento',
    data_pagamento: null,
    competencia_desconto: null,
    justificativa_rh: null,
    decidido_por: null,
    aprovado_cro_por: null,
    aprovado_cro_em: null,
    aprovado_cfo_por: 'ucfo',
    aprovado_cfo_em: '2026-08-21T12:00:00Z',
    /* Um mês ANTES do pedido do Matheus, de propósito: é o que faz o dropdown
       de data oferecer dois meses e o recorte por um deles separar os dois. */
    created_at: '2026-07-19T12:00:00Z',
  },
]

function consulta(alvo: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) => {
      const data =
        alvo === 'profiles' ||
        alvo === 'prestadores_do_financeiro' ||
        alvo === 'pessoas_das_diarias'
          ? PERFIS
          : alvo === 'adiantamentos_da_gestao'
            ? DA_GESTAO
            : []
      return Promise.resolve({ data, error: null }).then(ok)
    },
  }
  return passo
}

/* `supabaseClient`, e com `rpc`: a fila da gestão vem da RPC
   `adiantamentos_da_gestao()`, e sem ela a tabela carrega vazia — o teste
   falharia dizendo que não achou o nome, como se a tela estivesse quebrada. */
vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (t: string) => consulta(t), rpc: (f: string) => consulta(f) },
}))
vi.mock('../../../shared/services/api', () => ({ apiFetch }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: visao.atual,
    funcao: null,
    viewAsRole: null,
    session: { user: { id: 'ueu' } },
  }),
}))

const { default: FinanceiroPage } = await import('../pages/FinanceiroPage')

/** A seção da fila da gestão — o bloco "Solicitações" da aba Adiantamento. */
async function filaDaGestao(): Promise<HTMLElement> {
  render(<FinanceiroPage />)
  const abas = document.querySelector('.ftabs') as HTMLElement
  fireEvent.click(within(abas).getByRole('button', { name: 'Adiantamento' }))
  const titulo = await screen.findAllByRole('heading', { name: 'Solicitações' })
  const secao = titulo[0].closest('section') as HTMLElement
  await within(secao).findByText('Matheus Santana')
  return secao
}

/**
 * A PÍLULA, e não a seção inteira.
 *
 * O cabeçalho ordenável da tabela também tem um botão chamado "Ordenar por
 * valor", e procurar na seção acharia os dois — com o agravante de que o teste
 * passaria se a pastilha sumisse, achando o cabeçalho no lugar dela.
 */
function pilula(secao: HTMLElement): HTMLElement {
  return secao.querySelector('.busca-pilula') as HTMLElement
}

describe('a fila de adiantamentos tem os quatro filtros em pílula', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    apiFetch.mockReset()
  })

  it('oferece os filtros de data, área, status e valor ao lado da busca', async () => {
    const p = pilula(await filaDaGestao())
    expect(within(p).getByRole('combobox', { name: /solicitado em/i })).toBeInTheDocument()
    expect(within(p).getByRole('combobox', { name: /área/i })).toBeInTheDocument()
    expect(within(p).getByRole('combobox', { name: /status/i })).toBeInTheDocument()
    expect(within(p).getByRole('button', { name: /ordenar por valor/i })).toBeInTheDocument()
    // E o seletor de coluna continua fora: esta pílula procura sempre no nome.
    expect(within(p).queryByRole('combobox', { name: 'Coluna onde pesquisar' })).toBeNull()
  })

  it('as áreas oferecidas são as das linhas, sem repetir e sem inventar', async () => {
    const f = await filaDaGestao()
    const area = within(f).getByRole('combobox', { name: /área/i })
    const rotulos = within(area)
      .getAllByRole('option')
      .map((o) => o.textContent)
    // As duas das linhas, mais a opção que desliga o filtro.
    expect(rotulos).toContain('Comercial')
    expect(rotulos).toContain('Marketing')
    expect(rotulos.filter((r) => r === 'Comercial')).toHaveLength(1)
    expect(rotulos).toHaveLength(3)
  })

  it('filtrar por área deixa na tela só quem é dela', async () => {
    const f = await filaDaGestao()
    fireEvent.change(within(f).getByRole('combobox', { name: /área/i }), {
      target: { value: 'Marketing' },
    })
    expect(within(f).getByText('Ana Souza')).toBeInTheDocument()
    expect(within(f).queryByText('Matheus Santana')).not.toBeInTheDocument()
  })

  it('filtrar por status recorta pela etapa em que o pedido está', async () => {
    const f = await filaDaGestao()
    const status = within(f).getByRole('combobox', { name: /status/i })
    fireEvent.change(status, { target: { value: 'Pagar' } })
    expect(within(f).getByText('Ana Souza')).toBeInTheDocument()
    expect(within(f).queryByText('Matheus Santana')).not.toBeInTheDocument()
  })

  it('o status oferece o fluxo inteiro, na ordem dele — mesmo o que não está na fila', async () => {
    /*
     * Pedido de 28/10/2026: o filtro lista os status do fluxo novo. ORDEM DO
     * FLUXO, e não alfabética: lido de cima para baixo, o dropdown é o caminho
     * do pedido (CFO → pagamento → pago, e reprovado), que é como quem trabalha
     * na fila pensa.
     *
     * "Pago" e "Reprovado" entram sem haver linha paga ou reprovada: ao
     * contrário da área, aqui a lista é o vocabulário fixo do fluxo, e quem
     * abre o dropdown é também quem está aprendendo o que a fila pode ter. O
     * legado (`agendado`) continua entrando só se existir de fato.
     */
    const f = await filaDaGestao()
    const rotulos = within(within(f).getByRole('combobox', { name: /status/i }))
      .getAllByRole('option')
      .map((o) => o.textContent)
    expect(rotulos).toEqual([
      'Qualquer status',
      'Aguardando CFO',
      'Pagar',
      'Pago',
      'Reprovado',
    ])
    // E o vocabulário é o do adiantamento: a mesa do CRO não existe mais, e
    // "Recebida" é de reembolso e diária.
    expect(rotulos).not.toContain('Aguardando o CRO')
    expect(rotulos).not.toContain('Recebida')
  })

  it('o duplo clique na pastilha de valor ordena crescente, e o segundo inverte', async () => {
    /*
     * CRESCENTE PRIMEIRO, porque é o ciclo do `proximaOrdem` — o MESMO que o
     * clique no cabeçalho usa. A pastilha não tem ordem própria: ela mexe na
     * ordem da tabela. Começar decrescente só aqui faria o mesmo estado ter
     * dois comportamentos, e o cabeçalho e a pílula discordariam sobre o que o
     * primeiro gesto faz.
     *
     * Ana tem R$ 800 e Matheus R$ 1.500 — é por isso que ela abre a lista no
     * crescente e ele no decrescente.
     */
    const f = await filaDaGestao()
    const pastilha = within(pilula(f)).getByRole('button', { name: /ordenar por valor/i })

    fireEvent.click(pastilha)
    expect(within(within(f).getAllByRole('row')[1]).getByText('Ana Souza')).toBeInTheDocument()

    fireEvent.click(pastilha)
    expect(
      within(within(f).getAllByRole('row')[1]).getByText('Matheus Santana'),
    ).toBeInTheDocument()
  })

  it('o filtro de data oferece os meses que estão na fila, depois dos três recortes', async () => {
    /*
     * Pedido de 28/10/2026: "hoje / últimos 7 dias / este mês" não alcançam o
     * pedido de dois meses atrás. Os meses saem das LINHAS, como a área e o
     * status — oferecer "Junho de 2026" sem pedido em junho seria filtro que
     * zera a tabela sem explicar por quê. O mais recente vem primeiro.
     */
    const f = await filaDaGestao()
    const rotulos = within(within(f).getByRole('combobox', { name: /solicitado em/i }))
      .getAllByRole('option')
      .map((o) => o.textContent)
    expect(rotulos).toEqual([
      'Qualquer solicitado em',
      'Hoje',
      'Últimos 7 dias',
      'Este mês',
      'Período (de – até)',
      'Agosto de 2026',
      'Julho de 2026',
    ])
  })

  it('escolher um mês deixa na tela só o que foi solicitado naquele mês', async () => {
    const f = await filaDaGestao()
    fireEvent.change(within(f).getByRole('combobox', { name: /solicitado em/i }), {
      target: { value: '2026-07' },
    })
    expect(within(f).getByText('Ana Souza')).toBeInTheDocument()
    expect(within(f).queryByText('Matheus Santana')).not.toBeInTheDocument()
    expect(await within(f).findByText('1 de 2')).toBeInTheDocument()
  })

  it('a contagem do cabeçalho acompanha o filtro, mesmo sem nada digitado', async () => {
    // `filtrando` tem de olhar os recortes, e não só o campo de texto: com a
    // contagem presa ao `buscando`, filtrar por área mostraria "2
    // adiantamentos" com uma linha na tela.
    const f = await filaDaGestao()
    fireEvent.change(within(f).getByRole('combobox', { name: /área/i }), {
      target: { value: 'Marketing' },
    })
    expect(await within(f).findByText('1 de 2')).toBeInTheDocument()
  })
})
