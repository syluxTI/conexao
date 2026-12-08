import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'

/**
 * A ABA DIÁRIAS ABRE NO CALENDÁRIO (29/10/2026).
 *
 * Pedido do dono do sistema, com um modelo: a tabela de diárias vira a
 * MATRIZ — colaboradores por setor nas linhas, dias por evento nas colunas,
 * valor na célula, total por pessoa, e os cards de resumo em cima. A lista de
 * antes (busca, mês, menu de status, "Ver motivo", editar, excluir) continua
 * inteira atrás da chave "Lista": é ela que ainda decide e corrige a diária.
 *
 * O que este arquivo mede é a TELA: o que o calendário desenha a partir das
 * diárias do mês, e que a lista não se perdeu.
 */

const { visao, apiFetch, dados } = vi.hoisted(() => ({
  visao: { atual: 'cfo' as string },
  apiFetch: vi.fn(),
  dados: { solicitacoes: [] as unknown[] },
}))

const PERFIS = [
  { id: 'u1', nome: 'Ana Liderada', setor: 'Comercial', gestor_id: null },
  { id: 'u2', nome: 'Bruno Alves', setor: 'RH', gestor_id: null },
  { id: 'ucfo', nome: 'Paulo CFO', setor: 'Financeiro', gestor_id: null },
]

let seq = 0
function diaria(over: Record<string, unknown>) {
  seq += 1
  return {
    id: `d${seq}`,
    tipo: 'diaria',
    solicitante_id: 'ucfo',
    beneficiario_id: 'u1',
    equipe: null,
    setor: 'Comercial',
    valor: 125,
    motivo: 'sallus',
    motivo_outro: null,
    observacao: null,
    status: 'aprovada',
    prazo_em: '2030-01-01T10:00:00.000Z',
    decidido_por: 'ucfo',
    decidido_em: '2026-08-15T10:00:00.000Z',
    justificativa_decisao: null,
    recebida_por: null,
    recebida_em: null,
    created_at: '2026-08-10T10:00:00.000Z',
    data_ocorrencia: '2026-08-21',
    vencimento_dias: null,
    vencimento_em: null,
    categoria: 'operacao',
    contexto: 'interno_dia_util',
    evento: false,
    comprovante_path: null,
    comprovante_nome: null,
    competencia_folha: null,
    excluida_em: null,
    excluida_por: null,
    ...over,
  }
}

function agosto() {
  return [
    diaria({ data_ocorrencia: '2026-08-21', valor: 125 }),
    diaria({ data_ocorrencia: '2026-08-22', valor: 250, observacao: 'Elétrica' }),
    diaria({ data_ocorrencia: '2026-08-27', valor: 125, motivo: 'match' }),
    diaria({
      beneficiario_id: 'u2',
      setor: 'RH',
      categoria: 'lideranca',
      data_ocorrencia: '2026-08-29',
      valor: 300,
      motivo: 'focus',
      observacao: 'Treinamento',
    }),
    // Reprovada: não é devida, fica fora do calendário.
    diaria({
      beneficiario_id: 'u2',
      setor: 'RH',
      data_ocorrencia: '2026-08-30',
      valor: 999,
      motivo: 'focus',
      status: 'reprovada',
    }),
    // Ainda no CRO: entra, marcada como pendente.
    diaria({
      beneficiario_id: 'u2',
      setor: 'RH',
      categoria: 'lideranca',
      data_ocorrencia: '2026-08-31',
      valor: 150,
      motivo: 'fechamento',
      status: 'aguardando_cro',
      evento: true,
      decidido_por: null,
      decidido_em: null,
    }),
  ]
}

function consulta(alvo: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    is: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) => {
      const data =
        alvo === 'profiles'
          ? PERFIS
          : alvo === 'solicitacoes_financeiras'
            ? dados.solicitacoes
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
    session: { user: { id: 'ucfo' } },
  }),
}))

const { default: FinanceiroPage } = await import('../pages/FinanceiroPage')

async function abrirDiarias() {
  render(<FinanceiroPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Diárias' }))
}

async function calendario() {
  await abrirDiarias()
  return within(await screen.findByRole('table', { name: 'Calendário de diárias' }))
}

beforeEach(() => {
  visao.atual = 'cfo'
  dados.solicitacoes = agosto()
  apiFetch.mockReset()
  apiFetch.mockResolvedValue({})
})

describe('a aba abre no calendário', () => {
  it('a chave de visão está em "Calendário", e a tabela é a matriz', async () => {
    await calendario()
    expect(screen.getByRole('button', { name: 'Calendário' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Lista' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByRole('button', { name: 'Ver motivo' })).toBeNull()
  })

  it('a competência padrão é o último mês com diária', async () => {
    await calendario()
    expect(screen.getByText(/competência/i)).toHaveTextContent('Agosto de 2026')
  })

  it('os dias ficam nas colunas, agrupados pelo evento, com o dia da semana embaixo', async () => {
    const t = await calendario()
    const grupos = t.getAllByRole('columnheader').map((c) => c.textContent?.trim())
    expect(grupos).toEqual(expect.arrayContaining(['Salus', 'Match', 'Focus', 'Fechamento']))
    expect(t.getByText('21/08')).toBeInTheDocument()
    expect(t.getByText('sex · dia 1')).toBeInTheDocument()
    expect(t.getByText('sáb · dia 2')).toBeInTheDocument()
    // 30/08 só tem a reprovada: não é coluna.
    expect(t.queryByText('30/08')).toBeNull()
  })

  it('cada pessoa é uma linha no setor dela, sem coluna de função, com os valores por dia e o total', async () => {
    const t = await calendario()
    expect(t.queryByRole('columnheader', { name: 'Função' })).toBeNull()
    const ana = within(t.getByText('Ana Liderada').closest('tr') as HTMLElement)
    expect(ana.queryByText('Operação')).toBeNull()
    // 21/08 e 27/08 — dois dias de R$ 125, cada um na sua célula.
    expect(ana.getAllByText('R$ 125,00', { selector: '.matriz-valor' })).toHaveLength(2)
    expect(ana.getByText('Elétrica')).toBeInTheDocument()
    expect(ana.getByText('R$ 500,00')).toBeInTheDocument()
    const bruno = within(t.getByText('Bruno Alves').closest('tr') as HTMLElement)
    expect(bruno.queryByText('Líderes')).toBeNull()
    expect(bruno.getByText('Treinamento')).toBeInTheDocument()
    expect(bruno.getByText('R$ 450,00')).toBeInTheDocument()
  })

  it('a linha do setor diz quantos são e quanto somam', async () => {
    const t = await calendario()
    const comercial = within(t.getByText('Comercial').closest('tr') as HTMLElement)
    expect(comercial.getByText('1 colaborador · 3 diárias')).toBeInTheDocument()
    expect(comercial.getByText('R$ 500,00')).toBeInTheDocument()
    const rh = within(t.getByText('RH').closest('tr') as HTMLElement)
    expect(rh.getByText('1 colaborador · 2 diárias')).toBeInTheDocument()
  })

  it('a pendente aparece marcada, e a reprovada não aparece', async () => {
    const t = await calendario()
    const bruno = t.getByText('Bruno Alves').closest('tr') as HTMLElement
    expect(bruno.querySelector('.matriz-celula.pendente')).not.toBeNull()
    expect(t.queryByText('R$ 999,00')).toBeNull()
  })

  it('os cards de resumo: o total do mês e um por evento', async () => {
    await calendario()
    const total = screen.getByText('Total de diárias devidas').closest('.resumo-card') as HTMLElement
    expect(within(total).getByText('R$ 950,00')).toBeInTheDocument()
    expect(within(total).getByText('5 diárias · 2 colaboradores · 2 setores')).toBeInTheDocument()
    const salus = screen.getByText('Salus · 21 a 22/08').closest('.resumo-card') as HTMLElement
    expect(within(salus).getByText('R$ 375,00')).toBeInTheDocument()
    expect(within(salus).getByText('2 diárias · sex a sáb')).toBeInTheDocument()
  })

  it('sem diária no mês, o calendário diz isso em vez de desenhar vazio', async () => {
    dados.solicitacoes = []
    await abrirDiarias()
    expect(await screen.findByText(/Nenhuma diária/)).toBeInTheDocument()
  })
})

describe('a lista continua inteira atrás da chave', () => {
  it('"Lista" mostra a tabela de antes, com o "Ver motivo" e o status', async () => {
    await abrirDiarias()
    fireEvent.click(await screen.findByRole('button', { name: 'Lista' }))
    expect(screen.getByRole('button', { name: 'Lista' })).toHaveAttribute('aria-pressed', 'true')
    expect((await screen.findAllByRole('button', { name: 'Ver motivo' })).length).toBeGreaterThan(0)
    expect(screen.queryByRole('table', { name: 'Calendário de diárias' })).toBeNull()
  })

  it('e "Calendário" volta para a matriz', async () => {
    await abrirDiarias()
    fireEvent.click(await screen.findByRole('button', { name: 'Lista' }))
    fireEvent.click(screen.getByRole('button', { name: 'Calendário' }))
    expect(await screen.findByRole('table', { name: 'Calendário de diárias' })).toBeInTheDocument()
  })
})
