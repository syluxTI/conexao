import { respostaErro } from '../../_shared/errors.ts'
import { lerJson } from '../../_shared/multipart.ts'
import type { AppContext } from '../../_shared/types.ts'
import { DenunciaError, acompanharDenuncia, atualizarDenuncia, criarDenuncia } from './denuncia.service.ts'

/**
 * Controller do módulo Canal de denúncia: traduz HTTP ⇄ domínio.
 *
 * ⚠️ ANONIMATO: este controller NUNCA lê `c.get('user')`, IP ou headers para
 * repassar ao service — o requireAuth é APENAS porteiro (garante que quem envia
 * é funcionário). Ao service vão somente os campos de CONTEÚDO do relato.
 */

/** Param :id da rota. */
function idParam(c: AppContext): string {
  return c.req.param('id') ?? ''
}

/** Erros de domínio viram `{ error }` com o status certo; o resto vai ao app.onError. */
function tratar(c: AppContext, err: unknown): Response {
  if (err instanceof DenunciaError) return respostaErro(c, err)
  throw err
}

/** POST /api/denuncia (qualquer funcionário) — registra o relato anônimo. */
export async function postDenuncia(c: AppContext): Promise<Response> {
  try {
    // Extrai APENAS o conteúdo — nada de identidade chega ao service.
    const { tema, area, ocorrencia_texto, descricao } = await lerJson(c)
    const recibo = await criarDenuncia({ tema, area, ocorrencia_texto, descricao })
    return c.json(recibo, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/denuncia/acompanhar?protocolo=… — andamento com campos limitados. */
export async function getAcompanhar(c: AppContext): Promise<Response> {
  try {
    const protocolo = c.req.query('protocolo')
    const denuncia = await acompanharDenuncia(protocolo)
    return c.json(denuncia, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PATCH /api/denuncia/:id (RH/C-Level) — atualiza status e/ou resposta. */
export async function patchDenuncia(c: AppContext): Promise<Response> {
  try {
    const denuncia = await atualizarDenuncia(idParam(c), await lerJson(c))
    return c.json({ denuncia }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}
