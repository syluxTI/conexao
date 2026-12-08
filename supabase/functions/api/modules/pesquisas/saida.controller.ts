import { respostaErro } from '../../_shared/errors.ts'
import { lerJson } from '../../_shared/multipart.ts'
import type { AppContext, AuthUser } from '../../_shared/types.ts'
import { PesquisasError } from './pesquisas.service.ts'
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
} from './saida.service.ts'

/**
 * Controller do link de saída: traduz HTTP ⇄ domínio.
 * A regra (quem é dono do link, o que revoga o quê) fica toda no service.
 */

function usuario(c: AppContext): AuthUser {
  return c.get('user')
}

function param(c: AppContext, nome: string): string {
  return c.req.param(nome) ?? ''
}

function tratar(c: AppContext, err: unknown): Response {
  if (err instanceof PesquisasError) return respostaErro(c, err)
  throw err
}

/** POST /api/pesquisas/:id/convites-saida (RH) — gera o link de uma pessoa. */
export async function postConviteSaida(c: AppContext): Promise<Response> {
  try {
    const criado = await gerarConviteSaida(usuario(c).id, param(c, 'id'), await lerJson(c))
    return c.json(criado, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/pesquisas/convites-saida/:conviteId (RH) — cancela um link. */
export async function deleteConviteSaida(c: AppContext): Promise<Response> {
  try {
    await revogarConviteSaida(param(c, 'conviteId'))
    return c.json({ ok: true }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/public/saida/:token — o mínimo, para a tela de login do link. */
export async function getSaidaPublica(c: AppContext): Promise<Response> {
  try {
    return c.json(await saidaPublica(param(c, 'token')), 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/saida-form/:token (autenticado) — o questionário, para o dono. */
export async function getFormularioSaida(c: AppContext): Promise<Response> {
  try {
    return c.json(await formularioDaSaida(usuario(c), param(c, 'token')), 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/saida-form/:token/responder (autenticado) — grava as respostas. */
export async function postResponderSaida(c: AppContext): Promise<Response> {
  try {
    return c.json(await responderSaida(usuario(c), param(c, 'token'), await lerJson(c)), 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/saida-form/:token/encerrar (autenticado) — revoga o acesso. */
export async function postEncerrarSaida(c: AppContext): Promise<Response> {
  try {
    return c.json(await encerrarSaida(usuario(c), param(c, 'token')), 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/*
 * A SEGUNDA PORTA (0117): quem foi desligado pela ficha e entrou pelo login.
 * Sem token — o convite é o da própria sessão, e o service confere o estado.
 */

/** GET /api/saida-form/minha — o questionário de quem está de saída. */
export async function getMinhaSaida(c: AppContext): Promise<Response> {
  try {
    return c.json(await minhaSaida(usuario(c)), 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/saida-form/minha/responder — grava as respostas. */
export async function postResponderMinhaSaida(c: AppContext): Promise<Response> {
  try {
    return c.json(await responderMinhaSaida(usuario(c), await lerJson(c)), 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/saida-form/minha/encerrar — revoga o acesso de vez. */
export async function postEncerrarMinhaSaida(c: AppContext): Promise<Response> {
  try {
    return c.json(await encerrarMinhaSaida(usuario(c)), 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/pesquisas/convites-saida/:conviteId/entrevista (RH, C-Level) */
export async function getEntrevista(c: AppContext): Promise<Response> {
  try {
    return c.json(await entrevistaDoConvite(param(c, 'conviteId')), 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PUT /api/pesquisas/convites-saida/:conviteId/anotacoes (RH) */
export async function putAnotacoes(c: AppContext): Promise<Response> {
  try {
    const anotacoes = await salvarAnotacoes(usuario(c).id, param(c, 'conviteId'), await lerJson(c))
    return c.json({ anotacoes }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}
