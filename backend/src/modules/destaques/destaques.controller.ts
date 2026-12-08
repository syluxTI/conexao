import type { NextFunction, Request, Response } from 'express'
import type { AuthUser } from '../../types'
import {
  DestaquesError,
  fotoDoDestaque,
  indicarDestaque,
  publicarDestaques,
  removerDestaque,
} from './destaques.service'

/**
 * Controller do módulo Destaques do mês: traduz HTTP ⇄ domínio.
 * Valida a FORMA do input; a regra de negócio e a autorização ficam no service.
 */

/** req.user garantido pelo requireAuth — helper para o TypeScript. */
function usuario(req: Request): AuthUser {
  return req.user as AuthUser
}

/** Param :id da rota (o Express tipa como string | string[]). */
function idParam(req: Request): string {
  const { id } = req.params
  return Array.isArray(id) ? id[0] : id
}

/** Erros de domínio viram `{ error }` com o status certo; o resto vai ao errorHandler. */
function tratar(res: Response, next: NextFunction, err: unknown): void {
  if (err instanceof DestaquesError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

/** POST /api/destaques (líder/RH/C-Level) — cria ou substitui a indicação do mês. */
export async function postDestaque(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const destaque = await indicarDestaque(usuario(req), req.body ?? {})
    res.status(201).json({ destaque })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/destaques/:id (autor da indicação ou RH/C-Level) */
export async function deleteDestaque(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    await removerDestaque(usuario(req), idParam(req))
    res.status(200).json({ ok: true })
  } catch (err) {
    tratar(res, next, err)
  }
}

export async function postPublicarDestaques(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.status(200).json(await publicarDestaques(usuario(req), req.body ?? {}))
  } catch (err) {
    tratar(res, next, err)
  }
}

export async function getFotoDoDestaque(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.status(200).json(await fotoDoDestaque(idParam(req)))
  } catch (err) {
    tratar(res, next, err)
  }
}
