import type { NextFunction, Request, Response } from 'express'
import type { AuthUser } from '../../types'
import { PeopleError, relatorioPeople } from './people.service'

/** Controller do módulo People Analytics: traduz HTTP ⇄ domínio. */

/** req.user garantido pelo requireAuth — helper para o TypeScript. */
function usuario(req: Request): AuthUser {
  return req.user as AuthUser
}

function tratar(res: Response, next: NextFunction, err: unknown): void {
  if (err instanceof PeopleError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

/**
 * GET /api/people/relatorio?mes=AAAA-MM (RH, C-Level) — modelo agregado do
 * relatório. Sem `mes`, o mês corrente.
 */
export async function getRelatorio(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const modelo = await relatorioPeople(usuario(req), req.query.mes)
    res.status(200).json({ modelo })
  } catch (err) {
    tratar(res, next, err)
  }
}
