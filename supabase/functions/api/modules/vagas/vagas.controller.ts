import { respostaErro } from '../../_shared/errors.ts'
import { lerCorpoComArquivo, lerJson } from '../../_shared/multipart.ts'
import type { AppContext, AuthUser } from '../../_shared/types.ts'
import {
  VagasError,
  criarCandidatura,
  criarFichaDeTalento,
  criarVaga,
  cvSignedUrl,
  decidirCandidatoEntregue,
  editarVaga,
  moverParaTalentos,
  registrarCandidatoEntregue,
  removerCandidatoEntregue,
  removerCandidatura,
  removerVaga,
  vagaPublica,
} from './vagas.service.ts'

/**
 * Controller do módulo Vagas: traduz HTTP ⇄ domínio.
 *
 * As rotas públicas (vaga pública e candidatura) NÃO têm usuário autenticado
 * e nada de identidade é repassado ao service — só o que o candidato preencheu
 * + o CV. Valida a FORMA do input; regra de negócio e validações ficam no service.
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
  if (err instanceof VagasError) return respostaErro(c, err)
  throw err
}

/** POST /api/vagas (RH/C-Level) — cria a vaga. */
export async function postVaga(c: AppContext): Promise<Response> {
  try {
    const vaga = await criarVaga(usuario(c), await lerJson(c))
    return c.json({ vaga }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PUT /api/vagas/:id (RH/C-Level) — edita a vaga. */
export async function putVaga(c: AppContext): Promise<Response> {
  try {
    const vaga = await editarVaga(idParam(c), await lerJson(c))
    return c.json({ vaga }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/vagas/:id (RH/C-Level) — remove a vaga. */
export async function deleteVaga(c: AppContext): Promise<Response> {
  try {
    await removerVaga(idParam(c))
    return c.json({ ok: true }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/public/vagas/:id (PÚBLICO) — recorte da vaga aberta para o candidato. */
export async function getVagaPublica(c: AppContext): Promise<Response> {
  try {
    const vaga = await vagaPublica(idParam(c))
    return c.json({ vaga }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/public/candidaturas (PÚBLICO, multipart) — registra a candidatura + CV. */
export async function postCandidatura(c: AppContext): Promise<Response> {
  try {
    const { body, file } = await lerCorpoComArquivo(c, 'cv')
    // Extrai APENAS o que o candidato preencheu — nada de IP/headers ao service.
    const { vaga_id, nome, email, whatsapp, area } = body
    const resultado = await criarCandidatura({ vaga_id, nome, email, whatsapp, area }, file)
    return c.json(resultado, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/vagas/candidaturas/:id/cv (RH/C-Level) — signed URL do currículo (120s). */
export async function getCvSignedUrl(c: AppContext): Promise<Response> {
  try {
    const resultado = await cvSignedUrl(idParam(c))
    return c.json(resultado, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/vagas/candidaturas/:id (RH/C-Level) — remove candidatura + CV do Storage. */
export async function deleteCandidatura(c: AppContext): Promise<Response> {
  try {
    await removerCandidatura(idParam(c))
    return c.json({ ok: true }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/vagas/candidatos-entregues (RH/C-Level) — registra a entrega. */
export async function postCandidatoEntregue(c: AppContext): Promise<Response> {
  try {
    const candidato = await registrarCandidatoEntregue(c.get('user') as AuthUser, await lerJson(c))
    return c.json({ candidato }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PATCH /api/vagas/candidatos-entregues/:id (RH/C-Level) — aprova, reprova ou reverte. */
export async function patchCandidatoEntregue(c: AppContext): Promise<Response> {
  try {
    const candidato = await decidirCandidatoEntregue(
      c.get('user') as AuthUser,
      idParam(c),
      await lerJson(c),
    )
    return c.json({ candidato }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/vagas/candidatos-entregues/:id (RH/C-Level) — remove o registro. */
export async function deleteCandidatoEntregue(c: AppContext): Promise<Response> {
  try {
    await removerCandidatoEntregue(idParam(c))
    return c.json({ ok: true }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/public/banco-talentos (PÚBLICO) — currículo sem vaga. */
export async function postBancoTalentos(c: AppContext): Promise<Response> {
  try {
    const { body, file } = await lerCorpoComArquivo(c, 'cv')
    // Mesma lista curta da candidatura: só o que a pessoa preencheu, e sem
    // vaga_id — quem manda no destino é a rota, não o corpo.
    const { nome, email, whatsapp, area } = body
    const resultado = await criarFichaDeTalento({ nome, email, whatsapp, area }, file)
    return c.json(resultado, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/vagas/candidaturas/:id/para-talentos (RH/C-Level). */
export async function postParaTalentos(c: AppContext): Promise<Response> {
  try {
    await moverParaTalentos(idParam(c))
    return c.json({ ok: true }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}
