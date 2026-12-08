import type { NextFunction, Request, Response } from 'express'
import type { AuthUser } from '../../types'
import {
  SolidesError,
  aplicarImportacoes,
  arquivoSolidesSignedUrl,
  definirPessoa,
  descartarImportacao,
  importarRelatorioDe,
  listarCandidatos,
  listarImportacoes,
  receberImportacao,
  recasarPendentes,
  removerDiagnostico,
} from './solides.service'

/**
 * Controller da importação do Sólides: traduz HTTP ⇄ domínio.
 * Valida a FORMA do input; a regra e a autorização ficam no service.
 */

function usuario(req: Request): AuthUser {
  return req.user as AuthUser
}

function param(req: Request, nome: string): string {
  const v = req.params[nome]
  return Array.isArray(v) ? v[0] : v
}

function tratar(res: Response, next: NextFunction, err: unknown): void {
  if (err instanceof SolidesError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

/** GET /api/testes/solides/candidatos (RH) — pessoas a quem atribuir um relatório. */
export async function getCandidatos(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(200).json({ candidatos: await listarCandidatos() })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/testes/solides/importacoes (RH) — um PDF, lido e posto em estágio. */
export async function postImportacao(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const importacao = await receberImportacao(usuario(req), req.file)
    res.status(201).json({ importacao })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/testes/solides/importacoes (RH/C-Level) — a fila de revisão. */
export async function getImportacoes(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(200).json({ importacoes: await listarImportacoes() })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/testes/solides/importacoes/recasar (RH) — reavalia as pendentes. */
export async function postRecasar(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.status(200).json({ importacoes: await recasarPendentes() })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PUT /api/testes/solides/importacoes/:id/pessoa (RH) — o RH corrige o dono. */
export async function putPessoa(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const bruto = (req.body ?? {}).user_id
    const userId = typeof bruto === 'string' && bruto !== '' ? bruto : null
    res.status(200).json({ importacao: await definirPessoa(param(req, 'id'), userId) })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/testes/solides/importacoes/aplicar (RH) — grava os diagnósticos. */
export async function postAplicar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const bruto = (req.body ?? {}).itens
    if (!Array.isArray(bruto)) {
      throw new SolidesError(400, 'Envie `itens` como uma lista de { id, user_id }.')
    }
    const itens = bruto.map((i: { id?: unknown; user_id?: unknown }) => ({
      id: String(i?.id ?? ''),
      user_id: String(i?.user_id ?? ''),
    }))
    res.status(200).json({ resultados: await aplicarImportacoes(usuario(req), itens) })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/testes/solides/importacoes/:id (RH) — descarta a linha e o PDF. */
export async function deleteImportacao(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    await descartarImportacao(param(req, 'id'))
    res.status(204).send()
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/testes/solides/:userId/arquivo — signed URL do PDF (dono ou RH/C-Level). */
export async function getArquivoSolides(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    res.status(200).json(await arquivoSolidesSignedUrl(usuario(req), param(req, 'userId')))
  } catch (err) {
    tratar(res, next, err)
  }
}

/**
 * POST /api/testes/solides/:userId/arquivo (RH) — sobe o relatório de UMA
 * pessoa já sabendo de quem é. É o caminho da aba Feedback & PDI.
 */
export async function postRelatorioDe(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const resultado = await importarRelatorioDe(usuario(req), param(req, 'userId'), req.file)
    res.status(201).json({ resultado })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/testes/solides/:userId (RH) — tira o diagnóstico do colaborador. */
export async function deleteSolides(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await removerDiagnostico(param(req, 'userId'))
    res.status(204).send()
  } catch (err) {
    tratar(res, next, err)
  }
}
