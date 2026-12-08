import { respostaErro } from '../../_shared/errors.ts'
import { lerArquivo, lerCorpoComArquivo, lerJson } from '../../_shared/multipart.ts'
import type { AppContext, AuthUser } from '../../_shared/types.ts'
import { CadastroError } from './cadastro.service.ts'
import { convitePublico, criarContaPorConvite, gerarConvite, revogarConvite } from './convites.service.ts'

/** Controller dos convites de autocadastro: traduz HTTP ⇄ domínio. */

function usuario(c: AppContext): AuthUser {
  return c.get('user') as AuthUser
}

function tratar(c: AppContext, err: unknown): Response {
  if (err instanceof CadastroError) return respostaErro(c, err)
  throw err
}

/** POST /api/cadastro/convites (RH) — o token só aparece aqui, uma vez. */
export async function postConvite(c: AppContext): Promise<Response> {
  try {
    const body = await lerJson(c)
    const resultado = await gerarConvite(usuario(c).id, body ?? {})
    return c.json(resultado, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/cadastro/convites/:id (RH) */
export async function deleteConvite(c: AppContext): Promise<Response> {
  try {
    await revogarConvite(c.req.param('id') ?? '')
    return c.json({ ok: true }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/public/convites/:token — PÚBLICA, sem sessão. */
export async function getConvitePublico(c: AppContext): Promise<Response> {
  try {
    const convite = await convitePublico(c.req.param('token') ?? '')
    return c.json({ convite }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/**
 * POST /api/public/convites/:token/cadastro — PÚBLICA, multipart.
 *
 * Três arquivos: foto de rosto, RG/CNH e comprovante de residência. O Hono
 * cacheia o corpo parseado, então ler o formulário quatro vezes (campos de
 * texto + um `lerArquivo` por campo) é seguro e não recompõe nada.
 */
export async function postCadastroPorConvite(c: AppContext): Promise<Response> {
  try {
    const { body, file } = await lerCorpoComArquivo(c, 'foto')
    const docIdentidade = await lerArquivo(c, 'doc_identidade')
    const docResidencia = await lerArquivo(c, 'doc_residencia')
    await criarContaPorConvite(c.req.param('token') ?? '', body, file, docIdentidade, docResidencia)
    return c.json({ ok: true }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}
