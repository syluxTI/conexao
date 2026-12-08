import type { NextFunction, Request, Response } from 'express'
import type { AuthUser } from '../../types'
import {
  DocumentosError,
  type ArquivoUpload,
  arquivoSignedUrl,
  criarDocumento,
  editarDocumento,
  removerDocumento,
} from './documentos.service'

/**
 * Controller do módulo Documentos (cofre institucional): traduz HTTP ⇄ domínio.
 * Valida a FORMA do input; regra de negócio e validações ficam no service.
 * A LISTA do cofre NÃO passa por aqui: o frontend lê direto no Supabase
 * (RLS da 0022: categorias fora de 'cultura' só para RH/C-Level).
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
  if (err instanceof DocumentosError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

/** POST /api/documentos (RH/C-Level, multipart) — cria o documento + arquivo. */
export async function postDocumento(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const documento = await criarDocumento(
      usuario(req),
      req.body ?? {},
      req.file as ArquivoUpload | undefined,
    )
    res.status(201).json({ documento })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PUT /api/documentos/:id (RH/C-Level, multipart) — edita; troca de arquivo opcional. */
export async function putDocumento(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const documento = await editarDocumento(
      idParam(req),
      req.body ?? {},
      req.file as ArquivoUpload | undefined,
    )
    res.status(200).json({ documento })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/documentos/:id (RH/C-Level) — remove o documento + arquivo do Storage. */
export async function deleteDocumento(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await removerDocumento(idParam(req))
    res.status(200).json({ ok: true })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/documentos/:id/arquivo (RH/C-Level) — signed URL do arquivo (300s). */
export async function getArquivoSignedUrl(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const resultado = await arquivoSignedUrl(idParam(req))
    res.status(200).json(resultado)
  } catch (err) {
    tratar(res, next, err)
  }
}
