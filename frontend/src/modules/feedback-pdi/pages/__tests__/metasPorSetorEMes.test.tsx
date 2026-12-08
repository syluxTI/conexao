import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import type { Meta } from '../../lib'

/**
 * A LISTAGEM DA ABA METAS, FILTRADA POR SETOR E POR MÊS.
 *
 * Os dois lados (individuais e de grupo) e os cinco blocos de desfecho
 * contavam tudo de uma vez — a empresa inteira, de todos os meses. O filtro
 * fica acima dos blocos e recorta os dois lados juntos, inclusive a contagem
 * dos botões, que é o que diz se vale atravessar.
 */

const { apiFetch, linhas } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  linhas: { metas: [] as unknown[], profiles: [] as unknown[] },
}))

/** Encadeamento mínimo do supabase-js, devolvendo as linhas da tabela pedida. */
function consulta(dados: unknown[]) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    limit: () => passo,
    maybeSingle: () => passo,
    single: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: dados, error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../../shared/services/supabaseClient', () => ({
  supabase: {
    from: (tabela: string) =>
      consulta(tabela === 'metas' ? linhas.metas : tabela === 'profiles' ? linhas.profiles : []),
    rpc: () => consulta([]),
  },
}))

vi.mock('../../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../../auth/useAuth', () => ({
  useAuth: () => ({ role: 'rh', realRole: 'rh', session: { user: { id: 'u-rh' } } }),
}))

import FeedbackPdiPage from '../FeedbackPdiPage'

function meta(over: Partial<Meta>): Meta {
  return {
    id: 'm',
    user_id: 'ana',
    setor: null,
    autor_id: 'u-rh',
    titulo: 'Meta',
    descricao: 'Descrição',
    data_venc: '2099-11-20',
    status: 'andamento',
    observacao: null,
    concluida_em: null,
    baixa_por: null,
    baixa_em: null,
    anexo_path: null,
    anexo_nome: null,
    created_at: '2026-10-01T12:00:00Z',
    ...over,
  }
}

/** Entra na aba Metas e espera a lista carregar. */
async function abrirAbaMetas() {
  render(<FeedbackPdiPage />)
  fireEvent.click(screen.getByRole('button', { name: 'Metas' }))
  await screen.findByRole('button', { name: /Vendas de novembro/ })
}

const cartao = (nome: RegExp) => screen.queryByRole('button', { name: nome })

beforeEach(() => {
  apiFetch.mockReset()
  apiFetch.mockResolvedValue({ ciclo: null, consolidado: null, lideres: [], respondentes: [] })
  linhas.profiles = [
    { id: 'ana', nome: 'Ana Souza', setor: 'Comercial', papel: 'colaborador', gestor_id: null },
    { id: 'bia', nome: 'Bia Lima', setor: 'TI', papel: 'colaborador', gestor_id: null },
  ]
  linhas.metas = [
    meta({ id: 'a1', user_id: 'ana', titulo: 'Vendas de novembro', data_venc: '2099-11-20' }),
    meta({ id: 'a2', user_id: 'ana', titulo: 'Vendas de dezembro', data_venc: '2099-12-10' }),
    meta({ id: 'b1', user_id: 'bia', titulo: 'Backup de novembro', data_venc: '2099-11-05' }),
    meta({
      id: 'g1',
      user_id: null,
      setor: 'Comercial',
      titulo: 'Funil da área',
      data_venc: '2099-11-30',
    }),
    meta({ id: 'g2', user_id: null, setor: 'TI', titulo: 'Uptime da área', data_venc: '2099-12-01' }),
  ]
})

describe('Metas — filtro por setor e por mês', () => {
  it('nasce sem recorte: todas as metas de todos os setores e meses', async () => {
    await abrirAbaMetas()
    expect(cartao(/Vendas de dezembro/)).toBeInTheDocument()
    expect(cartao(/Backup de novembro/)).toBeInTheDocument()
  })

  it('o setor mostra a meta individual pelo setor da ficha do dono', async () => {
    await abrirAbaMetas()
    fireEvent.change(screen.getByLabelText('Filtrar metas por setor'), {
      target: { value: 'ti' },
    })
    expect(cartao(/Backup de novembro/)).toBeInTheDocument()
    expect(cartao(/Vendas de novembro/)).toBeNull()
  })

  it('o mês é o do vencimento da meta', async () => {
    await abrirAbaMetas()
    fireEvent.change(screen.getByLabelText('Filtrar metas por mês'), {
      target: { value: '2099-12' },
    })
    expect(cartao(/Vendas de dezembro/)).toBeInTheDocument()
    expect(cartao(/Vendas de novembro/)).toBeNull()
    expect(cartao(/Backup de novembro/)).toBeNull()
  })

  it('o mesmo recorte vale para as metas de grupo, e a contagem dos dois lados acompanha', async () => {
    await abrirAbaMetas()
    fireEvent.change(screen.getByLabelText('Filtrar metas por setor'), {
      target: { value: 'comercial' },
    })
    fireEvent.change(screen.getByLabelText('Filtrar metas por mês'), {
      target: { value: '2099-11' },
    })

    const individuais = screen.getByRole('button', { name: /Metas individuais/ })
    const deGrupo = screen.getByRole('button', { name: /Metas de grupo/ })
    expect(within(individuais).getByText('1')).toBeInTheDocument()
    expect(within(deGrupo).getByText('1')).toBeInTheDocument()

    fireEvent.click(deGrupo)
    expect(cartao(/Funil da área/)).toBeInTheDocument()
    expect(cartao(/Uptime da área/)).toBeNull()
  })

  it('os controles da barra têm rótulo: tipo de meta, setor, mês e status', async () => {
    // Mesmo padrão das outras barras de filtro do portal (`.cad-filtros`): cada
    // controle com o nome dele em cima. O trilho dos dois lados é anunciado
    // pelo rótulo visível, e não por um nome que só o leitor de tela conhecia.
    await abrirAbaMetas()
    const tipo = screen.getByRole('group', { name: 'Tipo de meta' })
    expect(within(tipo).getByRole('button', { name: /Metas individuais/ })).toBeInTheDocument()
    expect(screen.getByText('Setor', { selector: 'label' })).toBeInTheDocument()
    expect(screen.getByText(/^Mês/, { selector: 'label' })).toBeInTheDocument()
    expect(screen.getByText('Status', { selector: 'label' })).toBeInTheDocument()
  })

  it('o status recorta a tabela pelo desfecho que ela mostra', async () => {
    linhas.metas = [
      meta({ id: 'a1', user_id: 'ana', titulo: 'Vendas de novembro' }),
      meta({ id: 'a2', user_id: 'ana', titulo: 'Contrato fechado', status: 'cumprida' }),
      meta({ id: 'a3', user_id: 'ana', titulo: 'Prazo perdido', data_venc: '2000-01-10' }),
    ]
    await abrirAbaMetas()
    fireEvent.change(screen.getByLabelText('Filtrar metas por status'), {
      target: { value: 'cumprida' },
    })
    expect(cartao(/Contrato fechado/)).toBeInTheDocument()
    expect(cartao(/Vendas de novembro/)).toBeNull()

    fireEvent.change(screen.getByLabelText('Filtrar metas por status'), {
      target: { value: 'vencida' },
    })
    expect(cartao(/Prazo perdido/)).toBeInTheDocument()
    expect(cartao(/Contrato fechado/)).toBeNull()
  })

  it('cada opção de status diz quantas metas tem — o resumo que os blocos davam', async () => {
    linhas.metas = [
      meta({ id: 'a1', user_id: 'ana', titulo: 'Vendas de novembro' }),
      meta({ id: 'a2', user_id: 'ana', titulo: 'Contrato fechado', status: 'cumprida' }),
      meta({ id: 'a3', user_id: 'ana', titulo: 'Outro contrato', status: 'cumprida' }),
    ]
    await abrirAbaMetas()
    const opcoes = within(screen.getByLabelText('Filtrar metas por status'))
      .getAllByRole('option')
      .map((o) => o.textContent)
    expect(opcoes).toEqual([
      'Todos os status',
      'Em andamento (1)',
      'Alcançadas (2)',
      'Atrasadas (0)',
      'Inconclusas (0)',
      'Não alcançadas (0)',
    ])
  })

  it('o seletor de mês oferece só os meses que têm meta', async () => {
    await abrirAbaMetas()
    const opcoes = within(screen.getByLabelText('Filtrar metas por mês'))
      .getAllByRole('option')
      .map((o) => o.textContent)
    expect(opcoes).toEqual(['Todos os meses', 'Dezembro de 2099', 'Novembro de 2099'])
  })
})
