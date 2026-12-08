import { Router } from 'express'
import { requireAuth } from '../../middlewares/auth'
import { getFotoDoMural } from './mural.controller'

/**
 * Rotas do módulo Mural (montado em /api/mural).
 *
 * `requireAuth` SEM `requireRole`, de propósito: o mural do Início é de toda a
 * empresa. Quem limita não é o papel de quem pede — é o ALVO, conferido no
 * service: só sai a foto de quem está no mural deste mês. Ver o comentário de
 * `estaNoMural`, que é onde a autorização de verdade mora.
 */
export const muralRoutes = Router()

muralRoutes.get('/:id/foto', requireAuth, getFotoDoMural)
