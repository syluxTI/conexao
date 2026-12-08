import { respostaErro } from '../../_shared/errors.ts'
import { lerCorpoComArquivo } from '../../_shared/multipart.ts'
import type { AppContext, AuthUser } from '../../_shared/types.ts'
import { FeedbackPdiError } from './feedbackPdi.service.ts'
import { criarAta, removerAta, transcricaoSignedUrl } from './atas.service.ts'

/** Controller das atas de reunião: traduz HTTP ⇄ domínio. */

function usuario(c: AppContext): AuthUser {
  return c.get('user') as AuthUser
}

function tratar(c: AppContext, err: unknown): Response {
  if (err instanceof FeedbackPdiError) return respostaErro(c, err)
  throw err
}

/** POST /api/feedback-pdi/atas (líder/RH/C-Level, multipart) */
export async function postAta(c: AppContext): Promise<Response> {
  try {
    const { body, file } = await lerCorpoComArquivo(c, 'transcricao')
    const ata = await criarAta(usuario(c), body, file)
    return c.json({ ata }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/feedback-pdi/atas/:id/transcricao — signed URL de 300s. */
export async function getTranscricao(c: AppContext): Promise<Response> {
  try {
    const resultado = await transcricaoSignedUrl(usuario(c), c.req.param('id') ?? '')
    return c.json(resultado, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/feedback-pdi/atas/:id */
export async function deleteAta(c: AppContext): Promise<Response> {
  try {
    await removerAta(usuario(c), c.req.param('id') ?? '')
    return c.json({ ok: true }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}
