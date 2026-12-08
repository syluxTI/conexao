import { respostaErro } from '../../_shared/errors.ts'
import { lerCorpoComArquivo, lerJson } from '../../_shared/multipart.ts'
import type { AppContext, AuthUser } from '../../_shared/types.ts'
import {
  TestesError,
  anexarTeste,
  excluirAnexo,
  excluirResultado,
  listarAnexos,
  listarCompilado,
  responderTestePublico,
  salvarResultado,
} from './testes.service.ts'

/**
 * Controller do módulo Testes comportamentais: traduz HTTP ⇄ domínio.
 * Valida a FORMA do input; a regra de negócio e a autorização ficam no service.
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
  if (err instanceof TestesError) return respostaErro(c, err)
  throw err
}

/** POST /api/testes/resultado (o próprio usuário) */
export async function postResultado(c: AppContext): Promise<Response> {
  try {
    const resultado = await salvarResultado(usuario(c), await lerJson(c))
    return c.json({ resultado }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/testes/resultado/:id (dono do resultado ou RH/C-Level) */
export async function deleteResultado(c: AppContext): Promise<Response> {
  try {
    const resultado = await excluirResultado(usuario(c), idParam(c))
    return c.json({ resultado }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/testes/anexos (RH) — multipart: user_id, teste, arquivo */
export async function postAnexo(c: AppContext): Promise<Response> {
  try {
    const { body, file } = await lerCorpoComArquivo(c, 'arquivo')
    const anexo = await anexarTeste(usuario(c), body, file)
    return c.json({ anexo }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/testes/anexos/:userId (dono, líder direto ou RH/C-Level) */
export async function getAnexos(c: AppContext): Promise<Response> {
  try {
    const anexos = await listarAnexos(usuario(c), c.req.param('userId') ?? '')
    return c.json({ anexos }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/testes/anexos/:id (RH) */
export async function deleteAnexo(c: AppContext): Promise<Response> {
  try {
    return c.json({ anexo: await excluirAnexo(idParam(c)) }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/testes/compilado (todos os autenticados) */
export async function getCompilado(c: AppContext): Promise<Response> {
  try {
    return c.json(await listarCompilado(usuario(c)), 200)
  } catch (err) {
    return tratar(c, err)
  }
}

export async function postRespostaPublica(c: AppContext): Promise<Response> {
  try {
    const resposta = await responderTestePublico({ ...(await lerJson(c)), teste: c.req.param('teste') ?? '' })
    return c.json({ ok: true, id: resposta.id }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}
