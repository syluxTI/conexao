import { respostaErro } from '../../_shared/errors.ts'
import type { AppContext } from '../../_shared/types.ts'
import { TempoDeCasaError, listarCronograma } from './tempoDeCasa.service.ts'

function tratar(c: AppContext, err: unknown): Response {
  if (err instanceof TempoDeCasaError) return respostaErro(c, err)
  throw err
}

export async function getCronograma(c: AppContext): Promise<Response> {
  try {
    return c.json(await listarCronograma())
  } catch (err) {
    return tratar(c, err)
  }
}
