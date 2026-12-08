import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

/**
 * "MEUS ADIANTAMENTOS" NÃO APARECE PARA O RH (25/10/2026).
 *
 * A aba Adiantamento tem três blocos empilhados: pedir, acompanhar os próprios
 * pedidos e — para quem decide — a fila de todo mundo. Para o RH o bloco do
 * meio é ruído: ele abre esta tela para despachar a fila, e a lista dos pedidos
 * dele ficava entre o formulário e a fila, empurrando o trabalho de verdade
 * para baixo da dobra.
 *
 * O BLOCO DE PEDIR CONTINUA. É de propósito, e a diferença entre os dois é o
 * ponto: o RH também é colaborador e pode pedir adiantamento como qualquer
 * outro — o que ele não precisa é da SEGUNDA lista, já que os pedidos dele
 * aparecem na fila que ele mesmo despacha, logo abaixo.
 *
 * ⚠️ Esconder é de TELA, e não de dado: a rota e a RLS continuam entregando os
 *    adiantamentos dele como antes. Quem some é o bloco.
 */

const { visao, apiFetch } = vi.hoisted(() => ({
  visao: { atual: 'rh' as string },
  apiFetch: vi.fn(),
}))

const PERFIS = [{ id: 'ueu', nome: 'Rita Alves', setor: 'Pessoas' }]

/** Um adiantamento de quem está logado — o bloco teria o que mostrar. */
const MEUS = [
  {
    id: 'a1',
    user_id: 'ueu',
    valor: 1500,
    salario_base: 15000,
    percentual: 10,
    motivo: 'saude',
    justificativa: null,
    recebimento_desejado: '2026-11-04',
    status: 'solicitado',
    data_pagamento: null,
    competencia_desconto: null,
    justificativa_rh: null,
    decidido_por: null,
    created_at: '2026-10-20T12:00:00Z',
  },
]

function consulta(alvo: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) => {
      const data =
        alvo === 'profiles' || alvo === 'prestadores_do_financeiro'
          ? PERFIS
          : alvo === 'adiantamentos' || alvo === 'adiantamentos_da_gestao'
            ? MEUS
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
    session: { user: { id: 'ueu' } },
  }),
}))

const { default: FinanceiroPage } = await import('../pages/FinanceiroPage')

/** A aba Adiantamento é a que abre por padrão. */
async function abrirAdiantamento() {
  render(<FinanceiroPage />)
  await screen.findByRole('heading', { name: 'Solicitar adiantamento' })
}

beforeEach(() => {
  apiFetch.mockReset()
})

describe('o bloco "Meus adiantamentos" e o RH', () => {
  it('não aparece para o RH', async () => {
    visao.atual = 'rh'
    await abrirAdiantamento()
    expect(screen.queryByRole('heading', { name: 'Meus adiantamentos' })).toBeNull()
  })

  it('mas o RH continua podendo PEDIR — é o outro bloco, e ele fica', async () => {
    visao.atual = 'rh'
    await abrirAdiantamento()
    expect(screen.getByRole('heading', { name: 'Solicitar adiantamento' })).toBeInTheDocument()
  })

  it('e o RH continua vendo a fila que ele despacha', async () => {
    visao.atual = 'rh'
    await abrirAdiantamento()
    expect(screen.getByRole('heading', { name: 'Solicitações' })).toBeInTheDocument()
  })

  it('aparece para o colaborador, que não tem outra lista', async () => {
    visao.atual = 'colaborador'
    await abrirAdiantamento()
    expect(screen.getByRole('heading', { name: 'Meus adiantamentos' })).toBeInTheDocument()
  })

  it('aparece para o CFO, que decide a fila mas não é do RH', async () => {
    // O recorte é do PAPEL `rh`, e não de "quem decide": o CFO e o Financeiro
    // despacham a fila e seguem com o bloco deles.
    visao.atual = 'cfo'
    await abrirAdiantamento()
    expect(screen.getByRole('heading', { name: 'Meus adiantamentos' })).toBeInTheDocument()
  })
})
