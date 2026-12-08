import { respostaErro } from '../../_shared/errors.ts'
import type { AppContext, AuthUser } from '../../_shared/types.ts'
import { PeopleError, relatorioPeople } from './people.service.ts'

/** Controller do módulo People Analytics: traduz HTTP ⇄ domínio. */

/** c.get('user') garantido pelo requireAuth. */
function usuario(c: AppContext): AuthUser {
  return c.get('user') as AuthUser
}

function tratar(c: AppContext, err: unknown): Response {
  if (err instanceof PeopleError) return respostaErro(c, err)
  throw err
}

/**
 * GET /api/people/relatorio?mes=AAAA-MM (RH, C-Level) — modelo agregado do
 * relatório. Sem `mes`, o mês corrente.
 */
export async function getRelatorio(c: AppContext): Promise<Response> {
  try {
    const modelo = await relatorioPeople(usuario(c), c.req.query('mes'))
    return c.json({ modelo }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}
