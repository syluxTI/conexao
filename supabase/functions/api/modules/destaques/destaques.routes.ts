import { Hono } from 'hono'
import { requireAuth } from '../../_shared/auth.ts'
import { requireAcesso, requireRole } from '../../_shared/requireRole.ts'
import type { AppEnv } from '../../_shared/types.ts'
import {
  deleteDestaque,
  getFotoDoDestaque,
  postDestaque,
  postPublicarDestaques,
} from './destaques.controller.ts'

/**
 * Rotas do módulo Destaques do mês (montado em /api/destaques).
 * Todas exigem autenticação; a indicação exige papel líder/RH/C-Level — e o
 * service revalida que o líder só destaca os próprios liderados. A remoção
 * é autorizada no service (autor da indicação ou RH/C-Level). As leituras são
 * feitas pelo frontend direto no Supabase (o RLS escopa à gestão).
 */
export const destaquesRoutes = new Hono<AppEnv>()

destaquesRoutes.use('*', requireAuth)

// As funções CFO e Financeiro também indicam — o Financeiro tem os mesmos
// acessos do CFO (0101).
destaquesRoutes.post(
  '/',
  requireAcesso({
    papeis: ['lider', 'rh', 'cfo'],
    funcoes: ['aprovador_financeiro', 'financeiro'],
  }),
  postDestaque,
)
destaquesRoutes.post('/publicar', requireRole('rh'), postPublicarDestaques)
destaquesRoutes.delete('/:id', deleteDestaque)
destaquesRoutes.get('/:id/foto', getFotoDoDestaque)
