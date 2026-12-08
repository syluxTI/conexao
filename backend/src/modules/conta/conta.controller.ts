import type { NextFunction, Request, Response } from 'express'
import type { AuthUser } from '../../types'
import {
  ContaError,
  definirPrimeiraSenha,
  minhaFotoUrl,
  trocarMinhaFoto,
  trocarSenha,
} from './conta.service'

/**
 * Controller do módulo Conta: traduz HTTP ⇄ domínio.
 * Toda ação aqui é sobre o PRÓPRIO usuário — o id sai de `req.user`.
 */

/** req.user garantido pelo requireAuth — helper para o TypeScript. */
function usuario(req: Request): AuthUser {
  return req.user as AuthUser
}

function tratar(res: Response, next: NextFunction, err: unknown): void {
  if (err instanceof ContaError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

/** POST /api/conta/senha — troca a senha do próprio usuário (exige a atual). */
export async function postSenha(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const eu = usuario(req)
    await trocarSenha(eu.id, eu.email, req.body ?? {})
    res.status(200).json({ ok: true })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/conta/primeira-senha — cria a senha definitiva no primeiro acesso. */
export async function postPrimeiraSenha(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await definirPrimeiraSenha(usuario(req).id, req.body ?? {})
    res.status(200).json({ ok: true })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/conta/foto — URL assinada da própria foto (`url: null` se não há). */
export async function getFoto(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(200).json(await minhaFotoUrl(usuario(req).id))
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/conta/foto (multipart, campo `foto`) — troca a própria foto. */
export async function postFoto(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    // `req.file` é o multer; o id vem do token, nunca do corpo.
    res.status(200).json(await trocarMinhaFoto(usuario(req).id, req.file as never))
  } catch (err) {
    tratar(res, next, err)
  }
}
