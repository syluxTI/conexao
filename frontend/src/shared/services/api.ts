import { supabase } from './supabaseClient'

/**
 * Helper de chamada ao BACKEND (Express) do portal.
 *
 * Injeta o access token da sessão Supabase atual em `Authorization: Bearer`,
 * usa a base URL de VITE_API_URL e devolve o JSON tipado — ou `undefined`
 * quando a resposta não tem corpo (204/205), o caso das rotas de exclusão. Em
 * erro HTTP, lança um Error com a mensagem `{ error }` retornada pelo backend.
 */
const baseUrl = import.meta.env.VITE_API_URL as string | undefined

/**
 * O gateway das Edge Functions do Supabase exige o header `apikey` em TODA
 * requisição (mesmo com verify_jwt = false) — sem ele responde 401 antes de
 * chegar na nossa API. A anon key é pública por definição (a mesma usada pelo
 * supabaseClient); a autenticação real continua no Authorization Bearer.
 */
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export async function apiFetch<T = unknown>(path: string, options: RequestInit = {}): Promise<T> {
  if (!baseUrl) {
    throw new Error(
      '[Conexão RH] VITE_API_URL ausente. Adicione VITE_API_URL=http://localhost:3001 ' +
        'ao frontend/.env.local e reinicie o servidor de desenvolvimento (npm run dev).',
    )
  }

  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token

  // FormData (upload multipart): NÃO force Content-Type — o browser define o
  // boundary do multipart sozinho.
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(anonKey ? { apikey: anonKey } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers ?? {}),
    },
  })

  if (!res.ok) {
    let message = `Erro ${res.status} ao falar com o servidor.`
    let detalhe: Record<string, unknown> = {}
    try {
      const body = (await res.json()) as { error?: string }
      if (body?.error) message = body.error
      detalhe = body as Record<string, unknown>
    } catch {
      /* corpo não-JSON — mantém a mensagem genérica */
    }
    /**
     * O contrato continua sendo "erro é uma frase": `err.message` é o que toda
     * tela usa, e nada muda para elas. O que se acrescenta é o RESTO do corpo,
     * pendurado no erro, para o caso em que o backend tem mais a dizer do que
     * cabe numa frase — a importação de comissão devolve `linhas`, com o
     * problema de cada linha da planilha, e mostrar só a primeira faria o
     * Financeiro subir o arquivo uma vez por erro.
     *
     * `error` sai do que se anexa: ele já é o `message`, e duplicá-lo
     * convidaria as telas a lerem o campo errado.
     */
    const { error: _, ...extra } = detalhe
    throw Object.assign(new Error(message), extra)
  }

  /*
   * RESPOSTA SEM CORPO — 204 e 205, os dois status que a norma define assim.
   *
   * `res.json()` num corpo vazio lança
   * "Failed to execute 'json' on 'Response': Unexpected end of JSON input", e o
   * estrago não era a mensagem: o erro nascia DEPOIS de a escrita ter sido
   * feita. O `DELETE /api/solicitacoes/:id` responde 204 de propósito (devolver
   * a linha com `excluida_em` preenchido convidaria a tela a desenhar o que
   * acabou de sumir), então excluir uma nota fiscal funcionava no servidor e
   * mostrava erro na tela — e o `await recarregar()` da linha seguinte ao
   * `apiFetch` nunca rodava, deixando a nota na tabela até alguém recarregar a
   * página.
   *
   * AQUI, E NÃO NO BOTÃO: são quatro módulos que respondem 204 (`solicitacoes`,
   * `saida`, `pesquisas/saida` e `testes/solides`), e todo chamador deles tinha
   * o mesmo defeito à espera.
   *
   * `undefined as T` é honesto: não há corpo para tipar. Quem chama um 204 já
   * ignora o retorno — o contrato dessas rotas é o próprio status.
   *
   * O PARSE SEGUE ESTRITO no resto: corpo quebrado num 200 continua estourando,
   * porque ali o corpo era esperado e a falha é real. Um `try/catch` em volta de
   * tudo calaria isso.
   */
  if (res.status === 204 || res.status === 205) return undefined as T

  return (await res.json()) as T
}
