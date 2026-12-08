import type { NextFunction, Request, Response } from 'express'
import type { AuthUser } from '../../types'
import { PesquisasError } from './pesquisas.service'
import {
  encerrarMinhaSaida,
  encerrarSaida,
  entrevistaDoConvite,
  formularioDaSaida,
  gerarConviteSaida,
  minhaSaida,
  responderMinhaSaida,
  responderSaida,
  revogarConviteSaida,
  saidaPublica,
  salvarAnotacoes,
} from './saida.service'

/**
 * Controller do link de saída: traduz HTTP ⇄ domínio.
 * A regra (quem é dono do link, o que revoga o quê) fica toda no service.
 */

function usuario(req: Request): AuthUser {
  return req.user as AuthUser
}

/** Um param da rota (o Express tipa como string | string[]). */
function param(req: Request, nome: string): string {
  const valor = req.params[nome]
  return Array.isArray(valor) ? (valor[0] ?? '') : (valor ?? '')
}

function tratar(res: Response, next: NextFunction, err: unknown): void {
  if (err instanceof PesquisasError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

/** POST /api/pesquisas/:id/convites-saida (RH) — gera o link de uma pessoa. */
export async function postConviteSaida(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const criado = await gerarConviteSaida(usuario(req).id, param(req, 'id'), req.body ?? {})
    res.status(201).json(criado)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/pesquisas/convites-saida/:conviteId (RH) — cancela um link. */
export async function deleteConviteSaida(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    await revogarConviteSaida(param(req, 'conviteId'))
    res.status(204).send()
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/public/saida/:token — o mínimo, para a tela de login do link. */
export async function getSaidaPublica(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.status(200).json(await saidaPublica(param(req, 'token')))
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/saida-form/:token (autenticado) — o questionário, para o dono. */
export async function getFormularioSaida(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.status(200).json(await formularioDaSaida(usuario(req), param(req, 'token')))
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/saida-form/:token/responder (autenticado) — grava as respostas. */
export async function postResponderSaida(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.status(201).json(await responderSaida(usuario(req), param(req, 'token'), req.body ?? {}))
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/saida-form/:token/encerrar (autenticado) — revoga o acesso. */
export async function postEncerrarSaida(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.status(200).json(await encerrarSaida(usuario(req), param(req, 'token')))
  } catch (err) {
    tratar(res, next, err)
  }
}

/*
 * A SEGUNDA PORTA (0117): quem foi desligado pela ficha e entrou pelo login.
 * Sem token — o convite é o da própria sessão, e o service confere o estado.
 */

/** GET /api/saida-form/minha — o questionário de quem está de saída. */
export async function getMinhaSaida(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(200).json(await minhaSaida(usuario(req)))
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/saida-form/minha/responder — grava as respostas. */
export async function postResponderMinhaSaida(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.status(201).json(await responderMinhaSaida(usuario(req), req.body ?? {}))
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/saida-form/minha/encerrar — revoga o acesso de vez. */
export async function postEncerrarMinhaSaida(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.status(200).json(await encerrarMinhaSaida(usuario(req)))
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/pesquisas/convites-saida/:conviteId/entrevista (RH, C-Level) */
export async function getEntrevista(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(200).json(await entrevistaDoConvite(param(req, 'conviteId')))
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PUT /api/pesquisas/convites-saida/:conviteId/anotacoes (RH) */
export async function putAnotacoes(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const anotacoes = await salvarAnotacoes(usuario(req).id, param(req, 'conviteId'), req.body ?? {})
    res.status(200).json({ anotacoes })
  } catch (err) {
    tratar(res, next, err)
  }
}
