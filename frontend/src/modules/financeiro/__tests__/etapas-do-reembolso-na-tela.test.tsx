import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * A COLUNA DE SITUAÇÃO DOS REEMBOLSOS NO FLUXO DO ADIANTAMENTO (30/10/2026).
 *
 * Pedido do dono do sistema: "a exata mesma regra de aprovação e as etapas que
 * estão implementadas no status da tabela da aba adiantamentos". O chip é o
 * MESMO (`StatusDoAdiantamento`), a máquina é a mesma (`etapasDoAdiantamento`),
 * e o reembolso entra nela traduzido por `etapasDoReembolso`:
 *
 *   Aguardando CFO ──o CFO aprova──► Pagar ──o Financeiro aprova──► Pago
 *         │                           │
 *      reprova                     reprova
 *         ▼                           ▼
 *     Reprovado                   Reprovado ──o Financeiro aprova──► Pago
 *
 * O que se prende aqui é a TELA: quem vê menu em qual etapa, para que rota
 * cada escolha vai, e quando a justificativa é pedida. A tradução em si é
 * assunto de `etapas-do-reembolso.test.ts`; a régua de verdade é o
 * `alterarStatusDoReembolso` do service.
 */

const { visao, apiFetch, dados } = vi.hoisted(() => ({
  visao: { atual: 'aprovador_financeiro' as string },
  apiFetch: vi.fn(),
  dados: { status: 'aguardando_aprovacao' as string, competencia: null as string | null },
}))

const PERFIS = [
  { id: 'u2', nome: 'Ana Souza', setor: 'Comercial' },
  { id: 'ulider', nome: 'Léo Líder', setor: 'Comercial' },
]

function reembolsos() {
  return [
    {
      id: 'r1',
      tipo: 'reembolso',
      solicitante_id: 'ulider',
      beneficiario_id: 'u2',
      setor: 'Comercial',
      valor: 230,
      motivo: 'transporte',
      motivo_outro: null,
      observacao: null,
      status: dados.status,
      prazo_em: '2099-01-01T00:00:00.000Z',
      decidido_por: null,
      decidido_em: null,
      justificativa_decisao: dados.status === 'reprovada' ? 'Sem nota.' : null,
      recebida_por: null,
      recebida_em: null,
      created_at: '2026-08-19T09:00:00Z',
      data_ocorrencia: null,
      categoria: null,
      contexto: null,
      equipe: null,
      comprovante_path: null,
      comprovante_nome: null,
      competencia_folha: dados.competencia,
      excluida_em: null,
      excluida_por: null,
    },
  ]
}

function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) => {
      const data =
        tabela === 'profiles'
          ? PERFIS
          : tabela === 'solicitacoes_financeiras'
            ? reembolsos()
            : []
      return Promise.resolve({ data, error: null }).then(ok)
    },
  }
  return passo
}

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

async function abrir() {
  render(<FinanceiroPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Reembolso' }))
  const titulo = await screen.findByRole('heading', { name: 'Reembolsos' })
  const secao = titulo.closest('section') as HTMLElement
  await within(secao).findByText('Ana Souza')
  return secao
}

/* A TABELA, e não a seção: o dropdown de status repete "Aguardando CFO",
   "Pagar", "Pago" e "Reprovado" como opções, e a busca pelo texto solto
   acharia a opção e a célula. */
const tabela = (secao: HTMLElement) => secao.querySelector('table') as HTMLElement

/** O gatilho do menu — existe só para quem tem decisão a tomar nesta linha. */
const gatilho = () => screen.queryByRole('button', { name: /^Status de Ana Souza/ })

function abrirMenu() {
  const g = gatilho()
  if (g == null) throw new Error('a linha não tem menu')
  fireEvent.click(g)
  return screen.getByRole('menu', { name: 'Status de Ana Souza' })
}

const ultimoPatch = () => apiFetch.mock.calls.find((c) => c[1]?.method === 'PATCH')

beforeEach(() => {
  visao.atual = 'aprovador_financeiro'
  dados.status = 'aguardando_aprovacao'
  dados.competencia = null
  apiFetch.mockReset()
  apiFetch.mockResolvedValue({ solicitacao: { id: 'r1' } })
})

describe('a mesa do CFO — "Aguardando CFO"', () => {
  it('o CFO vê o chip como menu, com Aprovar e Reprovar', async () => {
    await abrir()
    expect(gatilho()).toHaveTextContent('Aguardando CFO')
    const menu = abrirMenu()
    expect(within(menu).getByRole('menuitem', { name: 'Aprovar' })).toBeInTheDocument()
    expect(within(menu).getByRole('menuitem', { name: 'Reprovar' })).toBeInTheDocument()
  })

  it('aprovar manda PATCH /status com "aprovada" — a linha vai para "Pagar"', async () => {
    await abrir()
    fireEvent.click(within(abrirMenu()).getByRole('menuitem', { name: 'Aprovar' }))
    await waitFor(() => expect(ultimoPatch()).toBeDefined())
    expect(ultimoPatch()?.[0]).toBe('/api/solicitacoes/r1/status')
    expect(JSON.parse(ultimoPatch()?.[1].body as string)).toEqual({ status: 'aprovada' })
  })

  it('reprovar abre o modal da justificativa, e não grava sem ela', async () => {
    await abrir()
    fireEvent.click(within(abrirMenu()).getByRole('menuitem', { name: 'Reprovar' }))
    const modal = await screen.findByRole('dialog', { name: 'Reprovar reembolso' })
    fireEvent.click(within(modal).getByRole('button', { name: 'Confirmar reprovação' }))
    expect(await within(modal).findByText('Explique o motivo da reprovação.')).toBeInTheDocument()
    expect(ultimoPatch()).toBeUndefined()
  })

  it('com a justificativa, reprovar manda PATCH /status com "reprovada" e o motivo', async () => {
    await abrir()
    fireEvent.click(within(abrirMenu()).getByRole('menuitem', { name: 'Reprovar' }))
    const modal = await screen.findByRole('dialog', { name: 'Reprovar reembolso' })
    fireEvent.change(within(modal).getByLabelText(/Justificativa da reprovação/), {
      target: { value: 'Despesa fora da política.' },
    })
    fireEvent.click(within(modal).getByRole('button', { name: 'Confirmar reprovação' }))
    await waitFor(() => expect(ultimoPatch()).toBeDefined())
    expect(JSON.parse(ultimoPatch()?.[1].body as string)).toEqual({
      status: 'reprovada',
      justificativa: 'Despesa fora da política.',
    })
  })

  it('o Financeiro lê o chip sem menu nesta etapa (o RH manda em qualquer status, 06/11/2026)', async () => {
    // O líder fica de fora da medição por outro motivo: ele só vê o reembolso
    // que ele mesmo abriu, e este é de outro solicitante — a linha nem aparece.
    for (const quem of ['financeiro']) {
      visao.atual = quem
      const a = await abrir()
      expect(within(tabela(a)).getByText('Aguardando CFO')).toBeInTheDocument()
      expect(gatilho()).toBeNull()
      document.body.innerHTML = ''
    }
  })
})

describe('a mesa do Financeiro — "Pagar"', () => {
  beforeEach(() => {
    dados.status = 'aprovada'
    dados.competencia = '2026-08-01'
  })

  it('a linha aprovada pelo CFO lê "Pagar", e o CFO perdeu a linha de vista', async () => {
    const a = await abrir()
    expect(within(tabela(a)).getByText('Pagar')).toBeInTheDocument()
    expect(gatilho()).toBeNull()
  })

  it('o Financeiro aprova com um clique: PATCH /status com "paga"', async () => {
    visao.atual = 'financeiro'
    await abrir()
    fireEvent.click(within(abrirMenu()).getByRole('menuitem', { name: 'Aprovar' }))
    await waitFor(() => expect(ultimoPatch()).toBeDefined())
    expect(JSON.parse(ultimoPatch()?.[1].body as string)).toEqual({ status: 'paga' })
    // Nenhum modal de data: o reembolso não tem competência de desconto a carimbar.
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('o Financeiro reprova com justificativa, como na etapa do CFO', async () => {
    visao.atual = 'financeiro'
    await abrir()
    fireEvent.click(within(abrirMenu()).getByRole('menuitem', { name: 'Reprovar' }))
    const modal = await screen.findByRole('dialog', { name: 'Reprovar reembolso' })
    fireEvent.change(within(modal).getByLabelText(/Justificativa da reprovação/), {
      target: { value: 'Comprovante ilegível.' },
    })
    fireEvent.click(within(modal).getByRole('button', { name: 'Confirmar reprovação' }))
    await waitFor(() => expect(ultimoPatch()).toBeDefined())
    expect(JSON.parse(ultimoPatch()?.[1].body as string)).toEqual({
      status: 'reprovada',
      justificativa: 'Comprovante ilegível.',
    })
  })
})

describe('o fim do fluxo — só o Financeiro mexe', () => {
  it('a paga lê "Pago" e o Financeiro a devolve a reprovado com um clique, sem justificativa', async () => {
    visao.atual = 'financeiro'
    dados.status = 'paga'
    dados.competencia = '2026-08-01'
    await abrir()
    expect(gatilho()).toHaveTextContent('Pago')
    const menu = abrirMenu()
    expect(within(menu).queryByRole('menuitem', { name: 'Aprovar' })).toBeNull()
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Reprovar' }))
    await waitFor(() => expect(ultimoPatch()).toBeDefined())
    expect(JSON.parse(ultimoPatch()?.[1].body as string)).toEqual({ status: 'reprovada' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('a reprovada DEPOIS do CFO lê "Reprovado" e volta a pago pelo Financeiro', async () => {
    visao.atual = 'financeiro'
    dados.status = 'reprovada'
    dados.competencia = '2026-08-01' // a competência é o carimbo do CFO
    await abrir()
    expect(gatilho()).toHaveTextContent('Reprovado')
    fireEvent.click(within(abrirMenu()).getByRole('menuitem', { name: 'Aprovar' }))
    await waitFor(() => expect(ultimoPatch()).toBeDefined())
    expect(JSON.parse(ultimoPatch()?.[1].body as string)).toEqual({ status: 'paga' })
  })

  it('a reprovada PELO CFO não volta: sem a assinatura dele não há o que pagar', async () => {
    visao.atual = 'financeiro'
    dados.status = 'reprovada'
    dados.competencia = null
    const a = await abrir()
    expect(within(tabela(a)).getByText('Reprovado')).toBeInTheDocument()
    expect(gatilho()).toBeNull()
  })

  it('o CFO lê o fim sem mexer (o RH manda em qualquer status, 06/11/2026)', async () => {
    dados.status = 'paga'
    dados.competencia = '2026-08-01'
    for (const quem of ['aprovador_financeiro']) {
      visao.atual = quem
      const a = await abrir()
      expect(within(tabela(a)).getByText('Pago')).toBeInTheDocument()
      expect(gatilho()).toBeNull()
      document.body.innerHTML = ''
    }
  })

  it('a justificativa da reprovação continua escrita sob o chip', async () => {
    dados.status = 'reprovada'
    const a = await abrir()
    expect(within(tabela(a)).getByText('Sem nota.')).toBeInTheDocument()
  })
})
