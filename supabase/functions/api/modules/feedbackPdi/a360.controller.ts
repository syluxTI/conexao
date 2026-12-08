import { respostaErro } from '../../_shared/errors.ts'
import { lerJson } from '../../_shared/multipart.ts'
import type { AppContext, AuthUser } from '../../_shared/types.ts'
import { FeedbackPdiError } from './feedbackPdi.service.ts'
import {
  abrirCiclo,
  autoavaliacoesDoCiclo,
  cicloAberto,
  consolidado,
  enviarResposta,
  fecharCiclo,
  liderancaPorLider,
  opinioesSobreLider,
  relatorioColaborador,
  respondentes,
} from './a360.service.ts'

/** Controller da avaliação 360: traduz HTTP ⇄ domínio. */

function usuario(c: AppContext): AuthUser {
  return c.get('user') as AuthUser
}

function tratar(c: AppContext, err: unknown): Response {
  if (err instanceof FeedbackPdiError) return respostaErro(c, err)
  throw err
}

/** GET /api/feedback-pdi/a360/ciclo — o ciclo aberto, se houver. */
export async function getCiclo(c: AppContext): Promise<Response> {
  try {
    return c.json({ ciclo: await cicloAberto() }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/feedback-pdi/a360/ciclos (RH) */
export async function postCiclo(c: AppContext): Promise<Response> {
  try {
    const ciclo = await abrirCiclo(usuario(c), await lerJson(c))
    return c.json({ ciclo }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/feedback-pdi/a360/ciclos/fechar (RH) */
export async function postFecharCiclo(c: AppContext): Promise<Response> {
  try {
    await fecharCiclo()
    return c.json({ ok: true }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/feedback-pdi/a360/respostas — a própria avaliação. */
export async function postResposta(c: AppContext): Promise<Response> {
  try {
    // Repassa o retorno: o `equipe: true` é o que a tela confere.
    return c.json(await enviarResposta(usuario(c), await lerJson(c)), 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/feedback-pdi/a360/consolidado — agregado, conforme o papel. */
export async function getConsolidado(c: AppContext): Promise<Response> {
  try {
    return c.json({ consolidado: await consolidado(usuario(c)) }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/**
 * GET /api/feedback-pdi/a360/lideres[?mes=AAAA-MM] — "Liderança por líder" (RH).
 *
 * A resposta traz `lideres`, `meses` (as opções do seletor) e `respondentes`
 * (quantas pessoas avaliaram no recorte). `mes` ausente = o ciclo inteiro.
 */
export async function getLideres(c: AppContext): Promise<Response> {
  try {
    return c.json(await liderancaPorLider(usuario(c), c.req.query('mes') ?? ''), 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/feedback-pdi/a360/respondentes — quem já respondeu (RH). */
export async function getRespondentes(c: AppContext): Promise<Response> {
  try {
    return c.json({ respondentes: await respondentes(usuario(c)) }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/feedback-pdi/a360/relatorio?userId= — relatório individual (RH). */
export async function getRelatorio(c: AppContext): Promise<Response> {
  try {
    const alvoId = c.req.query('userId') ?? ''
    return c.json({ relatorio: await relatorioColaborador(usuario(c), alvoId) }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/**
 * GET /api/feedback-pdi/a360/lideres/:liderId/respostas[?mes=] — quem opinou (RH).
 *
 * O `mes` é o mesmo da lista: aberto sob um recorte, o detalhe tem que mostrar
 * as avaliações daquele mês, e não as do ciclo inteiro.
 */
export async function getOpinioesDoLider(c: AppContext): Promise<Response> {
  try {
    const liderId = c.req.param('liderId') ?? ''
    return c.json(
      { avaliacoes: await opinioesSobreLider(usuario(c), liderId, c.req.query('mes') ?? '') },
      200,
    )
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/feedback-pdi/a360/auto — autoavaliação de cada respondente (RH). */
export async function getAutoavaliacoes(c: AppContext): Promise<Response> {
  try {
    return c.json({ autoavaliacoes: await autoavaliacoesDoCiclo(usuario(c)) }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}
