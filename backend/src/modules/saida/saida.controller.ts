import type { NextFunction, Request, Response } from 'express'
import type { AuthUser } from '../../types'
import {
  abrirChecklist,
  acrescentarItem,
  atualizarItemModelo,
  criarItemModelo,
  desativarItemModelo,
  listarChecklist,
  listarEquipamentos,
  listarModelo,
  marcarItem,
  SaidaError,
} from './saida.service'

/** Controllers do módulo Saída — traduzem HTTP ↔ service e nada mais. */

function usuario(req: Request): AuthUser {
  return req.user as AuthUser
}

function idParam(req: Request): string {
  const { id } = req.params
  return Array.isArray(id) ? id[0] : id
}

function userIdParam(req: Request): string {
  const { userId } = req.params
  return Array.isArray(userId) ? userId[0] : userId
}

/** Erro de domínio vira `{ error }` com o status; o resto sobe para o handler. */
function tratar(res: Response, next: NextFunction, err: unknown): void {
  if (err instanceof SaidaError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

/** GET /api/saida/modelo (RH/C-Level) */
export async function getModelo(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const itens = await listarModelo(req.query.inativos === 'true')
    res.json({ itens })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/saida/modelo (RH) */
export async function postModelo(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const item = await criarItemModelo(req.body ?? {})
    res.status(201).json({ item })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PUT /api/saida/modelo/:id (RH) */
export async function putModelo(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const item = await atualizarItemModelo(idParam(req), req.body ?? {})
    res.json({ item })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/saida/modelo/:id (RH) — desativa, não apaga. */
export async function deleteModelo(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await desativarItemModelo(idParam(req))
    res.status(204).end()
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/saida/:userId (RH/C-Level/financeiro) — o checklist e os equipamentos. */
export async function getSaida(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const userId = userIdParam(req)
    const [itens, equipamentos] = await Promise.all([
      listarChecklist(userId),
      listarEquipamentos(userId),
    ])
    res.json({ itens, equipamentos })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/saida/:userId/abrir (RH) */
export async function postAbrir(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const itens = await abrirChecklist(userIdParam(req))
    res.json({ itens })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/saida/:userId/itens (RH) — etapa avulsa desta saída. */
export async function postItem(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const item = await acrescentarItem(userIdParam(req), req.body ?? {})
    res.status(201).json({ item })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PATCH /api/saida/itens/:id (RH) */
export async function patchItem(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const item = await marcarItem(usuario(req), idParam(req), req.body ?? {})
    res.json({ item })
  } catch (err) {
    tratar(res, next, err)
  }
}
