import { Hono } from 'hono'
import { requireAuth } from '../../_shared/auth.ts'
import { requireRole } from '../../_shared/requireRole.ts'
import type { AppEnv } from '../../_shared/types.ts'
import {
  deleteCandidatoEntregue,
  deleteCandidatura,
  deleteVaga,
  getCvSignedUrl,
  getVagaPublica,
  patchCandidatoEntregue,
  postBancoTalentos,
  postCandidatoEntregue,
  postCandidatura,
  postParaTalentos,
  postVaga,
  putVaga,
} from './vagas.controller.ts'

/**
 * Rotas AUTENTICADAS do módulo Vagas (montado em /api/vagas).
 * Toda a gestão (vagas e candidaturas) exige papel RH/C-Level; a lista de vagas
 * e de candidaturas é lida pelo frontend direto no Supabase (RLS escopa:
 * RH/C-Level tudo, líder só vagas visíveis).
 */
export const vagasRoutes = new Hono<AppEnv>()

vagasRoutes.use('*', requireAuth)

vagasRoutes.post('/', requireRole('rh', 'cfo'), postVaga)
vagasRoutes.put('/:id', requireRole('rh', 'cfo'), putVaga)
vagasRoutes.delete('/:id', requireRole('rh', 'cfo'), deleteVaga)
vagasRoutes.get('/candidaturas/:id/cv', requireRole('rh', 'cfo'), getCvSignedUrl)
vagasRoutes.delete('/candidaturas/:id', requireRole('rh', 'cfo'), deleteCandidatura)
// Bom candidato reprovado numa vaga serve para a próxima (0064).
vagasRoutes.post('/candidaturas/:id/para-talentos', requireRole('rh', 'cfo'), postParaTalentos)

/*
 * Candidatos entregues (0063). O registro e a decisão são do RH; o C-Level
 * enxerga a lista pela policy de leitura, e a rota aceita os dois porque é o
 * mesmo par de papéis que gerencia o resto do módulo.
 */
vagasRoutes.post('/candidatos-entregues', requireRole('rh', 'cfo'), postCandidatoEntregue)
vagasRoutes.patch('/candidatos-entregues/:id', requireRole('rh', 'cfo'), patchCandidatoEntregue)
vagasRoutes.delete('/candidatos-entregues/:id', requireRole('rh', 'cfo'), deleteCandidatoEntregue)

/**
 * Rotas PÚBLICAS do módulo Vagas (montado em /api/public, SEM requireAuth).
 * É a porta da página /candidatura do frontend: o candidato externo consulta
 * a vaga aberta e envia a inscrição com o currículo — sem login e sem captura
 * de identidade. O multipart (campo de arquivo `cv`) é lido no controller; o
 * limite de 5 MB e os formatos aceitos são validados no service.
 */
export const vagasPublicRoutes = new Hono<AppEnv>()

vagasPublicRoutes.get('/vagas/:id', getVagaPublica)
vagasPublicRoutes.post('/candidaturas', postCandidatura)
// Banco de talentos: mesma porta pública, sem vaga. Sempre aberto.
vagasPublicRoutes.post('/banco-talentos', postBancoTalentos)
