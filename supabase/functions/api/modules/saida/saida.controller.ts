import { respostaErro } from '../../_shared/errors.ts'
import { lerJson } from '../../_shared/multipart.ts'
import type { AppContext, AuthUser } from '../../_shared/types.ts'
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
} from './saida.service.ts'

/** Controllers do módulo Saída — traduzem HTTP ↔ service e nada mais. */

function usuario(c: AppContext): AuthUser {
  return c.get('user')
}

function idParam(c: AppContext): string {
  return c.req.param('id') ?? ''
}

function userIdParam(c: AppContext): string {
  return c.req.param('userId') ?? ''
}

/** Erro de domínio vira `{ error }` com o status; o resto sobe para o app.onError. */
function tratar(c: AppContext, err: unknown): Response {
  if (err instanceof SaidaError) return respostaErro(c, err)
  throw err
}

/** GET /api/saida/modelo (RH/C-Level) */
export async function getModelo(c: AppContext): Promise<Response> {
  try {
    const itens = await listarModelo(c.req.query('inativos') === 'true')
    return c.json({ itens })
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/saida/modelo (RH) */
export async function postModelo(c: AppContext): Promise<Response> {
  try {
    const item = await criarItemModelo(await lerJson(c))
    return c.json({ item }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PUT /api/saida/modelo/:id (RH) */
export async function putModelo(c: AppContext): Promise<Response> {
  try {
    const item = await atualizarItemModelo(idParam(c), await lerJson(c))
    return c.json({ item })
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/saida/modelo/:id (RH) — desativa, não apaga. */
export async function deleteModelo(c: AppContext): Promise<Response> {
  try {
    await desativarItemModelo(idParam(c))
    return c.body(null, 204)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/saida/:userId (RH/C-Level/financeiro) — o checklist e os equipamentos. */
export async function getSaida(c: AppContext): Promise<Response> {
  try {
    const userId = userIdParam(c)
    const [itens, equipamentos] = await Promise.all([
      listarChecklist(userId),
      listarEquipamentos(userId),
    ])
    return c.json({ itens, equipamentos })
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/saida/:userId/abrir (RH) */
export async function postAbrir(c: AppContext): Promise<Response> {
  try {
    const itens = await abrirChecklist(userIdParam(c))
    return c.json({ itens })
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/saida/:userId/itens (RH) — etapa avulsa desta saída. */
export async function postItem(c: AppContext): Promise<Response> {
  try {
    const item = await acrescentarItem(userIdParam(c), await lerJson(c))
    return c.json({ item }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PATCH /api/saida/itens/:id (RH) */
export async function patchItem(c: AppContext): Promise<Response> {
  try {
    const item = await marcarItem(usuario(c), idParam(c), await lerJson(c))
    return c.json({ item })
  } catch (err) {
    return tratar(c, err)
  }
}
