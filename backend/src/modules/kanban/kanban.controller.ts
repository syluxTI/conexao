import type { NextFunction, Request, Response } from 'express'
import type { AuthUser } from '../../types'
import {
  KanbanError,
  concluirCartao,
  criarCartao,
  criarColuna,
  editarCartao,
  editarColuna,
  excluirCartao,
  excluirColuna,
  listarQuadro,
  moverCartao,
} from './kanban.service'

/** Controllers do Kanban do RH — traduzem HTTP ↔ service e nada mais. */

function usuario(req: Request): AuthUser {
  return req.user as AuthUser
}

function idParam(req: Request): string {
  const { id } = req.params
  return Array.isArray(id) ? id[0] : id
}

/** Erro de domínio vira `{ error }` com o status; o resto sobe para o handler. */
function tratar(res: Response, next: NextFunction, err: unknown): void {
  if (err instanceof KanbanError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

/** GET /api/kanban */
export async function getQuadro(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json(await listarQuadro())
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/kanban/colunas */
export async function postColuna(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(201).json({ coluna: await criarColuna(req.body ?? {}) })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PATCH /api/kanban/colunas/:id */
export async function patchColuna(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json({ coluna: await editarColuna(idParam(req), req.body ?? {}) })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/kanban/colunas/:id */
export async function deleteColuna(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json({ coluna: await excluirColuna(idParam(req)) })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/kanban/cartoes */
export async function postCartao(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(201).json({ cartao: await criarCartao(usuario(req), req.body ?? {}) })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PATCH /api/kanban/cartoes/:id */
export async function patchCartao(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json({ cartao: await editarCartao(idParam(req), req.body ?? {}) })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/kanban/cartoes/:id/mover */
export async function postMover(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json({ cartao: await moverCartao(idParam(req), req.body ?? {}) })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/kanban/cartoes/:id/concluir */
export async function postConcluir(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json({ cartao: await concluirCartao(idParam(req)) })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/kanban/cartoes/:id */
export async function deleteCartao(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json({ cartao: await excluirCartao(idParam(req)) })
  } catch (err) {
    tratar(res, next, err)
  }
}
