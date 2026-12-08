import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

/**
 * ENCERRAR UM FORMULÁRIO NÃO APAGA AS MENSAGENS DELE.
 *
 * "Encerrar"/"Reabrir" é um PUT de cabeçalho, e o PUT SUBSTITUI o cabeçalho
 * inteiro: campo que não vai no corpo volta NULL do banco. É a mesma armadilha
 * que já cercava alvo, setor e prazo (ver `cabecalhoPreservado`, no editor) —
 * as duas mensagens entram na mesma lista por serem campos do cabeçalho que
 * ESTE botão não edita.
 *
 * Sem este teste, encerrar e reabrir uma pesquisa em dezembro apagaria, sem
 * aviso e sem log, o texto de abertura que o RH escreveu em março.
 */

const { dados, apiFetch } = vi.hoisted(() => ({
  apiFetch: vi.fn(() => Promise.resolve({})),
  dados: {
    pesquisas: [
      {
        id: 'p1',
        nome: 'Pesquisa de Desligamento',
        descricao: 'Aplicada quando um colaborador é desligado.',
        alvo: 'empresa',
        setor: null,
        data_expiracao: null,
        status: 'ativa',
        mensagem_inicial: 'Leia com calma antes de começar.',
        mensagem_final: 'Obrigado pela franqueza.',
        criado_por: null,
        created_at: '2026-01-01T00:00:00Z',
      },
    ],
  },
}))

function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({
        data: tabela === 'pesquisas' ? dados.pesquisas : [],
        error: null,
      }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (t: string) => consulta(t) },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({ role: 'rh', realRole: 'rh', funcao: null, session: { user: { id: 'u1' } } }),
}))

const { default: PesquisasPage } = await import('../pages/PesquisasPage')

beforeEach(() => {
  apiFetch.mockClear()
})

describe('encerrar e reabrir', () => {
  it('leva as duas mensagens no corpo, em vez de deixá-las voltar null', async () => {
    render(<PesquisasPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Encerrar' }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const [rota, init] = apiFetch.mock.calls[0] as unknown as [string, { body: string }]
    expect(rota).toBe('/api/pesquisas/p1')
    expect(JSON.parse(init.body)).toMatchObject({
      status: 'encerrada',
      mensagem_inicial: 'Leia com calma antes de começar.',
      mensagem_final: 'Obrigado pela franqueza.',
    })
  })
})
