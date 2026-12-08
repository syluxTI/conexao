import { respostaErro } from '../../_shared/errors.ts'
import { lerJson } from '../../_shared/multipart.ts'
import type { AppContext, AuthUser } from '../../_shared/types.ts'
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
} from './financeiro.service.ts'

/**
 * Controller do módulo Financeiro: traduz HTTP ⇄ domínio.
 * Valida a FORMA do input; a regra de negócio fica no service.
 */

/** c.get('user') garantido pelo requireAuth — helper para simetria com o Express. */
function usuario(c: AppContext): AuthUser {
  return c.get('user')
}

/** Param :id da rota. */
function idParam(c: AppContext): string {
  return c.req.param('id') ?? ''
}

/** Erros de domínio viram `{ error }` com o status certo; o resto vai ao app.onError. */
function tratar(c: AppContext, err: unknown): Response {
  if (err instanceof FinanceiroError) return respostaErro(c, err)
  throw err
}

/** POST /api/financeiro/adiantamentos — o próprio usuário solicita, ou o RH por ele. */
export async function postAdiantamento(c: AppContext): Promise<Response> {
  try {
    const body = await lerJson(c)
    const adiantamento = await solicitarAdiantamento(usuario(c), {
      valor: body.valor,
      motivo: body.motivo,
      justificativa: body.justificativa,
      motivacao: body.motivacao,
      recebimento_desejado: body.recebimento_desejado,
      // Em nome de quem — só o RH manda outra pessoa (0128). Ver o service.
      user_id: body.user_id,
    })
    return c.json({ adiantamento }, 201)
  } catch (err) {
    return tratar(c, err)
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
export async function postAprovarEtapa(c: AppContext): Promise<Response> {
  try {
    const adiantamento = await aprovarEtapaDoAdiantamento(usuario(c), idParam(c), await lerJson(c))
    return c.json({ adiantamento }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/**
 * POST /api/financeiro/adiantamentos/:id/retroceder — devolve a linha recusada
 * à etapa de onde ela foi recusada. Sem corpo: para onde ela volta sai dos
 * carimbos de aprovação, e não de quem clicou.
 */
export async function postRetroceder(c: AppContext): Promise<Response> {
  try {
    const adiantamento = await retrocederAdiantamento(usuario(c), idParam(c))
    return c.json({ adiantamento }, 200)
  } catch (err) {
    return tratar(c, err)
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
export async function patchStatusDoAdiantamento(c: AppContext): Promise<Response> {
  try {
    const adiantamento = await definirStatusFinalDoAdiantamento(
      usuario(c),
      idParam(c),
      await lerJson(c),
    )
    return c.json({ adiantamento }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/financeiro/adiantamentos/:id/recusar (RH) */
export async function postRecusar(c: AppContext): Promise<Response> {
  try {
    const body = await lerJson(c)
    const justificativa =
      typeof body.justificativa_rh === 'string' ? body.justificativa_rh.trim() : ''
    if (!justificativa) {
      return c.json({ error: 'Informe a justificativa da recusa.' }, 400)
    }
    const adiantamento = await recusarAdiantamento(usuario(c), idParam(c), justificativa)
    return c.json({ adiantamento }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/financeiro/folha?competencia=AAAA-MM-01 (RH/C-Level) */
export async function getFolha(c: AppContext): Promise<Response> {
  try {
    const competenciaQuery = c.req.query('competencia')
    const competencia = typeof competenciaQuery === 'string' ? competenciaQuery : ''
    const folha = await computarFolha(competencia)
    return c.json(folha, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/financeiro/minha-nf — o valor a emitir do PRÓPRIO usuário. */
export async function getMinhaNf(c: AppContext): Promise<Response> {
  try {
    const nf = await valorDaMinhaNf(usuario(c).id)
    return c.json(nf, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PUT /api/financeiro/folha/ajustes (RH) */
export async function putAjustes(c: AppContext): Promise<Response> {
  try {
    const ajuste = await salvarAjustes(await lerJson(c))
    return c.json({ ajuste }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/financeiro/folha/adiantamentos/:id/desconsiderar (RH) */
export async function postDesconsiderar(c: AppContext): Promise<Response> {
  try {
    const desconsiderado = await desconsiderarAdiantamento(usuario(c), idParam(c), await lerJson(c))
    return c.json({ desconsiderado }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PUT /api/financeiro/folha/adiantamentos/:id/desconto (RH) — edita o valor descontado. */
export async function putDesconto(c: AppContext): Promise<Response> {
  try {
    const desconto = await editarDescontoAdiantamento(usuario(c), idParam(c), await lerJson(c))
    return c.json({ desconto }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/financeiro/folha/adiantamentos/:id/desconsiderar (RH) — volta a descontar. */
export async function deleteDesconsiderar(c: AppContext): Promise<Response> {
  try {
    await reconsiderarAdiantamento(idParam(c))
    return c.json({ ok: true }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/financeiro/folha/fechar (RH) */
export async function postFechar(c: AppContext): Promise<Response> {
  try {
    const body = await lerJson(c)
    const competencia = typeof body.competencia === 'string' ? body.competencia : ''
    const status = await definirStatusFolha(usuario(c), competencia, 'fechada')
    return c.json({ folha_status: status }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/financeiro/folha/reabrir (RH) */
export async function postReabrir(c: AppContext): Promise<Response> {
  try {
    const body = await lerJson(c)
    const competencia = typeof body.competencia === 'string' ? body.competencia : ''
    const status = await definirStatusFolha(usuario(c), competencia, 'aberta')
    return c.json({ folha_status: status }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/financeiro/rescisoes (RH, C-Level, Financeiro e CFO). */
export async function getRescisoes(c: AppContext): Promise<Response> {
  try {
    return c.json({ rescisoes: await computarRescisoes() }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/**
 * POST /api/financeiro/rescisoes/:id/aprovar — empurra a rescisão uma etapa.
 *
 * O CORPO SÓ IMPORTA NA ÚLTIMA ETAPA (`{ data_pagamento }`), e quem o exige é
 * o service — é lá que o status da linha diz em que etapa ela está. A etapa
 * do CFO aprova sem corpo, como no adiantamento.
 */
export async function postAprovarRescisao(c: AppContext): Promise<Response> {
  try {
    const rescisao = await aprovarRescisao(idParam(c), usuario(c), await lerJson(c))
    return c.json({ rescisao }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/**
 * PATCH /api/financeiro/rescisoes/:id/status — o Financeiro corrige o fim.
 *
 * O corpo é `{ status, data_pagamento? }`, como no PATCH do adiantamento, e
 * aqui não se valida nada além da FORMA do JSON — a lista de status, a data
 * obrigatória ao pagar e o carimbo do CFO são regra, e moram no service.
 */
export async function patchStatusDaRescisao(c: AppContext): Promise<Response> {
  try {
    const rescisao = await definirStatusFinalDaRescisao(idParam(c), usuario(c), await lerJson(c))
    return c.json({ rescisao }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/**
 * POST /api/financeiro/rescisoes/:id/reprovar — encerra em "Reprovado", de
 * qualquer uma das duas etapas; de quem é a etapa decide o service.
 */
export async function postReprovarRescisao(c: AppContext): Promise<Response> {
  try {
    const rescisao = await reprovarRescisao(c.req.param('id') ?? '', usuario(c))
    return c.json({ rescisao }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/financeiro/rescisoes/:id/pagar (Financeiro) — congela os números. */
export async function postPagarRescisao(c: AppContext): Promise<Response> {
  try {
    const rescisao = await pagarRescisao(c.req.param('id') ?? '', usuario(c).id)
    return c.json({ rescisao }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}
