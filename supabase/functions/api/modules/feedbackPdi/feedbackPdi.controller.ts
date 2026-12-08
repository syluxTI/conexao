import { respostaErro } from '../../_shared/errors.ts'
import { lerArquivo, lerJson } from '../../_shared/multipart.ts'
import type { AppContext, AuthUser } from '../../_shared/types.ts'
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
} from './feedbackPdi.service.ts'
import { analisarMetas } from './relatorioMetas.service.ts'

/**
 * Controller do módulo Feedback & PDI: traduz HTTP ⇄ domínio.
 * Valida a FORMA do input; a regra de negócio e a autorização ficam no service.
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
  if (err instanceof FeedbackPdiError) return respostaErro(c, err)
  throw err
}

/** POST /api/feedback-pdi/feedbacks (líder/RH/C-Level) */
export async function postFeedback(c: AppContext): Promise<Response> {
  try {
    const feedback = await criarFeedback(usuario(c), await lerJson(c))
    return c.json({ feedback }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/feedback-pdi/pdi (líder/RH/C-Level) */
export async function postPdi(c: AppContext): Promise<Response> {
  try {
    const pdi = await criarPdi(usuario(c), await lerJson(c))
    return c.json(pdi, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PUT /api/feedback-pdi/pdi/:id (líder/RH/C-Level) */
export async function putPdi(c: AppContext): Promise<Response> {
  try {
    const pdi = await atualizarPdi(usuario(c), idParam(c), await lerJson(c))
    return c.json(pdi, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PATCH /api/feedback-pdi/pdi/:id/comentario (apenas o DONO do plano) */
export async function patchComentario(c: AppContext): Promise<Response> {
  try {
    const body = await lerJson(c)
    const comentario =
      typeof body.comentario === 'string' && body.comentario.trim() !== ''
        ? body.comentario.trim()
        : null
    const plano = await comentarPdi(usuario(c), idParam(c), comentario)
    return c.json({ plano }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/feedback-pdi/metas (líder/RH/C-Level) */
export async function postMeta(c: AppContext): Promise<Response> {
  try {
    const meta = await criarMeta(usuario(c), await lerJson(c))
    return c.json({ meta }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PATCH /api/feedback-pdi/metas/:id (líder/RH/C-Level) */
export async function patchMeta(c: AppContext): Promise<Response> {
  try {
    const meta = await atualizarMeta(usuario(c), idParam(c), await lerJson(c))
    return c.json({ meta }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/**
 * POST /api/feedback-pdi/metas/:id/anexo (líder/RH/C-Level)
 *
 * Anexa ou SUBSTITUI o arquivo da meta. Rota separada da criação: a meta nasce
 * sem anexo no caminho mais comum, e a evidência costuma chegar depois.
 */
export async function postAnexoDaMeta(c: AppContext): Promise<Response> {
  try {
    const meta = await anexarNaMeta(usuario(c), idParam(c), await lerArquivo(c, 'anexo'))
    return c.json({ meta }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/**
 * GET /api/feedback-pdi/metas/:id/anexo
 *
 * Sem `requireRole` na rota, de propósito: quem baixa é quem LÊ a meta, e o
 * dono dela é um colaborador comum. Quem confere é o service.
 */
export async function getAnexoDaMeta(c: AppContext): Promise<Response> {
  try {
    return c.json(await anexoDaMetaSignedUrl(usuario(c), idParam(c)), 200)
  } catch (err) {
    return tratar(c, err)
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
export async function postRelatorioMetas(c: AppContext): Promise<Response> {
  try {
    const { analise } = await analisarMetas(usuario(c))
    return c.json({ analise })
  } catch (err) {
    return tratar(c, err)
  }
}
