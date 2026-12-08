import type { NextFunction, Request, Response } from 'express'
import type { AuthUser } from '../../types'
import {
  SolicitacoesError,
  aceitarCompra,
  alterarStatus,
  aprovarComoCro,
  aprovarSolicitacao,
  anexarComprovanteDePagamento,
  comprovanteSignedUrl,
  comprovantePagamentoSignedUrl,
  editarDiaria,
  editarNotaFiscal,
  enviarNotaFiscal,
  excluirSolicitacao,
  marcarRecebida,
  reprovarCompra,
  reprovarComoCro,
  reprovarSolicitacao,
  solicitarComissao,
  solicitarCompra,
  solicitarDiaria,
  solicitarDistrato,
  solicitarPremiacao,
  solicitarReembolso,
  type ArquivoUpload,
} from './solicitacoes.service'

/**
 * Controller do módulo Solicitações financeiras: traduz HTTP ⇄ domínio.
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

/**
 * `?indice=N` do anexo pedido — 0 quando ausente, e 400 quando não é índice.
 *
 * Aqui, e não no service: é a FORMA do input, que é o trabalho do controller.
 * Um 'abc' que virasse NaN chegaria ao service como "anexo nenhum" e sairia
 * como 404 — a resposta errada para um pedido mal formado.
 */
function indiceDaQuery(req: Request): number {
  const bruto = req.query.indice
  if (bruto == null) return 0
  const numero = Number(Array.isArray(bruto) ? bruto[0] : bruto)
  if (!Number.isInteger(numero) || numero < 0) {
    throw new SolicitacoesError(400, 'O índice do comprovante é inválido.')
  }
  return numero
}

/** Erros de domínio viram `{ error }` com o status certo; o resto vai ao errorHandler. */
function tratar(res: Response, next: NextFunction, err: unknown): void {
  if (err instanceof SolicitacoesError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

/** POST /api/solicitacoes/premiacoes (líder/RH/C-Level) */
export async function postPremiacao(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const solicitacao = await solicitarPremiacao(usuario(req), req.body ?? {})
    res.status(201).json({ solicitacao })
  } catch (err) {
    tratar(res, next, err)
  }
}

/**
 * POST /api/solicitacoes/reembolsos (líder/RH/C-Level) — multipart com os anexos.
 *
 * `req.files` no plural: a rota usa `.array('comprovante')` desde a 0104, e o
 * multer então preenche `files` e deixa `file` undefined. Ler o singular aqui
 * faria todo reembolso chegar ao service sem anexo nenhum.
 */
export async function postReembolso(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const solicitacao = await solicitarReembolso(
      usuario(req),
      req.body ?? {},
      req.files as ArquivoUpload[] | undefined,
    )
    res.status(201).json({ solicitacao })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/solicitacoes/diarias (líder/RH/C-Level) */
export async function postDiaria(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const solicitacao = await solicitarDiaria(usuario(req), req.body ?? {})
    res.status(201).json({ solicitacao })
  } catch (err) {
    tratar(res, next, err)
  }
}

/**
 * PATCH /api/solicitacoes/diarias/:id — corrige uma diária já lançada.
 *
 * JSON, sem arquivo: a diária não tem comprovante. Quem pode editar e o que a
 * edição faz com o caminho do CRO é `editarDiaria` que decide.
 */
export async function patchDiaria(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const solicitacao = await editarDiaria(usuario(req), idParam(req), req.body ?? {})
    res.status(200).json({ solicitacao })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/solicitacoes/distratos (RH) */
export async function postDistrato(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const solicitacao = await solicitarDistrato(usuario(req), req.body ?? {})
    res.status(201).json({ solicitacao })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/solicitacoes/notas-fiscais (qualquer autenticado, para SI) — multipart. */
export async function postNotaFiscal(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const solicitacao = await enviarNotaFiscal(
      usuario(req),
      req.body ?? {},
      req.file as ArquivoUpload | undefined,
    )
    res.status(201).json({ solicitacao })
  } catch (err) {
    tratar(res, next, err)
  }
}

/**
 * PATCH /api/solicitacoes/notas-fiscais/:id — multipart; o arquivo é opcional.
 * Quem pode editar qual nota é o service que decide.
 */
export async function patchNotaFiscal(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const solicitacao = await editarNotaFiscal(
      usuario(req),
      idParam(req),
      req.body ?? {},
      req.file as ArquivoUpload | undefined,
    )
    res.status(200).json({ solicitacao })
  } catch (err) {
    tratar(res, next, err)
  }
}

/**
 * GET /api/solicitacoes/:id/comprovante?indice=N — signed URL de 5 min.
 *
 * `indice` escolhe QUAL anexo (0104); ausente vale 0, que é o reembolso de um
 * arquivo só e toda nota fiscal. Quem autoriza é o service.
 */
export async function getComprovante(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const link = await comprovanteSignedUrl(usuario(req), idParam(req), indiceDaQuery(req))
    res.status(200).json(link)
  } catch (err) {
    tratar(res, next, err)
  }
}

/**
 * POST /api/solicitacoes/:id/comprovante-pagamento (RH e Financeiro) — multipart
 * com o recibo de que o pagamento saiu.
 *
 * `req.files` no plural, como no reembolso: a rota usa `.array('comprovante')`,
 * e o multer então preenche `files` e deixa `file` undefined — ler o singular
 * faria todo anexo chegar ao service como "nenhum arquivo".
 *
 * O nome do campo é `comprovante`, o mesmo do reembolso, e isto não confunde
 * nada: o que separa os dois é a ROTA, e usar um nome diferente obrigaria quem
 * lê a tela a lembrar qual campo pertence a qual upload.
 */
export async function postComprovantePagamento(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const solicitacao = await anexarComprovanteDePagamento(
      usuario(req),
      idParam(req),
      req.files as ArquivoUpload[] | undefined,
    )
    res.status(200).json({ solicitacao })
  } catch (err) {
    tratar(res, next, err)
  }
}

/**
 * GET /api/solicitacoes/:id/comprovante-pagamento?indice=N — signed URL de 5 min.
 *
 * `indice` escolhe QUAL recibo; ausente vale 0. Rota separada da do comprovante
 * de DESPESA porque quem alcança uma não alcança a outra — ver
 * `exigirAcessoAoPagamento` no service.
 */
export async function getComprovantePagamento(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const link = await comprovantePagamentoSignedUrl(
      usuario(req),
      idParam(req),
      indiceDaQuery(req),
    )
    res.status(200).json(link)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/solicitacoes/:id/aprovar (função CFO) */
export async function postAprovar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const solicitacao = await aprovarSolicitacao(usuario(req), idParam(req), req.body ?? {})
    res.status(200).json({ solicitacao })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/solicitacoes/:id/reprovar (função CFO) */
export async function postReprovar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const solicitacao = await reprovarSolicitacao(usuario(req), idParam(req), req.body ?? {})
    res.status(200).json({ solicitacao })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/solicitacoes/:id/aprovar-cro (função CRO) */
export async function postAprovarCro(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const solicitacao = await aprovarComoCro(usuario(req), idParam(req))
    res.status(200).json({ solicitacao })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/solicitacoes/:id/reprovar-cro (função CRO) */
export async function postReprovarCro(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const solicitacao = await reprovarComoCro(usuario(req), idParam(req), req.body ?? {})
    res.status(200).json({ solicitacao })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PATCH /api/solicitacoes/:id/status (CFO ou Financeiro, conforme o alvo) */
export async function patchStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const solicitacao = await alterarStatus(usuario(req), idParam(req), req.body ?? {})
    res.status(200).json({ solicitacao })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/solicitacoes/:id/recebida (RH) */
export async function postRecebida(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const solicitacao = await marcarRecebida(usuario(req), idParam(req))
    res.status(200).json({ solicitacao })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/solicitacoes/:id (Financeiro, CFO, C-Level) — exclusão lógica. */
export async function deleteSolicitacao(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    await excluirSolicitacao(usuario(req), idParam(req))
    // 204: não há corpo a devolver — a linha deixou de existir para o cliente,
    // e mandá-la de volta com `excluida_em` preenchido convidaria a tela a
    // desenhar o que acabou de sumir.
    res.status(204).end()
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/solicitacoes/comissoes (RH, C-Level e as duas funções do financeiro) */
export async function postComissao(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const solicitacao = await solicitarComissao(usuario(req), req.body ?? {})
    res.status(201).json({ solicitacao })
  } catch (err) {
    tratar(res, next, err)
  }
}

/**
 * POST /api/solicitacoes/compras (qualquer autenticado)
 *
 * MULTIPART, e o arquivo é OPCIONAL: só a modalidade "pagamento anexado" (0122)
 * traz a nota fiscal. O pedido de compra de sempre manda só campos de texto —
 * e o multer deixa passar o JSON da tela antiga, com `req.file` undefined.
 */
export async function postCompra(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const solicitacao = await solicitarCompra(
      usuario(req),
      req.body ?? {},
      req.files as ArquivoUpload[] | undefined,
    )
    res.status(201).json({ solicitacao })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/solicitacoes/compras/:id/aceitar — "Compramos" (Financeiro e CFO) */
export async function postAceitarCompra(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const solicitacao = await aceitarCompra(usuario(req), idParam(req))
    res.status(200).json({ solicitacao })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/solicitacoes/compras/:id/reprovar — "Recusamos" (Financeiro e CFO) */
export async function postReprovarCompra(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const solicitacao = await reprovarCompra(usuario(req), idParam(req), req.body ?? {})
    res.status(200).json({ solicitacao })
  } catch (err) {
    tratar(res, next, err)
  }
}
