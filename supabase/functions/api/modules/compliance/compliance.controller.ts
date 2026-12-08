import { respostaErro } from '../../_shared/errors.ts'
import { lerJson } from '../../_shared/multipart.ts'
import type { AppContext, AuthUser } from '../../_shared/types.ts'
import {
  ComplianceError,
  aceitarPolitica,
  criarPolitica,
  editarPolitica,
  publicarVersao,
} from './compliance.service.ts'

/**
 * Controller do módulo Compliance: traduz HTTP ⇄ domínio.
 * Valida a FORMA do input; a regra de negócio e a autorização ficam no service.
 */

/** c.get('user') garantido pelo requireAuth. */
function usuario(c: AppContext): AuthUser {
  return c.get('user')
}

/** Param :id da rota. */
function idParam(c: AppContext): string {
  return c.req.param('id') ?? ''
}

/** Erros de domínio viram `{ error }` com o status certo; o resto vai ao app.onError. */
function tratar(c: AppContext, err: unknown): Response {
  if (err instanceof ComplianceError) return respostaErro(c, err)
  throw err
}

/** POST /api/compliance/aceitar (qualquer autenticado, aceita para SI) */
export async function postAceitar(c: AppContext): Promise<Response> {
  try {
    const resultado = await aceitarPolitica(usuario(c), await lerJson(c))
    return c.json(resultado, resultado.ja_aceito ? 200 : 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/compliance/politicas (RH) */
export async function postPolitica(c: AppContext): Promise<Response> {
  try {
    const resultado = await criarPolitica(usuario(c), await lerJson(c))
    return c.json(resultado, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/compliance/politicas/:id/versao (RH) */
export async function postVersao(c: AppContext): Promise<Response> {
  try {
    const resultado = await publicarVersao(usuario(c), idParam(c), await lerJson(c))
    return c.json(resultado, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PUT /api/compliance/politicas/:id (RH) */
export async function putPolitica(c: AppContext): Promise<Response> {
  try {
    const politica = await editarPolitica(usuario(c), idParam(c), await lerJson(c))
    return c.json({ politica }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}
