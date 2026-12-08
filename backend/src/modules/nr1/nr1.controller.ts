import type { NextFunction, Request, Response } from 'express'
import {
  Nr1Error,
  agregadoNr1,
  atualizarCiclo,
  atualizarPlano,
  criarCiclo,
  criarPlano,
  excluirPlano,
  responderNr1,
} from './nr1.service'

/**
 * Controller do módulo NR-1: traduz HTTP ⇄ domínio.
 *
 * ⚠️ ANONIMATO: no POST /responder o requireAuth é APENAS porteiro. Deste
 * controller sai para o service somente o id do usuário (para a tabela de
 * PARTICIPAÇÃO, separada) e o CONTEÚDO da resposta — que é gravada SEM
 * user_id. Nunca logue `req.user`, `req.ip` ou headers neste fluxo.
 */

/** Param :id da rota (o Express tipa como string | string[]). */
function idParam(req: Request): string {
  const { id } = req.params
  return Array.isArray(id) ? id[0] : id
}

/** Erros de domínio viram `{ error }` com o status certo; o resto vai ao errorHandler. */
function tratar(res: Response, next: NextFunction, err: unknown): void {
  if (err instanceof Nr1Error) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

/** POST /api/nr1/responder (qualquer funcionário) — autoavaliação anônima. */
export async function postResponder(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    // Extrai APENAS o conteúdo — a identidade vai só à participação (anti-dupla).
    const { setor, vinculo, respostas } = (req.body ?? {}) as Record<string, unknown>
    const recibo = await responderNr1(req.user!.id, { setor, vinculo, respostas })
    res.status(201).json(recibo)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/nr1/agregado?ciclo=… (líder/RH/C-Level) — só totais com k-anonimato. */
export async function getAgregado(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { ciclo } = req.query
    const agregado = await agregadoNr1(Array.isArray(ciclo) ? ciclo[0] : ciclo)
    res.status(200).json(agregado)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/nr1/ciclos (RH) — abre um novo ciclo. */
export async function postCiclo(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const resultado = await criarCiclo(req.user!, req.body ?? {})
    res.status(201).json(resultado)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PUT /api/nr1/ciclos/:id (RH) — encerra/reabre o ciclo. */
export async function putCiclo(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const resultado = await atualizarCiclo(idParam(req), req.body ?? {})
    res.status(200).json(resultado)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/nr1/plano (RH) — cria medida do plano de ação. */
export async function postPlano(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const resultado = await criarPlano(req.body ?? {})
    res.status(201).json(resultado)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PUT /api/nr1/plano/:id (RH) — atualiza medida do plano de ação. */
export async function putPlano(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const resultado = await atualizarPlano(idParam(req), req.body ?? {})
    res.status(200).json(resultado)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/nr1/plano/:id (RH) — remove medida do plano de ação. */
export async function deletePlano(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await excluirPlano(idParam(req))
    res.status(200).json({ ok: true })
  } catch (err) {
    tratar(res, next, err)
  }
}
