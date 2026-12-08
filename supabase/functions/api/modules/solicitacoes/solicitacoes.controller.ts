import { respostaErro } from '../../_shared/errors.ts'
import { lerCorpoComArquivo, lerCorpoComArquivos, lerJson } from '../../_shared/multipart.ts'
import type { AppContext, AuthUser } from '../../_shared/types.ts'
import {
  SolicitacoesError,
  aceitarCompra,
  alterarStatus,
  aprovarComoCro,
  aprovarSolicitacao,
  anexarComprovanteDePagamento,
  comprovanteSignedUrl,
  comprovantePagamentoSignedUrl,
  editarDiaria,
  editarNotaFiscal,
  enviarNotaFiscal,
  excluirSolicitacao,
  marcarRecebida,
  reprovarCompra,
  reprovarComoCro,
  reprovarSolicitacao,
  solicitarComissao,
  solicitarCompra,
  solicitarDiaria,
  solicitarDistrato,
  solicitarPremiacao,
  solicitarReembolso,
} from './solicitacoes.service.ts'

/**
 * Controller do módulo Solicitações financeiras: traduz HTTP ⇄ domínio.
 * Valida a FORMA do input; a regra de negócio e a autorização ficam no service.
 */

/** c.get('user') garantido pelo requireAuth — helper para simetria com o Express. */
function usuario(c: AppContext): AuthUser {
  return c.get('user')
}

/** Param :id da rota. */
function idParam(c: AppContext): string {
  return c.req.param('id') ?? ''
}

/**
 * `?indice=N` do anexo pedido — 0 quando ausente, e 400 quando não é índice.
 *
 * Aqui, e não no service: é a FORMA do input, que é o trabalho do controller.
 * Um 'abc' que virasse NaN chegaria ao service como "anexo nenhum" e sairia
 * como 404 — a resposta errada para um pedido mal formado.
 */
function indiceDaQuery(c: AppContext): number {
  const bruto = c.req.query('indice')
  if (bruto == null) return 0
  const numero = Number(bruto)
  if (!Number.isInteger(numero) || numero < 0) {
    throw new SolicitacoesError(400, 'O índice do comprovante é inválido.')
  }
  return numero
}

/** Erros de domínio viram `{ error }` com o status certo; o resto vai ao app.onError. */
function tratar(c: AppContext, err: unknown): Response {
  if (err instanceof SolicitacoesError) return respostaErro(c, err)
  throw err
}

/** POST /api/solicitacoes/premiacoes (líder/RH/C-Level) */
export async function postPremiacao(c: AppContext): Promise<Response> {
  try {
    const solicitacao = await solicitarPremiacao(usuario(c), await lerJson(c))
    return c.json({ solicitacao }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/**
 * POST /api/solicitacoes/reembolsos (líder/RH/C-Level) — multipart com os anexos.
 *
 * No plural desde a 0104: o campo `comprovante` chega repetido, uma entrada por
 * arquivo, e `lerCorpoComArquivo` devolveria só a primeira.
 */
export async function postReembolso(c: AppContext): Promise<Response> {
  try {
    const { body, files } = await lerCorpoComArquivos(c, 'comprovante')
    const solicitacao = await solicitarReembolso(usuario(c), body, files)
    return c.json({ solicitacao }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/solicitacoes/diarias (líder/RH/C-Level) */
export async function postDiaria(c: AppContext): Promise<Response> {
  try {
    const solicitacao = await solicitarDiaria(usuario(c), await lerJson(c))
    return c.json({ solicitacao }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/**
 * PATCH /api/solicitacoes/diarias/:id — corrige uma diária já lançada.
 *
 * JSON, sem arquivo: a diária não tem comprovante. Quem pode editar e o que a
 * edição faz com o caminho do CRO é `editarDiaria` que decide.
 */
export async function patchDiaria(c: AppContext): Promise<Response> {
  try {
    const solicitacao = await editarDiaria(usuario(c), idParam(c), await lerJson(c))
    return c.json({ solicitacao }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/solicitacoes/distratos (RH) */
export async function postDistrato(c: AppContext): Promise<Response> {
  try {
    const solicitacao = await solicitarDistrato(usuario(c), await lerJson(c))
    return c.json({ solicitacao }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/solicitacoes/notas-fiscais (qualquer autenticado, para SI) — multipart. */
export async function postNotaFiscal(c: AppContext): Promise<Response> {
  try {
    const { body, file } = await lerCorpoComArquivo(c, 'nota')
    const solicitacao = await enviarNotaFiscal(usuario(c), body, file)
    return c.json({ solicitacao }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/**
 * PATCH /api/solicitacoes/notas-fiscais/:id — multipart; o arquivo é opcional.
 * Quem pode editar qual nota é o service que decide.
 */
export async function patchNotaFiscal(c: AppContext): Promise<Response> {
  try {
    const { body, file } = await lerCorpoComArquivo(c, 'nota')
    const solicitacao = await editarNotaFiscal(usuario(c), idParam(c), body, file)
    return c.json({ solicitacao }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/**
 * GET /api/solicitacoes/:id/comprovante?indice=N — signed URL de 5 min.
 *
 * `indice` escolhe QUAL anexo (0104); ausente vale 0, que é o reembolso de um
 * arquivo só e toda nota fiscal. Quem autoriza é o service.
 */
export async function getComprovante(c: AppContext): Promise<Response> {
  try {
    const link = await comprovanteSignedUrl(usuario(c), idParam(c), indiceDaQuery(c))
    return c.json(link, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/**
 * POST /api/solicitacoes/:id/comprovante-pagamento (RH e Financeiro) — multipart
 * com o recibo de que o pagamento saiu.
 *
 * `lerCorpoComArquivos`, no plural: o campo `comprovante` chega repetido, uma
 * entrada por arquivo, e `lerCorpoComArquivo` devolveria só a primeira.
 *
 * O nome do campo é `comprovante`, o mesmo do reembolso, e isto não confunde
 * nada: o que separa os dois é a ROTA, e usar um nome diferente obrigaria quem
 * lê a tela a lembrar qual campo pertence a qual upload.
 */
export async function postComprovantePagamento(c: AppContext): Promise<Response> {
  try {
    const { files } = await lerCorpoComArquivos(c, 'comprovante')
    const solicitacao = await anexarComprovanteDePagamento(usuario(c), idParam(c), files)
    return c.json({ solicitacao }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/**
 * GET /api/solicitacoes/:id/comprovante-pagamento?indice=N — signed URL de 5 min.
 *
 * `indice` escolhe QUAL recibo; ausente vale 0. Rota separada da do comprovante
 * de DESPESA porque quem alcança uma não alcança a outra — ver
 * `exigirAcessoAoPagamento` no service.
 */
export async function getComprovantePagamento(c: AppContext): Promise<Response> {
  try {
    const link = await comprovantePagamentoSignedUrl(usuario(c), idParam(c), indiceDaQuery(c))
    return c.json(link, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/solicitacoes/:id/aprovar (função CFO) */
export async function postAprovar(c: AppContext): Promise<Response> {
  try {
    const solicitacao = await aprovarSolicitacao(usuario(c), idParam(c), await lerJson(c))
    return c.json({ solicitacao }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/solicitacoes/:id/reprovar (função CFO) */
export async function postReprovar(c: AppContext): Promise<Response> {
  try {
    const solicitacao = await reprovarSolicitacao(usuario(c), idParam(c), await lerJson(c))
    return c.json({ solicitacao }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/solicitacoes/:id/aprovar-cro (função CRO) */
export async function postAprovarCro(c: AppContext): Promise<Response> {
  try {
    const solicitacao = await aprovarComoCro(usuario(c), idParam(c))
    return c.json({ solicitacao }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/solicitacoes/:id/reprovar-cro (função CRO) */
export async function postReprovarCro(c: AppContext): Promise<Response> {
  try {
    const solicitacao = await reprovarComoCro(usuario(c), idParam(c), await lerJson(c))
    return c.json({ solicitacao }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** PATCH /api/solicitacoes/:id/status (CFO ou Financeiro, conforme o alvo) */
export async function patchStatus(c: AppContext): Promise<Response> {
  try {
    const solicitacao = await alterarStatus(usuario(c), idParam(c), await lerJson(c))
    return c.json({ solicitacao }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/solicitacoes/:id/recebida (RH) */
export async function postRecebida(c: AppContext): Promise<Response> {
  try {
    const solicitacao = await marcarRecebida(usuario(c), idParam(c))
    return c.json({ solicitacao }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** DELETE /api/solicitacoes/:id (Financeiro, CFO, C-Level) — exclusão lógica. */
export async function deleteSolicitacao(c: AppContext): Promise<Response> {
  try {
    await excluirSolicitacao(usuario(c), idParam(c))
    // 204: não há corpo a devolver — a linha deixou de existir para o cliente,
    // e mandá-la de volta com `excluida_em` preenchido convidaria a tela a
    // desenhar o que acabou de sumir.
    return c.body(null, 204)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/solicitacoes/comissoes (RH, C-Level e as duas funções do financeiro) */
export async function postComissao(c: AppContext): Promise<Response> {
  try {
    const solicitacao = await solicitarComissao(usuario(c), await lerJson(c))
    return c.json({ solicitacao }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/**
 * POST /api/solicitacoes/compras (qualquer autenticado)
 *
 * MULTIPART, e os arquivos são OPCIONAIS: só a modalidade "pagamento anexado"
 * (0122) traz nota fiscal. O pedido de compra de sempre manda só campos de
 * texto — e `lerCorpoComArquivos` cai no JSON quando a requisição não é
 * multipart, que é o que a tela antiga envia durante a janela de deploy.
 *
 * PLURAL desde que a compra paga passou a aceitar até cinco notas: o campo
 * continua se chamando `nota`, e é `getAll` que junta as entradas — `get`
 * devolveria a primeira e descartaria as outras quatro em silêncio, depois de
 * elas já terem subido pela rede.
 */
export async function postCompra(c: AppContext): Promise<Response> {
  try {
    const { body, files } = await lerCorpoComArquivos(c, 'nota')
    const solicitacao = await solicitarCompra(usuario(c), body, files)
    return c.json({ solicitacao }, 201)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/solicitacoes/compras/:id/aceitar — "Compramos" (Financeiro e CFO) */
export async function postAceitarCompra(c: AppContext): Promise<Response> {
  try {
    const solicitacao = await aceitarCompra(usuario(c), idParam(c))
    return c.json({ solicitacao }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}

/** POST /api/solicitacoes/compras/:id/reprovar — "Recusamos" (Financeiro e CFO) */
export async function postReprovarCompra(c: AppContext): Promise<Response> {
  try {
    const solicitacao = await reprovarCompra(usuario(c), idParam(c), await lerJson(c))
    return c.json({ solicitacao }, 200)
  } catch (err) {
    return tratar(c, err)
  }
}
