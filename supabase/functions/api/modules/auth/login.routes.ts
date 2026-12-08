import { Hono } from 'hono'
import type { AppEnv } from '../../_shared/types.ts'
import { respostaErro } from '../../_shared/errors.ts'
import { lerJson } from '../../_shared/multipart.ts'
import { LoginError, loginPorDocumento } from './login.service.ts'

/**
 * Rota PÚBLICA de login por documento (montada em /api/public, SEM requireAuth
 * — quem tenta entrar ainda não tem sessão).
 */
export const loginPublicRoutes = new Hono<AppEnv>()

loginPublicRoutes.post('/login', async (c) => {
  try {
    const corpo = await lerJson(c)
    const sessao = await loginPorDocumento(corpo.documento, corpo.senha)
    return c.json(sessao, 200)
  } catch (err) {
    if (err instanceof LoginError) return respostaErro(c, err)
    throw err
  }
})
