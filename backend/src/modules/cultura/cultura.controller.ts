import type { NextFunction, Request, Response } from 'express'
import type { AuthUser } from '../../types'
import {
  CulturaError,
  type ArquivoUpload,
  arquivoSignedUrl,
  atualizarBandeira,
  removerBandeira,
  bandeiraSignedUrl,
  salvarAvaliacaoSquad,
  criarDocumento,
  criarSquad,
  criarTrilha,
  editarDocumento,
  editarSquad,
  editarTrilha,
  listarEquipe,
  montarOrganograma,
  removerDocumento,
  removerSquad,
  removerTrilha,
} from './cultura.service'

/**
 * Controller do módulo Cultura organizacional: traduz HTTP ⇄ domínio.
 * Valida a FORMA do input; regra de negócio e validações ficam no service.
 * As listas de documentos e de trilhas/seções de onboarding NÃO passam por
 * aqui: o frontend lê direto no Supabase (RLS: todos os autenticados leem).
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
  if (err instanceof CulturaError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

/** POST /api/cultura/documentos (RH, multipart) — cria o documento + arquivo. */
export async function postDocumento(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const documento = await criarDocumento(
      usuario(req),
      req.body ?? {},
      req.file as ArquivoUpload | undefined,
    )
    res.status(201).json({ documento })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PUT /api/cultura/documentos/:id (RH, multipart) — edita; troca de arquivo opcional. */
export async function putDocumento(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const documento = await editarDocumento(
      idParam(req),
      req.body ?? {},
      req.file as ArquivoUpload | undefined,
    )
    res.status(200).json({ documento })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/cultura/documentos/:id (RH) — remove o documento + arquivo do Storage. */
export async function deleteDocumento(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await removerDocumento(idParam(req))
    res.status(200).json({ ok: true })
  } catch (err) {
    tratar(res, next, err)
  }
}

/**
 * GET /api/cultura/documentos/:id/arquivo (todos) — signed URL do arquivo (300s).
 * O service recebe o usuário: docs fora da categoria 'cultura' (cofre do módulo
 * Documentos) só saem por aqui para RH/C-Level — para os demais papéis é 404.
 */
export async function getArquivoSignedUrl(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const resultado = await arquivoSignedUrl(usuario(req), idParam(req))
    res.status(200).json(resultado)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/cultura/organograma (todos) — árvore derivada de profiles. */
export async function getOrganograma(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const resultado = await montarOrganograma()
    res.status(200).json(resultado)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/cultura/onboarding/trilhas (RH) — cria a trilha com as seções. */
export async function postTrilha(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const resultado = await criarTrilha(usuario(req), req.body ?? {})
    res.status(201).json(resultado)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PUT /api/cultura/onboarding/trilhas/:id (RH) — edita e SUBSTITUI as seções. */
export async function putTrilha(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const resultado = await editarTrilha(idParam(req), req.body ?? {})
    res.status(200).json(resultado)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/cultura/onboarding/trilhas/:id (RH) — remove trilha + seções. */
export async function deleteTrilha(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await removerTrilha(idParam(req))
    res.status(200).json({ ok: true })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/cultura/squads (RH, JSON) — cria a squad (uma por setor). */
export async function postSquad(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const squad = await criarSquad(usuario(req), req.body ?? {})
    res.status(201).json({ squad })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PUT /api/cultura/squads/:id (RH, JSON) — edita a identidade da squad. */
export async function putSquad(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const squad = await editarSquad(idParam(req), req.body ?? {})
    res.status(200).json({ squad })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/cultura/squads/:id (RH) — remove a squad + bandeira do Storage. */
export async function deleteSquad(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await removerSquad(idParam(req))
    res.status(200).json({ ok: true })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PUT /api/cultura/squads/:id/bandeira (RH, multipart) — troca a bandeira. */
export async function putBandeira(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const squad = await atualizarBandeira(idParam(req), req.file as ArquivoUpload | undefined)
    res.status(200).json({ squad })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/cultura/squads/:id/bandeira (RH) — tira a bandeira da squad. */
export async function deleteBandeira(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const squad = await removerBandeira(idParam(req))
    res.status(200).json({ squad })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/cultura/squads/:id/bandeira (todos) — signed URL da bandeira (300s). */
export async function getBandeiraSignedUrl(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const resultado = await bandeiraSignedUrl(idParam(req))
    res.status(200).json(resultado)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/cultura/equipe (todos) — recorte público de profiles; ?setor filtra. */
export async function getEquipe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { setor } = req.query
    const resultado = await listarEquipe(typeof setor === 'string' ? setor : null)
    res.status(200).json(resultado)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PUT /api/cultura/squads/:id/avaliacao (líder do setor ou RH) — avaliação do mês. */
export async function putAvaliacaoSquad(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const avaliacao = await salvarAvaliacaoSquad(usuario(req), idParam(req), (req.body ?? {}) as Record<string, unknown>)
    res.status(200).json({ avaliacao })
  } catch (err) {
    tratar(res, next, err)
  }
}
