import type { NextFunction, Request, Response } from 'express'
import type { AuthUser } from '../../types'
import {
  TreinamentosError,
  criarTreinamento,
  editarTreinamento,
  removerTreinamento,
} from './treinamentos.service'

/**
 * Controller do módulo Treinamentos: traduz HTTP ⇄ domínio.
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
  if (err instanceof TreinamentosError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

/** POST /api/treinamentos (líder/RH/C-Level) — cria um treinamento no catálogo. */
export async function postTreinamento(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const treinamento = await criarTreinamento(usuario(req), req.body ?? {})
    res.status(201).json({ treinamento })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PUT /api/treinamentos/:id (líder/RH/C-Level) — edita os campos presentes. */
export async function putTreinamento(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const treinamento = await editarTreinamento(idParam(req), req.body ?? {})
    res.status(200).json({ treinamento })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/treinamentos/:id (líder/RH/C-Level) — remove do catálogo. */
export async function deleteTreinamento(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    await removerTreinamento(idParam(req))
    res.status(200).json({ ok: true })
  } catch (err) {
    tratar(res, next, err)
  }
}
