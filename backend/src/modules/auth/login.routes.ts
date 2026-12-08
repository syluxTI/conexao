import { Router } from 'express'
import type { NextFunction, Request, Response } from 'express'
import { LoginError, loginPorDocumento } from './login.service'

/**
 * Rota PÚBLICA de login por documento (montada em /api/public, SEM requireAuth
 * — quem tenta entrar ainda não tem sessão).
 */
export const loginPublicRoutes = Router()

loginPublicRoutes.post('/login', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const corpo = (req.body ?? {}) as Record<string, unknown>
    const sessao = await loginPorDocumento(corpo.documento, corpo.senha)
    res.status(200).json(sessao)
  } catch (err) {
    if (err instanceof LoginError) {
      res.status(err.status).json({ error: err.message })
      return
    }
    next(err)
  }
})
