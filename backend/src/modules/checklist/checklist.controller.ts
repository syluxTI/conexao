import type { NextFunction, Request, Response } from 'express'
import type { AuthUser } from '../../types'
import {
  ChecklistError,
  adicionarItem,
  criarChecklist,
  editarChecklist,
  editarItem,
  excluirChecklist,
  excluirItem,
  excluirModelo,
  listarPainel,
  moverItem,
  salvarComoModelo,
} from './checklist.service'

/** Controllers dos Checklists do RH — traduzem HTTP ↔ service e nada mais. */

function usuario(req: Request): AuthUser {
  return req.user as AuthUser
}

function idParam(req: Request): string {
  const { id } = req.params
  return Array.isArray(id) ? id[0] : id
}

/** Erro de domínio vira `{ error }` com o status; o resto sobe para o handler. */
function tratar(res: Response, next: NextFunction, err: unknown): void {
  if (err instanceof ChecklistError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

/** GET /api/checklists */
export async function getPainel(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json(await listarPainel())
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/checklists */
export async function postChecklist(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(201).json({ checklist: await criarChecklist(usuario(req), req.body ?? {}) })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PATCH /api/checklists/:id */
export async function patchChecklist(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json({ checklist: await editarChecklist(idParam(req), req.body ?? {}) })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/checklists/:id */
export async function deleteChecklist(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await excluirChecklist(idParam(req))
    res.status(204).end()
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/checklists/:id/itens */
export async function postItem(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(201).json({ checklist: await adicionarItem(idParam(req), req.body ?? {}) })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PATCH /api/checklists/itens/:id */
export async function patchItem(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json({ checklist: await editarItem(usuario(req), idParam(req), req.body ?? {}) })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/checklists/itens/:id/mover */
export async function postMoverItem(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json({ checklist: await moverItem(idParam(req), req.body ?? {}) })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/checklists/itens/:id */
export async function deleteItem(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json({ checklist: await excluirItem(idParam(req)) })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/checklists/:id/modelo */
export async function postModelo(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(201).json({ modelo: await salvarComoModelo(idParam(req), req.body ?? {}) })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/checklists/modelos/:id */
export async function deleteModelo(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await excluirModelo(idParam(req))
    res.status(204).end()
  } catch (err) {
    tratar(res, next, err)
  }
}
