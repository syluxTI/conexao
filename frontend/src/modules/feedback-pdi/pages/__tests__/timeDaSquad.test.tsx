import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

/**
 * O LÍDER ENCONTRA O TIME DA SQUAD NO PDI E NO FEEDBACK (0098).
 *
 * O time é o da Cultura organizacional: a squad que ele lidera. O novato
 * cadastrado sem gestor na ficha sumia do select — era a queixa. Aqui o banco
 * (`meu_time()`) diz quem é da squad; a tela soma isso ao gestor direto.
 */

const PERFIS = [
  { id: 'u-lider', nome: 'Marina Líder', setor: 'Comercial', papel: 'lider', gestor_id: null },
  { id: 'u-direto', nome: 'Carlos Direto', setor: 'Comercial', papel: 'colaborador', gestor_id: 'u-lider' },
  { id: 'u-novato', nome: 'Helena Novata', setor: 'Comercial', papel: 'colaborador', gestor_id: null },
  // Fora do time: nem gestor, nem squad. O RLS nem o entregaria; a tela também não o oferece.
  { id: 'u-outro', nome: 'Otávio Outro', setor: 'Financeiro', papel: 'colaborador', gestor_id: null },
]

function consulta(dados: unknown[] = []) {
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
    from: (tabela: string) => consulta(tabela === 'profiles' ? PERFIS : []),
    rpc: (nome: string) => consulta(nome === 'meu_time' ? [{ user_id: 'u-novato' }] : []),
  },
}))

vi.mock('../../../../shared/services/api', () => ({ apiFetch: vi.fn(() => Promise.resolve({})) }))

vi.mock('../../../auth/useAuth', () => ({
  useAuth: () => ({ role: 'lider', realRole: 'lider', session: { user: { id: 'u-lider' } } }),
}))

import FeedbackPdiPage from '../FeedbackPdiPage'

const ESPERA = { timeout: 5000 }

describe('o time da squad nos selects do líder', () => {
  it('no PDI, o novato da squad aparece junto com o liderado direto', async () => {
    render(<FeedbackPdiPage />)
    expect(await screen.findByRole('option', { name: 'Helena Novata · Comercial' }, ESPERA)).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Carlos Direto · Comercial' })).toBeInTheDocument()
    expect(screen.queryByRole('option', { name: 'Otávio Outro · Financeiro' })).toBeNull()
  })

  it('no Feedback, também', async () => {
    render(<FeedbackPdiPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Feedback' }))
    const opcoes = await screen.findAllByRole('option', { name: 'Helena Novata · Comercial' }, ESPERA)
    expect(opcoes.length).toBeGreaterThan(0)
    expect(screen.queryAllByRole('option', { name: 'Otávio Outro · Financeiro' })).toHaveLength(0)
  })
})
