import { respostaErro } from '../../_shared/errors.ts'
import { lerCorpoComArquivo } from '../../_shared/multipart.ts'
import type { AppContext, AuthUser } from '../../_shared/types.ts'
import {
  DocumentosError,
  arquivoSignedUrl,
  criarDocumento,
  editarDocumento,
  removerDocumento,
} from './documentos.service.ts'

/**
 * Controller do módulo Documentos (cofre institucional): traduz HTTP ⇄ domínio.
 * Valida a FORMA do input; regra de negócio e validações ficam no service.
 * A LISTA do cofre NÃO passa por aqui: o frontend lê direto no Supabase
 * (RLS da 0022: categorias fora de 'cultura' só para RH/C-Level).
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
  if (err instanceof DocumentosError) return respostaErro(c, err)
  throw err
}

/** POST /api/documentos (RH/C-Level, multipart) — cria o documento + arquivo. */
export async function postDocumento(c: AppContext): Promise<Response> {
  try {
    const { body, file } = await lerCorpoComArquivo(c, 'arquivo')
    const documento = await criarDocumento(usuario(c), body, file)
    return c.json({ documento }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PUT /api/documentos/:id (RH/C-Level, multipart) — edita; troca de arquivo opcional. */
export async function putDocumento(c: AppContext): Promise<Response> {
  try {
    const { body, file } = await lerCorpoComArquivo(c, 'arquivo')
    const documento = await editarDocumento(idParam(c), body, file)
    return c.json({ documento }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/documentos/:id (RH/C-Level) — remove o documento + arquivo do Storage. */
export async function deleteDocumento(c: AppContext): Promise<Response> {
  try {
    await removerDocumento(idParam(c))
    return c.json({ ok: true }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/documentos/:id/arquivo (RH/C-Level) — signed URL do arquivo (300s). */
export async function getArquivoSignedUrl(c: AppContext): Promise<Response> {
  try {
    const resultado = await arquivoSignedUrl(idParam(c))
    return c.json(resultado, 200)
  } catch (err) {
    return tratar(c, err)
  }
}
