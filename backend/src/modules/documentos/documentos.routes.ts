import { Router } from 'express'
import multer from 'multer'
import { requireAuth } from '../../middlewares/auth'
import { requireRole } from '../../middlewares/requireRole'
import {
  deleteDocumento,
  getArquivoSignedUrl,
  postDocumento,
  putDocumento,
} from './documentos.controller'

/**
 * Rotas do módulo Documentos — cofre institucional (montado em /api/documentos).
 * TODAS as rotas são restritas ao RH/C-Level, inclusive o download por signed URL:
 * o cofre não é visível aos demais papéis. A LISTA é lida pelo frontend direto
 * no Supabase (RLS da 0022: categorias fora de 'cultura' só para RH/C-Level).
 *
 * O multer (memória) roda SÓ nas rotas de upload, para receber o multipart com
 * o campo de arquivo `arquivo` (10 MB); os formatos são validados no service.
 */
const uploadArquivo = multer({ limits: { fileSize: 10 * 1024 * 1024 } }).single('arquivo')

export const documentosRoutes = Router()

documentosRoutes.use(requireAuth)
documentosRoutes.use(requireRole('rh', 'cfo'))

documentosRoutes.post('/', uploadArquivo, postDocumento)
documentosRoutes.put('/:id', uploadArquivo, putDocumento)
documentosRoutes.delete('/:id', deleteDocumento)
documentosRoutes.get('/:id/arquivo', getArquivoSignedUrl)
