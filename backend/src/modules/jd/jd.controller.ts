import type { NextFunction, Request, Response } from 'express'
import type { AuthUser } from '../../types'
import { JdError, criarJd, editarJd, removerJd } from './jd.service'

/**
 * Controller do módulo Job Description: traduz HTTP ⇄ domínio.
 * Valida a FORMA do input; a regra de negócio fica no service.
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
  if (err instanceof JdError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

/** POST /api/jd (RH) — cria uma descrição de cargo no catálogo. */
export async function postJd(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const jd = await criarJd(usuario(req), req.body ?? {})
    res.status(201).json({ jd })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PUT /api/jd/:id (RH) — edita os campos presentes. */
export async function putJd(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const jd = await editarJd(idParam(req), req.body ?? {})
    res.status(200).json({ jd })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/jd/:id (RH) — remove do catálogo. */
export async function deleteJd(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await removerJd(idParam(req))
    res.status(200).json({ ok: true })
  } catch (err) {
    tratar(res, next, err)
  }
}
