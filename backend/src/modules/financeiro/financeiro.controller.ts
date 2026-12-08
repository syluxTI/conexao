import type { NextFunction, Request, Response } from 'express'
import type { AuthUser } from '../../types'
import {
  FinanceiroError,
  aprovarEtapaDoAdiantamento,
  computarFolha,
  aprovarRescisao,
  reprovarRescisao,
  computarRescisoes,
  pagarRescisao,
  definirStatusFinalDaRescisao,
  definirStatusFinalDoAdiantamento,
  definirStatusFolha,
  recusarAdiantamento,
  retrocederAdiantamento,
  salvarAjustes,
  desconsiderarAdiantamento,
  reconsiderarAdiantamento,
  editarDescontoAdiantamento,
  solicitarAdiantamento,
  valorDaMinhaNf,
} from './financeiro.service'
// A aprovação da rescisão abre um distrato, e quem o grava é o módulo de
// Solicitações: o erro dele atravessa esta fronteira. Ver `tratar`.
import { SolicitacoesError } from '../solicitacoes/solicitacoes.service'

/**
 * Controller do módulo Financeiro: traduz HTTP ⇄ domínio.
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

/**
 * Erros de domínio viram `{ error }` com o status certo; o resto vai ao
 * errorHandler.
 *
 * AS DUAS CLASSES, e não só a do módulo. `aprovarRescisao` e `reprovarRescisao`
 * chamam `abrirDistrato`, que é do módulo de Solicitações e lança
 * `SolicitacoesError` — "Defina o motivo real da saída na aba Desligados…",
 * "Já existe um distrato aberto para esta saída.". Reconhecendo só a
 * `FinanceiroError`, esses erros caíam no `next(err)` e voltavam como
 * **500 Erro interno do servidor**, escondendo uma frase escrita para ser lida
 * pela pessoa que clicou.
 *
 * O backend de PRODUÇÃO (`supabase/functions/api/`) nunca teve esse problema:
 * lá as classes de módulo estendem `AppError` e o `app.onError` as reconhece
 * todas. Este Express é o que não tem base comum — daí a lista explícita, que é
 * honesta sobre o que ela cobre. Duck typing em `.status` fica fora de
 * propósito: erros do supabase-js também têm `.status` numérico, e passariam a
 * vazar mensagem interna em inglês com status arbitrário (o mesmo argumento que
 * o `isHttpError` da cópia de produção já registra).
 */
function tratar(res: Response, next: NextFunction, err: unknown): void {
  if (err instanceof FinanceiroError || err instanceof SolicitacoesError) {
    res.status(err.status).json({ error: err.message })
    return
  }
  next(err)
}

/** POST /api/financeiro/adiantamentos — o próprio usuário solicita, ou o RH por ele. */
export async function postAdiantamento(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = req.body ?? {}
    const adiantamento = await solicitarAdiantamento(usuario(req), {
      valor: body.valor,
      motivo: body.motivo,
      justificativa: body.justificativa,
      motivacao: body.motivacao,
      recebimento_desejado: body.recebimento_desejado,
      // Em nome de quem — só o RH manda outra pessoa (0128). Ver o service.
      user_id: body.user_id,
    })
    res.status(201).json({ adiantamento })
  } catch (err) {
    tratar(res, next, err)
  }
}

/**
 * POST /api/financeiro/adiantamentos/:id/aprovar — empurra o pedido uma etapa.
 *
 * UMA ROTA PARA AS TRÊS ETAPAS: quem diz o que acontece é o status da linha, e
 * quem pode é o `podeDecidirEtapa` do service. `/agendar` continua aqui como
 * APELIDO, porque o frontend e a edge function sobem separados: entre os dois
 * deploys a tela antiga ainda chama o nome velho, e um 404 ali seria um botão
 * que não faz nada.
 */
export async function postAprovarEtapa(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const adiantamento = await aprovarEtapaDoAdiantamento(
      usuario(req),
      idParam(req),
      req.body ?? {},
    )
    res.status(200).json({ adiantamento })
  } catch (err) {
    tratar(res, next, err)
  }
}

/**
 * POST /api/financeiro/adiantamentos/:id/retroceder — devolve a linha recusada
 * à etapa de onde ela foi recusada. Sem corpo: para onde ela volta sai dos
 * carimbos de aprovação, e não de quem clicou.
 */
export async function postRetroceder(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const adiantamento = await retrocederAdiantamento(usuario(req), idParam(req))
    res.status(200).json({ adiantamento })
  } catch (err) {
    tratar(res, next, err)
  }
}

/**
 * PATCH /api/financeiro/adiantamentos/:id/status — o RH corrige o fim da fila.
 *
 * O CORPO É `{ status, data_pagamento? }`, e o `data_pagamento` é obrigatório
 * quando o alvo é `paga`: quem o exige é o service, porque é lá que está a
 * razão (sem competência a folha nunca desconta o adiantamento). Aqui não se
 * valida nada além da FORMA do JSON — nem a lista de status, que é regra.
 */
export async function patchStatusDoAdiantamento(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const adiantamento = await definirStatusFinalDoAdiantamento(
      usuario(req),
      idParam(req),
      req.body ?? {},
    )
    res.status(200).json({ adiantamento })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/financeiro/adiantamentos/:id/recusar (RH) */
export async function postRecusar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const justificativa =
      typeof req.body?.justificativa_rh === 'string' ? req.body.justificativa_rh.trim() : ''
    if (!justificativa) {
      res.status(400).json({ error: 'Informe a justificativa da recusa.' })
      return
    }
    const adiantamento = await recusarAdiantamento(usuario(req), idParam(req), justificativa)
    res.status(200).json({ adiantamento })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/financeiro/folha?competencia=AAAA-MM-01 (RH/C-Level) */
export async function getFolha(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const competencia = typeof req.query.competencia === 'string' ? req.query.competencia : ''
    const folha = await computarFolha(competencia)
    res.status(200).json(folha)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/financeiro/minha-nf — o valor a emitir do PRÓPRIO usuário. */
export async function getMinhaNf(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const nf = await valorDaMinhaNf(usuario(req).id)
    res.status(200).json(nf)
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PUT /api/financeiro/folha/ajustes (RH) */
export async function putAjustes(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const ajuste = await salvarAjustes(req.body ?? {})
    res.status(200).json({ ajuste })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/financeiro/folha/adiantamentos/:id/desconsiderar (RH) */
export async function postDesconsiderar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const desconsiderado = await desconsiderarAdiantamento(usuario(req), idParam(req), req.body ?? {})
    res.status(200).json({ desconsiderado })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** PUT /api/financeiro/folha/adiantamentos/:id/desconto (RH) — edita o valor descontado. */
export async function putDesconto(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const desconto = await editarDescontoAdiantamento(usuario(req), idParam(req), req.body ?? {})
    res.status(200).json({ desconto })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** DELETE /api/financeiro/folha/adiantamentos/:id/desconsiderar (RH) — volta a descontar. */
export async function deleteDesconsiderar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await reconsiderarAdiantamento(idParam(req))
    res.status(200).json({ ok: true })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/financeiro/folha/fechar (RH) */
export async function postFechar(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const competencia = typeof req.body?.competencia === 'string' ? req.body.competencia : ''
    const status = await definirStatusFolha(usuario(req), competencia, 'fechada')
    res.status(200).json({ folha_status: status })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/financeiro/folha/reabrir (RH) */
export async function postReabrir(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const competencia = typeof req.body?.competencia === 'string' ? req.body.competencia : ''
    const status = await definirStatusFolha(usuario(req), competencia, 'aberta')
    res.status(200).json({ folha_status: status })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** GET /api/financeiro/rescisoes (RH, C-Level, Financeiro e CFO). */
export async function getRescisoes(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    void req
    res.status(200).json({ rescisoes: await computarRescisoes() })
  } catch (err) {
    tratar(res, next, err)
  }
}

/**
 * POST /api/financeiro/rescisoes/:id/aprovar — empurra a rescisão uma etapa.
 *
 * O CORPO SÓ IMPORTA NA ÚLTIMA ETAPA (`{ data_pagamento }`), e quem o exige é
 * o service — é lá que o status da linha diz em que etapa ela está. A etapa
 * do CFO aprova sem corpo, como no adiantamento.
 */
export async function postAprovarRescisao(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const rescisao = await aprovarRescisao(idParam(req), usuario(req), req.body ?? {})
    res.status(200).json({ rescisao })
  } catch (err) {
    tratar(res, next, err)
  }
}

/**
 * PATCH /api/financeiro/rescisoes/:id/status — o Financeiro corrige o fim.
 *
 * O corpo é `{ status, data_pagamento? }`, como no PATCH do adiantamento, e
 * aqui não se valida nada além da FORMA do JSON — a lista de status, a data
 * obrigatória ao pagar e o carimbo do CFO são regra, e moram no service.
 */
export async function patchStatusDaRescisao(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const rescisao = await definirStatusFinalDaRescisao(idParam(req), usuario(req), req.body ?? {})
    res.status(200).json({ rescisao })
  } catch (err) {
    tratar(res, next, err)
  }
}

/**
 * POST /api/financeiro/rescisoes/:id/reprovar — encerra em "Reprovado", de
 * qualquer uma das duas etapas; de quem é a etapa decide o service.
 */
export async function postReprovarRescisao(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { id } = req.params
    const rescisao = await reprovarRescisao(Array.isArray(id) ? id[0] : id, usuario(req))
    res.status(200).json({ rescisao })
  } catch (err) {
    tratar(res, next, err)
  }
}

/** POST /api/financeiro/rescisoes/:id/pagar (Financeiro) — congela os números. */
export async function postPagarRescisao(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { id } = req.params
    const rescisao = await pagarRescisao(Array.isArray(id) ? id[0] : id, usuario(req).id)
    res.status(200).json({ rescisao })
  } catch (err) {
    tratar(res, next, err)
  }
}
