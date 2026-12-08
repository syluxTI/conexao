import { respostaErro } from '../../_shared/errors.ts'
import { lerJson } from '../../_shared/multipart.ts'
import type { AppContext, AuthUser } from '../../_shared/types.ts'
import {
  DestaquesError,
  fotoDoDestaque,
  indicarDestaque,
  publicarDestaques,
  removerDestaque,
} from './destaques.service.ts'

/**
 * Controller do módulo Destaques do mês: traduz HTTP ⇄ domínio.
 * Valida a FORMA do input; a regra de negócio e a autorização ficam no service.
 */

/** c.get('user') garantido pelo requireAuth — helper para simetria com o Express. */
function usuario(c: AppContext): AuthUser {
  return c.get('user')
}

/** Param :id da rota. */
function idParam(c: AppContext): string {
  return c.req.param('id') ?? ''
}

/** Erros de domínio viram `{ error }` com o status certo; o resto vai ao app.onError. */
function tratar(c: AppContext, err: unknown): Response {
  if (err instanceof DestaquesError) return respostaErro(c, err)
  throw err
}

/** POST /api/destaques (líder/RH/C-Level) — cria ou substitui a indicação do mês. */
export async function postDestaque(c: AppContext): Promise<Response> {
  try {
    const destaque = await indicarDestaque(usuario(c), await lerJson(c))
    return c.json({ destaque }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/destaques/:id (autor da indicação ou RH/C-Level) */
export async function deleteDestaque(c: AppContext): Promise<Response> {
  try {
    await removerDestaque(usuario(c), idParam(c))
    return c.json({ ok: true }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

export async function postPublicarDestaques(c: AppContext): Promise<Response> {
  try {
    return c.json(await publicarDestaques(usuario(c), await lerJson(c)), 200)
  } catch (err) {
    return tratar(c, err)
  }
}

export async function getFotoDoDestaque(c: AppContext): Promise<Response> {
  try {
    return c.json(await fotoDoDestaque(idParam(c)), 200)
  } catch (err) {
    return tratar(c, err)
  }
}
