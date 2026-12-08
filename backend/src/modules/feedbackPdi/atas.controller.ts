import type { NextFunction, Request, Response } from 'express'
import type { AuthUser } from '../../types'
import { FeedbackPdiError } from './feedbackPdi.service'
import { criarAta, removerAta, transcricaoSignedUrl, type ArquivoUpload } from './atas.service'

/** Controller das atas de reunião: traduz HTTP ⇄ domínio. */

function usuario(req: Request): AuthUser {
  return req.user as AuthUser
}

function idParam(req: Request): string {
  const { id } = req.params
  return Array.isArray(id) ? id[0] : id
}

function tratar(res: Response, next: NextFunction, err: unknown): void {
  if (err instanceof FeedbackPdiError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

/** POST /api/feedback-pdi/atas (líder/RH/C-Level, multipart) */
export async function postAta(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const ata = await criarAta(
      usuario(req),
      (req.body ?? {}) as Record<string, unknown>,
      req.file as ArquivoUpload | undefined,
    )
    res.status(201).json({ ata })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/feedback-pdi/atas/:id/transcricao — signed URL de 300s. */
export async function getTranscricao(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const resultado = await transcricaoSignedUrl(usuario(req), idParam(req))
    res.status(200).json(resultado)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/feedback-pdi/atas/:id */
export async function deleteAta(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await removerAta(usuario(req), idParam(req))
    res.status(200).json({ ok: true })
  } catch (err) {
    tratar(res, next, err)
  }
}
