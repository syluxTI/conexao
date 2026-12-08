import { respostaErro } from '../../_shared/errors.ts'
import { lerJson } from '../../_shared/multipart.ts'
import type { AppContext, AuthUser } from '../../_shared/types.ts'
import {
  PontoError,
  baterPonto,
  cancelarAjuste,
  decidirAjuste,
  definirTipoContrato,
  espelho,
  listarAjustes,
  listarClts,
  meuPonto,
  solicitarAjuste,
  salvarConfig,
  salvarRegistro,
} from './ponto.service.ts'

/**
 * Controller do módulo Ponto eletrônico: traduz HTTP ⇄ domínio.
 * Valida a FORMA do input; a regra de negócio fica no service.
 */

/** c.get('user') garantido pelo requireAuth — helper para simetria com o Express. */
function usuario(c: AppContext): AuthUser {
  return c.get('user')
}

/** Erros de domínio viram `{ error }` com o status certo; o resto vai ao app.onError. */
function tratar(c: AppContext, err: unknown): Response {
  if (err instanceof PontoError) return respostaErro(c, err)
  throw err
}

/** GET /api/ponto/clts (RH/C-Level) */
export async function getClts(c: AppContext): Promise<Response> {
  try {
    const clts = await listarClts()
    return c.json(clts, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PUT /api/ponto/tipo-contrato (RH) */
export async function putTipoContrato(c: AppContext): Promise<Response> {
  try {
    const ficha = await definirTipoContrato(await lerJson(c))
    return c.json({ ficha }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PUT /api/ponto/config (RH) */
export async function putConfig(c: AppContext): Promise<Response> {
  try {
    const config = await salvarConfig(await lerJson(c))
    return c.json({ config }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PUT /api/ponto/registros (RH) */
export async function putRegistro(c: AppContext): Promise<Response> {
  try {
    const registro = await salvarRegistro(usuario(c), await lerJson(c))
    return c.json({ registro }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/ponto/meu (qualquer autenticado) — o ponto de quem está logado. */
export async function getMeuPonto(c: AppContext): Promise<Response> {
  try {
    return c.json(await meuPonto(usuario(c)), 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/ponto/bater (o próprio CLT) — registra uma marcação, com a hora do servidor. */
export async function postBater(c: AppContext): Promise<Response> {
  try {
    return c.json(await baterPonto(usuario(c)), 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/ponto/espelho?mes=AAAA-MM[&user_id=] — o próprio; o de outra pessoa, RH/C-Level. */
export async function getEspelho(c: AppContext): Promise<Response> {
  try {
    return c.json(await espelho(usuario(c), c.req.query()), 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/ponto/ajustes[?status=&user_id=] — os seus; RH/C-Level veem os de todos. */
export async function getAjustes(c: AppContext): Promise<Response> {
  try {
    return c.json(await listarAjustes(usuario(c), c.req.query()), 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/ponto/ajustes — o CLT pede; o RH, com o user_id de outra pessoa, lança aprovado. */
export async function postAjuste(c: AppContext): Promise<Response> {
  try {
    return c.json({ ajuste: await solicitarAjuste(usuario(c), await lerJson(c)) }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/ponto/ajustes/:id/decidir (RH) */
export async function postDecidirAjuste(c: AppContext): Promise<Response> {
  try {
    return c.json({ ajuste: await decidirAjuste(usuario(c), c.req.param('id') ?? '', await lerJson(c)) }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/ponto/ajustes/:id/cancelar — quem pediu desiste do pedido pendente. */
export async function postCancelarAjuste(c: AppContext): Promise<Response> {
  try {
    return c.json({ ajuste: await cancelarAjuste(usuario(c), c.req.param('id') ?? '') }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}
