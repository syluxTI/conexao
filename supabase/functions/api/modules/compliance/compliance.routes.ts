import { Hono } from 'hono'
import { requireAuth } from '../../_shared/auth.ts'
import { requireRole } from '../../_shared/requireRole.ts'
import type { AppEnv } from '../../_shared/types.ts'
import { postAceitar, postPolitica, postVersao, putPolitica } from './compliance.controller.ts'

/**
 * Rotas do módulo Compliance (montado em /api/compliance).
 * Todas exigem autenticação; criar política, publicar versão e editar
 * metadados exigem papel RH. Aceitar é aberto a qualquer autenticado —
 * o service registra o aceite sempre para o PRÓPRIO usuário.
 * Leituras (políticas, versões e aceites) vão direto pelo Supabase (RLS).
 */
export const complianceRoutes = new Hono<AppEnv>()

complianceRoutes.use('*', requireAuth)

complianceRoutes.post('/aceitar', postAceitar)
complianceRoutes.post('/politicas', requireRole('rh'), postPolitica)
complianceRoutes.post('/politicas/:id/versao', requireRole('rh'), postVersao)
complianceRoutes.put('/politicas/:id', requireRole('rh'), putPolitica)
