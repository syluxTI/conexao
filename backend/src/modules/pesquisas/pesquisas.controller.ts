import type { NextFunction, Request, Response } from 'express'
import type { AuthUser } from '../../types'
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
} from './pesquisas.service'

/**
 * Controller do módulo Pesquisas: traduz HTTP ⇄ domínio.
 * Valida a FORMA do input; a regra de negócio e a autorização ficam no service.
 */

/** req.user garantido pelo requireAuth — helper para o TypeScript. */
function usuario(req: Request): AuthUser {
  return req.user as AuthUser
}

/** Param :id da rota (o Express tipa como string | string[]). */
function idParam(req: Request): string {
  const { id } = req.params
  return Array.isArray(id) ? id[0] : id
}

/** Erros de domínio viram `{ error }` com o status certo; o resto vai ao errorHandler. */
function tratar(res: Response, next: NextFunction, err: unknown): void {
  if (err instanceof PesquisasError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

/** POST /api/pesquisas (RH) */
export async function postPesquisa(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const pesquisa = await criarPesquisa(usuario(req), req.body ?? {})
    res.status(201).json(pesquisa)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PUT /api/pesquisas/:id (RH) */
export async function putPesquisa(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const pesquisa = await atualizarPesquisa(usuario(req), idParam(req), req.body ?? {})
    res.status(200).json(pesquisa)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/pesquisas/:id (RH) */
export async function deletePesquisa(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    await excluirPesquisa(usuario(req), idParam(req))
    res.status(200).json({ ok: true })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/pesquisas/:id/responder (qualquer autenticado, responde para SI) */
export async function postResponder(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const resposta = await responderPesquisa(usuario(req), idParam(req), req.body ?? {})
    res.status(201).json(resposta)
  } catch (err) {
    tratar(res, next, err)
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
export async function postConvites(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const envio = await enviarConvitesDaPesquisa(usuario(req), idParam(req), req.body ?? {})
    res.status(200).json(envio)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/pesquisas/:id/resultados (RH/C-Level) */
/** GET /api/pesquisas/:id/colaboradores — a lista da pergunta "Colaboradores" (0142). */
export async function getColaboradores(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const colaboradores = await colaboradoresDaPesquisa(usuario(req), idParam(req))
    res.status(200).json({ colaboradores })
  } catch (err) {
    tratar(res, next, err)
  }
}

export async function getResultados(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const resultados = await resultadosPesquisa(usuario(req), idParam(req))
    res.status(200).json(resultados)
  } catch (err) {
    tratar(res, next, err)
  }
}

export async function getRespostas(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(200).json(await respostasIndividuais(usuario(req), idParam(req)))
  } catch (err) {
    tratar(res, next, err)
  }
}

export async function deleteResposta(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { respostaId } = req.params
    await excluirResposta(usuario(req), idParam(req), Array.isArray(respostaId) ? respostaId[0] : respostaId)
    res.status(204).send()
  } catch (err) {
    tratar(res, next, err)
  }
}

export async function getFotoDoRanking(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.status(200).json(await fotoDoRanking(idParam(req)))
  } catch (err) {
    tratar(res, next, err)
  }
}
