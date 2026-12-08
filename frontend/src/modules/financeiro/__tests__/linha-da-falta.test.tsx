import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

/**
 * A LINHA VERMELHA DA COLUNA DESCONTOS.
 *
 * Ela abre o desconto que o RH não lançou à mão. A primeira versão repetia o
 * valor que já estava logo acima — "1 dia de falta · R$ 166,67" embaixo de
 * "R$ 166,67" —, o que gastava a linha dizendo o que já estava dito.
 *
 * O dado que falta ali é a DATA: é ela que o RH confere contra o registro em
 * Folgas quando alguém pergunta por que o pagamento veio menor.
 */

const { folha, apiFetch } = vi.hoisted(() => ({
  folha: {
    atual: {
      competencia: '2026-08-01',
      status: 'aberta',
      linhas: [
        {
          user_id: 'u1',
          nome: 'Bruno Silva',
          setor: 'Comercial',
          cargo: 'Analista',
          base: 5000,
          minimo: null,
          adiantamentos: 0,
          beneficios: 0,
          descontos: 166.67,
          faltas: { dias: 1, valor: 166.67, periodos: [{ inicio: '2026-08-12', fim: '2026-08-12' }] },
          liquido: 4833.33,
          ajuste: null,
        },
      ],
      totais: {
        base: 5000,
        adiantamentos: 0,
        beneficios: 0,
        descontos: 166.67,
        faltas: 166.67,
        liquido: 4833.33,
      },
    } as unknown,
  },
  apiFetch: vi.fn(),
}))

function consulta() {
  const passo: Record<string, unknown> = {
    select: () => passo,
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
  useAuth: () => ({ role: 'rh', realRole: 'rh', funcao: null, session: { user: { id: 'u-rh' } } }),
}))

const { default: FinanceiroPage } = await import('../pages/FinanceiroPage')

async function abrirPagamentos() {
  render(<FinanceiroPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Folha de Pagamentos' }))
  await waitFor(() => expect(screen.getByText('Bruno Silva')).toBeInTheDocument())
}

describe('a linha de falta na folha', () => {
  beforeEach(() => {
    apiFetch.mockReset()
    apiFetch.mockImplementation(() => Promise.resolve(folha.atual))
  })

  it('mostra a data em que a pessoa faltou', async () => {
    await abrirPagamentos()
    expect(screen.getByText(/1 dia de falta · 12\/08/)).toBeInTheDocument()
  })

  /** O que motivou a mudança: o valor já está na célula, logo acima. */
  it('não repete o valor que já aparece acima', async () => {
    await abrirPagamentos()
    const linha = screen.getByText(/dia de falta/)
    expect(linha.textContent).not.toMatch(/R\$/)
  })

  it('o valor continua acessível, no title', async () => {
    await abrirPagamentos()
    const linha = screen.getByText(/dia de falta/)
    // `formatarBRL` usa toLocaleString('pt-BR'), que devolve ESPAÇO
    // NÃO-QUEBRÁVEL depois do "R$". Comparar com um espaço comum falha com as
    // duas strings parecendo idênticas na saída do erro — o aviso está no
    // CLAUDE.md, e eu caí nele mesmo assim.
    const title = (linha.getAttribute('title') ?? '').replace(/\u00a0/g, ' ')
    expect(title).toBe('1 dia × R$ 166,67 por dia = R$ 166,67')
  })

  it('intervalo aparece como início a fim', async () => {
    folha.atual = {
      ...(folha.atual as Record<string, unknown>),
      linhas: [
        {
          ...((folha.atual as { linhas: Record<string, unknown>[] }).linhas[0] as object),
          faltas: {
            dias: 3,
            valor: 500,
            periodos: [{ inicio: '2026-08-12', fim: '2026-08-14' }],
          },
        },
      ],
    } as unknown
    await abrirPagamentos()
    expect(screen.getByText(/3 dias de falta · 12\/08 a 14\/08/)).toBeInTheDocument()
  })

  it('quem não faltou não ganha linha nenhuma', async () => {
    const base = folha.atual as {
      linhas: Record<string, unknown>[]
      totais: Record<string, unknown>
    }
    folha.atual = {
      ...(folha.atual as Record<string, unknown>),
      linhas: [{ ...base.linhas[0], descontos: 0, faltas: { dias: 0, valor: 0, periodos: [] } }],
      // O rodapé também tem uma linha vermelha ("sendo R$ X de faltas"), e ela
      // casa com a mesma busca. Sem zerar o total aqui, o teste passaria a
      // medir o rodapé em vez da linha da pessoa.
      totais: { ...base.totais, descontos: 0, faltas: 0 },
    } as unknown
    await abrirPagamentos()
    expect(screen.queryByText(/de falta/)).toBeNull()
  })
})
