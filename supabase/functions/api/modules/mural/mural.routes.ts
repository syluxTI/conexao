import { Hono } from 'hono'
import { requireAuth } from '../../_shared/auth.ts'
import type { AppEnv } from '../../_shared/types.ts'
import { getFotoDoMural } from './mural.controller.ts'

/**
 * Rotas do módulo Mural (montado em /api/mural).
 *
 * `requireAuth` SEM `requireRole`, de propósito: o mural do Início é de toda a
 * empresa. Quem limita não é o papel de quem pede — é o ALVO, conferido no
 * service: só sai a foto de quem está no mural deste mês. Ver o comentário de
 * `estaNoMural`, que é onde a autorização de verdade mora.
 */
export const muralRoutes = new Hono<AppEnv>()

muralRoutes.get('/:id/foto', requireAuth, getFotoDoMural)
