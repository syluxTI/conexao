import { Hono } from 'hono'
import { requireAuth } from '../../_shared/auth.ts'
import { requireRole } from '../../_shared/requireRole.ts'
import type { AppEnv } from '../../_shared/types.ts'
import {
  deleteComentario,
  deletePost,
  getImagemSignedUrl,
  getMidias,
  postMidia,
  postComentario,
  postComentarioReacao,
  postPost,
  postReacao,
  putComentario,
  putPost,
} from './blog.controller.ts'

/**
 * Rotas do módulo Blog RH (montado em /api/blog).
 * Todas autenticadas. Publicar, editar e excluir é do RH; as mídias (signed
 * URLs) e o toggle de reação são de todos. O FEED de posts e as reações são
 * lidos pelo frontend direto no Supabase (RLS: todos os autenticados leem).
 *
 * No lugar do multer, os controllers leem o multipart com `lerCorpoComArquivo`.
 * O campo `imagem` carrega a CAPA — imagem ou vídeo, conforme `capa_tipo`; o
 * nome é herança de quando só havia imagem, o mesmo motivo pelo qual
 * `imagem_path` foi reaproveitada na 0066. O campo `arquivo` carrega a imagem
 * inserida no meio do texto. Formato e limite de cada um são validados no
 * service, que é onde a régua fica igual à da cópia do Express.
 */
export const blogRoutes = new Hono<AppEnv>()

blogRoutes.use('*', requireAuth)

blogRoutes.post('/posts', requireRole('rh'), postPost)
blogRoutes.put('/posts/:id', requireRole('rh'), putPost)
blogRoutes.delete('/posts/:id', requireRole('rh'), deletePost)
blogRoutes.post('/midias', requireRole('rh'), postMidia)
blogRoutes.get('/posts/:id/midias', getMidias)
// Mantida por compatibilidade: a tela antiga ainda pede a capa por aqui.
// `/midias` devolve a capa E as imagens do corpo numa chamada só.
blogRoutes.get('/posts/:id/imagem', getImagemSignedUrl)
blogRoutes.post('/posts/:id/reacoes', postReacao)

/*
 * Comentários — SEM `requireRole`: escrever e reagir é de qualquer autenticado,
 * o mesmo recorte da reação do post. Quem pode APAGAR e EDITAR é decidido
 * dentro do service, contra o `user_id` que está no banco.
 *
 * A rota do comentário é plana (`/comentarios/:id`, não
 * `/posts/:pid/comentarios/:id`): o id é uuid global, e aninhar só criaria um
 * segundo parâmetro que ninguém confere — ou que alguém confere errado.
 */
blogRoutes.post('/posts/:id/comentarios', postComentario)
blogRoutes.put('/comentarios/:id', putComentario)
blogRoutes.delete('/comentarios/:id', deleteComentario)
blogRoutes.post('/comentarios/:id/reacoes', postComentarioReacao)
