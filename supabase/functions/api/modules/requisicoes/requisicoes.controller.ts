import { respostaErro } from '../../_shared/errors.ts'
import { lerJson } from '../../_shared/multipart.ts'
import type { AppContext, AuthUser } from '../../_shared/types.ts'
import {
  RequisicoesError,
  aprovarRequisicao,
  criarRequisicao,
  enviarRequisicao,
  reprovarRequisicao,
  editarRascunho,
  descartarRascunho,
} from './requisicoes.service.ts'

/**
 * Controller da Requisição de Pessoal: traduz HTTP ⇄ domínio.
 * Valida a FORMA do input; a regra e a autorização ficam no service.
 */

function usuario(c: AppContext): AuthUser {
  return c.get('user')
}

function idParam(c: AppContext): string {
  return c.req.param('id') ?? ''
}

/**
 * Erros de domínio viram `{ error }`; quando faltam CAMPOS, vai junto
 * `problemas` — o formulário tem cinco blocos, e devolver uma pendência por
 * tentativa faria o gestor reenviá-lo cinco vezes.
 */
function tratar(c: AppContext, err: unknown): Response {
  if (err instanceof RequisicoesError) {
    if (err.problemas != null) {
      return c.json({ error: err.message, problemas: err.problemas }, 400)
    }
    return respostaErro(c, err)
  }
  throw err
}

/** POST /api/requisicoes (líder/RH/C-Level) — abre rascunho ou já envia. */
export async function postRequisicao(c: AppContext): Promise<Response> {
  try {
    return c.json({ requisicao: await criarRequisicao(usuario(c), await lerJson(c)) }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/requisicoes/:id/enviar — do rascunho para a fila. */
export async function postEnviar(c: AppContext): Promise<Response> {
  try {
    return c.json({ requisicao: await enviarRequisicao(usuario(c), idParam(c)) }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/requisicoes/:id/aprovar — a alçada da vez assina. */
export async function postAprovar(c: AppContext): Promise<Response> {
  try {
    const requisicao = await aprovarRequisicao(usuario(c), idParam(c), await lerJson(c))
    return c.json({ requisicao }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/requisicoes/:id/reprovar — encerra, com motivo. */
export async function postReprovar(c: AppContext): Promise<Response> {
  try {
    const requisicao = await reprovarRequisicao(usuario(c), idParam(c), await lerJson(c))
    return c.json({ requisicao }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PUT /api/requisicoes/:id — reescreve um rascunho (dono, só enquanto rascunho). */
export async function putRequisicao(c: AppContext): Promise<Response> {
  try {
    const requisicao = await editarRascunho(usuario(c), idParam(c), await lerJson(c))
    return c.json({ requisicao }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/requisicoes/:id/descartar — joga fora um rascunho (não apaga). */
export async function postDescartar(c: AppContext): Promise<Response> {
  try {
    const requisicao = await descartarRascunho(usuario(c), idParam(c))
    return c.json({ requisicao }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}
