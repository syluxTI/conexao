import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'

/**
 * A ABA HISTÓRICO CONTABILIZA TODAS AS TABELAS DO FINANCEIRO (29/10/2026).
 *
 * Ela lia só o que "chegou à mesa do CFO": a nota fiscal ficava de fora, a
 * compra em triagem ficava de fora, nenhum adiantamento entrava e a rescisão
 * só aparecia depois de aprovada (como distrato). Pedido do dono do sistema:
 * todos os itens de todas as tabelas entram, e nenhum sai da tabela onde
 * nasceu por estar aqui.
 *
 * O que este arquivo mede é a TELA: a tabela do Histórico com uma linha de
 * cada fonte, o contador no cabeçalho, e as tabelas de origem inteiras — em
 * especial a de Rescisões, que escondia a aprovada e a reprovada.
 */

const { visao, apiFetch, dados } = vi.hoisted(() => ({
  visao: { atual: 'aprovador_financeiro' as string },
  apiFetch: vi.fn(),
  dados: { statusDoDistratoDaElisa: 'aguardando_aprovacao' as string },
}))

const PERFIS = [
  { id: 'u1', nome: 'Ana Liderada', setor: 'Comercial', gestor_id: null },
  { id: 'u2', nome: 'Carla Líder', setor: 'Comercial', gestor_id: null },
  { id: 'u3', nome: 'Davi Souza', setor: 'Marketing', gestor_id: null },
  { id: 'ucfo', nome: 'Paulo CFO', setor: 'Financeiro', gestor_id: null },
]

const BASE = {
  equipe: null,
  setor: 'Comercial',
  motivo_outro: null,
  prazo_em: '2030-01-01T10:00:00.000Z',
  decidido_por: null,
  decidido_em: null,
  justificativa_decisao: null,
  recebida_por: null,
  recebida_em: null,
  data_ocorrencia: null,
  vencimento_dias: null,
  vencimento_em: null,
  categoria: null,
  contexto: null,
  comprovante_path: null,
  comprovante_nome: null,
  competencia_folha: null,
  excluida_em: null,
  excluida_por: null,
}

const NOTA_FISCAL = {
  ...BASE,
  id: 'nf1',
  tipo: 'nota_fiscal',
  solicitante_id: 'u1',
  beneficiario_id: 'u1',
  valor: 5000,
  motivo: 'servico_mensal',
  observacao: null,
  status: 'aguardando_aprovacao',
  created_at: '2026-10-26T10:00:00.000Z',
  comprovante_path: 'u1/nf.pdf',
  comprovante_nome: 'nf.pdf',
}

/* A compra AINDA EM TRIAGEM — antes do "Compramos", ela não chegava à mesa. */
const COMPRA_EM_TRIAGEM = {
  ...BASE,
  id: 'c1',
  tipo: 'compra',
  solicitante_id: 'u2',
  beneficiario_id: 'u2',
  valor: 1250.5,
  motivo: 'compra',
  observacao: 'Cadeira ergonômica',
  quantidade: 3,
  status: 'aguardando_financeiro',
  aceita_em: null,
  created_at: '2026-10-25T10:00:00.000Z',
}

const ADIANTAMENTO = {
  id: 'a1',
  user_id: 'u3',
  valor: 900,
  salario_base: 3000,
  percentual: 30,
  motivo: 'saude',
  justificativa: null,
  recebimento_desejado: '2026-10-28',
  status: 'aguardando_cfo',
  aprovado_cro_por: null,
  aprovado_cro_em: null,
  aprovado_cfo_por: null,
  aprovado_cfo_em: null,
  solicitado_por: 'u3',
  data_pagamento: null,
  competencia_desconto: null,
  justificativa_rh: null,
  decidido_por: null,
  created_at: '2026-10-24T10:00:00.000Z',
}

/** O status DERIVADO que o servidor devolve para cada status do distrato (30/10/2026). */
const STATUS_DO_DISTRATO: Record<string, string> = {
  aguardando_aprovacao: 'aguardando_cfo',
  aprovada: 'aprovado_para_pagamento',
  paga: 'paga',
  reprovada: 'recusado',
}

function rescisao(over: Record<string, unknown>) {
  const linha = {
    cargo: 'Analista',
    setor: 'Comercial',
    data_contrato: '2024-01-10',
    base: 3000,
    valor_dia: 100,
    dias_trabalhados: 12,
    dias_falta: 0,
    trabalhados: 1200,
    faltas: 0,
    creditos: { valor: 0, itens: [] },
    adiantamentos: { valor: 0, itens: [] },
    total: 1200,
    a_favor_da_empresa: false,
    pendentes: 0,
    pago: null as { pago_em: string; pago_por: string | null } | null,
    aprovada: null as { distrato_id: string; status: string } | null,
    ...over,
  }
  const distrato = linha.aprovada?.status
  return {
    ...linha,
    status:
      linha.pago != null
        ? 'paga'
        : distrato == null
          ? 'aguardando_cfo'
          : STATUS_DO_DISTRATO[distrato],
    aprovado_cfo_em:
      distrato === 'aprovada' || distrato === 'paga' ? '2026-10-06T12:00:00.000Z' : null,
    data_pagamento: distrato === 'paga' ? '2026-10-08T12:00:00.000Z' : null,
  }
}

function rescisoes() {
  return [
    rescisao({ user_id: 'p1', nome: 'Bruno Alves', data_saida: '2026-10-12' }),
    rescisao({
      user_id: 'p2',
      nome: 'Elisa Prado',
      data_saida: '2026-10-05',
      aprovada: { distrato_id: 'd2', status: dados.statusDoDistratoDaElisa },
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
            ? [NOTA_FISCAL, COMPRA_EM_TRIAGEM]
            : alvo === 'adiantamentos_da_gestao'
              ? [ADIANTAMENTO]
              : []
      return Promise.resolve({ data, error: null }).then(ok)
    },
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (t: string) => consulta(t), rpc: (f: string) => consulta(f) },
}))

vi.mock('../../../shared/services/api', () => ({
  apiFetch: (caminho: string, opcoes?: RequestInit) => {
    apiFetch(caminho, opcoes)
    if (caminho.startsWith('/api/financeiro/rescisoes')) {
      return Promise.resolve({ rescisoes: rescisoes() })
    }
    return Promise.resolve({})
  },
}))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: 'cfo',
    funcao: 'aprovador_financeiro',
    session: { user: { id: 'ucfo' } },
  }),
}))

const { default: FinanceiroPage } = await import('../pages/FinanceiroPage')

async function abrir(aba: 'Histórico' | 'Rescisão') {
  render(<FinanceiroPage />)
  fireEvent.click(await screen.findByRole('button', { name: aba }))
  return within(await screen.findByRole('table'))
}

function linhaDe(tabela: ReturnType<typeof within>, nome: string) {
  return within(tabela.getByText(nome).closest('tr') as HTMLElement)
}

beforeEach(() => {
  visao.atual = 'aprovador_financeiro'
  dados.statusDoDistratoDaElisa = 'aguardando_aprovacao'
  apiFetch.mockReset()
})

describe('a tabela do Histórico contabiliza todas as tabelas', () => {
  it('a nota fiscal entra, com o status dela', async () => {
    const t = await abrir('Histórico')
    const linha = linhaDe(t, 'Ana Liderada')
    expect(linha.getByText('Aguardando')).toBeInTheDocument()
    expect(linha.getByText('R$ 5.000,00')).toBeInTheDocument()
  })

  it('a compra ainda em triagem entra, dizendo que espera', async () => {
    const t = await abrir('Histórico')
    const linha = linhaDe(t, 'Carla Líder')
    expect(linha.getByText('Compra · 3 un.')).toBeInTheDocument()
    expect(linha.getByText(/Aguardando/)).toBeInTheDocument()
  })

  it('o adiantamento entra, com o título "Adiantamento" e o status da fila dele', async () => {
    const t = await abrir('Histórico')
    const linha = linhaDe(t, 'Davi Souza')
    expect(linha.getByText('Adiantamento')).toBeInTheDocument()
    expect(linha.getByText('R$ 900,00')).toBeInTheDocument()
    expect(linha.getByText('Aguardando CFO')).toBeInTheDocument()
  })

  it('a rescisão em aberto entra como "Rescisão", com a saída embaixo', async () => {
    const t = await abrir('Histórico')
    const linha = linhaDe(t, 'Bruno Alves')
    expect(linha.getByText('Rescisão')).toBeInTheDocument()
    expect(linha.getByText('Saída em 12/10/2026')).toBeInTheDocument()
    expect(linha.getByText('Em aberto')).toBeInTheDocument()
  })

  it('a rescisão já aprovada NÃO entra pela lista de rescisões — o distrato dela é quem entra', async () => {
    // Não há distrato da Elisa no mock de solicitações: ela não aparece. Se a
    // linha de rescisão aprovada entrasse também, a mesma saída contaria duas
    // vezes no dia em que o distrato chegasse.
    const t = await abrir('Histórico')
    await t.findByText('Bruno Alves')
    expect(t.queryByText('Elisa Prado')).toBeNull()
  })

  it('o cabeçalho diz quantos registros a tabela contabiliza', async () => {
    await abrir('Histórico')
    expect(await screen.findByText('4 registros')).toBeInTheDocument()
  })

  it('continua sem ação nenhuma: nada é aprovado, reprovado nem pago por aqui', async () => {
    const t = await abrir('Histórico')
    await t.findByText('Bruno Alves')
    expect(t.queryByRole('columnheader', { name: 'Ação' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Aprovar' })).toBeNull()
    const escritas = apiFetch.mock.calls.filter(([, o]) => (o as RequestInit | undefined)?.method === 'POST')
    expect(escritas).toHaveLength(0)
  })
})

describe('os itens não saem das tabelas de origem', () => {
  it('a rescisão já assinada pelo CFO continua na aba Rescisão, lendo "Pagar" e sem menu para ele', async () => {
    // O distrato assinado está na mesa do Financeiro: para o CFO, que é quem
    // olha aqui, o chip é só leitura. A que ainda espera o CFO segue com o menu.
    dados.statusDoDistratoDaElisa = 'aprovada'
    const t = await abrir('Rescisão')
    const linha = linhaDe(t, 'Elisa Prado')
    expect(linha.getByText('Pagar')).toBeInTheDocument()
    expect(linha.queryByRole('button')).toBeNull()
    expect(linhaDe(t, 'Bruno Alves').getByRole('button')).toBeInTheDocument()
  })

  it('a rescisão reprovada também fica, lendo "Reprovado"', async () => {
    dados.statusDoDistratoDaElisa = 'reprovada'
    const t = await abrir('Rescisão')
    expect(linhaDe(t, 'Elisa Prado').getByText('Reprovado')).toBeInTheDocument()
  })

  it('o contador de "em aberto" conta o que está em alguma etapa, e não a paga', async () => {
    // "Pagar" ainda é etapa (a do Financeiro); a paga já encerrou.
    dados.statusDoDistratoDaElisa = 'paga'
    await abrir('Rescisão')
    expect(await screen.findByText('1 em aberto')).toBeInTheDocument()
  })
})
