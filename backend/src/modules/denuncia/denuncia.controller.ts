import type { NextFunction, Request, Response } from 'express'
import { DenunciaError, acompanharDenuncia, atualizarDenuncia, criarDenuncia } from './denuncia.service'

/**
 * Controller do módulo Canal de denúncia: traduz HTTP ⇄ domínio.
 *
 * ⚠️ ANONIMATO: este controller NUNCA lê `req.user`, `req.ip` ou headers para
 * repassar ao service — o requireAuth é APENAS porteiro (garante que quem envia
 * é funcionário). Ao service vão somente os campos de CONTEÚDO do relato.
 */

/** Param :id da rota (o Express tipa como string | string[]). */
function idParam(req: Request): string {
  const { id } = req.params
  return Array.isArray(id) ? id[0] : id
}

/** Erros de domínio viram `{ error }` com o status certo; o resto vai ao errorHandler. */
function tratar(res: Response, next: NextFunction, err: unknown): void {
  if (err instanceof DenunciaError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

/** POST /api/denuncia (qualquer funcionário) — registra o relato anônimo. */
export async function postDenuncia(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    // Extrai APENAS o conteúdo — nada de identidade chega ao service.
    const { tema, area, ocorrencia_texto, descricao } = (req.body ?? {}) as Record<string, unknown>
    const recibo = await criarDenuncia({ tema, area, ocorrencia_texto, descricao })
    res.status(201).json(recibo)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/denuncia/acompanhar?protocolo=… — andamento com campos limitados. */
export async function getAcompanhar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { protocolo } = req.query
    const denuncia = await acompanharDenuncia(Array.isArray(protocolo) ? protocolo[0] : protocolo)
    res.status(200).json(denuncia)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PATCH /api/denuncia/:id (RH/C-Level) — atualiza status e/ou resposta. */
export async function patchDenuncia(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const denuncia = await atualizarDenuncia(idParam(req), req.body ?? {})
    res.status(200).json({ denuncia })
  } catch (err) {
    tratar(res, next, err)
  }
}
