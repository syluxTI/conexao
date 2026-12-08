import type { NextFunction, Request, Response } from 'express'
import { MuralError, fotoDoMural } from './mural.service'

/** Controller do módulo Mural: traduz HTTP ⇄ domínio. */

/** Param :id da rota (o Express tipa como string | string[]). */
function idParam(req: Request): string {
  const { id } = req.params
  return Array.isArray(id) ? id[0] : id
}

function tratar(res: Response, next: NextFunction, err: unknown): void {
  if (err instanceof MuralError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

/** GET /api/mural/:id/foto — signed URL da foto de quem está no mural do mês. */
export async function getFotoDoMural(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.status(200).json(await fotoDoMural(idParam(req)))
  } catch (err) {
    tratar(res, next, err)
  }
}
