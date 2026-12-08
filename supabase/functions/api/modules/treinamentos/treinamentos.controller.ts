import { respostaErro } from '../../_shared/errors.ts'
import { lerJson } from '../../_shared/multipart.ts'
import type { AppContext, AuthUser } from '../../_shared/types.ts'
import {
  TreinamentosError,
  criarTreinamento,
  editarTreinamento,
  removerTreinamento,
} from './treinamentos.service.ts'

/**
 * Controller do módulo Treinamentos: traduz HTTP ⇄ domínio.
 * Valida a FORMA do input; a regra de negócio fica no service.
 */

/** c.get('user') garantido pelo requireAuth — helper para simetria com o Express. */
function usuario(c: AppContext): AuthUser {
  return c.get('user')
}

/** Param :id da rota. */
function idParam(c: AppContext): string {
  return c.req.param('id') ?? ''
}

/** Erros de domínio viram `{ error }` com o status certo; o resto vai ao app.onError. */
function tratar(c: AppContext, err: unknown): Response {
  if (err instanceof TreinamentosError) return respostaErro(c, err)
  throw err
}

/** POST /api/treinamentos (líder/RH/C-Level) — cria um treinamento no catálogo. */
export async function postTreinamento(c: AppContext): Promise<Response> {
  try {
    const treinamento = await criarTreinamento(usuario(c), await lerJson(c))
    return c.json({ treinamento }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PUT /api/treinamentos/:id (líder/RH/C-Level) — edita os campos presentes. */
export async function putTreinamento(c: AppContext): Promise<Response> {
  try {
    const treinamento = await editarTreinamento(idParam(c), await lerJson(c))
    return c.json({ treinamento }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/treinamentos/:id (líder/RH/C-Level) — remove do catálogo. */
export async function deleteTreinamento(c: AppContext): Promise<Response> {
  try {
    await removerTreinamento(idParam(c))
    return c.json({ ok: true }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}
