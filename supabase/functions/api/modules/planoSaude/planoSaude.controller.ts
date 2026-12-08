import { respostaErro } from '../../_shared/errors.ts'
import { lerJson } from '../../_shared/multipart.ts'
import type { AppContext, AuthUser } from '../../_shared/types.ts'
import {
  PlanoSaudeError,
  definirStatusAdesao,
  removerAdesao,
  salvarAdesao,
} from './planoSaude.service.ts'

/**
 * Controller do módulo Plano de saúde: traduz HTTP ⇄ domínio.
 * Valida a FORMA do input; a regra de negócio fica no service.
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
  if (err instanceof PlanoSaudeError) return respostaErro(c, err)
  throw err
}

/**
 * POST /api/plano-saude/adesao — o PRÓPRIO colaborador envia/atualiza a adesão.
 * O user_id do body é IGNORADO: o dono é sempre c.get('user').id.
 */
export async function postAdesao(c: AppContext): Promise<Response> {
  try {
    const body = await lerJson(c)
    const resultado = await salvarAdesao(usuario(c), {
      email: body.email,
      nascimento: body.nascimento,
      celular: body.celular,
      vinculo: body.vinculo,
      vinculo_outro: body.vinculo_outro,
      abertura_cnpj: body.abertura_cnpj,
      cnpj: body.cnpj,
      estado_civil: body.estado_civil,
      produto: body.produto,
      produto_outro: body.produto_outro,
      confirmado: body.confirmado,
      dependentes: body.dependentes,
    })
    return c.json(resultado, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PUT /api/plano-saude/adesao/:id/status (RH/C-Level) */
export async function putStatus(c: AppContext): Promise<Response> {
  try {
    const adesao = await definirStatusAdesao(usuario(c), idParam(c), await lerJson(c))
    return c.json({ adesao }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/plano-saude/adesao/:id — dono OU RH/C-Level. */
export async function deleteAdesao(c: AppContext): Promise<Response> {
  try {
    await removerAdesao(usuario(c), idParam(c))
    return c.json({ ok: true }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}
