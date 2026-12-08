import type { NextFunction, Request, Response } from 'express'
import type { AuthUser } from '../../types'
import { medidaPedida } from '../../lib/imagem'
import {
  CadastroError,
  type ArquivoUpload,
  anexarArquivoFicha,
  anexarFoto,
  arquivoFichaSignedUrl,
  atualizarPrestador,
  criarPrestador,
  definirMinimoGarantido,
  desligarPrestador,
  excluirPrestador,
  fotoSignedUrl,
  listarArquivosFicha,
  numeroDeDocumento,
  previaDaExclusao,
  removerArquivoFicha,
  redefinirSenha,
  reverterDesligamento,
} from './cadastro.service'

/**
 * Controller do módulo Cadastro: traduz HTTP ⇄ domínio.
 * Valida a FORMA do input; a regra de negócio fica no service.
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

/** Param :tipo da rota de documentos ('nda' | 'contrato'); o service valida o valor. */
function tipoParam(req: Request): string {
  const { tipo } = req.params
  return Array.isArray(tipo) ? tipo[0] : tipo
}

/** Erros de domínio viram `{ error }` com o status certo; o resto vai ao errorHandler. */
function tratar(res: Response, next: NextFunction, err: unknown): void {
  if (err instanceof CadastroError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

/** POST /api/cadastro/prestadores (RH) */
export async function postPrestador(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const resultado = await criarPrestador(req.body ?? {})
    res.status(201).json(resultado)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PUT /api/cadastro/prestadores/:id (RH) */
export async function putPrestador(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const prestador = await atualizarPrestador(idParam(req), req.body ?? {})
    res.status(200).json({ prestador })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/cadastro/prestadores/:id/desligar (RH) */
export async function postDesligar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const desligamento = await desligarPrestador(usuario(req), idParam(req), req.body ?? {})
    res.status(200).json({ desligamento })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/cadastro/prestadores/:id/reverter (RH) */
export async function postReverter(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await reverterDesligamento(idParam(req))
    res.status(200).json({ ok: true })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/cadastro/prestadores/:id/senha (RH) — gera nova senha, exibida uma vez. */
export async function postSenha(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const resultado = await redefinirSenha(idParam(req), req.body ?? {})
    res.status(200).json(resultado)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/cadastro/prestadores/:id/exclusao (RH) — o que a exclusão apagaria. */
export async function getPreviaExclusao(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const previa = await previaDaExclusao(idParam(req))
    res.status(200).json({ previa })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/cadastro/prestadores/:id (RH) — apaga a pessoa e os vínculos dela. */
export async function deletePrestador(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const exclusao = await excluirPrestador(idParam(req))
    res.status(200).json({ exclusao })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/cadastro/prestadores/:id/foto (RH, multipart) — anexa/troca a foto. */
export async function postFoto(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await anexarFoto(idParam(req), req.file as ArquivoUpload | undefined)
    res.status(200).json({ ok: true })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/cadastro/prestadores/:id/foto (RH/C-Level) — signed URL da foto (300s). */
export async function getFotoSignedUrl(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const resultado = await fotoSignedUrl(idParam(req), medidaPedida(req.query.medida, 'rostoGrande'))
    res.status(200).json(resultado)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PUT /api/cadastro/prestadores/:id/minimo-garantido (RH) */
export async function putMinimoGarantido(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const minimo = await definirMinimoGarantido(idParam(req), req.body ?? {})
    res.status(200).json({ minimo_garantido: minimo })
  } catch (err) {
    tratar(res, next, err)
  }
}

/* ─────────── Anexos do bloco 10 da ficha (documentos do prestador) ─────────── */

/** Param :arquivoId da rota. */
function arquivoIdParam(req: Request): string {
  const { arquivoId } = req.params
  return Array.isArray(arquivoId) ? arquivoId[0] : arquivoId
}

/** GET /api/cadastro/prestadores/:id/arquivos (RH/C-Level) */
export async function getArquivosFicha(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const arquivos = await listarArquivosFicha(idParam(req))
    res.status(200).json({ arquivos })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/cadastro/prestadores/:id/arquivos (RH, multipart) */
export async function postArquivoFicha(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const tipo = typeof req.body?.tipo === 'string' ? req.body.tipo : undefined
    const arquivo = await anexarArquivoFicha(
      idParam(req),
      tipo,
      req.file as ArquivoUpload | undefined,
      usuario(req).id,
    )
    res.status(201).json({ arquivo })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/cadastro/prestadores/:id/arquivos/:arquivoId (RH/C-Level) — signed URL. */
export async function getArquivoFichaUrl(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const resultado = await arquivoFichaSignedUrl(idParam(req), arquivoIdParam(req))
    res.status(200).json(resultado)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/cadastro/prestadores/:id/arquivos/:arquivoId (RH) */
export async function deleteArquivoFicha(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await removerArquivoFicha(idParam(req), arquivoIdParam(req))
    res.status(200).json({ ok: true })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/cadastro/prestadores/:id/documentos/:tipo (RH) — numera o documento. */
export async function postNumeroDocumento(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const numero = await numeroDeDocumento(idParam(req), tipoParam(req), usuario(req).id)
    res.status(200).json(numero)
  } catch (err) {
    tratar(res, next, err)
  }
}
