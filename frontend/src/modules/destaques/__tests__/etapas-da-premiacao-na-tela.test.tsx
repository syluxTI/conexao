import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * A PREMIAÇÃO NAS DUAS ETAPAS DO ADIANTAMENTO (04/11/2026) — pedido do dono do
 * sistema para a aba Premiações do Financeiro: o chip de status abre um menu
 * com as ações de quem está olhando, e só elas.
 *
 *   Aguardando CFO ──o CFO aprova──► Aguardando pagamento ──o Financeiro aprova──► Pago
 *         │                                   │
 *      reprova                             reprova
 *         ▼                                   ▼
 *     Reprovado                           Reprovado ──o Financeiro aprova──► Pago
 *
 * Depois de decidir, o CFO só lê. O Financeiro assume em "Aguardando pagamento",
 * e a reprovada DELE volta a pago quando ele quiser — a do CFO, não: sem a
 * assinatura da primeira etapa não há o que pagar.
 *
 * É a mesma máquina da fila de adiantamentos, traduzida como a aba Reembolsos
 * já faz (`etapasDoReembolso`). Quem recusa de verdade é o servidor; a tela
 * só esconde o que levaria 403 — e é isso que este arquivo mede.
 */

const { visao, apiFetch, dados } = vi.hoisted(() => ({
  visao: { role: 'rh' as string, funcao: null as string | null },
  apiFetch: vi.fn(),
  dados: { premiacoes: [] as unknown[] },
}))

const PERFIS = [
  { id: 'eu', nome: 'Quem Olha', setor: 'Pessoas', gestor_id: null },
  { id: 'u2', nome: 'Ana Liderada', setor: 'Comercial', gestor_id: 'u9' },
  { id: 'u3', nome: 'Bruno Vendas', setor: 'Comercial', gestor_id: 'u9' },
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
    competencia_folha: null,
    created_at: '2026-08-20T12:00:00Z',
    ...sobrescreve,
  }
}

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
              ? PERFIS.filter((p) => p.id !== 'eu').map((p) => ({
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
    role: visao.role,
    realRole: visao.role,
    funcao: visao.funcao,
    viewAsRole: null,
    session: { user: { id: 'eu' } },
  }),
}))

const { PainelDestaques } = await import('../components/PainelDestaques')

/** A tabela da relação, já carregada. */
async function relacao() {
  render(<PainelDestaques aba="premiacoes" />)
  const tabela = await waitFor(() => {
    const achada = [...document.querySelectorAll('[data-aba="premiacoes"] table')].find((t) =>
      t.textContent?.includes('Solicitado em'),
    )
    if (!(achada instanceof HTMLElement)) throw new Error('a relação não montou')
    return achada
  })
  await within(tabela).findByText('Ana Liderada')
  return within(tabela)
}

function comoCfo() {
  visao.role = 'lider'
  visao.funcao = 'aprovador_financeiro'
}
function comoFinanceiro() {
  visao.role = 'colaborador'
  visao.funcao = 'financeiro'
}
function comoRh() {
  visao.role = 'rh'
  visao.funcao = null
}

/** O gatilho do chip da linha de `nome` — ou null, quando o chip é só leitura. */
function gatilho(t: ReturnType<typeof within>, nome: string): HTMLElement | null {
  return t.queryByRole('button', { name: new RegExp(`^Status de ${nome}:`) })
}

function corpoDoPatch(indice = 0): { status: string; justificativa?: string } {
  const [rota, opcoes] = apiFetch.mock.calls[indice]
  expect(rota).toBe('/api/solicitacoes/s1/status')
  expect((opcoes as { method: string }).method).toBe('PATCH')
  return JSON.parse((opcoes as { body: string }).body)
}

describe('o chip de status da premiação, na mesa do CFO', () => {
  beforeEach(() => {
    comoCfo()
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({})
    dados.premiacoes = [premiacao({ id: 's1' })]
  })

  it('a premiação nova lê "Aguardando CFO"', async () => {
    const t = await relacao()
    expect(t.getByText('Aguardando CFO')).toBeInTheDocument()
  })

  it('oferece ao CFO só Aprovar e Reprovar', async () => {
    const t = await relacao()
    fireEvent.click(gatilho(t, 'Ana Liderada') as HTMLElement)
    const menu = await screen.findByRole('menu', { name: /Status de Ana Liderada/ })
    const itens = within(menu)
      .getAllByRole('menuitem')
      .map((i) => i.textContent?.trim())
    expect(itens).toEqual(['Aguardando CFO', 'Aprovar', 'Reprovar'])
  })

  it('Aprovar manda a premiação para "Aguardando pagamento" — status aprovada no servidor', async () => {
    const t = await relacao()
    fireEvent.click(gatilho(t, 'Ana Liderada') as HTMLElement)
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Aprovar' }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    expect(corpoDoPatch()).toEqual({ status: 'aprovada' })
  })

  it('Reprovar pede a justificativa antes de gravar', async () => {
    const t = await relacao()
    fireEvent.click(gatilho(t, 'Ana Liderada') as HTMLElement)
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Reprovar' }))
    expect(apiFetch).not.toHaveBeenCalled()
    const campo = await screen.findByLabelText(/Justificativa da reprovação/)
    fireEvent.change(campo, { target: { value: 'Fora do orçamento.' } })
    fireEvent.click(screen.getByRole('button', { name: /Confirmar reprovação/ }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    expect(corpoDoPatch()).toEqual({ status: 'reprovada', justificativa: 'Fora do orçamento.' })
  })

  it('depois de decidir, o CFO só lê — na aguardando pagamento, na reprovada e na paga', async () => {
    dados.premiacoes = [
      premiacao({ id: 's1', status: 'aprovada', competencia_folha: '2026-08' }),
      premiacao({ id: 's2', beneficiario_id: 'u3', status: 'reprovada' }),
      premiacao({ id: 's3', equipe: 'Time Pago', beneficiario_id: null, status: 'paga', competencia_folha: '2026-08' }),
    ]
    const t = await relacao()
    expect(t.getByText('Aguardando pagamento')).toBeInTheDocument()
    expect(t.getByText('Reprovado')).toBeInTheDocument()
    expect(t.getByText('Pago')).toBeInTheDocument()
    expect(gatilho(t, 'Ana Liderada')).toBeNull()
    expect(gatilho(t, 'Bruno Vendas')).toBeNull()
    expect(gatilho(t, 'Time Pago')).toBeNull()
  })
})

describe('o chip de status da premiação, na mesa do Financeiro', () => {
  beforeEach(() => {
    comoFinanceiro()
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({})
    dados.premiacoes = [premiacao({ id: 's1', status: 'aprovada', competencia_folha: '2026-08' })]
  })

  it('não mexe na mesa do CFO', async () => {
    dados.premiacoes = [premiacao({ id: 's1' })]
    const t = await relacao()
    expect(gatilho(t, 'Ana Liderada')).toBeNull()
  })

  it('em "Aguardando pagamento" oferece Aprovar e Reprovar, e Aprovar grava pago', async () => {
    const t = await relacao()
    fireEvent.click(gatilho(t, 'Ana Liderada') as HTMLElement)
    const menu = await screen.findByRole('menu', { name: /Status de Ana Liderada/ })
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((i) => i.textContent?.trim()),
    ).toEqual(['Aguardando pagamento', 'Aprovar', 'Reprovar'])
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Aprovar' }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    expect(corpoDoPatch()).toEqual({ status: 'paga' })
  })

  it('a reprovada pelo próprio Financeiro volta a pago quando ele quiser', async () => {
    // O carimbo do CFO (`competencia_folha`) ficou: foi o Financeiro quem reprovou.
    dados.premiacoes = [premiacao({ id: 's1', status: 'reprovada', competencia_folha: '2026-08' })]
    const t = await relacao()
    fireEvent.click(gatilho(t, 'Ana Liderada') as HTMLElement)
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Aprovar' }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    expect(corpoDoPatch()).toEqual({ status: 'paga' })
  })

  it('a reprovada pelo CFO não tem volta pelo Financeiro', async () => {
    dados.premiacoes = [premiacao({ id: 's1', status: 'reprovada', competencia_folha: null })]
    const t = await relacao()
    expect(t.getByText('Reprovado')).toBeInTheDocument()
    expect(gatilho(t, 'Ana Liderada')).toBeNull()
  })
})

describe('quem não decide só lê', () => {
  beforeEach(() => {
    comoRh()
    apiFetch.mockReset()
    dados.premiacoes = [
      premiacao({ id: 's1' }),
      premiacao({ id: 's2', beneficiario_id: 'u3', status: 'aprovada', competencia_folha: '2026-08' }),
    ]
  })

  it('o RH abre o menu em toda linha — ele manda em qualquer status (06/11/2026)', async () => {
    const t = await relacao()
    expect(t.getByText('Aguardando CFO')).toBeInTheDocument()
    expect(t.getByText('Aguardando pagamento')).toBeInTheDocument()
    expect(gatilho(t, 'Ana Liderada')).not.toBeNull()
    expect(gatilho(t, 'Bruno Vendas')).not.toBeNull()
  })
})
