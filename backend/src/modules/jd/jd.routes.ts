import { Router } from 'express'
import { requireAuth } from '../../middlewares/auth'
import { requireRole } from '../../middlewares/requireRole'
import { deleteJd, postJd, putJd } from './jd.controller'

/**
 * Rotas do módulo Job Description (montado em /api/jd).
 * Todas exigem autenticação; criar, editar e excluir exigem papel RH.
 * As leituras são feitas pelo frontend direto no Supabase (o RLS restringe
 * o catálogo a RH/C-Level — as faixas salariais são confidenciais).
 */
export const jdRoutes = Router()

jdRoutes.use(requireAuth)

jdRoutes.post('/', requireRole('rh'), postJd)
jdRoutes.put('/:id', requireRole('rh'), putJd)
jdRoutes.delete('/:id', requireRole('rh'), deleteJd)
