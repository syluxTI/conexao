import { respostaErro } from '../../_shared/errors.ts'
import { lerJson } from '../../_shared/multipart.ts'
import type { AppContext } from '../../_shared/types.ts'
import {
  Nr1Error,
  agregadoNr1,
  atualizarCiclo,
  atualizarPlano,
  criarCiclo,
  criarPlano,
  excluirPlano,
  responderNr1,
} from './nr1.service.ts'

/**
 * Controller do módulo NR-1: traduz HTTP ⇄ domínio.
 *
 * ⚠️ ANONIMATO: no POST /responder o requireAuth é APENAS porteiro. Deste
 * controller sai para o service somente o id do usuário (para a tabela de
 * PARTICIPAÇÃO, separada) e o CONTEÚDO da resposta — que é gravada SEM
 * user_id. Nunca logue `c.get('user')`, IP ou headers neste fluxo.
 */

/** Param :id da rota. */
function idParam(c: AppContext): string {
  return c.req.param('id') ?? ''
}

/** Erros de domínio viram `{ error }` com o status certo; o resto vai ao app.onError. */
function tratar(c: AppContext, err: unknown): Response {
  if (err instanceof Nr1Error) return respostaErro(c, err)
  throw err
}

/** POST /api/nr1/responder (qualquer funcionário) — autoavaliação anônima. */
export async function postResponder(c: AppContext): Promise<Response> {
  try {
    // Extrai APENAS o conteúdo — a identidade vai só à participação (anti-dupla).
    const { setor, vinculo, respostas } = await lerJson(c)
    const recibo = await responderNr1(c.get('user').id, { setor, vinculo, respostas })
    return c.json(recibo, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/nr1/agregado?ciclo=… (líder/RH/C-Level) — só totais com k-anonimato. */
export async function getAgregado(c: AppContext): Promise<Response> {
  try {
    const ciclo = c.req.query('ciclo')
    const agregado = await agregadoNr1(ciclo)
    return c.json(agregado, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/nr1/ciclos (RH) — abre um novo ciclo. */
export async function postCiclo(c: AppContext): Promise<Response> {
  try {
    const resultado = await criarCiclo(c.get('user'), await lerJson(c))
    return c.json(resultado, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PUT /api/nr1/ciclos/:id (RH) — encerra/reabre o ciclo. */
export async function putCiclo(c: AppContext): Promise<Response> {
  try {
    const resultado = await atualizarCiclo(idParam(c), await lerJson(c))
    return c.json(resultado, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/nr1/plano (RH) — cria medida do plano de ação. */
export async function postPlano(c: AppContext): Promise<Response> {
  try {
    const resultado = await criarPlano(await lerJson(c))
    return c.json(resultado, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PUT /api/nr1/plano/:id (RH) — atualiza medida do plano de ação. */
export async function putPlano(c: AppContext): Promise<Response> {
  try {
    const resultado = await atualizarPlano(idParam(c), await lerJson(c))
    return c.json(resultado, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/nr1/plano/:id (RH) — remove medida do plano de ação. */
export async function deletePlano(c: AppContext): Promise<Response> {
  try {
    await excluirPlano(idParam(c))
    return c.json({ ok: true }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}
