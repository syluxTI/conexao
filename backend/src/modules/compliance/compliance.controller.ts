import type { NextFunction, Request, Response } from 'express'
import type { AuthUser } from '../../types'
import {
  ComplianceError,
  aceitarPolitica,
  criarPolitica,
  editarPolitica,
  publicarVersao,
} from './compliance.service'

/**
 * Controller do módulo Compliance: traduz HTTP ⇄ domínio.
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
  if (err instanceof ComplianceError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

/** POST /api/compliance/aceitar (qualquer autenticado, aceita para SI) */
export async function postAceitar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const resultado = await aceitarPolitica(usuario(req), req.body ?? {})
    res.status(resultado.ja_aceito ? 200 : 201).json(resultado)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/compliance/politicas (RH) */
export async function postPolitica(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const resultado = await criarPolitica(usuario(req), req.body ?? {})
    res.status(201).json(resultado)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/compliance/politicas/:id/versao (RH) */
export async function postVersao(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const resultado = await publicarVersao(usuario(req), idParam(req), req.body ?? {})
    res.status(201).json(resultado)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PUT /api/compliance/politicas/:id (RH) */
export async function putPolitica(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const politica = await editarPolitica(usuario(req), idParam(req), req.body ?? {})
    res.status(200).json({ politica })
  } catch (err) {
    tratar(res, next, err)
  }
}
