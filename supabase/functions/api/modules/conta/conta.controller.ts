import { respostaErro } from '../../_shared/errors.ts'
import { lerCorpoComArquivo, lerJson } from '../../_shared/multipart.ts'
import type { AppContext, AuthUser } from '../../_shared/types.ts'
import {
  ContaError,
  definirPrimeiraSenha,
  minhaFotoUrl,
  trocarMinhaFoto,
  trocarSenha,
} from './conta.service.ts'

/**
 * Controller do módulo Conta: traduz HTTP ⇄ domínio.
 * Toda ação aqui é sobre o PRÓPRIO usuário — o id sai de `c.get('user')`.
 */

/** c.get('user') garantido pelo requireAuth. */
function usuario(c: AppContext): AuthUser {
  return c.get('user') as AuthUser
}

function tratar(c: AppContext, err: unknown): Response {
  if (err instanceof ContaError) return respostaErro(c, err)
  throw err
}

/** POST /api/conta/senha — troca a senha do próprio usuário (exige a atual). */
export async function postSenha(c: AppContext): Promise<Response> {
  try {
    const eu = usuario(c)
    const body = await lerJson(c)
    await trocarSenha(eu.id, eu.email, body ?? {})
    return c.json({ ok: true }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/conta/primeira-senha — cria a senha definitiva no primeiro acesso. */
export async function postPrimeiraSenha(c: AppContext): Promise<Response> {
  try {
    const body = await lerJson(c)
    await definirPrimeiraSenha(usuario(c).id, body ?? {})
    return c.json({ ok: true }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/conta/foto — URL assinada da própria foto (`url: null` se não há). */
export async function getFoto(c: AppContext): Promise<Response> {
  try {
    return c.json(await minhaFotoUrl(usuario(c).id), 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/conta/foto (multipart, campo `foto`) — troca a própria foto. */
export async function postFoto(c: AppContext): Promise<Response> {
  try {
    // O id vem do token, nunca do corpo — como em todo o módulo Conta.
    const { file } = await lerCorpoComArquivo(c, 'foto')
    return c.json(await trocarMinhaFoto(usuario(c).id, file as never), 200)
  } catch (err) {
    return tratar(c, err)
  }
}
