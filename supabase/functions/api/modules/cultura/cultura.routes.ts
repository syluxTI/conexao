import { Hono } from 'hono'
import { requireAuth } from '../../_shared/auth.ts'
import { requireRole } from '../../_shared/requireRole.ts'
import type { AppEnv } from '../../_shared/types.ts'
import {
  deleteDocumento,
  deleteSquad,
  deleteTrilha,
  getArquivoSignedUrl,
  getBandeiraSignedUrl,
  putAvaliacaoSquad,
  getEquipe,
  getOrganograma,
  postDocumento,
  postSquad,
  postTrilha,
  deleteBandeira,
  putBandeira,
  putDocumento,
  putSquad,
  putTrilha,
} from './cultura.controller.ts'

/**
 * Rotas do módulo Cultura organizacional (montado em /api/cultura).
 * Todas autenticadas. A gestão dos documentos e das trilhas de onboarding é do
 * RH; o download (signed URL), o organograma e a equipe são de todos. As LISTAS
 * de documentos e de trilhas/seções de onboarding são lidas pelo frontend
 * direto no Supabase (RLS: todos os autenticados leem).
 *
 * No lugar do multer, o controller lê o multipart com `lerCorpoComArquivo`
 * (campo de arquivo `arquivo` para documentos ou `bandeira` para squads);
 * os formatos e os limites (10 MB / 5 MB) são validados no service.
 */
export const culturaRoutes = new Hono<AppEnv>()

culturaRoutes.use('*', requireAuth)

culturaRoutes.post('/documentos', requireRole('rh'), postDocumento)
culturaRoutes.put('/documentos/:id', requireRole('rh'), putDocumento)
culturaRoutes.delete('/documentos/:id', requireRole('rh'), deleteDocumento)
culturaRoutes.get('/documentos/:id/arquivo', getArquivoSignedUrl)
culturaRoutes.get('/organograma', getOrganograma)

culturaRoutes.post('/onboarding/trilhas', requireRole('rh'), postTrilha)
culturaRoutes.put('/onboarding/trilhas/:id', requireRole('rh'), putTrilha)
culturaRoutes.delete('/onboarding/trilhas/:id', requireRole('rh'), deleteTrilha)
culturaRoutes.get('/equipe', getEquipe)

culturaRoutes.post('/squads', requireRole('rh'), postSquad)
culturaRoutes.put('/squads/:id', requireRole('rh'), putSquad)
culturaRoutes.delete('/squads/:id', requireRole('rh'), deleteSquad)
culturaRoutes.put('/squads/:id/bandeira', requireRole('rh'), putBandeira)
culturaRoutes.delete('/squads/:id/bandeira', requireRole('rh'), deleteBandeira)
culturaRoutes.get('/squads/:id/bandeira', getBandeiraSignedUrl)
// Sem requireRole: quem avalia é o RH OU o líder daquele setor, e essa
// segunda condição depende da squad — o service resolve.
culturaRoutes.put('/squads/:id/avaliacao', putAvaliacaoSquad)
