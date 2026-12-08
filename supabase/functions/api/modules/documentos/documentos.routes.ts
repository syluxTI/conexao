import { Hono } from 'hono'
import { requireAuth } from '../../_shared/auth.ts'
import { requireRole } from '../../_shared/requireRole.ts'
import type { AppEnv } from '../../_shared/types.ts'
import {
  deleteDocumento,
  getArquivoSignedUrl,
  postDocumento,
  putDocumento,
} from './documentos.controller.ts'

/**
 * Rotas do módulo Documentos — cofre institucional (montado em /api/documentos).
 * TODAS as rotas são restritas ao RH/C-Level, inclusive o download por signed URL:
 * o cofre não é visível aos demais papéis. A LISTA é lida pelo frontend direto
 * no Supabase (RLS da 0022: categorias fora de 'cultura' só para RH/C-Level).
 *
 * No lugar do multer, o controller lê o multipart com `lerCorpoComArquivo`
 * (campo de arquivo `arquivo`); formatos e limite de 10 MB são validados no service.
 */
export const documentosRoutes = new Hono<AppEnv>()

documentosRoutes.use('*', requireAuth)
documentosRoutes.use('*', requireRole('rh', 'cfo'))

documentosRoutes.post('/', postDocumento)
documentosRoutes.put('/:id', putDocumento)
documentosRoutes.delete('/:id', deleteDocumento)
documentosRoutes.get('/:id/arquivo', getArquivoSignedUrl)
