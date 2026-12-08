import { respostaErro } from '../../_shared/errors.ts'
import { lerCorpoComArquivo, lerJson } from '../../_shared/multipart.ts'
import type { AppContext, AuthUser } from '../../_shared/types.ts'
import {
  CulturaError,
  arquivoSignedUrl,
  atualizarBandeira,
  removerBandeira,
  bandeiraSignedUrl,
  salvarAvaliacaoSquad,
  criarDocumento,
  criarSquad,
  criarTrilha,
  editarDocumento,
  editarSquad,
  editarTrilha,
  listarEquipe,
  montarOrganograma,
  removerDocumento,
  removerSquad,
  removerTrilha,
} from './cultura.service.ts'

/**
 * Controller do módulo Cultura organizacional: traduz HTTP ⇄ domínio.
 * Valida a FORMA do input; regra de negócio e validações ficam no service.
 * As listas de documentos e de trilhas/seções de onboarding NÃO passam por
 * aqui: o frontend lê direto no Supabase (RLS: todos os autenticados leem).
 */

/** c.get('user') garantido pelo requireAuth. */
function usuario(c: AppContext): AuthUser {
  return c.get('user')
}

/** Param :id da rota. */
function idParam(c: AppContext): string {
  return c.req.param('id') ?? ''
}

/** Erros de domínio viram `{ error }` com o status certo; o resto vai ao app.onError. */
function tratar(c: AppContext, err: unknown): Response {
  if (err instanceof CulturaError) return respostaErro(c, err)
  throw err
}

/** POST /api/cultura/documentos (RH, multipart) — cria o documento + arquivo. */
export async function postDocumento(c: AppContext): Promise<Response> {
  try {
    const { body, file } = await lerCorpoComArquivo(c, 'arquivo')
    const documento = await criarDocumento(usuario(c), body, file)
    return c.json({ documento }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PUT /api/cultura/documentos/:id (RH, multipart) — edita; troca de arquivo opcional. */
export async function putDocumento(c: AppContext): Promise<Response> {
  try {
    const { body, file } = await lerCorpoComArquivo(c, 'arquivo')
    const documento = await editarDocumento(idParam(c), body, file)
    return c.json({ documento }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/cultura/documentos/:id (RH) — remove o documento + arquivo do Storage. */
export async function deleteDocumento(c: AppContext): Promise<Response> {
  try {
    await removerDocumento(idParam(c))
    return c.json({ ok: true }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/**
 * GET /api/cultura/documentos/:id/arquivo (todos) — signed URL do arquivo (300s).
 * O service recebe o usuário: docs fora da categoria 'cultura' (cofre do módulo
 * Documentos) só saem por aqui para RH/C-Level — para os demais papéis é 404.
 */
export async function getArquivoSignedUrl(c: AppContext): Promise<Response> {
  try {
    const resultado = await arquivoSignedUrl(usuario(c), idParam(c))
    return c.json(resultado, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/cultura/organograma (todos) — árvore derivada de profiles. */
export async function getOrganograma(c: AppContext): Promise<Response> {
  try {
    const resultado = await montarOrganograma()
    return c.json(resultado, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/cultura/onboarding/trilhas (RH) — cria a trilha com as seções. */
export async function postTrilha(c: AppContext): Promise<Response> {
  try {
    const resultado = await criarTrilha(usuario(c), await lerJson(c))
    return c.json(resultado, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PUT /api/cultura/onboarding/trilhas/:id (RH) — edita e SUBSTITUI as seções. */
export async function putTrilha(c: AppContext): Promise<Response> {
  try {
    const resultado = await editarTrilha(idParam(c), await lerJson(c))
    return c.json(resultado, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/cultura/onboarding/trilhas/:id (RH) — remove trilha + seções. */
export async function deleteTrilha(c: AppContext): Promise<Response> {
  try {
    await removerTrilha(idParam(c))
    return c.json({ ok: true }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/cultura/squads (RH, JSON) — cria a squad (uma por setor). */
export async function postSquad(c: AppContext): Promise<Response> {
  try {
    const squad = await criarSquad(usuario(c), await lerJson(c))
    return c.json({ squad }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PUT /api/cultura/squads/:id (RH, JSON) — edita a identidade da squad. */
export async function putSquad(c: AppContext): Promise<Response> {
  try {
    const squad = await editarSquad(idParam(c), await lerJson(c))
    return c.json({ squad }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/cultura/squads/:id (RH) — remove a squad + bandeira do Storage. */
export async function deleteSquad(c: AppContext): Promise<Response> {
  try {
    await removerSquad(idParam(c))
    return c.json({ ok: true }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PUT /api/cultura/squads/:id/bandeira (RH, multipart) — troca a bandeira. */
export async function putBandeira(c: AppContext): Promise<Response> {
  try {
    const { file } = await lerCorpoComArquivo(c, 'bandeira')
    const squad = await atualizarBandeira(idParam(c), file)
    return c.json({ squad }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/cultura/squads/:id/bandeira (RH) — tira a bandeira da squad. */
export async function deleteBandeira(c: AppContext): Promise<Response> {
  try {
    const squad = await removerBandeira(idParam(c))
    return c.json({ squad }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/cultura/squads/:id/bandeira (todos) — signed URL da bandeira (300s). */
export async function getBandeiraSignedUrl(c: AppContext): Promise<Response> {
  try {
    const resultado = await bandeiraSignedUrl(idParam(c))
    return c.json(resultado, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/cultura/equipe (todos) — recorte público de profiles; ?setor filtra. */
export async function getEquipe(c: AppContext): Promise<Response> {
  try {
    const setor = c.req.query('setor')
    const resultado = await listarEquipe(typeof setor === 'string' ? setor : null)
    return c.json(resultado, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PUT /api/cultura/squads/:id/avaliacao (líder do setor ou RH) — avaliação do mês. */
export async function putAvaliacaoSquad(c: AppContext): Promise<Response> {
  try {
    const avaliacao = await salvarAvaliacaoSquad(
      usuario(c),
      idParam(c),
      (await lerJson(c)) as Record<string, unknown>,
    )
    return c.json({ avaliacao }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}
