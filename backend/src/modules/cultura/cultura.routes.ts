import { Router } from 'express'
import multer from 'multer'
import { requireAuth } from '../../middlewares/auth'
import { requireRole } from '../../middlewares/requireRole'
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
} from './cultura.controller'

/**
 * Rotas do módulo Cultura organizacional (montado em /api/cultura).
 * Todas autenticadas. A gestão dos documentos e das trilhas de onboarding é do
 * RH; o download (signed URL), o organograma e a equipe são de todos. As LISTAS
 * de documentos e de trilhas/seções de onboarding são lidas pelo frontend
 * direto no Supabase (RLS: todos os autenticados leem).
 *
 * O multer (memória) roda SÓ nas rotas de upload, para receber o multipart com
 * o campo de arquivo `arquivo` (documentos, 10 MB) ou `bandeira` (squads, 5 MB);
 * os formatos são validados no service.
 */
const uploadArquivo = multer({ limits: { fileSize: 10 * 1024 * 1024 } }).single('arquivo')
const uploadBandeira = multer({ limits: { fileSize: 5 * 1024 * 1024 } }).single('bandeira')

export const culturaRoutes = Router()

culturaRoutes.use(requireAuth)

culturaRoutes.post('/documentos', requireRole('rh'), uploadArquivo, postDocumento)
culturaRoutes.put('/documentos/:id', requireRole('rh'), uploadArquivo, putDocumento)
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
culturaRoutes.put('/squads/:id/bandeira', requireRole('rh'), uploadBandeira, putBandeira)
culturaRoutes.delete('/squads/:id/bandeira', requireRole('rh'), deleteBandeira)
culturaRoutes.get('/squads/:id/bandeira', getBandeiraSignedUrl)
// Sem requireRole: quem avalia é o RH OU o líder daquele setor, e essa
// segunda condição depende da squad — o service resolve.
culturaRoutes.put('/squads/:id/avaliacao', putAvaliacaoSquad)
