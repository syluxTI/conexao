import { Router } from 'express'
import multer from 'multer'
import { requireAuth } from '../../middlewares/auth'
import { requireRole } from '../../middlewares/requireRole'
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
} from './blog.controller'

/**
 * Rotas do módulo Blog RH (montado em /api/blog).
 * Todas autenticadas. Publicar, editar e excluir é do RH; as mídias (signed
 * URLs) e o toggle de reação são de todos. O FEED de posts e as reações são
 * lidos pelo frontend direto no Supabase (RLS: todos os autenticados leem).
 *
 * DOIS UPLOADS, LIMITES DIFERENTES:
 *
 * `uploadCapa` recebe o campo `imagem`, que carrega a capa seja ela imagem ou
 * VÍDEO — o nome do campo é herança de quando só havia imagem, o mesmo motivo
 * pelo qual `imagem_path` foi reaproveitada na 0066. Por isso o teto aqui é o
 * do vídeo (50 MB); qual dos dois é, e qual limite se aplica de verdade, quem
 * decide é o service pelo `capa_tipo`.
 *
 * `fieldSize` vai EXPLÍCITO e ACIMA do teto do validador: o padrão do multer é
 * 1 MB por campo de texto, e estourá-lo lança um erro genérico que vira 500
 * "Erro interno" em vez de um 400 com texto útil. O documento do post trafega
 * num campo de texto, e os tetos reais dele moram no validador — 12 mil
 * caracteres de corpo (`LIMITE_CARACTERES`) e 1,2 MB de documento
 * (`LIMITE_BYTES`), os dois respondidos com 400 e explicação. Os 4 MB daqui são
 * a folga que garante que quem bate é o validador, e não o multer.
 */
const uploadCapa = multer({
  limits: { fileSize: 50 * 1024 * 1024, fieldSize: 4 * 1024 * 1024 },
}).single('imagem')

/** Imagem inserida no meio do texto: sempre imagem, sempre 10 MB. */
const uploadMidia = multer({ limits: { fileSize: 10 * 1024 * 1024 } }).single('arquivo')

export const blogRoutes = Router()

blogRoutes.use(requireAuth)

blogRoutes.post('/posts', requireRole('rh'), uploadCapa, postPost)
blogRoutes.put('/posts/:id', requireRole('rh'), uploadCapa, putPost)
blogRoutes.delete('/posts/:id', requireRole('rh'), deletePost)
blogRoutes.post('/midias', requireRole('rh'), uploadMidia, postMidia)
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
