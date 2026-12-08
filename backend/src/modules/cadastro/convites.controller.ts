import type { NextFunction, Request, Response } from 'express'
import type { AuthUser } from '../../types'
import { CadastroError, type ArquivoUpload } from './cadastro.service'
import { convitePublico, criarContaPorConvite, gerarConvite, revogarConvite } from './convites.service'

/** Controller dos convites de autocadastro: traduz HTTP ⇄ domínio. */

function usuario(req: Request): AuthUser {
  return req.user as AuthUser
}

function idParam(req: Request): string {
  const { id } = req.params
  return Array.isArray(id) ? id[0] : id
}

function tokenParam(req: Request): string {
  const { token } = req.params
  return Array.isArray(token) ? token[0] : token
}

function tratar(res: Response, next: NextFunction, err: unknown): void {
  if (err instanceof CadastroError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

/** POST /api/cadastro/convites (RH) — o token só aparece aqui, uma vez. */
export async function postConvite(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const resultado = await gerarConvite(usuario(req).id, req.body ?? {})
    res.status(201).json(resultado)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/cadastro/convites/:id (RH) */
export async function deleteConvite(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await revogarConvite(idParam(req))
    res.status(200).json({ ok: true })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/public/convites/:token — PÚBLICA, sem sessão. */
export async function getConvitePublico(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const convite = await convitePublico(tokenParam(req))
    res.status(200).json({ convite })
  } catch (err) {
    tratar(res, next, err)
  }
}

/**
 * POST /api/public/convites/:token/cadastro — PÚBLICA, multipart.
 *
 * Três arquivos: foto de rosto, RG/CNH e comprovante de residência. Com
 * `.fields()` o multer entrega `req.files` como um mapa de listas, e não
 * `req.file` — daí o helper abaixo.
 */
function arquivoDoCampo(req: Request, campo: string): ArquivoUpload | undefined {
  const mapa = req.files as Record<string, ArquivoUpload[]> | undefined
  return mapa?.[campo]?.[0]
}

export async function postCadastroPorConvite(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await criarContaPorConvite(
      tokenParam(req),
      (req.body ?? {}) as Record<string, unknown>,
      arquivoDoCampo(req, 'foto'),
      arquivoDoCampo(req, 'doc_identidade'),
      arquivoDoCampo(req, 'doc_residencia'),
    )
    res.status(201).json({ ok: true })
  } catch (err) {
    tratar(res, next, err)
  }
}
