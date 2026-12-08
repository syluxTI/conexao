import type { NextFunction, Request, Response } from 'express'
import type { AuthUser } from '../../types'
import {
  PontoError,
  baterPonto,
  cancelarAjuste,
  decidirAjuste,
  definirTipoContrato,
  espelho,
  listarAjustes,
  listarClts,
  meuPonto,
  solicitarAjuste,
  salvarConfig,
  salvarRegistro,
} from './ponto.service'

/**
 * Controller do módulo Ponto eletrônico: traduz HTTP ⇄ domínio.
 * Valida a FORMA do input; a regra de negócio fica no service.
 */

/** req.user garantido pelo requireAuth — helper para o TypeScript. */
function usuario(req: Request): AuthUser {
  return req.user as AuthUser
}

/** O `:id` da rota (o Express 5 tipa params como string | string[]). */
function idParam(req: Request): string {
  const { id } = req.params
  return Array.isArray(id) ? id[0] : id
}

/** Erros de domínio viram `{ error }` com o status certo; o resto vai ao errorHandler. */
function tratar(res: Response, next: NextFunction, err: unknown): void {
  if (err instanceof PontoError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

/** GET /api/ponto/clts (RH/C-Level) */
export async function getClts(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const clts = await listarClts()
    res.status(200).json(clts)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PUT /api/ponto/tipo-contrato (RH) */
export async function putTipoContrato(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const ficha = await definirTipoContrato(req.body ?? {})
    res.status(200).json({ ficha })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PUT /api/ponto/config (RH) */
export async function putConfig(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const config = await salvarConfig(req.body ?? {})
    res.status(200).json({ config })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PUT /api/ponto/registros (RH) */
export async function putRegistro(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const registro = await salvarRegistro(usuario(req), req.body ?? {})
    res.status(200).json({ registro })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/ponto/meu (qualquer autenticado) — o ponto de quem está logado. */
export async function getMeuPonto(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(200).json(await meuPonto(usuario(req)))
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/ponto/bater (o próprio CLT) — registra uma marcação, com a hora do servidor. */
export async function postBater(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(201).json(await baterPonto(usuario(req)))
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/ponto/espelho?mes=AAAA-MM[&user_id=] — o próprio; o de outra pessoa, RH/C-Level. */
export async function getEspelho(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(200).json(await espelho(usuario(req), req.query as Record<string, unknown>))
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/ponto/ajustes[?status=&user_id=] — os seus; RH/C-Level veem os de todos. */
export async function getAjustes(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(200).json(await listarAjustes(usuario(req), req.query as Record<string, unknown>))
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/ponto/ajustes — o CLT pede; o RH, com o user_id de outra pessoa, lança aprovado. */
export async function postAjuste(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(201).json({ ajuste: await solicitarAjuste(usuario(req), req.body ?? {}) })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/ponto/ajustes/:id/decidir (RH) */
export async function postDecidirAjuste(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(200).json({ ajuste: await decidirAjuste(usuario(req), idParam(req), req.body ?? {}) })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/ponto/ajustes/:id/cancelar — quem pediu desiste do pedido pendente. */
export async function postCancelarAjuste(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(200).json({ ajuste: await cancelarAjuste(usuario(req), idParam(req)) })
  } catch (err) {
    tratar(res, next, err)
  }
}
