import type { NextFunction, Request, Response } from 'express'
import type { AuthUser } from '../../types'
import {
  anexarTermo,
  atualizar,
  EquipamentosError,
  excluir,
  listar,
  registrar,
  termoSignedUrl,
  type ArquivoUpload,
} from './equipamentos.service'

/** Controllers do Controle de equipamentos — traduzem HTTP ↔ service e nada mais. */

function usuario(req: Request): AuthUser {
  return req.user as AuthUser
}

function idParam(req: Request): string {
  const { id } = req.params
  return Array.isArray(id) ? id[0] : id
}

function arquivo(req: Request): ArquivoUpload | undefined {
  return (req as Request & { file?: ArquivoUpload }).file
}

/** Erro de domínio vira `{ error }` com o status; o resto sobe para o handler. */
function tratar(res: Response, next: NextFunction, err: unknown): void {
  if (err instanceof EquipamentosError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

/** GET /api/equipamentos */
export async function getEquipamentos(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json(await listar())
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/equipamentos (multipart: campos + `termo` opcional) */
export async function postEquipamento(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const equipamento = await registrar(usuario(req), req.body ?? {}, arquivo(req))
    res.status(201).json({ equipamento })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PATCH /api/equipamentos/:id */
export async function patchEquipamento(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const equipamento = await atualizar(usuario(req), idParam(req), req.body ?? {})
    res.json({ equipamento })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/equipamentos/:id/termo (multipart: `termo`) */
export async function postTermo(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const equipamento = await anexarTermo(idParam(req), arquivo(req))
    res.json({ equipamento })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/equipamentos/:id/termo — signed URL de 5 min. */
export async function getTermo(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json(await termoSignedUrl(idParam(req)))
  } catch (err) {
    tratar(res, next, err)
  }
}

/**
 * DELETE /api/equipamentos/:id
 *
 * 200 com corpo, e não 204: o `apiFetch` do frontend lê JSON de toda resposta
 * de sucesso, e um 204 vazio viraria erro na tela depois de apagar.
 */
export async function deleteEquipamento(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await excluir(idParam(req))
    res.json({ ok: true })
  } catch (err) {
    tratar(res, next, err)
  }
}
