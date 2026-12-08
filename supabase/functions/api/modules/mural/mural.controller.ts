import { respostaErro } from '../../_shared/errors.ts'
import type { AppContext } from '../../_shared/types.ts'
import { MuralError, fotoDoMural } from './mural.service.ts'

/** Controller do módulo Mural: traduz HTTP ⇄ domínio. */

function tratar(c: AppContext, err: unknown): Response {
  if (err instanceof MuralError) return respostaErro(c, err)
  throw err
}

/** O :id da rota. Hono tipa o param como opcional; '' cai no 404 do service. */
function idDaRota(c: AppContext): string {
  return c.req.param('id') ?? ''
}

/** GET /api/mural/:id/foto — signed URL da foto de quem está no mural do mês. */
export async function getFotoDoMural(c: AppContext): Promise<Response> {
  try {
    return c.json(await fotoDoMural(idDaRota(c)))
  } catch (err) {
    return tratar(c, err)
  }
}
