import { respostaErro } from '../../_shared/errors.ts'
import { lerJson } from '../../_shared/multipart.ts'
import type { AppContext, AuthUser } from '../../_shared/types.ts'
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
} from './checklist.service.ts'

/** Controllers dos Checklists do RH — traduzem HTTP ↔ service e nada mais. */

function usuario(c: AppContext): AuthUser {
  return c.get('user')
}

function idParam(c: AppContext): string {
  return c.req.param('id') ?? ''
}

/** Erro de domínio vira `{ error }` com o status; o resto sobe para o app.onError. */
function tratar(c: AppContext, err: unknown): Response {
  if (err instanceof ChecklistError) return respostaErro(c, err)
  throw err
}

/** GET /api/checklists */
export async function getPainel(c: AppContext): Promise<Response> {
  try {
    return c.json(await listarPainel(), 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/checklists */
export async function postChecklist(c: AppContext): Promise<Response> {
  try {
    return c.json({ checklist: await criarChecklist(usuario(c), await lerJson(c)) }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PATCH /api/checklists/:id */
export async function patchChecklist(c: AppContext): Promise<Response> {
  try {
    return c.json({ checklist: await editarChecklist(idParam(c), await lerJson(c)) }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/checklists/:id */
export async function deleteChecklist(c: AppContext): Promise<Response> {
  try {
    await excluirChecklist(idParam(c))
    return c.body(null, 204)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/checklists/:id/itens */
export async function postItem(c: AppContext): Promise<Response> {
  try {
    return c.json({ checklist: await adicionarItem(idParam(c), await lerJson(c)) }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PATCH /api/checklists/itens/:id */
export async function patchItem(c: AppContext): Promise<Response> {
  try {
    return c.json({ checklist: await editarItem(usuario(c), idParam(c), await lerJson(c)) }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/checklists/itens/:id/mover */
export async function postMoverItem(c: AppContext): Promise<Response> {
  try {
    return c.json({ checklist: await moverItem(idParam(c), await lerJson(c)) }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/checklists/itens/:id */
export async function deleteItem(c: AppContext): Promise<Response> {
  try {
    return c.json({ checklist: await excluirItem(idParam(c)) }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/checklists/:id/modelo */
export async function postModelo(c: AppContext): Promise<Response> {
  try {
    return c.json({ modelo: await salvarComoModelo(idParam(c), await lerJson(c)) }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/checklists/modelos/:id */
export async function deleteModelo(c: AppContext): Promise<Response> {
  try {
    await excluirModelo(idParam(c))
    return c.body(null, 204)
  } catch (err) {
    return tratar(c, err)
  }
}
