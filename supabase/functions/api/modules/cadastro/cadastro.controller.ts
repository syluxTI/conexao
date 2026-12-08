import { respostaErro } from '../../_shared/errors.ts'
import { lerCorpoComArquivo, lerJson } from '../../_shared/multipart.ts'
import type { AppContext, AuthUser } from '../../_shared/types.ts'
import { medidaPedida } from '../../_shared/imagem.ts'
import {
  CadastroError,
  anexarArquivoFicha,
  anexarFoto,
  arquivoFichaSignedUrl,
  atualizarPrestador,
  criarPrestador,
  definirMinimoGarantido,
  desligarPrestador,
  excluirPrestador,
  fotoSignedUrl,
  listarArquivosFicha,
  numeroDeDocumento,
  previaDaExclusao,
  removerArquivoFicha,
  redefinirSenha,
  reverterDesligamento,
} from './cadastro.service.ts'

/**
 * Controller do módulo Cadastro: traduz HTTP ⇄ domínio.
 * Valida a FORMA do input; a regra de negócio fica no service.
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
  if (err instanceof CadastroError) return respostaErro(c, err)
  throw err
}

/** POST /api/cadastro/prestadores (RH) */
export async function postPrestador(c: AppContext): Promise<Response> {
  try {
    const resultado = await criarPrestador(await lerJson(c))
    return c.json(resultado, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PUT /api/cadastro/prestadores/:id (RH) */
export async function putPrestador(c: AppContext): Promise<Response> {
  try {
    const prestador = await atualizarPrestador(idParam(c), await lerJson(c))
    return c.json({ prestador }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/cadastro/prestadores/:id/desligar (RH) */
export async function postDesligar(c: AppContext): Promise<Response> {
  try {
    const desligamento = await desligarPrestador(usuario(c), idParam(c), await lerJson(c))
    return c.json({ desligamento }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/cadastro/prestadores/:id/reverter (RH) */
export async function postReverter(c: AppContext): Promise<Response> {
  try {
    await reverterDesligamento(idParam(c))
    return c.json({ ok: true }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/cadastro/prestadores/:id/senha (RH) — gera nova senha, exibida uma vez. */
export async function postSenha(c: AppContext): Promise<Response> {
  try {
    const resultado = await redefinirSenha(idParam(c), await lerJson(c))
    return c.json(resultado, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/cadastro/prestadores/:id/exclusao (RH) — o que a exclusão apagaria. */
export async function getPreviaExclusao(c: AppContext): Promise<Response> {
  try {
    const previa = await previaDaExclusao(idParam(c))
    return c.json({ previa }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/cadastro/prestadores/:id (RH) — apaga a pessoa e os vínculos dela. */
export async function deletePrestador(c: AppContext): Promise<Response> {
  try {
    const exclusao = await excluirPrestador(idParam(c))
    return c.json({ exclusao }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/cadastro/prestadores/:id/foto (RH, multipart) — anexa/troca a foto. */
export async function postFoto(c: AppContext): Promise<Response> {
  try {
    const { file } = await lerCorpoComArquivo(c, 'foto')
    await anexarFoto(idParam(c), file)
    return c.json({ ok: true }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/cadastro/prestadores/:id/foto (RH/C-Level) — signed URL da foto (300s). */
export async function getFotoSignedUrl(c: AppContext): Promise<Response> {
  try {
    const resultado = await fotoSignedUrl(idParam(c), medidaPedida(c.req.query('medida'), 'rostoGrande'))
    return c.json(resultado, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PUT /api/cadastro/prestadores/:id/minimo-garantido (RH) */
export async function putMinimoGarantido(c: AppContext): Promise<Response> {
  try {
    const minimo = await definirMinimoGarantido(idParam(c), await lerJson(c))
    return c.json({ minimo_garantido: minimo }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/* ─────────── Anexos do bloco 10 da ficha (documentos do prestador) ─────────── */

/** Param :arquivoId da rota. */
function arquivoIdParam(c: AppContext): string {
  return c.req.param('arquivoId') ?? ''
}

/** GET /api/cadastro/prestadores/:id/arquivos (RH/C-Level) */
export async function getArquivosFicha(c: AppContext): Promise<Response> {
  try {
    const arquivos = await listarArquivosFicha(idParam(c))
    return c.json({ arquivos }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/cadastro/prestadores/:id/arquivos (RH, multipart) */
export async function postArquivoFicha(c: AppContext): Promise<Response> {
  try {
    const { body, file } = await lerCorpoComArquivo(c, 'arquivo')
    const tipo = typeof body.tipo === 'string' ? body.tipo : undefined
    const arquivo = await anexarArquivoFicha(idParam(c), tipo, file, usuario(c).id)
    return c.json({ arquivo }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/cadastro/prestadores/:id/arquivos/:arquivoId (RH/C-Level) — signed URL. */
export async function getArquivoFichaUrl(c: AppContext): Promise<Response> {
  try {
    const resultado = await arquivoFichaSignedUrl(idParam(c), arquivoIdParam(c))
    return c.json(resultado, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/cadastro/prestadores/:id/arquivos/:arquivoId (RH) */
export async function deleteArquivoFicha(c: AppContext): Promise<Response> {
  try {
    await removerArquivoFicha(idParam(c), arquivoIdParam(c))
    return c.json({ ok: true }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/cadastro/prestadores/:id/documentos/:tipo (RH) — numera o documento. */
export async function postNumeroDocumento(c: AppContext): Promise<Response> {
  try {
    const numero = await numeroDeDocumento(idParam(c), c.req.param('tipo') ?? '', usuario(c).id)
    return c.json(numero, 200)
  } catch (err) {
    return tratar(c, err)
  }
}
