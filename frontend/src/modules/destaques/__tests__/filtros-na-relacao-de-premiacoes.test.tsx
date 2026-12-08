import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, waitFor, within } from '@testing-library/react'

/**
 * A PÍLULA DE BUSCA NA RELAÇÃO DE PREMIAÇÕES (04/11/2026) — a aba Premiações
 * do Financeiro.
 *
 * Pedido: a mesma `BuscaNaColuna` das outras tabelas do Financeiro, com o
 * filtro de data (os recortes de sempre mais os meses que estão na relação) e
 * o de status, e a relação abrindo do pedido mais recente para o mais antigo.
 *
 * ⚠️ "APROVADA" É PEDAÇO DE "REPROVADA". O filtro de opção compara por pedaço
 *    do texto da célula (ver `filtrarPorOpcao`), e com o rótulo cru escolher
 *    "Aprovada" traria as reprovadas junto — o recorte diria uma coisa e a
 *    tabela mostraria outra. É o caso que este arquivo existe para segurar.
 */

const { visao, apiFetch, dados } = vi.hoisted(() => ({
  visao: { atual: 'rh' as string },
  apiFetch: vi.fn(),
  dados: { premiacoes: [] as unknown[] },
}))

const PERFIS = [
  { id: 'u1', nome: 'Eu do RH', setor: 'Pessoas', gestor_id: null },
  { id: 'u2', nome: 'Ana Liderada', setor: 'Comercial', gestor_id: 'u9' },
  { id: 'u3', nome: 'Bruno de Outra Área', setor: 'Marketing', gestor_id: 'u9' },
  { id: 'u9', nome: 'Lia Líder', setor: 'Comercial', gestor_id: null },
]

function premiacao(sobrescreve: Record<string, unknown>) {
  return {
    id: 'p',
    tipo: 'premiacao',
    solicitante_id: 'u9',
    beneficiario_id: 'u2',
    equipe: null,
    setor: 'Comercial',
    valor: 250,
    motivo: 'pix_250',
    motivo_outro: null,
    observacao: 'Fechou o trimestre.',
    status: 'aguardando_aprovacao',
    prazo_em: new Date(Date.now() + 40 * 3600000).toISOString(),
    decidido_por: null,
    decidido_em: null,
    justificativa_decisao: null,
    recebida_por: null,
    recebida_em: null,
    created_at: '2026-08-20T12:00:00Z',
    ...sobrescreve,
  }
}

/**
 * Três pedidos, de três meses e três etapas diferentes — é o que os filtros
 * recortam. ⚠️ FORA DE ORDEM DE PROPÓSITO: a relação tem que abrir do mais
 * recente para o mais antigo por conta própria, e não por confiar na ordem em
 * que o servidor devolveu.
 */
const RELACAO = [
  premiacao({ id: 's1', beneficiario_id: 'u2', created_at: '2026-08-20T12:00:00Z' }),
  premiacao({
    id: 's3',
    beneficiario_id: 'u3',
    status: 'reprovada',
    justificativa_decisao: 'Fora do orçamento.',
    created_at: '2026-09-05T12:00:00Z',
  }),
  premiacao({
    id: 's2',
    equipe: 'Time Comercial',
    beneficiario_id: null,
    status: 'aprovada',
    created_at: '2026-07-19T12:00:00Z',
  }),
]

function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[] | null; error: unknown }) => unknown) => {
      const data =
        tabela === 'profiles'
          ? PERFIS
          : tabela === 'solicitacoes_financeiras'
            ? dados.premiacoes
            : tabela === 'destaques_pessoas_elegiveis'
              ? PERFIS.filter((p) => p.id !== 'u1').map((p) => ({
                  id: p.id,
                  nome: p.nome,
                  setor: p.setor,
                }))
              : []
      return Promise.resolve({ data, error: null }).then(ok)
    },
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (t: string) => consulta(t), rpc: (fn: string) => consulta(fn) },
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

const { PainelDestaques } = await import('../components/PainelDestaques')

/** O bloco "Premiações solicitadas", com a relação já carregada. */
async function relacao(): Promise<HTMLElement> {
  const { container } = render(<PainelDestaques aba="premiacoes" />)
  const bloco = await waitFor(() => {
    const achado = [...container.querySelectorAll('[data-aba="premiacoes"] section')].find((s) =>
      s.textContent?.includes('Premiações solicitadas'),
    )
    if (!(achado instanceof HTMLElement)) throw new Error('o bloco da relação não montou')
    return achado
  })
  await within(bloco).findByText('Ana Liderada')
  return bloco
}

/** Os beneficiários na ordem em que a tabela os desenha. */
function beneficiarios(bloco: HTMLElement): string[] {
  return [...bloco.querySelectorAll('tbody tr td:first-child b')].map((b) => b.textContent ?? '')
}

describe('a relação de premiações tem a pílula com data e status', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    dados.premiacoes = RELACAO
    apiFetch.mockReset()
  })

  it('a busca é sempre pelo nome do beneficiário — sem seletor de coluna', async () => {
    // `colunaFixa`, como na fila de adiantamentos: com uma pergunta só a
    // responder, o dropdown ofereceria procurar texto em Setor, Motivo e
    // Status, e quem o abrisse sairia com a busca presa numa coluna que não
    // ajuda. O catálogo continua inteiro no `<thead>`, então ordenar segue valendo.
    const r = await relacao()
    expect(within(r).queryByRole('combobox', { name: /coluna onde pesquisar/i })).not.toBeInTheDocument()
    expect(within(r).getByRole('searchbox', { name: /pesquisar por beneficiário/i })).toBeInTheDocument()
    fireEvent.change(within(r).getByRole('searchbox', { name: /pesquisar por beneficiário/i }), {
      target: { value: 'bruno' },
    })
    expect(beneficiarios(r)).toEqual(['Bruno de Outra Área'])
  })

  it('oferece os filtros de data e status ao lado da busca — e só eles', async () => {
    const r = await relacao()
    expect(within(r).getByRole('combobox', { name: /solicitado em/i })).toBeInTheDocument()
    expect(within(r).getByRole('combobox', { name: /status/i })).toBeInTheDocument()
    // Não há área nem pastilha de valor: a relação não tem coluna de valor, e
    // o setor já é coluna buscável.
    expect(within(r).queryByRole('combobox', { name: /área/i })).not.toBeInTheDocument()
    expect(within(r).queryByRole('button', { name: /ordenar por valor/i })).not.toBeInTheDocument()
  })

  it('abre do pedido mais recente para o mais antigo, seja qual for a ordem do servidor', async () => {
    const r = await relacao()
    expect(beneficiarios(r)).toEqual(['Bruno de Outra Área', 'Ana Liderada', 'Time Comercial'])
  })

  it('o filtro de data oferece os recortes de sempre e depois os meses da relação', async () => {
    const r = await relacao()
    const rotulos = within(within(r).getByRole('combobox', { name: /solicitado em/i }))
      .getAllByRole('option')
      .map((o) => o.textContent)
    expect(rotulos).toEqual([
      'Qualquer solicitado em',
      'Hoje',
      'Últimos 7 dias',
      'Este mês',
      'Período (de – até)',
      'Setembro de 2026',
      'Agosto de 2026',
      'Julho de 2026',
    ])
  })

  it('escolher um mês deixa na tela só o que foi pedido naquele mês', async () => {
    const r = await relacao()
    fireEvent.change(within(r).getByRole('combobox', { name: /solicitado em/i }), {
      target: { value: '2026-07' },
    })
    expect(beneficiarios(r)).toEqual(['Time Comercial'])
  })

  it('o status oferece o caminho da premiação, na ordem dele — o vocabulário das etapas', async () => {
    // Desde 04/11/2026 a coluna fala o fluxo em etapas: Aguardando CFO →
    // Aguardando pagamento → Pago, ou Reprovado. "Recebida" (legado) lê "Pago".
    const r = await relacao()
    const rotulos = within(within(r).getByRole('combobox', { name: /status/i }))
      .getAllByRole('option')
      .map((o) => o.textContent)
    expect(rotulos).toEqual([
      'Qualquer status',
      'Aguardando CFO',
      'Aguardando pagamento',
      'Pago',
      'Reprovado',
    ])
  })

  it('filtrar por uma etapa deixa só quem está nela — sem casar pedaço de outro rótulo', async () => {
    // "Aprovada" era pedaço de "Reprovada" no vocabulário anterior; o filtro
    // compara pelo marcador `[etapa]`, e não pelo rótulo, justamente por isso.
    const r = await relacao()
    const status = within(r).getByRole('combobox', { name: /status/i })
    const aguardandoPagamento = within(status).getByRole('option', {
      name: 'Aguardando pagamento',
    }) as HTMLOptionElement
    fireEvent.change(status, { target: { value: aguardandoPagamento.value } })
    expect(beneficiarios(r)).toEqual(['Time Comercial'])
  })

  it('a contagem do cabeçalho acompanha o filtro, mesmo sem nada digitado', async () => {
    const r = await relacao()
    expect(within(r).getByText('3 solicitadas')).toBeInTheDocument()
    const status = within(r).getByRole('combobox', { name: /status/i })
    const reprovada = within(status).getByRole('option', { name: 'Reprovado' }) as HTMLOptionElement
    fireEvent.change(status, { target: { value: reprovada.value } })
    expect(await within(r).findByText('1 de 3')).toBeInTheDocument()
  })

  it('o cabeçalho ordena pela coluna clicada', async () => {
    const r = await relacao()
    fireEvent.click(within(r).getByRole('button', { name: /beneficiário/i }))
    expect(beneficiarios(r)).toEqual(['Ana Liderada', 'Bruno de Outra Área', 'Time Comercial'])
  })
})
