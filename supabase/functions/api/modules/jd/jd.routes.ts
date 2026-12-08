import { Hono } from 'hono'
import { requireAuth } from '../../_shared/auth.ts'
import { requireRole } from '../../_shared/requireRole.ts'
import type { AppEnv } from '../../_shared/types.ts'
import { deleteJd, postJd, putJd } from './jd.controller.ts'

/**
 * Rotas do módulo Job Description (montado em /api/jd).
 * Todas exigem autenticação; criar, editar e excluir exigem papel RH.
 * As leituras são feitas pelo frontend direto no Supabase (o RLS restringe
 * o catálogo a RH/C-Level — as faixas salariais são confidenciais).
 */
export const jdRoutes = new Hono<AppEnv>()

jdRoutes.use('*', requireAuth)

jdRoutes.post('/', requireRole('rh'), postJd)
jdRoutes.put('/:id', requireRole('rh'), putJd)
jdRoutes.delete('/:id', requireRole('rh'), deleteJd)
