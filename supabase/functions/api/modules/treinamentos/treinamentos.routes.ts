import { Hono } from 'hono'
import { requireAuth } from '../../_shared/auth.ts'
import { requireRole } from '../../_shared/requireRole.ts'
import type { AppEnv } from '../../_shared/types.ts'
import { deleteTreinamento, postTreinamento, putTreinamento } from './treinamentos.controller.ts'

/**
 * Rotas do módulo Treinamentos (montado em /api/treinamentos).
 * Todas exigem autenticação; criar, editar e excluir exigem papel
 * líder/RH/C-Level. As leituras são feitas pelo frontend direto no Supabase
 * (o RLS libera o catálogo a todos os logados).
 */
export const treinamentosRoutes = new Hono<AppEnv>()

treinamentosRoutes.use('*', requireAuth)

treinamentosRoutes.post('/', requireRole('lider', 'rh', 'cfo'), postTreinamento)
treinamentosRoutes.put('/:id', requireRole('lider', 'rh', 'cfo'), putTreinamento)
treinamentosRoutes.delete('/:id', requireRole('lider', 'rh', 'cfo'), deleteTreinamento)
