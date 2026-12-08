import { Router } from 'express'
import { requireAuth } from '../../middlewares/auth'
import { requireRole } from '../../middlewares/requireRole'
import { deleteAdesao, postAdesao, putStatus } from './planoSaude.controller'

/**
 * Rotas do módulo Plano de saúde (montado em /api/plano-saude).
 * Todas exigem autenticação. Qualquer autenticado envia/atualiza a PRÓPRIA
 * adesão e pode cancelá-la; a mudança de status é do RH/C-Level. As leituras vão
 * direto ao Supabase, escopadas pelo RLS (dono + RH/C-Level — dado sensível LGPD).
 */
export const planoSaudeRoutes = Router()

planoSaudeRoutes.use(requireAuth)

planoSaudeRoutes.post('/adesao', postAdesao)
planoSaudeRoutes.put('/adesao/:id/status', requireRole('rh', 'cfo'), putStatus)
planoSaudeRoutes.delete('/adesao/:id', deleteAdesao)
