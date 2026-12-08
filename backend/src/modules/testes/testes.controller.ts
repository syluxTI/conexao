import type { NextFunction, Request, Response } from 'express'
import type { AuthUser } from '../../types'
import {
  TestesError,
  anexarTeste,
  excluirAnexo,
  excluirResultado,
  listarAnexos,
  listarCompilado,
  responderTestePublico,
  salvarResultado,
} from './testes.service'

/**
 * Controller do módulo Testes comportamentais: traduz HTTP ⇄ domínio.
 * Valida a FORMA do input; a regra de negócio e a autorização ficam no service.
 */

/** req.user garantido pelo requireAuth — helper para o TypeScript. */
function usuario(req: Request): AuthUser {
  return req.user as AuthUser
}

/** Param da rota (o Express tipa como string | string[]). */
function param(req: Request, nome: string): string {
  const valor = req.params[nome]
  return Array.isArray(valor) ? valor[0] : valor
}

function idParam(req: Request): string {
  return param(req, 'id')
}

/** Erros de domínio viram `{ error }` com o status certo; o resto vai ao errorHandler. */
function tratar(res: Response, next: NextFunction, err: unknown): void {
  if (err instanceof TestesError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

/** POST /api/testes/resultado (o próprio usuário) */
export async function postResultado(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const resultado = await salvarResultado(usuario(req), req.body ?? {})
    res.status(201).json({ resultado })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/testes/resultado/:id (dono do resultado ou RH/C-Level) */
export async function deleteResultado(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const resultado = await excluirResultado(usuario(req), idParam(req))
    res.status(200).json({ resultado })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/testes/anexos (RH) — multipart: user_id, teste, arquivo */
export async function postAnexo(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const anexo = await anexarTeste(usuario(req), req.body ?? {}, req.file)
    res.status(201).json({ anexo })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/testes/anexos/:userId (dono, líder direto ou RH/C-Level) */
export async function getAnexos(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(200).json({ anexos: await listarAnexos(usuario(req), param(req, 'userId')) })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/testes/anexos/:id (RH) */
export async function deleteAnexo(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(200).json({ anexo: await excluirAnexo(idParam(req)) })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/testes/compilado (todos os autenticados) */
export async function getCompilado(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(200).json(await listarCompilado(usuario(req)))
  } catch (err) {
    tratar(res, next, err)
  }
}

export async function postRespostaPublica(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const resposta = await responderTestePublico({ ...(req.body ?? {}), teste: param(req, 'teste') })
    res.status(201).json({ ok: true, id: resposta.id })
  } catch (err) {
    tratar(res, next, err)
  }
}
