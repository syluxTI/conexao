import { Router } from 'express'
import { requireAuth } from '../../middlewares/auth'
import { requireRole } from '../../middlewares/requireRole'
import { postAceitar, postPolitica, postVersao, putPolitica } from './compliance.controller'

/**
 * Rotas do módulo Compliance (montado em /api/compliance).
 * Todas exigem autenticação; criar política, publicar versão e editar
 * metadados exigem papel RH. Aceitar é aberto a qualquer autenticado —
 * o service registra o aceite sempre para o PRÓPRIO req.user.
 * Leituras (políticas, versões e aceites) vão direto pelo Supabase (RLS).
 */
export const complianceRoutes = Router()

complianceRoutes.use(requireAuth)

complianceRoutes.post('/aceitar', postAceitar)
complianceRoutes.post('/politicas', requireRole('rh'), postPolitica)
complianceRoutes.post('/politicas/:id/versao', requireRole('rh'), postVersao)
complianceRoutes.put('/politicas/:id', requireRole('rh'), putPolitica)
