import { respostaErro } from '../../_shared/errors.ts'
import { lerJson } from '../../_shared/multipart.ts'
import type { AppContext, AuthUser } from '../../_shared/types.ts'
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
} from './kanban.service.ts'

/** Controllers do Kanban do RH — traduzem HTTP ↔ service e nada mais. */

function usuario(c: AppContext): AuthUser {
  return c.get('user')
}

function idParam(c: AppContext): string {
  return c.req.param('id') ?? ''
}

/** Erro de domínio vira `{ error }` com o status; o resto sobe para o app.onError. */
function tratar(c: AppContext, err: unknown): Response {
  if (err instanceof KanbanError) return respostaErro(c, err)
  throw err
}

/** GET /api/kanban */
export async function getQuadro(c: AppContext): Promise<Response> {
  try {
    return c.json(await listarQuadro())
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/kanban/colunas */
export async function postColuna(c: AppContext): Promise<Response> {
  try {
    return c.json({ coluna: await criarColuna(await lerJson(c)) }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PATCH /api/kanban/colunas/:id */
export async function patchColuna(c: AppContext): Promise<Response> {
  try {
    return c.json({ coluna: await editarColuna(idParam(c), await lerJson(c)) })
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/kanban/colunas/:id */
export async function deleteColuna(c: AppContext): Promise<Response> {
  try {
    return c.json({ coluna: await excluirColuna(idParam(c)) })
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/kanban/cartoes */
export async function postCartao(c: AppContext): Promise<Response> {
  try {
    return c.json({ cartao: await criarCartao(usuario(c), await lerJson(c)) }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PATCH /api/kanban/cartoes/:id */
export async function patchCartao(c: AppContext): Promise<Response> {
  try {
    return c.json({ cartao: await editarCartao(idParam(c), await lerJson(c)) })
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/kanban/cartoes/:id/mover */
export async function postMover(c: AppContext): Promise<Response> {
  try {
    return c.json({ cartao: await moverCartao(idParam(c), await lerJson(c)) })
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/kanban/cartoes/:id/concluir */
export async function postConcluir(c: AppContext): Promise<Response> {
  try {
    return c.json({ cartao: await concluirCartao(idParam(c)) })
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/kanban/cartoes/:id */
export async function deleteCartao(c: AppContext): Promise<Response> {
  try {
    return c.json({ cartao: await excluirCartao(idParam(c)) })
  } catch (err) {
    return tratar(c, err)
  }
}
