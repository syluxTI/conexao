import { respostaErro } from '../../_shared/errors.ts'
import { lerCorpoComArquivo } from '../../_shared/multipart.ts'
import type { AppContext, AuthUser } from '../../_shared/types.ts'
import {
  ComissoesError,
  arquivoSignedUrl,
  importarComissoes,
  removerImportacao,
} from './comissoes.service.ts'

/**
 * Controller do módulo Comissões: traduz HTTP ⇄ domínio.
 * Valida a FORMA do input; a regra de negócio e a autorização ficam no service.
 */

function usuario(c: AppContext): AuthUser {
  return c.get('user')
}

function idParam(c: AppContext): string {
  return c.req.param('id') ?? ''
}

/**
 * Erros de domínio viram `{ error }`; quando o problema é a PLANILHA, vai
 * junto `linhas` — a tela precisa mostrar as 12 linhas erradas de uma vez, e
 * não a primeira. Um erro por tentativa faria o Financeiro subir o arquivo
 * doze vezes.
 *
 * Não usa `respostaErro` no caminho da planilha porque aquele helper devolve
 * só `{ error }`, e aqui o corpo carrega um campo a mais.
 */
function tratar(c: AppContext, err: unknown): Response {
  if (err instanceof ComissoesError) {
    if (err.linhas != null) {
      return c.json({ error: err.message, linhas: err.linhas }, 400)
    }
    return respostaErro(c, err)
  }
  throw err
}

/** POST /api/comissoes/importar (função financeiro) — multipart com a planilha. */
export async function postImportar(c: AppContext): Promise<Response> {
  try {
    const { body, file } = await lerCorpoComArquivo(c, 'planilha')
    return c.json(await importarComissoes(usuario(c), body, file), 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/comissoes/:id (função financeiro) — desfaz a importação. */
export async function deleteImportacao(c: AppContext): Promise<Response> {
  try {
    await removerImportacao(idParam(c))
    return c.json({ ok: true }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/comissoes/:id/arquivo (função financeiro) — a planilha original. */
export async function getArquivo(c: AppContext): Promise<Response> {
  try {
    return c.json(await arquivoSignedUrl(idParam(c)), 200)
  } catch (err) {
    return tratar(c, err)
  }
}
