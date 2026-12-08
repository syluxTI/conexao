import type { NextFunction, Request, Response } from 'express'
import type { AuthUser } from '../../types'
import {
  VagasError,
  type ArquivoCv,
  criarCandidatura,
  criarFichaDeTalento,
  criarVaga,
  cvSignedUrl,
  decidirCandidatoEntregue,
  editarVaga,
  moverParaTalentos,
  registrarCandidatoEntregue,
  removerCandidatoEntregue,
  removerCandidatura,
  removerVaga,
  vagaPublica,
} from './vagas.service'

/**
 * Controller do módulo Vagas: traduz HTTP ⇄ domínio.
 *
 * As rotas públicas (vaga pública e candidatura) NÃO têm req.user e nada de
 * identidade é repassado ao service — só o que o candidato preencheu + o CV.
 * Valida a FORMA do input; regra de negócio e validações ficam no service.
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
  if (err instanceof VagasError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

/** POST /api/vagas (RH/C-Level) — cria a vaga. */
export async function postVaga(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const vaga = await criarVaga(usuario(req), req.body ?? {})
    res.status(201).json({ vaga })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PUT /api/vagas/:id (RH/C-Level) — edita a vaga. */
export async function putVaga(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const vaga = await editarVaga(idParam(req), req.body ?? {})
    res.status(200).json({ vaga })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/vagas/:id (RH/C-Level) — remove a vaga. */
export async function deleteVaga(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await removerVaga(idParam(req))
    res.status(200).json({ ok: true })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/public/vagas/:id (PÚBLICO) — recorte da vaga aberta para o candidato. */
export async function getVagaPublica(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const vaga = await vagaPublica(idParam(req))
    res.status(200).json({ vaga })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/public/candidaturas (PÚBLICO, multipart) — registra a candidatura + CV. */
export async function postCandidatura(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    // Extrai APENAS o que o candidato preencheu — nada de IP/headers ao service.
    const { vaga_id, nome, email, whatsapp, area } = (req.body ?? {}) as Record<string, unknown>
    const resultado = await criarCandidatura(
      { vaga_id, nome, email, whatsapp, area },
      req.file as ArquivoCv | undefined,
    )
    res.status(201).json(resultado)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/vagas/candidaturas/:id/cv (RH/C-Level) — signed URL do currículo (120s). */
export async function getCvSignedUrl(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const resultado = await cvSignedUrl(idParam(req))
    res.status(200).json(resultado)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/vagas/candidaturas/:id (RH/C-Level) — remove candidatura + CV do Storage. */
export async function deleteCandidatura(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await removerCandidatura(idParam(req))
    res.status(200).json({ ok: true })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/vagas/candidatos-entregues (RH/C-Level) — registra a entrega. */
export async function postCandidatoEntregue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const candidato = await registrarCandidatoEntregue(req.user as AuthUser, req.body ?? {})
    res.status(201).json({ candidato })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PATCH /api/vagas/candidatos-entregues/:id (RH/C-Level) — aprova, reprova ou reverte. */
export async function patchCandidatoEntregue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const candidato = await decidirCandidatoEntregue(req.user as AuthUser, idParam(req), req.body ?? {})
    res.status(200).json({ candidato })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/vagas/candidatos-entregues/:id (RH/C-Level) — remove o registro. */
export async function deleteCandidatoEntregue(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await removerCandidatoEntregue(idParam(req))
    res.status(200).json({ ok: true })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/public/banco-talentos (PÚBLICO) — currículo sem vaga. */
export async function postBancoTalentos(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    // Mesma lista curta da candidatura: só o que a pessoa preencheu, e sem
    // vaga_id — quem manda no destino é a rota, não o corpo.
    const { nome, email, whatsapp, area } = (req.body ?? {}) as Record<string, unknown>
    const resultado = await criarFichaDeTalento(
      { nome, email, whatsapp, area },
      req.file as ArquivoCv | undefined,
    )
    res.status(201).json(resultado)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/vagas/candidaturas/:id/para-talentos (RH/C-Level). */
export async function postParaTalentos(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await moverParaTalentos(idParam(req))
    res.status(200).json({ ok: true })
  } catch (err) {
    tratar(res, next, err)
  }
}
