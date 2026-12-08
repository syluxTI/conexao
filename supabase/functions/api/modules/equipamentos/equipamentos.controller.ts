import { respostaErro } from '../../_shared/errors.ts'
import { lerArquivo, lerCorpoComArquivo, lerJson } from '../../_shared/multipart.ts'
import type { AppContext, AuthUser } from '../../_shared/types.ts'
import {
  anexarTermo,
  atualizar,
  EquipamentosError,
  excluir,
  listar,
  registrar,
  termoSignedUrl,
} from './equipamentos.service.ts'

/** Controllers do Controle de equipamentos — traduzem HTTP ↔ service e nada mais. */

function usuario(c: AppContext): AuthUser {
  return c.get('user')
}

function idParam(c: AppContext): string {
  return c.req.param('id') ?? ''
}

/** Erro de domínio vira `{ error }` com o status; o resto sobe para o app.onError. */
function tratar(c: AppContext, err: unknown): Response {
  if (err instanceof EquipamentosError) return respostaErro(c, err)
  throw err
}

/** GET /api/equipamentos */
export async function getEquipamentos(c: AppContext): Promise<Response> {
  try {
    return c.json(await listar())
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/equipamentos (multipart: campos + `termo` opcional) */
export async function postEquipamento(c: AppContext): Promise<Response> {
  try {
    const { body, file } = await lerCorpoComArquivo(c, 'termo')
    const equipamento = await registrar(usuario(c), body, file)
    return c.json({ equipamento }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PATCH /api/equipamentos/:id */
export async function patchEquipamento(c: AppContext): Promise<Response> {
  try {
    const equipamento = await atualizar(usuario(c), idParam(c), await lerJson(c))
    return c.json({ equipamento })
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/equipamentos/:id/termo (multipart: `termo`) */
export async function postTermo(c: AppContext): Promise<Response> {
  try {
    const equipamento = await anexarTermo(idParam(c), await lerArquivo(c, 'termo'))
    return c.json({ equipamento })
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/equipamentos/:id/termo — signed URL de 5 min. */
export async function getTermo(c: AppContext): Promise<Response> {
  try {
    return c.json(await termoSignedUrl(idParam(c)))
  } catch (err) {
    return tratar(c, err)
  }
}

/**
 * DELETE /api/equipamentos/:id
 *
 * 200 com corpo, e não 204: o `apiFetch` do frontend lê JSON de toda resposta
 * de sucesso, e um 204 vazio viraria erro na tela depois de apagar.
 */
export async function deleteEquipamento(c: AppContext): Promise<Response> {
  try {
    await excluir(idParam(c))
    return c.json({ ok: true })
  } catch (err) {
    return tratar(c, err)
  }
}
