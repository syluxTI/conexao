import type { NextFunction, Request, Response } from 'express'
import type { AuthUser } from '../../types'
import { FeedbackPdiError } from './feedbackPdi.service'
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
} from './a360.service'

/** Controller da avaliação 360: traduz HTTP ⇄ domínio. */

function usuario(req: Request): AuthUser {
  return req.user as AuthUser
}

function tratar(res: Response, next: NextFunction, err: unknown): void {
  if (err instanceof FeedbackPdiError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

/** GET /api/feedback-pdi/a360/ciclo — o ciclo aberto, se houver. */
export async function getCiclo(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(200).json({ ciclo: await cicloAberto() })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/feedback-pdi/a360/ciclos (RH) */
export async function postCiclo(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const ciclo = await abrirCiclo(usuario(req), (req.body ?? {}) as Record<string, unknown>)
    res.status(201).json({ ciclo })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/feedback-pdi/a360/ciclos/fechar (RH) */
export async function postFecharCiclo(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await fecharCiclo()
    res.status(200).json({ ok: true })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/feedback-pdi/a360/respostas — a própria avaliação. */
export async function postResposta(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    // Repassa o retorno: o `equipe: true` é o que a tela confere.
    res.status(201).json(await enviarResposta(usuario(req), (req.body ?? {}) as Record<string, unknown>))
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/feedback-pdi/a360/consolidado — agregado, conforme o papel. */
export async function getConsolidado(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(200).json({ consolidado: await consolidado(usuario(req)) })
  } catch (err) {
    tratar(res, next, err)
  }
}

/**
 * GET /api/feedback-pdi/a360/lideres[?mes=AAAA-MM] — "Liderança por líder" (RH).
 *
 * A resposta traz `lideres`, `meses` (as opções do seletor) e `respondentes`
 * (quantas pessoas avaliaram no recorte). `mes` ausente = o ciclo inteiro.
 */
export async function getLideres(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const mes = typeof req.query.mes === 'string' ? req.query.mes : ''
    res.status(200).json(await liderancaPorLider(usuario(req), mes))
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/feedback-pdi/a360/respondentes — quem já respondeu (RH). */
export async function getRespondentes(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(200).json({ respondentes: await respondentes(usuario(req)) })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/feedback-pdi/a360/relatorio?userId= — relatório individual (RH). */
export async function getRelatorio(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const alvoId = typeof req.query.userId === 'string' ? req.query.userId : ''
    res.status(200).json({ relatorio: await relatorioColaborador(usuario(req), alvoId) })
  } catch (err) {
    tratar(res, next, err)
  }
}

/**
 * GET /api/feedback-pdi/a360/lideres/:liderId/respostas[?mes=] — quem opinou (RH).
 *
 * O `mes` é o mesmo da lista: aberto sob um recorte, o detalhe tem que mostrar
 * as avaliações daquele mês, e não as do ciclo inteiro.
 */
export async function getOpinioesDoLider(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const liderId = typeof req.params.liderId === 'string' ? req.params.liderId : ''
    const mes = typeof req.query.mes === 'string' ? req.query.mes : ''
    res.status(200).json({ avaliacoes: await opinioesSobreLider(usuario(req), liderId, mes) })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/feedback-pdi/a360/auto — autoavaliação de cada respondente (RH). */
export async function getAutoavaliacoes(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(200).json({ autoavaliacoes: await autoavaliacoesDoCiclo(usuario(req)) })
  } catch (err) {
    tratar(res, next, err)
  }
}
