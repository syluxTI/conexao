import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

/**
 * QUEM SAIU NÃO OCUPA DIA NO CALENDÁRIO DO TIME.
 *
 * A RLS de `ausencias` não esconde a ausência de um desligado — e nem deveria:
 * o RH precisa dela no histórico, para conferir o que concedeu antes da saída.
 * O que não faz sentido é o recesso de uma ex-colaboradora seguir pintado no
 * mapa que a empresa inteira abre para saber quem está fora nesta semana.
 *
 * O mesmo já valia para os aniversários, e lá a exclusão é do banco
 * (`aniversarios_visiveis`, 0034). Aqui a lista vem de `desligados_ids()`
 * (0049), que entrega só os ids — sem motivo, data ou observação da saída.
 */

const LUIZA = 'u-luiza'
const ANA = 'u-ana'

const hoje = new Date()
const ano = hoje.getFullYear()
const mes = hoje.getMonth()
const mm = String(mes + 1).padStart(2, '0')
const primeiroDia = `${ano}-${mm}-01`
const ultimoDia = `${ano}-${mm}-${String(new Date(ano, mes + 1, 0).getDate()).padStart(2, '0')}`

/** Recesso que cobre o mês inteiro: cai em qualquer dia que o mapa abrir. */
function recesso(id: string, userId: string) {
  return {
    id,
    user_id: userId,
    tipo: 'recesso',
    status: 'aprovada',
    data_inicio: primeiroDia,
    data_fim: ultimoDia,
    periodo: 'integral',
    created_at: `${primeiroDia}T12:00:00Z`,
  }
}

const { visao, apiFetch, dados } = vi.hoisted(() => ({
  visao: { atual: 'rh' as string },
  apiFetch: vi.fn(),
  dados: {
    ausencias: [] as unknown[],
    profiles: [] as unknown[],
    desligados: [] as unknown[],
  },
}))

/** Builder encadeável do supabase-js, resolvendo com o que o teste plantou. */
function consulta(linhas: () => unknown[]) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    gte: () => passo,
    lte: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: linhas(), error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: {
    from: (tabela: string) =>
      consulta(() =>
        tabela === 'ausencias'
          ? dados.ausencias
          : tabela === 'profiles'
            ? dados.profiles
            : [],
      ),
    rpc: (nome: string) => consulta(() => (nome === 'desligados_ids' ? dados.desligados : [])),
  },
}))
vi.mock('../../../shared/services/api', () => ({ apiFetch }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: visao.atual,
    funcao: null,
    session: { user: { id: 'u-rh' } },
  }),
}))

const { default: FolgasPage } = await import('../pages/FolgasPage')

async function abrirMapa() {
  render(<FolgasPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Mapa do time' }))
  await screen.findByText('Mapa de ausências do time')
}

describe('o desligado no mapa do time', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    dados.ausencias = [recesso('a-luiza', LUIZA), recesso('a-ana', ANA)]
    dados.profiles = [
      { id: LUIZA, nome: 'Luiza Prado', setor: 'Comercial', papel: 'colaborador', gestor_id: null },
      { id: ANA, nome: 'Ana Souza', setor: 'Comercial', papel: 'colaborador', gestor_id: null },
    ]
    dados.desligados = [{ user_id: LUIZA }]
    apiFetch.mockReset()
    apiFetch.mockImplementation((rota: string) =>
      Promise.resolve(
        rota.includes('/recessos') ? { recessos: [] } : { saldo: 0, usados: 0, total: 0 },
      ),
    )
  })

  it('não pinta o recesso de quem foi desligado', async () => {
    await abrirMapa()
    await screen.findAllByText('Ana')
    expect(screen.queryAllByText('Luiza')).toHaveLength(0)
  })

  it('mantém no calendário o recesso de quem continua na empresa', async () => {
    await abrirMapa()
    // Um chip por dia do mês, porque o recesso plantado cobre o mês inteiro.
    expect((await screen.findAllByText('Ana')).length).toBeGreaterThan(0)
  })

  /**
   * A lista de desligados chegando vazia — por falha da RPC ou por não haver
   * ninguém desligado — não pode esvaziar o calendário. O filtro só existe
   * para tirar quem saiu, não para segurar o mapa até ter certeza.
   */
  it('sem ninguém desligado, o calendário segue com todo mundo', async () => {
    dados.desligados = []
    await abrirMapa()
    expect((await screen.findAllByText('Luiza')).length).toBeGreaterThan(0)
    expect((await screen.findAllByText('Ana')).length).toBeGreaterThan(0)
  })
})
