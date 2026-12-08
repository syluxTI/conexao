import { Hono } from 'hono'
import { requireAuth } from '../../_shared/auth.ts'
import { requireRole } from '../../_shared/requireRole.ts'
import type { AppEnv } from '../../_shared/types.ts'
import {
  deleteCartao,
  deleteColuna,
  getQuadro,
  patchCartao,
  patchColuna,
  postCartao,
  postColuna,
  postConcluir,
  postMover,
} from './kanban.controller.ts'

/**
 * Rotas do Kanban do RH (montado em /api/kanban).
 *
 * SÓ O RH, na leitura e na escrita — "assunto exclusivo do RH", e a policy de
 * leitura da 0116 é a mesma régua. Todo o RH mexe no mesmo quadro.
 */
export const kanbanRoutes = new Hono<AppEnv>()

kanbanRoutes.use('*', requireAuth)
kanbanRoutes.use('*', requireRole('rh'))

kanbanRoutes.get('/', getQuadro)

kanbanRoutes.post('/colunas', postColuna)
kanbanRoutes.patch('/colunas/:id', patchColuna)
kanbanRoutes.delete('/colunas/:id', deleteColuna)

kanbanRoutes.post('/cartoes', postCartao)
kanbanRoutes.patch('/cartoes/:id', patchCartao)
kanbanRoutes.post('/cartoes/:id/mover', postMover)
kanbanRoutes.post('/cartoes/:id/concluir', postConcluir)
kanbanRoutes.delete('/cartoes/:id', deleteCartao)
