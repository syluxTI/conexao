import { Hono } from 'hono'
import { requireAuth } from '../../_shared/auth.ts'
import { requireRole } from '../../_shared/requireRole.ts'
import type { AppEnv } from '../../_shared/types.ts'
import { getAcompanhar, patchDenuncia, postDenuncia } from './denuncia.controller.ts'

/**
 * Rotas do módulo Canal de denúncia (montado em /api/denuncia).
 *
 * O requireAuth aqui é APENAS porteiro: garante que quem envia/consulta é
 * funcionário, mas a identidade NUNCA é repassada ao service nem gravada —
 * a denúncia é 100% anônima por construção. A gestão (PATCH) exige RH/C-Level;
 * a lista de gestão é lida pelo frontend direto no Supabase (RLS rh/cfo).
 */
export const denunciaRoutes = new Hono<AppEnv>()

denunciaRoutes.use('*', requireAuth)

denunciaRoutes.post('/', postDenuncia)
denunciaRoutes.get('/acompanhar', getAcompanhar)
denunciaRoutes.patch('/:id', requireRole('rh', 'cfo'), patchDenuncia)
