import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * O HISTÓRICO DE PDIs COMO LISTA, E O SEU SELETOR DE MÊS.
 *
 * O card só existia depois de escolher um colaborador no formulário acima, e
 * mostrava apenas os ciclos daquela pessoa. Quem abria a aba encontrava a tela
 * sem tabela nenhuma e lia isso como módulo quebrado — foi a queixa que originou
 * esta mudança.
 *
 * O que estes testes seguram:
 *
 * 1. A tabela aparece SEM escolha feita, com os PDIs que a RLS deixa a pessoa
 *    ver — de todos os colaboradores, não de um.
 * 2. Para o RH, ela abre no MÊS CORRENTE. Sem corte, uma lista que cresce com a
 *    empresa volta a ser ilegível por outro motivo. O LÍDER abre em todos os
 *    meses: a lista dele é o time, e o corte escondia liderado.
 * 3. Mês vazio diz que é o FILTRO, e não a falta de dado — senão a tela repete
 *    exatamente o mal-entendido que ela veio corrigir.
 * 4. "Abrir" um PDI de outra pessoa leva o FORMULÁRIO junto. Trocar a tabela
 *    sem trocar o dono carregaria o ciclo de alguém sobre a ficha de outro.
 */

const { dados, apiFetch, visao } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  visao: { papel: 'rh' as string, id: 'rh1' },
  dados: {
    profiles: [] as Record<string, unknown>[],
    pdi_planos: [] as Record<string, unknown>[],
    pdi_metas: [] as Record<string, unknown>[],
    pdi_checkins: [] as Record<string, unknown>[],
    desligados_ids: [] as Record<string, unknown>[],
  },
}))

/** Encadeamento do supabase-js que honra o `.eq` — igual ao do relatório. */
function consulta(tabela: string) {
  const filtros: [string, unknown][] = []
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: (coluna: string, valor: unknown) => {
      filtros.push([coluna, valor])
      return passo
    },
    in: () => passo,
    order: () => passo,
    limit: () => passo,
    maybeSingle: () => passo,
    single: () => passo,
    then: (ok: (r: { data: unknown; error: null }) => unknown) => {
      const linhas = (dados as Record<string, Record<string, unknown>[]>)[tabela] ?? []
      const filtradas = linhas.filter((l) => filtros.every(([c, v]) => l[c] === v))
      return Promise.resolve({ data: filtradas, error: null }).then(ok)
    },
  }
  return passo
}

vi.mock('../../../../shared/services/supabaseClient', () => ({
  supabase: { from: (t: string) => consulta(t), rpc: (n: string) => consulta(n) },
}))

vi.mock('../../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.papel,
    realRole: visao.papel,
    session: { user: { id: visao.id } },
  }),
}))

const { default: FeedbackPdiPage } = await import('../FeedbackPdiPage')

function plano(id: string, userId: string, ciclo: string, createdAt: string) {
  return {
    id,
    user_id: userId,
    autor_id: 'rh1',
    ciclo,
    data_inicio: '2026-03-01',
    etapa: 'execucao',
    cargo: 'Analista de Marketing',
    perfil: 'Executor',
    status: 'ativo',
    comentario_colaborador: null,
    aval_entregas: null,
    aval_desenvolvimento: null,
    aval_recomendacao: null,
    created_at: createdAt,
    updated_at: createdAt,
  }
}

/** Abre a aba PDI e devolve o card do histórico já escopado. */
async function abrirHistorico() {
  render(<FeedbackPdiPage />)
  fireEvent.click(screen.getByRole('button', { name: 'PDI' }))
  const titulo = await screen.findByText('Histórico de PDIs')
  return within(titulo.closest('section') as HTMLElement)
}

beforeEach(() => {
  // O relógio fica parado em 8 de setembro de 2026: o padrão do seletor é o mês
  // corrente, e um teste que dependesse da data real passaria a falhar sozinho
  // no primeiro dia do mês seguinte.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 8, 8))
  visao.papel = 'rh'
  visao.id = 'rh1'

  apiFetch.mockReset()
  apiFetch.mockResolvedValue({ ciclo: null, consolidado: null, lideres: [], respondentes: [] })
  dados.profiles = [
    { id: 'ana', nome: 'Ana Souza', setor: 'Marketing', papel: 'colaborador', gestor_id: 'rh1' },
    { id: 'bruno', nome: 'Bruno Lima', setor: 'Vendas', papel: 'colaborador', gestor_id: 'rh1' },
  ]
  // O mais recente primeiro, que é a ordem que a consulta pede.
  dados.pdi_planos = [
    plano('p3', 'bruno', '2026.2', '2026-09-03T12:00:00Z'),
    plano('p2', 'ana', '2026.2', '2026-09-01T12:00:00Z'),
    plano('p1', 'ana', '2026.1', '2026-07-10T12:00:00Z'),
  ]
  dados.pdi_metas = []
  dados.pdi_checkins = []
})

afterEach(() => {
  vi.useRealTimers()
})

describe('histórico de PDIs por mês', () => {
  it('lista os PDIs sem depender de escolher um colaborador', async () => {
    const card = await abrirHistorico()
    expect(await card.findByText('Ana Souza')).toBeInTheDocument()
    expect(card.getByText('Bruno Lima')).toBeInTheDocument()
  })

  it('abre no mês corrente e deixa de fora o ciclo dos outros meses', async () => {
    const card = await abrirHistorico()
    await card.findByText('Ana Souza')
    expect(card.getByLabelText('Filtrar por mês')).toHaveValue('2026-09')
    // 2026.1 é de julho: existe no banco, não neste mês.
    expect(card.queryByText('2026.1')).not.toBeInTheDocument()
  })

  it('troca as linhas quando se escolhe outro mês', async () => {
    const card = await abrirHistorico()
    await card.findByText('Ana Souza')
    fireEvent.change(card.getByLabelText('Filtrar por mês'), { target: { value: '2026-07' } })

    expect(await card.findByText('2026.1')).toBeInTheDocument()
    expect(card.queryByText('Bruno Lima')).not.toBeInTheDocument()
  })

  it('oferece o mês sem PDI nenhum, sem buraco na sequência', async () => {
    const card = await abrirHistorico()
    await card.findByText('Ana Souza')
    const opcoes = within(card.getByLabelText('Filtrar por mês'))
      .getAllByRole('option')
      .map((o) => o.textContent)
    expect(opcoes).toContain('Agosto de 2026')
  })

  it('em "Todos os meses" mostra o histórico inteiro', async () => {
    const card = await abrirHistorico()
    await card.findByText('Ana Souza')
    fireEvent.change(card.getByLabelText('Filtrar por mês'), { target: { value: '' } })

    expect(await card.findByText('2026.1')).toBeInTheDocument()
    expect(card.getAllByRole('button', { name: 'Ver relatório' })).toHaveLength(3)
  })

  it('no mês vazio diz que é o filtro, e não que falta dado', async () => {
    const card = await abrirHistorico()
    await card.findByText('Ana Souza')
    fireEvent.change(card.getByLabelText('Filtrar por mês'), { target: { value: '2026-08' } })

    expect(await card.findByText(/Nenhum PDI registrado em Agosto de 2026/)).toBeInTheDocument()
  })

  it('"Abrir" leva o formulário para o dono daquele PDI', async () => {
    // O caminho é a OPÇÃO, e não o rótulo: o `<Field label="Colaborador">` do
    // seletor não tem `htmlFor`, então `getByLabelText` não o alcança.
    const card = await abrirHistorico()
    const seletor = (await screen.findByRole('option', { name: /Bruno Lima/ })).closest(
      'select',
    ) as HTMLSelectElement
    expect(seletor.value).toBe('')

    const linha = within((await card.findByText('Bruno Lima')).closest('tr') as HTMLElement)
    fireEvent.click(linha.getByRole('button', { name: 'Abrir' }))

    await waitFor(() => expect(seletor.value).toBe('bruno'))
    // E o ciclo que abriu é o PEDIDO, não o mais recente de quem já estava na
    // tela: é a diferença entre trocar o dono junto e trocar só a seleção.
    expect(await screen.findByDisplayValue('Analista de Marketing')).toBeInTheDocument()
  })
})

/*
 * O LÍDER VÊ O HISTÓRICO DE TODOS OS LIDERADOS.
 *
 * Quem escopa as linhas é a RLS de `pdi_planos` (o time do líder, 0098/0102);
 * o que a tela não pode fazer é esconder metade delas atrás do mês corrente.
 * Abrir em setembro deixava de fora todo liderado cujo PDI foi registrado
 * antes — mesmo o que foi atualizado ontem.
 */
describe('o líder no histórico de PDIs', () => {
  beforeEach(() => {
    visao.papel = 'lider'
    visao.id = 'lid1'
    dados.profiles = [
      { id: 'ana', nome: 'Ana Souza', setor: 'Marketing', papel: 'colaborador', gestor_id: 'lid1' },
      { id: 'bruno', nome: 'Bruno Lima', setor: 'Marketing', papel: 'colaborador', gestor_id: null },
      { id: 'carla', nome: 'Carla Dias', setor: 'Marketing', papel: 'colaborador', gestor_id: null },
    ]
    dados.pdi_planos = [
      plano('p3', 'bruno', '2026.2', '2026-09-03T12:00:00Z'),
      plano('p2', 'carla', '2026.1', '2026-08-20T12:00:00Z'),
      plano('p1', 'ana', '2026.1', '2026-07-10T12:00:00Z'),
    ]
  })

  it('abre em "Todos os meses"', async () => {
    const card = await abrirHistorico()
    await card.findByText('Bruno Lima')
    expect(card.getByLabelText('Filtrar por mês')).toHaveValue('')
  })

  it('lista o PDI de cada liderado, de qualquer mês', async () => {
    const card = await abrirHistorico()
    expect(await card.findByText('Bruno Lima')).toBeInTheDocument()
    expect(card.getByText('Carla Dias')).toBeInTheDocument()
    expect(card.getByText('Ana Souza')).toBeInTheDocument()
    expect(card.getAllByRole('button', { name: 'Ver relatório' })).toHaveLength(3)
  })

  it('continua podendo recortar por mês', async () => {
    const card = await abrirHistorico()
    await card.findByText('Bruno Lima')
    fireEvent.change(card.getByLabelText('Filtrar por mês'), { target: { value: '2026-08' } })

    expect(await card.findByText('Carla Dias')).toBeInTheDocument()
    expect(card.queryByText('Bruno Lima')).not.toBeInTheDocument()
  })
})
