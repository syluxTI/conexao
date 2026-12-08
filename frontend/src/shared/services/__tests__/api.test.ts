import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/*
 * `apiFetch` LÊ `VITE_API_URL` E `VITE_SUPABASE_ANON_KEY` NO TOPO DO MÓDULO, e
 * é por isso que o stub vem antes do import dinâmico: importado primeiro, o
 * módulo congelaria `baseUrl` como undefined e toda chamada morreria na guarda
 * da variável ausente em vez de exercer o que se quer medir.
 */
vi.stubEnv('VITE_API_URL', 'http://api.teste')
vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-de-teste')

/*
 * O client Supabase de verdade estouraria no import (ele exige as duas
 * variáveis e cria uma conexão). Aqui só interessa que `apiFetch` consiga um
 * access token para o header.
 */
vi.mock('../supabaseClient', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: { access_token: 'token-de-teste' } } }),
    },
  },
}))

const { apiFetch } = await import('../api')

let fetchMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

/**
 * O 204 É O CASO QUE FALTAVA, e ele produzia um bug de dois sintomas.
 *
 * `DELETE /api/solicitacoes/:id` responde 204 sem corpo DE PROPÓSITO — devolver
 * a linha com `excluida_em` preenchido convidaria a tela a desenhar o que
 * acabou de sumir. O `res.json()` incondicional transformava isso em
 * "Failed to execute 'json' on 'Response': Unexpected end of JSON input",
 * lançado DEPOIS de o servidor já ter excluído: a tela mostrava erro sobre uma
 * exclusão que funcionou, e o `await recarregar()` da linha seguinte nunca
 * rodava — a nota só sumia se a pessoa recarregasse a página.
 *
 * Quatro módulos respondem 204 (`solicitacoes`, `saida`, `pesquisas/saida` e
 * `testes/solides`), então o conserto é aqui e não no botão de excluir.
 */
describe('resposta sem corpo', () => {
  it('o 204 resolve em vez de estourar no parse do JSON', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }))
    await expect(apiFetch('/api/solicitacoes/s1', { method: 'DELETE' })).resolves.toBeUndefined()
  })

  it('o 205 também — é o outro status que a norma define sem corpo', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 205 }))
    await expect(apiFetch('/api/qualquer')).resolves.toBeUndefined()
  })
})

describe('resposta com corpo', () => {
  it('devolve o JSON tipado', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ id: 's1', valor: 300 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    await expect(apiFetch('/api/solicitacoes/s1')).resolves.toEqual({ id: 's1', valor: 300 })
  })

  it('corpo quebrado num 200 continua estourando — o 204 não virou vista grossa', async () => {
    fetchMock.mockResolvedValue(
      new Response('{isto não é json', {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    await expect(apiFetch('/api/solicitacoes/s1')).rejects.toThrow()
  })
})

describe('erro HTTP', () => {
  it('lança com a frase que o backend mandou em `error`', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ error: 'Excluir é do RH, do Financeiro, do CFO, do C-Level ou do CRO.' }), {
        status: 403,
        headers: { 'Content-Type': 'application/json' },
      }),
    )
    await expect(apiFetch('/api/solicitacoes/s1', { method: 'DELETE' })).rejects.toThrow(
      /Excluir é do RH/,
    )
  })

  it('erro sem corpo JSON cai na mensagem genérica com o status', async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 500 }))
    await expect(apiFetch('/api/solicitacoes/s1')).rejects.toThrow(/Erro 500/)
  })
})
