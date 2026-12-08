import type { NextFunction, Request, Response } from 'express'
import type { AuthUser } from '../../types'
import {
  FeedbackPdiError,
  anexarNaMeta,
  anexoDaMetaSignedUrl,
  atualizarMeta,
  atualizarPdi,
  comentarPdi,
  criarFeedback,
  criarMeta,
  criarPdi,
} from './feedbackPdi.service'
import { analisarMetas } from './relatorioMetas.service'

/**
 * Controller do módulo Feedback & PDI: traduz HTTP ⇄ domínio.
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
  if (err instanceof FeedbackPdiError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

/** POST /api/feedback-pdi/feedbacks (líder/RH/C-Level) */
export async function postFeedback(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const feedback = await criarFeedback(usuario(req), req.body ?? {})
    res.status(201).json({ feedback })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/feedback-pdi/pdi (líder/RH/C-Level) */
export async function postPdi(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const pdi = await criarPdi(usuario(req), req.body ?? {})
    res.status(201).json(pdi)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PUT /api/feedback-pdi/pdi/:id (líder/RH/C-Level) */
export async function putPdi(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const pdi = await atualizarPdi(usuario(req), idParam(req), req.body ?? {})
    res.status(200).json(pdi)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PATCH /api/feedback-pdi/pdi/:id/comentario (apenas o DONO do plano) */
export async function patchComentario(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const comentario =
      typeof req.body?.comentario === 'string' && req.body.comentario.trim() !== ''
        ? req.body.comentario.trim()
        : null
    const plano = await comentarPdi(usuario(req), idParam(req), comentario)
    res.status(200).json({ plano })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/feedback-pdi/metas (líder/RH/C-Level) */
export async function postMeta(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const meta = await criarMeta(usuario(req), req.body ?? {})
    res.status(201).json({ meta })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PATCH /api/feedback-pdi/metas/:id (líder/RH/C-Level) */
export async function patchMeta(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const meta = await atualizarMeta(usuario(req), idParam(req), req.body ?? {})
    res.status(200).json({ meta })
  } catch (err) {
    tratar(res, next, err)
  }
}

/**
 * POST /api/feedback-pdi/metas/:id/anexo (líder/RH/C-Level)
 *
 * Anexa ou SUBSTITUI o arquivo da meta. Rota separada da criação: a meta nasce
 * sem anexo no caminho mais comum, e a evidência costuma chegar depois.
 */
export async function postAnexoDaMeta(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const meta = await anexarNaMeta(usuario(req), idParam(req), req.file)
    res.status(200).json({ meta })
  } catch (err) {
    tratar(res, next, err)
  }
}

/**
 * GET /api/feedback-pdi/metas/:id/anexo
 *
 * Sem `requireRole` na rota, de propósito: quem baixa é quem LÊ a meta, e o
 * dono dela é um colaborador comum. Quem confere é o service.
 */
export async function getAnexoDaMeta(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const resultado = await anexoDaMetaSignedUrl(usuario(req), idParam(req))
    res.status(200).json(resultado)
  } catch (err) {
    tratar(res, next, err)
  }
}

/**
 * POST /api/feedback-pdi/metas/relatorio (líder/RH/C-Level)
 *
 * Devolve a ANÁLISE do relatório de metas, escrita pela IA. Sem corpo: as metas
 * são lidas no servidor, com o escopo do próprio usuário — ver o comentário do
 * `relatorioMetas.service`. A tela monta o PDF com os dados que já tem.
 *
 * 200 mesmo quando a análise não sai (`analise: null`): o relatório é
 * apresentável só com os números, e um botão que dá erro no meio de uma reunião
 * é pior que um relatório sem comentário.
 */
export async function postRelatorioMetas(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { analise } = await analisarMetas(usuario(req))
    res.json({ analise })
  } catch (err) {
    tratar(res, next, err)
  }
}
