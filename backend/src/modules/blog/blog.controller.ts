import type { NextFunction, Request, Response } from 'express'
import type { AuthUser } from '../../types'
import {
  BlogError,
  type ArquivoUpload,
  alternarReacao,
  alternarReacaoDeComentario,
  criarComentario,
  criarPost,
  editarComentario,
  removerComentario,
  editarPost,
  imagemSignedUrl,
  midiasDoPost,
  removerPost,
  subirMidia,
} from './blog.service'

/**
 * Controller do módulo Blog RH: traduz HTTP ⇄ domínio.
 * Valida a FORMA do input; regra de negócio e validações ficam no service.
 * O feed de posts e as reações NÃO passam por aqui: o frontend lê direto no
 * Supabase (RLS: todos os autenticados leem).
 */

/** req.user garantido pelo requireAuth — helper para o TypeScript. */
function usuario(req: Request): AuthUser {
  return req.user as AuthUser
}

/** Param :id da rota (o Express tipa como string | string[]). */
function idParam(req: Request): string {
  const { id } = req.params
  return Array.isArray(id) ? id[0] : id
}

/** Erros de domínio viram `{ error }` com o status certo; o resto vai ao errorHandler. */
function tratar(res: Response, next: NextFunction, err: unknown): void {
  if (err instanceof BlogError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

/** POST /api/blog/posts (RH, multipart) — publica a postagem (capa opcional). */
export async function postPost(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const post = await criarPost(
      usuario(req),
      req.body ?? {},
      req.file as ArquivoUpload | undefined,
    )
    res.status(201).json({ post })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PUT /api/blog/posts/:id (RH, multipart) — reescreve a postagem. */
export async function putPost(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const post = await editarPost(
      usuario(req),
      idParam(req),
      req.body ?? {},
      req.file as ArquivoUpload | undefined,
    )
    res.status(200).json({ post })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/blog/midias (RH, multipart) — sobe uma imagem para o corpo do post. */
export async function postMidia(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const resultado = await subirMidia(req.file as ArquivoUpload | undefined)
    res.status(201).json(resultado)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/blog/posts/:id/midias (todos) — capa + imagens do corpo assinadas. */
export async function getMidias(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const resultado = await midiasDoPost(idParam(req))
    res.status(200).json(resultado)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/blog/posts/:id (RH) — remove a postagem + capa do Storage. */
export async function deletePost(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await removerPost(idParam(req))
    res.status(200).json({ ok: true })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/blog/posts/:id/imagem (todos) — signed URL da capa (300s). */
export async function getImagemSignedUrl(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const resultado = await imagemSignedUrl(idParam(req))
    res.status(200).json(resultado)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/blog/posts/:id/comentarios (todos) — escreve um comentário. */
export async function postComentario(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const comentario = await criarComentario(usuario(req), idParam(req), req.body ?? {})
    res.status(201).json({ comentario })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PUT /api/blog/comentarios/:id (autor) — reescreve o próprio comentário. */
export async function putComentario(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const comentario = await editarComentario(usuario(req), idParam(req), req.body ?? {})
    res.status(200).json({ comentario })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/blog/comentarios/:id (autor ou RH) — apaga o comentário. */
export async function deleteComentario(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await removerComentario(usuario(req), idParam(req))
    res.status(200).json({ ok: true })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/blog/comentarios/:id/reacoes (todos) — toggle no comentário. */
export async function postComentarioReacao(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const resultado = await alternarReacaoDeComentario(usuario(req), idParam(req), req.body ?? {})
    res.status(200).json(resultado)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/blog/posts/:id/reacoes (todos) — toggle da reação `{ emoji }`. */
export async function postReacao(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const resultado = await alternarReacao(usuario(req), idParam(req), req.body ?? {})
    res.status(200).json(resultado)
  } catch (err) {
    tratar(res, next, err)
  }
}
