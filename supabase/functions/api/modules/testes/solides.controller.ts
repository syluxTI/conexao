import { respostaErro } from '../../_shared/errors.ts'
import { lerArquivo, lerJson } from '../../_shared/multipart.ts'
import type { AppContext, AuthUser } from '../../_shared/types.ts'
import {
  SolidesError,
  aplicarImportacoes,
  arquivoSolidesSignedUrl,
  definirPessoa,
  descartarImportacao,
  importarRelatorioDe,
  listarCandidatos,
  listarImportacoes,
  receberImportacao,
  recasarPendentes,
  removerDiagnostico,
} from './solides.service.ts'

/**
 * Controller da importação do Sólides: traduz HTTP ⇄ domínio.
 * Valida a FORMA do input; a regra e a autorização ficam no service.
 */

function usuario(c: AppContext): AuthUser {
  return c.get('user')
}

function tratar(c: AppContext, err: unknown): Response {
  if (err instanceof SolidesError) return respostaErro(c, err)
  throw err
}

/** GET /api/testes/solides/candidatos (RH) — pessoas a quem atribuir um relatório. */
export async function getCandidatos(c: AppContext): Promise<Response> {
  try {
    return c.json({ candidatos: await listarCandidatos() }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/testes/solides/importacoes (RH) — um PDF, lido e posto em estágio. */
export async function postImportacao(c: AppContext): Promise<Response> {
  try {
    const importacao = await receberImportacao(usuario(c), await lerArquivo(c, 'arquivo'))
    return c.json({ importacao }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/testes/solides/importacoes (RH/C-Level) — a fila de revisão. */
export async function getImportacoes(c: AppContext): Promise<Response> {
  try {
    return c.json({ importacoes: await listarImportacoes() }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/testes/solides/importacoes/recasar (RH) — reavalia as pendentes. */
export async function postRecasar(c: AppContext): Promise<Response> {
  try {
    return c.json({ importacoes: await recasarPendentes() }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PUT /api/testes/solides/importacoes/:id/pessoa (RH) — o RH corrige o dono. */
export async function putPessoa(c: AppContext): Promise<Response> {
  try {
    const bruto = (await lerJson(c)).user_id
    const userId = typeof bruto === 'string' && bruto !== '' ? bruto : null
    const importacao = await definirPessoa(c.req.param('id') ?? '', userId)
    return c.json({ importacao }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/testes/solides/importacoes/aplicar (RH) — grava os diagnósticos. */
export async function postAplicar(c: AppContext): Promise<Response> {
  try {
    const bruto = (await lerJson(c)).itens
    if (!Array.isArray(bruto)) {
      throw new SolidesError(400, 'Envie `itens` como uma lista de { id, user_id }.')
    }
    const itens = (bruto as { id?: unknown; user_id?: unknown }[]).map((i) => ({
      id: String(i?.id ?? ''),
      user_id: String(i?.user_id ?? ''),
    }))
    return c.json({ resultados: await aplicarImportacoes(usuario(c), itens) }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/testes/solides/importacoes/:id (RH) — descarta a linha e o PDF. */
export async function deleteImportacao(c: AppContext): Promise<Response> {
  try {
    await descartarImportacao(c.req.param('id') ?? '')
    return c.body(null, 204)
  } catch (err) {
    return tratar(c, err)
  }
}

/** GET /api/testes/solides/:userId/arquivo — signed URL do PDF (dono ou RH/C-Level). */
export async function getArquivoSolides(c: AppContext): Promise<Response> {
  try {
    const url = await arquivoSolidesSignedUrl(usuario(c), c.req.param('userId') ?? '')
    return c.json(url, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/**
 * POST /api/testes/solides/:userId/arquivo (RH) — sobe o relatório de UMA
 * pessoa já sabendo de quem é. É o caminho da aba Feedback & PDI.
 */
export async function postRelatorioDe(c: AppContext): Promise<Response> {
  try {
    const resultado = await importarRelatorioDe(
      usuario(c),
      c.req.param('userId') ?? '',
      await lerArquivo(c, 'arquivo'),
    )
    return c.json({ resultado }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/testes/solides/:userId (RH) — tira o diagnóstico do colaborador. */
export async function deleteSolides(c: AppContext): Promise<Response> {
  try {
    await removerDiagnostico(c.req.param('userId') ?? '')
    return c.body(null, 204)
  } catch (err) {
    return tratar(c, err)
  }
}
