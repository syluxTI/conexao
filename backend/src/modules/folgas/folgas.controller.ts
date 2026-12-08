import type { NextFunction, Request, Response } from 'express'
import type { AuthUser } from '../../types'
import {
  FolgasError,
  type NovaAusencia,
  aprovar,
  calcularSaldo,
  cancelar,
  criarRetroativo,
  criarSolicitacao,
  recusar,
  removerRetroativo,
  retirarDoCalendario,
  vencimentosRecesso,
} from './folgas.service'
import {
  atualizarEvento,
  criarEvento,
  mostrarAniversario,
  ocultarAniversario,
  removerEvento,
} from './agenda.service'

/**
 * Controller do módulo Folgas & recessos: traduz HTTP ⇄ domínio.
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
  if (err instanceof FolgasError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

function extrairAusencia(body: Record<string, unknown>): NovaAusencia {
  return {
    tipo: body.tipo as NovaAusencia['tipo'],
    data_inicio: typeof body.data_inicio === 'string' ? body.data_inicio : '',
    data_fim: typeof body.data_fim === 'string' ? body.data_fim : '',
    periodo: (body.periodo as NovaAusencia['periodo']) ?? null,
    motivo: typeof body.motivo === 'string' && body.motivo.trim() !== '' ? body.motivo.trim() : null,
  }
}

/** POST /api/folgas */
export async function postSolicitacao(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const ausencia = await criarSolicitacao(usuario(req), extrairAusencia(req.body ?? {}))
    res.status(201).json({ ausencia })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/folgas/:id/aprovar */
export async function postAprovar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const ausencia = await aprovar(usuario(req), idParam(req))
    res.status(200).json({ ausencia })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/folgas/:id/recusar */
export async function postRecusar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const justificativa =
      typeof req.body?.justificativa === 'string' ? req.body.justificativa.trim() : ''
    if (!justificativa) {
      res.status(400).json({ error: 'Informe a justificativa da recusa.' })
      return
    }
    const ausencia = await recusar(usuario(req), idParam(req), justificativa)
    res.status(200).json({ ausencia })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/folgas/:id/cancelar */
export async function postCancelar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const ausencia = await cancelar(usuario(req), idParam(req))
    res.status(200).json({ ausencia })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/folgas/retroativo (RH/C-Level) */
export async function postRetroativo(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    // Aceita `user_id` (uma pessoa) ou `user_ids` (o "Todos os colaboradores"
    // do original). O formato antigo continua valendo: a rota já existia.
    const corpo = req.body ?? {}
    const lista = Array.isArray(corpo.user_ids)
      ? corpo.user_ids.filter((v: unknown): v is string => typeof v === 'string')
      : typeof corpo.user_id === 'string'
        ? [corpo.user_id]
        : []
    if (lista.length === 0) {
      res.status(400).json({ error: 'Informe o user_id do colaborador da ausência retroativa.' })
      return
    }
    const ausencias = await criarRetroativo(usuario(req), lista, extrairAusencia(corpo))
    // `ausencia` no singular segue no corpo para não quebrar quem já consumia.
    res.status(201).json({ ausencias, ausencia: ausencias[0] })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/folgas/retroativo/:id */
export async function deleteRetroativo(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await removerRetroativo(idParam(req))
    // `{ ok: true }` e não 204: o `apiFetch` do frontend faz `res.json()` em
    // toda resposta de sucesso, e um corpo vazio o faz estourar
    // "Unexpected end of JSON input" DEPOIS de a exclusão já ter acontecido —
    // a linha some do banco e a tela acusa erro. Todas as outras rotas do
    // projeto devolvem JSON; esta acompanha.
    res.json({ ok: true })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/folgas/recessos */
export async function getRecessos(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json({ recessos: await vencimentosRecesso(usuario(req)) })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/folgas/saldo?userId= */
export async function getSaldo(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = usuario(req)
    const alvoId = typeof req.query.userId === 'string' && req.query.userId !== '' ? req.query.userId : user.id
    const saldo = await calcularSaldo(user, alvoId)
    res.status(200).json(saldo)
  } catch (err) {
    tratar(res, next, err)
  }
}

/* ─────────────────────── Agenda do mapa do time (RH) ───────────────────── */

/** POST /api/folgas/agenda (RH) — cria um evento do calendário. */
export async function postEventoAgenda(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const evento = await criarEvento(usuario(req), (req.body ?? {}) as Record<string, unknown>)
    res.status(201).json({ evento })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/folgas/agenda/:id (RH) — remove um evento do calendário. */
export async function deleteEventoAgenda(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(200).json(await removerEvento(idParam(req)))
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PATCH /api/folgas/agenda/:id (RH) — edita um evento do calendário. */
export async function patchEventoAgenda(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const evento = await atualizarEvento(idParam(req), (req.body ?? {}) as Record<string, unknown>)
    res.status(200).json({ evento })
  } catch (err) {
    tratar(res, next, err)
  }
}

/* ────────────── Os outros dois chips do dia, no mapa do time ───────────── */

/**
 * DELETE /api/folgas/ausencia/:id (RH) — tira uma ausência do mapa.
 *
 * Devolve o `modo` que o service escolheu ('removida' ou 'cancelada'): a tela
 * precisa dele para dizer o que aconteceu de verdade com a linha, porque o
 * desfecho depende da origem da ausência e não do que o RH clicou.
 */
export async function deleteAusenciaDoCalendario(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(200).json(await retirarDoCalendario(idParam(req)))
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/folgas/aniversario/:id/ocultar (RH) — tira um aniversário do mapa. */
export async function postOcultarAniversario(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(200).json(await ocultarAniversario(usuario(req), idParam(req)))
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/folgas/aniversario/:id/ocultar (RH) — devolve o aniversário ao mapa. */
export async function deleteOcultarAniversario(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(200).json(await mostrarAniversario(idParam(req)))
  } catch (err) {
    tratar(res, next, err)
  }
}
