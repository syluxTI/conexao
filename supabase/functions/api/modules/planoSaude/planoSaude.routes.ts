import { Hono } from 'hono'
import { requireAuth } from '../../_shared/auth.ts'
import { requireRole } from '../../_shared/requireRole.ts'
import type { AppEnv } from '../../_shared/types.ts'
import { deleteAdesao, postAdesao, putStatus } from './planoSaude.controller.ts'

/**
 * Rotas do módulo Plano de saúde (montado em /api/plano-saude).
 * Todas exigem autenticação. Qualquer autenticado envia/atualiza a PRÓPRIA
 * adesão e pode cancelá-la; a mudança de status é do RH/C-Level. As leituras vão
 * direto ao Supabase, escopadas pelo RLS (dono + RH/C-Level — dado sensível LGPD).
 */
export const planoSaudeRoutes = new Hono<AppEnv>()

planoSaudeRoutes.use('*', requireAuth)

planoSaudeRoutes.post('/adesao', postAdesao)
planoSaudeRoutes.put('/adesao/:id/status', requireRole('rh', 'cfo'), putStatus)
planoSaudeRoutes.delete('/adesao/:id', deleteAdesao)
