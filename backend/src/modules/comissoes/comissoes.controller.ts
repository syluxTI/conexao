import type { NextFunction, Request, Response } from 'express'
import type { AuthUser } from '../../types'
import {
  ComissoesError,
  arquivoSignedUrl,
  importarComissoes,
  removerImportacao,
  type ArquivoUpload,
} from './comissoes.service'

/**
 * Controller do módulo Comissões: traduz HTTP ⇄ domínio.
 * Valida a FORMA do input; a regra de negócio e a autorização ficam no service.
 */

function usuario(req: Request): AuthUser {
  return req.user as AuthUser
}

function idParam(req: Request): string {
  const { id } = req.params
  return Array.isArray(id) ? id[0] : id
}

/**
 * Erros de domínio viram `{ error }`; quando o problema é a PLANILHA, vai
 * junto `linhas` — a tela precisa mostrar as 12 linhas erradas de uma vez, e
 * não a primeira. Um erro por tentativa faria o Financeiro subir o arquivo
 * doze vezes.
 */
function tratar(res: Response, next: NextFunction, err: unknown): void {
  if (err instanceof ComissoesError) {
    res.status(err.status).json({ error: err.message, linhas: err.linhas })
    return
  }
  next(err)
}

/** POST /api/comissoes/importar (função financeiro) — multipart com a planilha. */
export async function postImportar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const resultado = await importarComissoes(
      usuario(req),
      req.body ?? {},
      req.file as ArquivoUpload | undefined,
    )
    res.status(201).json(resultado)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/comissoes/:id (função financeiro) — desfaz a importação. */
export async function deleteImportacao(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    await removerImportacao(idParam(req))
    res.status(200).json({ ok: true })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/comissoes/:id/arquivo (função financeiro) — a planilha original. */
export async function getArquivo(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(200).json(await arquivoSignedUrl(idParam(req)))
  } catch (err) {
    tratar(res, next, err)
  }
}
