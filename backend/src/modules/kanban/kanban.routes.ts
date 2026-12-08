import { Router } from 'express'
import { requireAuth } from '../../middlewares/auth'
import { requireRole } from '../../middlewares/requireRole'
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
} from './kanban.controller'

/**
 * Rotas do Kanban do RH (montado em /api/kanban).
 *
 * SÓ O RH, na leitura e na escrita — "assunto exclusivo do RH", e a policy de
 * leitura da 0116 é a mesma régua. Todo o RH mexe no mesmo quadro.
 */
export const kanbanRoutes = Router()

kanbanRoutes.use(requireAuth)
kanbanRoutes.use(requireRole('rh'))

kanbanRoutes.get('/', getQuadro)

kanbanRoutes.post('/colunas', postColuna)
kanbanRoutes.patch('/colunas/:id', patchColuna)
kanbanRoutes.delete('/colunas/:id', deleteColuna)

kanbanRoutes.post('/cartoes', postCartao)
kanbanRoutes.patch('/cartoes/:id', patchCartao)
kanbanRoutes.post('/cartoes/:id/mover', postMover)
kanbanRoutes.post('/cartoes/:id/concluir', postConcluir)
kanbanRoutes.delete('/cartoes/:id', deleteCartao)
