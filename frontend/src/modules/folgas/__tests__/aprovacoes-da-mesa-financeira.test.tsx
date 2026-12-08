import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Ausencia, PerfilResumo } from '../lib'

/**
 * QUEM ALCANÇA A ABA "APROVAÇÕES", E O QUE ENCONTRA LÁ DENTRO.
 *
 * O C-Level e as duas funções do financeiro passaram a decidir ausência. São
 * três acessos que a base trata de formas DIFERENTES, e é essa diferença que
 * este arquivo existe para fixar:
 *
 *   C-Level    → PAPEL  `cfo`, e a visão da tela já é ele;
 *   CFO        → FUNÇÃO `aprovador_financeiro`;
 *   Financeiro → FUNÇÃO `financeiro`.
 *
 * As duas funções são a parte que quebra fácil: como Folgas tem `roles: ALL`, o
 * papel alcança o módulo primeiro e `resolverVisao` devolve SEMPRE o papel —
 * 'colaborador' — para elas. Uma tela que lesse a função em `role`, como a de
 * Destaques legitimamente faz, deixaria justamente o financeiro de fora. Os
 * testes de função abaixo entram com `role: 'colaborador'` de propósito.
 */

const { estado, apiFetch } = vi.hoisted(() => ({
  estado: {
    role: 'colaborador' as string,
    funcao: null as string | null,
    ausencias: [] as unknown[],
    perfis: [] as unknown[],
  },
  apiFetch: vi.fn(),
}))

/** Um builder por TABELA: a tela pede `ausencias` e `profiles` no mesmo await. */
function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    gte: () => passo,
    lte: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({
        data: tabela === 'ausencias' ? estado.ausencias : tabela === 'profiles' ? estado.perfis : [],
        error: null,
      }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (tabela: string) => consulta(tabela), rpc: () => consulta('rpc') },
}))
vi.mock('../../../shared/services/api', () => ({ apiFetch }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: estado.role,
    realRole: estado.role,
    funcao: estado.funcao,
    session: { user: { id: EU } },
  }),
}))

const { default: FolgasPage } = await import('../pages/FolgasPage')

const EU = 'u-eu'
const OUTRO = 'u-outro'
const GESTOR_DE_OUTRO = 'u-gestor'

function ausencia(over: Partial<Ausencia> = {}): Ausencia {
  return {
    id: 'a-1',
    user_id: OUTRO,
    tipo: 'folga',
    data_inicio: '2026-07-20',
    data_fim: '2026-07-20',
    periodo: 'dia_todo',
    dias: 1,
    motivo: 'consulta médica',
    status: 'pendente',
    decidido_por: null,
    justificativa: null,
    decidido_em: null,
    origem: 'colaborador',
    created_at: '2026-07-01T12:00:00.000Z',
    ...over,
  }
}

function perfil(id: string, papel: PerfilResumo['papel'], gestor: string | null): PerfilResumo {
  return { id, nome: `Nome de ${id}`, setor: 'Operações', papel, gestor_id: gestor }
}

/** Entra na tela com um acesso e um pedido de terceiro pendente na fila. */
async function abrir(acesso: { role: string; funcao?: string | null }) {
  estado.role = acesso.role
  estado.funcao = acesso.funcao ?? null
  render(<FolgasPage />)
  await screen.findByText('Solicitar ausência')
}

describe('a aba Aprovações · quem a enxerga', () => {
  beforeEach(() => {
    apiFetch.mockReset()
    apiFetch.mockImplementation((rota: string) =>
      Promise.resolve(
        rota.includes('/recessos') ? { recessos: [] } : { saldo: 0, usados: 0, total: 0 },
      ),
    )
    // O dono do pedido é colaborador COM gestor, e o gestor não sou eu: pela
    // regra antiga, só o gestor dele decidiria. É o caso que separa a mesa do
    // resto — com um órfão, o RH decidiria de qualquer jeito e o teste não
    // mediria nada.
    estado.ausencias = [ausencia()]
    estado.perfis = [
      perfil(EU, 'colaborador', null),
      perfil(OUTRO, 'colaborador', GESTOR_DE_OUTRO),
      perfil(GESTOR_DE_OUTRO, 'lider', null),
    ]
  })

  it('o colaborador sem função nenhuma não tem a aba', async () => {
    await abrir({ role: 'colaborador' })
    expect(screen.queryByRole('button', { name: 'Aprovações' })).toBeNull()
  })

  for (const acesso of [
    { nome: 'C-Level', role: 'cfo', funcao: null, cracha: 'Visão do C-Level' },
    { nome: 'CFO', role: 'colaborador', funcao: 'aprovador_financeiro', cracha: 'Visão do CFO' },
    {
      nome: 'financeiro',
      role: 'colaborador',
      funcao: 'financeiro',
      cracha: 'Visão do Financeiro',
    },
    // Estes dois já tinham a aba; o que mudou é o ALCANCE deles dentro dela —
    // o pedido do fixture é de quem tem OUTRO gestor, e antes nenhum dos dois
    // podia tocá-lo.
    { nome: 'líder', role: 'lider', funcao: null, cracha: 'Visão do líder' },
    { nome: 'RH', role: 'rh', funcao: null, cracha: 'Visão do RH' },
    /*
     * A VISÃO DA PRÓPRIA FUNÇÃO — o estado em que a tela caía em "Acesso
     * restrito".
     *
     * `role` é a FUNÇÃO, e não um papel: é o que `resolverVisao` devolve na
     * prévia do RH e num link `/folgas?acesso=financeiro`. Os casos acima, com
     * `role: 'colaborador'`, não alcançavam este caminho — a tela funcionava
     * para eles e mesmo assim o usuário batia na porta fechada.
     */
    {
      nome: 'financeiro sob a visão da função',
      role: 'financeiro',
      funcao: 'financeiro',
      cracha: 'Visão do Financeiro',
    },
    {
      nome: 'CFO sob a visão da função',
      role: 'aprovador_financeiro',
      funcao: 'aprovador_financeiro',
      cracha: 'Visão do CFO',
    },
  ]) {
    it(`o ${acesso.nome} tem a aba`, async () => {
      await abrir(acesso)
      expect(screen.getByRole('button', { name: 'Aprovações' })).toBeInTheDocument()
    })

    it(`o crachá do ${acesso.nome} diz o acesso dele`, async () => {
      await abrir(acesso)
      fireEvent.click(screen.getByRole('button', { name: 'Aprovações' }))
      expect(await screen.findByText(acesso.cracha)).toBeInTheDocument()
      if (acesso.role !== 'rh') expect(screen.queryByText('Visão do RH')).toBeNull()
    })

    it(`o ${acesso.nome} decide o pedido de quem tem outro gestor`, async () => {
      await abrir(acesso)
      fireEvent.click(screen.getByRole('button', { name: 'Aprovações' }))
      expect(await screen.findByRole('button', { name: 'Aprovar' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Recusar' })).toBeInTheDocument()
    })

    it(`o ${acesso.nome} não decide o PRÓPRIO pedido`, async () => {
      estado.ausencias = [ausencia({ user_id: EU })]
      await abrir(acesso)
      fireEvent.click(screen.getByRole('button', { name: 'Aprovações' }))
      // A fila só mostra pedido de terceiro; o meu nem entra nela.
      expect(
        await screen.findByText('Nenhuma solicitação de ausência pendente.'),
      ).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Aprovar' })).toBeNull()
    })
  }
})

describe('a aba Aprovações · a decisão chega ao backend', () => {
  beforeEach(() => {
    apiFetch.mockReset()
    apiFetch.mockImplementation((rota: string) =>
      Promise.resolve(
        rota.includes('/recessos') ? { recessos: [] } : { saldo: 0, usados: 0, total: 0 },
      ),
    )
    estado.ausencias = [ausencia()]
    estado.perfis = [
      perfil(EU, 'colaborador', null),
      perfil(OUTRO, 'colaborador', GESTOR_DE_OUTRO),
      perfil(GESTOR_DE_OUTRO, 'lider', null),
    ]
  })

  it('o financeiro aprovando chama a rota do pedido — quem autoriza é o backend', async () => {
    await abrir({ role: 'colaborador', funcao: 'financeiro' })
    fireEvent.click(screen.getByRole('button', { name: 'Aprovações' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Aprovar' }))
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith('/api/folgas/a-1/aprovar', { method: 'POST' }),
    )
  })
})
