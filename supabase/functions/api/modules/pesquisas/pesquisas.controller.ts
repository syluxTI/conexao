import { respostaErro } from '../../_shared/errors.ts'
import { lerJson } from '../../_shared/multipart.ts'
import type { AppContext, AuthUser } from '../../_shared/types.ts'
import {
  PesquisasError,
  atualizarPesquisa,
  criarPesquisa,
  enviarConvitesDaPesquisa,
  excluirPesquisa,
  responderPesquisa,
  resultadosPesquisa,
  colaboradoresDaPesquisa,
  excluirResposta,
  respostasIndividuais,
  fotoDoRanking,
} from './pesquisas.service.ts'

/**
 * Controller do módulo Pesquisas: traduz HTTP ⇄ domínio.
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
  if (err instanceof PesquisasError) return respostaErro(c, err)
  throw err
}

/** POST /api/pesquisas (RH) */
export async function postPesquisa(c: AppContext): Promise<Response> {
  try {
    const pesquisa = await criarPesquisa(usuario(c), await lerJson(c))
    return c.json(pesquisa, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PUT /api/pesquisas/:id (RH) */
export async function putPesquisa(c: AppContext): Promise<Response> {
  try {
    const pesquisa = await atualizarPesquisa(usuario(c), idParam(c), await lerJson(c))
    return c.json(pesquisa, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/pesquisas/:id (RH) */
export async function deletePesquisa(c: AppContext): Promise<Response> {
  try {
    await excluirPesquisa(usuario(c), idParam(c))
    return c.json({ ok: true }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/pesquisas/:id/responder (qualquer autenticado, responde para SI) */
export async function postResponder(c: AppContext): Promise<Response> {
  try {
    const resposta = await responderPesquisa(usuario(c), idParam(c), await lerJson(c))
    return c.json(resposta, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/**
 * POST /api/pesquisas/:id/convites (RH) — manda o link do formulário por
 * e-mail às pessoas escolhidas na tela.
 *
 * 200, e não 201: nada é criado. O corpo é um RELATÓRIO — quantos foram, para
 * onde e por que cada um que não foi ficou de fora —, e a tela precisa dele
 * inteiro: "enviei para 28 de 31" sem a lista dos três deixa o RH sem saber a
 * quem avisar à mão.
 */
export async function postConvites(c: AppContext): Promise<Response> {
  try {
    const envio = await enviarConvitesDaPesquisa(usuario(c), idParam(c), await lerJson(c))
    return c.json(envio, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/pesquisas/:id/resultados (RH/C-Level) */
/** GET /api/pesquisas/:id/colaboradores — a lista da pergunta "Colaboradores" (0142). */
export async function getColaboradores(c: AppContext): Promise<Response> {
  try {
    const colaboradores = await colaboradoresDaPesquisa(usuario(c), idParam(c))
    return c.json({ colaboradores }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

export async function getResultados(c: AppContext): Promise<Response> {
  try {
    const resultados = await resultadosPesquisa(usuario(c), idParam(c))
    return c.json(resultados, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

export async function getRespostas(c: AppContext): Promise<Response> {
  try {
    return c.json(await respostasIndividuais(usuario(c), idParam(c)), 200)
  } catch (err) {
    return tratar(c, err)
  }
}

export async function deleteResposta(c: AppContext): Promise<Response> {
  try {
    await excluirResposta(usuario(c), idParam(c), c.req.param('respostaId') ?? '')
    return c.body(null, 204)
  } catch (err) {
    return tratar(c, err)
  }
}

export async function getFotoDoRanking(c: AppContext): Promise<Response> {
  try {
    return c.json(await fotoDoRanking(idParam(c)), 200)
  } catch (err) {
    return tratar(c, err)
  }
}
