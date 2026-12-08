import { Hono } from 'hono'
import { requireAuth } from '../../_shared/auth.ts'
import { requireRole } from '../../_shared/requireRole.ts'
import type { AppEnv } from '../../_shared/types.ts'
import {
  deleteChecklist,
  deleteItem,
  deleteModelo,
  getPainel,
  patchChecklist,
  patchItem,
  postChecklist,
  postItem,
  postModelo,
  postMoverItem,
} from './checklist.controller.ts'

/**
 * Rotas dos Checklists do RH (montado em /api/checklists).
 *
 * SÓ O RH, na leitura e na escrita — "assunto exclusivo do RH", e as policies
 * de leitura da 0121 são a mesma régua. Todo o RH vê e marca todos os checklists.
 */
export const checklistRoutes = new Hono<AppEnv>()

checklistRoutes.use('*', requireAuth)
checklistRoutes.use('*', requireRole('rh'))

checklistRoutes.get('/', getPainel)
checklistRoutes.post('/', postChecklist)

checklistRoutes.patch('/itens/:id', patchItem)
checklistRoutes.post('/itens/:id/mover', postMoverItem)
checklistRoutes.delete('/itens/:id', deleteItem)
checklistRoutes.delete('/modelos/:id', deleteModelo)

checklistRoutes.patch('/:id', patchChecklist)
checklistRoutes.delete('/:id', deleteChecklist)
checklistRoutes.post('/:id/itens', postItem)
checklistRoutes.post('/:id/modelo', postModelo)
