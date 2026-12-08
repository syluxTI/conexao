import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { AppContext } from './types.ts'

/**
 * Erro de domínio com status HTTP. As classes de erro de cada módulo
 * (JdError, FolgasError, ...) DEVEM estender AppError — é o que o
 * `tratar` dos controllers e o `app.onError` reconhecem para devolver
 * `{ error }` em pt-BR com o status certo.
 */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message)
    this.name = 'AppError'
  }
}

/**
 * O erro é um erro HTTP de domínio? Exigimos `instanceof AppError` (e não só
 * um `.status` numérico) DE PROPÓSITO: erros do supabase-js (ex.: StorageApiError)
 * também têm `.status` numérico, e no Express eles sempre viravam 500 genérico —
 * duck-typing aqui vazaria mensagens internas em inglês com status arbitrário.
 */
export function isHttpError(e: unknown): e is AppError {
  return e instanceof AppError && typeof e.status === 'number'
}

/** Resposta padrão de erro de domínio: `{ error }` pt-BR com o status do erro. */
export function respostaErro(c: AppContext, err: AppError): Response {
  return c.json({ error: err.message }, err.status as ContentfulStatusCode)
}
