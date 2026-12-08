import { respostaErro } from '../../_shared/errors.ts'
import { lerCorpoComArquivo, lerJson } from '../../_shared/multipart.ts'
import type { AppContext, AuthUser } from '../../_shared/types.ts'
import {
  BlogError,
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
} from './blog.service.ts'

/**
 * Controller do módulo Blog RH: traduz HTTP ⇄ domínio.
 * Valida a FORMA do input; regra de negócio e validações ficam no service.
 * O feed de posts e as reações NÃO passam por aqui: o frontend lê direto no
 * Supabase (RLS: todos os autenticados leem).
 */

/** c.get('user') garantido pelo requireAuth. */
function usuario(c: AppContext): AuthUser {
  return c.get('user')
}

/** Param :id da rota. */
function idParam(c: AppContext): string {
  return c.req.param('id') ?? ''
}

/** Erros de domínio viram `{ error }` com o status certo; o resto vai ao app.onError. */
function tratar(c: AppContext, err: unknown): Response {
  if (err instanceof BlogError) return respostaErro(c, err)
  throw err
}

/** POST /api/blog/posts (RH, multipart) — publica a postagem (capa opcional). */
export async function postPost(c: AppContext): Promise<Response> {
  try {
    const { body, file } = await lerCorpoComArquivo(c, 'imagem')
    const post = await criarPost(usuario(c), body, file)
    return c.json({ post }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PUT /api/blog/posts/:id (RH, multipart) — reescreve a postagem. */
export async function putPost(c: AppContext): Promise<Response> {
  try {
    const { body, file } = await lerCorpoComArquivo(c, 'imagem')
    const post = await editarPost(usuario(c), idParam(c), body, file)
    return c.json({ post }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/blog/midias (RH, multipart) — sobe uma imagem para o corpo do post. */
export async function postMidia(c: AppContext): Promise<Response> {
  try {
    const { file } = await lerCorpoComArquivo(c, 'arquivo')
    const resultado = await subirMidia(file)
    return c.json(resultado, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/blog/posts/:id/midias (todos) — capa + imagens do corpo assinadas. */
export async function getMidias(c: AppContext): Promise<Response> {
  try {
    const resultado = await midiasDoPost(idParam(c))
    return c.json(resultado, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/blog/posts/:id (RH) — remove a postagem + capa do Storage. */
export async function deletePost(c: AppContext): Promise<Response> {
  try {
    await removerPost(idParam(c))
    return c.json({ ok: true }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/blog/posts/:id/imagem (todos) — signed URL da capa (300s). */
export async function getImagemSignedUrl(c: AppContext): Promise<Response> {
  try {
    const resultado = await imagemSignedUrl(idParam(c))
    return c.json(resultado, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/blog/posts/:id/comentarios (todos) — escreve um comentário. */
export async function postComentario(c: AppContext): Promise<Response> {
  try {
    const comentario = await criarComentario(usuario(c), idParam(c), await lerJson(c))
    return c.json({ comentario }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PUT /api/blog/comentarios/:id (autor) — reescreve o próprio comentário. */
export async function putComentario(c: AppContext): Promise<Response> {
  try {
    const comentario = await editarComentario(usuario(c), idParam(c), await lerJson(c))
    return c.json({ comentario }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/blog/comentarios/:id (autor ou RH) — apaga o comentário. */
export async function deleteComentario(c: AppContext): Promise<Response> {
  try {
    await removerComentario(usuario(c), idParam(c))
    return c.json({ ok: true }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/blog/comentarios/:id/reacoes (todos) — toggle no comentário. */
export async function postComentarioReacao(c: AppContext): Promise<Response> {
  try {
    const resultado = await alternarReacaoDeComentario(usuario(c), idParam(c), await lerJson(c))
    return c.json(resultado, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/blog/posts/:id/reacoes (todos) — toggle da reação `{ emoji }`. */
export async function postReacao(c: AppContext): Promise<Response> {
  try {
    const resultado = await alternarReacao(usuario(c), idParam(c), await lerJson(c))
    return c.json(resultado, 200)
  } catch (err) {
    return tratar(c, err)
  }
}
