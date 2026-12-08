import type { NextFunction, Request, Response } from 'express'
import type { AuthUser } from '../../types'
import {
  RequisicoesError,
  aprovarRequisicao,
  criarRequisicao,
  enviarRequisicao,
  reprovarRequisicao,
  editarRascunho,
  descartarRascunho,
} from './requisicoes.service'

/**
 * Controller da Requisição de Pessoal: traduz HTTP ⇄ domínio.
 * Valida a FORMA do input; a regra e a autorização ficam no service.
 */

function usuario(req: Request): AuthUser {
  return req.user as AuthUser
}

function idParam(req: Request): string {
  const { id } = req.params
  return Array.isArray(id) ? id[0] : id
}

/**
 * Erros de domínio viram `{ error }`; quando faltam CAMPOS, vai junto
 * `problemas` — o formulário tem cinco blocos, e devolver uma pendência por
 * tentativa faria o gestor reenviá-lo cinco vezes.
 */
function tratar(res: Response, next: NextFunction, err: unknown): void {
  if (err instanceof RequisicoesError) {
    res.status(err.status).json({ error: err.message, problemas: err.problemas })
    return
  }
  next(err)
}

/** POST /api/requisicoes (líder/RH/C-Level) — abre rascunho ou já envia. */
export async function postRequisicao(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(201).json({ requisicao: await criarRequisicao(usuario(req), req.body ?? {}) })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/requisicoes/:id/enviar — do rascunho para a fila. */
export async function postEnviar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(200).json({ requisicao: await enviarRequisicao(usuario(req), idParam(req)) })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/requisicoes/:id/aprovar — a alçada da vez assina. */
export async function postAprovar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const requisicao = await aprovarRequisicao(usuario(req), idParam(req), req.body ?? {})
    res.status(200).json({ requisicao })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/requisicoes/:id/reprovar — encerra, com motivo. */
export async function postReprovar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const requisicao = await reprovarRequisicao(usuario(req), idParam(req), req.body ?? {})
    res.status(200).json({ requisicao })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PUT /api/requisicoes/:id — reescreve um rascunho (dono, só enquanto rascunho). */
export async function putRequisicao(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const requisicao = await editarRascunho(usuario(req), idParam(req), req.body ?? {})
    res.status(200).json({ requisicao })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/requisicoes/:id/descartar — joga fora um rascunho (não apaga). */
export async function postDescartar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const requisicao = await descartarRascunho(usuario(req), idParam(req))
    res.status(200).json({ requisicao })
  } catch (err) {
    tratar(res, next, err)
  }
}
