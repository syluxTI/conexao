import { rhIrrestrito } from '../../_shared/rhIrrestrito.ts'
import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { lidera } from '../../_shared/time.ts'
import { AppError } from '../../_shared/errors.ts'
import { paginasDoPdf, PdfIlegivel } from '../../_shared/pdfTexto.ts'
import type { AuthUser } from '../../_shared/types.ts'
import {
  casarPessoa,
  derivarCompetencias,
  derivarPerfil,
  interpretarProfiler,
  ProfilerInvalido,
  type CandidatoPessoa,
  type Confianca,
  type ProfilerExtraido,
} from './solidesProfiler.ts'

/**
 * Service da importação do Sólides Profiler.
 *
 * ATENÇÃO: o client supabaseAdmin usa a service_role key e IGNORA o RLS. Toda
 * autorização é REVALIDADA aqui, a partir do req.user autenticado.
 *
 * O DESENHO EM UMA FRASE: o PDF é lido NO SERVIDOR e o resultado repousa em
 * `solides_importacoes` até o RH confirmar de quem é. O browser nunca manda o
 * diagnóstico de volta — só `{id, user_id}`. Assim a decisão de QUEM É fica
 * com o humano (que é onde ela tem que estar: o casamento automático erra, e
 * erra calado) sem que o CONTEÚDO do laudo dependa do cliente.
 */

/**
 * Arquivo recebido no multipart. `buffer` é `Uint8Array` e não `Buffer` de
 * propósito: o `Buffer` do Node É um Uint8Array, mas o contrário não vale, e
 * do lado do Deno (`_shared/multipart.ts`) só existe Uint8Array. Tipar pelo
 * denominador comum mantém este arquivo e o espelho realmente iguais.
 */
export interface ArquivoUpload {
  originalname: string
  mimetype: string
  size: number
  buffer: Uint8Array
}

export class SolidesError extends AppError {
  constructor(status: number, message: string) {
    super(status, message)
    this.name = 'SolidesError'
  }
}

const BUCKET = 'documentos-pessoais'
const SIGNED_URL_SEGUNDOS = 300
const ARQUIVO_TAMANHO_MAX = 10 * 1024 * 1024

/**
 * Pasta de estágio. O primeiro segmento NÃO é o uuid de ninguém, então a
 * policy de Storage da 0002 (`foldername[1] = auth.uid() or papel = 'rh'`)
 * deixa só o RH enxergar — que é o certo para um laudo cujo dono ainda não foi
 * confirmado. Ao aplicar, o objeto migra para `<user_id>/solides/`.
 */
const PASTA_ESTAGIO = '_importacao-solides'

export interface ImportacaoResumo {
  id: string
  arquivo_nome: string
  nome_no_pdf: string | null
  email_no_pdf: string | null
  realizado_em: string | null
  user_id: string | null
  confianca: Confianca | 'manual' | null
  status: 'pendente' | 'aplicada' | 'descartada' | 'erro'
  erro: string | null
  perfil: string | null
  competencias: number
  texto_incompleto: boolean
  created_at: string
}

interface LinhaImportacao {
  id: string
  arquivo_nome: string
  arquivo_path: string
  nome_no_pdf: string | null
  email_no_pdf: string | null
  realizado_em: string | null
  user_id: string | null
  confianca: string | null
  status: string
  erro: string | null
  dados_extraidos: ProfilerExtraido | null
  created_at: string
}

const COLUNAS =
  'id, arquivo_nome, arquivo_path, nome_no_pdf, email_no_pdf, realizado_em, user_id, ' +
  'confianca, status, erro, dados_extraidos, created_at'

function resumir(l: LinhaImportacao): ImportacaoResumo {
  const d = l.dados_extraidos
  return {
    id: l.id,
    arquivo_nome: l.arquivo_nome,
    nome_no_pdf: l.nome_no_pdf,
    email_no_pdf: l.email_no_pdf,
    realizado_em: l.realizado_em,
    user_id: l.user_id,
    confianca: (l.confianca ?? null) as ImportacaoResumo['confianca'],
    status: l.status as ImportacaoResumo['status'],
    erro: l.erro,
    perfil: d?.perfil ?? null,
    competencias: d?.competencias.length ?? 0,
    texto_incompleto: d?.textoIncompleto ?? false,
    created_at: l.created_at,
  }
}

/** Nome de arquivo seguro para a key do Storage (mesma regra do módulo Cadastro). */
function sanitizarNomeArquivo(nome: string): string {
  const limpo = nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_{2,}/g, '_')
    .slice(-80)
  return limpo === '' ? 'relatorio.pdf' : limpo
}

/**
 * Valida o arquivo pelo mimetype E pelos bytes iniciais.
 *
 * O mimetype vem do browser e é palpite; `%PDF-` é o arquivo dizendo o que é.
 */
function validarPdf(file: ArquivoUpload | undefined): ArquivoUpload {
  if (!file) throw new SolidesError(400, 'Envie o arquivo no campo "arquivo".')
  if (file.size > ARQUIVO_TAMANHO_MAX) {
    throw new SolidesError(400, 'Arquivo muito grande. O tamanho máximo é 10 MB.')
  }
  const assinatura = String.fromCharCode(...file.buffer.subarray(0, 5))
  if (file.mimetype !== 'application/pdf' || assinatura !== '%PDF-') {
    throw new SolidesError(400, `"${file.originalname}" não é um PDF.`)
  }
  return file
}

/* ─────────────────────── Candidatos ao casamento ───────────────────────── */

/**
 * Todo mundo que pode ser dono de um relatório, com o e-mail de LOGIN.
 *
 * `profiles` não tem coluna de e-mail — ele vive só em `auth.users`, fora do
 * alcance da anon key. Por isso o casamento não pode acontecer no browser com
 * uma consulta direta: precisa desta rota, que é `requireRole('rh')`.
 */
export async function listarCandidatos(): Promise<CandidatoPessoa[]> {
  const { data: perfis, error } = await supabaseAdmin.from('profiles').select('id, nome, setor')
  if (error) throw error

  const emailPorId = new Map<string, string>()
  for (let pagina = 1; pagina <= 10; pagina++) {
    const { data, error: erroAuth } = await supabaseAdmin.auth.admin.listUsers({
      page: pagina,
      perPage: 200,
    })
    if (erroAuth) throw erroAuth
    for (const u of data.users) if (u.email) emailPorId.set(u.id, u.email)
    if (data.users.length < 200) break
  }

  return (perfis ?? []).map((p) => ({
    id: p.id as string,
    nome: (p.nome as string | null) ?? null,
    setor: (p.setor as string | null) ?? null,
    email: emailPorId.get(p.id as string) ?? null,
  }))
}

/* ───────────────────────────── Recebimento ─────────────────────────────── */

/**
 * POST /api/testes/solides/importacoes — recebe UM PDF, lê e põe em estágio.
 *
 * Um PDF por requisição de propósito: dá a cada leitura o seu próprio
 * orçamento de CPU na Edge Function, e um arquivo ilegível no meio de 36 não
 * derruba os outros 35.
 */
export async function receberImportacao(
  user: AuthUser,
  file: ArquivoUpload | undefined,
): Promise<ImportacaoResumo> {
  const arquivo = validarPdf(file)

  let extraido: ProfilerExtraido
  try {
    extraido = interpretarProfiler(await paginasDoPdf(arquivo.buffer))
  } catch (e) {
    if (e instanceof ProfilerInvalido || e instanceof PdfIlegivel) {
      throw new SolidesError(422, `"${arquivo.originalname}": ${e.message}`)
    }
    throw e
  }

  const casamento = casarPessoa(extraido, await listarCandidatos())

  // Sobe o arquivo ANTES de gravar a linha: se o Storage falhar, não sobra
  // linha apontando para arquivo inexistente. Órfão no bucket é barato.
  const id = crypto.randomUUID()
  const key = `${PASTA_ESTAGIO}/${id}-${sanitizarNomeArquivo(arquivo.originalname)}`
  const { error: erroUpload } = await supabaseAdmin.storage
    .from(BUCKET)
    .upload(key, arquivo.buffer, { contentType: 'application/pdf' })
  if (erroUpload) throw erroUpload

  const { data, error } = await supabaseAdmin
    .from('solides_importacoes')
    .insert({
      id,
      arquivo_nome: arquivo.originalname,
      arquivo_path: key,
      nome_no_pdf: extraido.nome,
      email_no_pdf: extraido.email,
      realizado_em: extraido.realizadoEm,
      user_id: casamento.user_id,
      confianca: casamento.confianca,
      status: 'pendente',
      dados_extraidos: extraido,
      enviado_por: user.id,
    })
    .select(COLUNAS)
    .single()
  if (error) throw error
  return resumir(data as unknown as LinhaImportacao)
}

/** GET /api/testes/solides/importacoes (RH/C-Level) — a fila de revisão. */
export async function listarImportacoes(): Promise<ImportacaoResumo[]> {
  const { data, error } = await supabaseAdmin
    .from('solides_importacoes')
    .select(COLUNAS)
    .neq('status', 'descartada')
    .order('created_at', { ascending: true })
  if (error) throw error
  return (data as unknown as LinhaImportacao[]).map(resumir)
}

/**
 * POST /api/testes/solides/importacoes/recasar — reavalia as pendentes.
 *
 * É o que resolve os relatórios de quem ainda não tinha conta quando o PDF foi
 * enviado: cadastrada a pessoa, o RH aperta o botão e a sugestão aparece —
 * sem reenviar o arquivo e sem reprocessar o PDF.
 */
export async function recasarPendentes(): Promise<ImportacaoResumo[]> {
  const { data, error } = await supabaseAdmin
    .from('solides_importacoes')
    .select(COLUNAS)
    .eq('status', 'pendente')
  if (error) throw error

  const candidatos = await listarCandidatos()
  for (const linha of data as unknown as LinhaImportacao[]) {
    // Escolha feita a mão pelo RH não é sobrescrita por palpite de máquina.
    if (linha.confianca === 'manual') continue
    if (linha.dados_extraidos == null) continue
    const c = casarPessoa(linha.dados_extraidos, candidatos)
    if (c.user_id === linha.user_id && c.confianca === linha.confianca) continue
    const { error: erroUpdate } = await supabaseAdmin
      .from('solides_importacoes')
      .update({ user_id: c.user_id, confianca: c.confianca })
      .eq('id', linha.id)
    if (erroUpdate) throw erroUpdate
  }
  return listarImportacoes()
}

/* ───────────────────────────── Aplicação ───────────────────────────────── */

export interface ResultadoAplicacao {
  id: string
  ok: boolean
  erro?: string
}

/**
 * POST /api/testes/solides/importacoes/aplicar — grava o diagnóstico.
 *
 * NÃO reprocessa o PDF: lê `dados_extraidos` do banco. O corpo traz só
 * `{id, user_id}`, então o cliente escolhe a PESSOA e nada mais.
 *
 * Cada item é independente e idempotente: reaplicar é seguro, e uma linha com
 * problema não invalida as outras.
 */
export async function aplicarImportacoes(
  user: AuthUser,
  itens: { id: string; user_id: string }[],
): Promise<ResultadoAplicacao[]> {
  if (!Array.isArray(itens) || itens.length === 0) {
    throw new SolidesError(400, 'Informe as importações a aplicar.')
  }

  const resultados: ResultadoAplicacao[] = []
  for (const item of itens) {
    try {
      await aplicarUma(user, item.id, item.user_id)
      resultados.push({ id: item.id, ok: true })
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      resultados.push({ id: item.id, ok: false, erro: msg })
      await supabaseAdmin
        .from('solides_importacoes')
        .update({ status: 'erro', erro: msg })
        .eq('id', item.id)
    }
  }
  return resultados
}

async function aplicarUma(user: AuthUser, id: string, userId: string): Promise<void> {
  if (typeof userId !== 'string' || userId === '') {
    throw new SolidesError(400, 'Escolha de quem é este relatório antes de aplicar.')
  }

  const { data: linha, error } = await supabaseAdmin
    .from('solides_importacoes')
    .select(COLUNAS)
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!linha) throw new SolidesError(404, 'Importação não encontrada.')

  const importacao = linha as unknown as LinhaImportacao
  const extraido = importacao.dados_extraidos
  if (extraido == null) throw new SolidesError(422, 'Esta importação não tem dados lidos.')

  const { data: perfilAlvo, error: erroPerfil } = await supabaseAdmin
    .from('profiles')
    .select('id')
    .eq('id', userId)
    .maybeSingle()
  if (erroPerfil) throw erroPerfil
  if (!perfilAlvo) throw new SolidesError(404, 'Colaborador não encontrado.')

  // O PDF sai do estágio para a pasta do dono. `move` não recopia bytes.
  const destino = `${userId}/solides/${crypto.randomUUID()}-${sanitizarNomeArquivo(importacao.arquivo_nome)}`
  if (importacao.arquivo_path !== destino) {
    const { error: erroMove } = await supabaseAdmin.storage
      .from(BUCKET)
      .move(importacao.arquivo_path, destino)
    if (erroMove) throw erroMove
  }

  await gravarDiagnostico(user, userId, extraido, destino, importacao.arquivo_nome, async () => {
    const { error: erroStatus } = await supabaseAdmin
      .from('solides_importacoes')
      .update({
        status: 'aplicada',
        user_id: userId,
        erro: null,
        arquivo_path: destino,
        aplicada_em: new Date().toISOString(),
      })
      .eq('id', id)
    if (erroStatus) throw erroStatus
  })
}

/**
 * Grava o diagnóstico de UMA pessoa: perfil, competências, e a faxina do PDF
 * anterior.
 *
 * Existe para que os DOIS caminhos de entrada — a fila da aba Testes e o envio
 * direto pela aba PDI — escrevam pelo mesmo lugar. Duas cópias desta sequência
 * divergiriam no primeiro ajuste, e a que divergisse deixaria lixo no Storage.
 *
 * `apontarLinha` roda entre a escrita e a faxina: é onde cada caminho atualiza
 * a sua linha de `solides_importacoes`. A ORDEM É A REGRA — o arquivo velho só
 * pode sumir DEPOIS de a linha nova apontar para o novo. Ao contrário, sobra
 * linha apontando para arquivo apagado, que é o que quebra a tela.
 */
async function gravarDiagnostico(
  user: AuthUser,
  userId: string,
  extraido: ProfilerExtraido,
  destino: string,
  arquivoNome: string,
  apontarLinha: () => Promise<void>,
): Promise<void> {
  const { data: anterior } = await supabaseAdmin
    .from('solides_perfil')
    .select('arquivo_path')
    .eq('user_id', userId)
    .maybeSingle()

  const derivado = derivarPerfil(extraido)
  const { error: erroUpsert } = await supabaseAdmin.from('solides_perfil').upsert(
    {
      user_id: userId,
      ...derivado,
      arquivo_path: destino,
      arquivo_nome: arquivoNome,
      importado_por: user.id,
      importado_em: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  )
  if (erroUpsert) throw erroUpsert

  // Apaga e reinsere: o índice único (user_id, nome) da 0046 impede duplicar,
  // e apagar antes evita que uma competência que saísse do catálogo ficasse
  // órfã de uma importação anterior.
  const { error: erroDelete } = await supabaseAdmin
    .from('solides_competencias')
    .delete()
    .eq('user_id', userId)
  if (erroDelete) throw erroDelete

  const { error: erroComp } = await supabaseAdmin
    .from('solides_competencias')
    .insert(derivarCompetencias(extraido).map((c) => ({ user_id: userId, ...c })))
  if (erroComp) throw erroComp

  await apontarLinha()

  if (anterior?.arquivo_path != null && anterior.arquivo_path !== destino) {
    await supabaseAdmin.storage.from(BUCKET).remove([anterior.arquivo_path as string])
  }
}

/**
 * POST /api/testes/solides/:userId/arquivo (RH) — sobe o relatório JÁ sabendo
 * de quem é, e aplica na hora.
 *
 * É o caminho da aba PDI: o RH está com a pessoa aberta na tela, então a fila
 * de conferência da aba Testes — que existe para descobrir o dono de 36 PDFs de
 * uma vez — só atrapalharia. Por isso não há estágio: o arquivo já nasce em
 * `<user_id>/solides/`.
 *
 * A linha em `solides_importacoes` é gravada mesmo assim, como `aplicada` e
 * `manual`: a fila do RH continua sendo o registro de tudo que entrou, venha
 * por onde vier.
 *
 * Substituir é o comportamento esperado — perfil e competências são 1:1 por
 * pessoa. Devolve o nome que veio DENTRO do PDF para a tela poder dizer de quem
 * era o relatório que acabou de ser aplicado.
 */
export async function importarRelatorioDe(
  user: AuthUser,
  userId: string,
  file: ArquivoUpload | undefined,
): Promise<{ nome_no_pdf: string | null; perfil: string | null; competencias: number }> {
  if (typeof userId !== 'string' || userId === '') {
    throw new SolidesError(400, 'Informe de quem é o relatório.')
  }
  const arquivo = validarPdf(file)

  const { data: perfilAlvo, error: erroPerfil } = await supabaseAdmin
    .from('profiles')
    .select('id')
    .eq('id', userId)
    .maybeSingle()
  if (erroPerfil) throw erroPerfil
  if (!perfilAlvo) throw new SolidesError(404, 'Colaborador não encontrado.')

  let extraido: ProfilerExtraido
  try {
    extraido = interpretarProfiler(await paginasDoPdf(arquivo.buffer))
  } catch (e) {
    if (e instanceof ProfilerInvalido || e instanceof PdfIlegivel) {
      throw new SolidesError(422, `"${arquivo.originalname}": ${e.message}`)
    }
    throw e
  }

  // Sobe ANTES de gravar linha, como em `receberImportacao`: se o Storage
  // falhar, não sobra registro apontando para arquivo inexistente.
  const id = crypto.randomUUID()
  const destino = `${userId}/solides/${id}-${sanitizarNomeArquivo(arquivo.originalname)}`
  const { error: erroUpload } = await supabaseAdmin.storage
    .from(BUCKET)
    .upload(destino, arquivo.buffer, { contentType: 'application/pdf' })
  if (erroUpload) throw erroUpload

  await gravarDiagnostico(user, userId, extraido, destino, arquivo.originalname, async () => {
    const { error } = await supabaseAdmin.from('solides_importacoes').insert({
      id,
      arquivo_nome: arquivo.originalname,
      arquivo_path: destino,
      nome_no_pdf: extraido.nome,
      email_no_pdf: extraido.email,
      realizado_em: extraido.realizadoEm,
      user_id: userId,
      confianca: 'manual',
      status: 'aplicada',
      dados_extraidos: extraido,
      enviado_por: user.id,
      aplicada_em: new Date().toISOString(),
    })
    if (error) throw error
  })

  return {
    nome_no_pdf: extraido.nome,
    perfil: extraido.perfil,
    competencias: extraido.competencias.length,
  }
}

/** POST .../importacoes/:id/pessoa — o RH corrige de quem é o relatório. */
export async function definirPessoa(id: string, userId: string | null): Promise<ImportacaoResumo> {
  const { data, error } = await supabaseAdmin
    .from('solides_importacoes')
    .update({ user_id: userId, confianca: userId == null ? 'nenhuma' : 'manual' })
    .eq('id', id)
    .select(COLUNAS)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new SolidesError(404, 'Importação não encontrada.')
  return resumir(data as unknown as LinhaImportacao)
}

/** DELETE .../importacoes/:id — some a linha e o PDF em estágio. */
export async function descartarImportacao(id: string): Promise<void> {
  const { data, error } = await supabaseAdmin
    .from('solides_importacoes')
    .select('arquivo_path, status')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new SolidesError(404, 'Importação não encontrada.')
  if (data.status === 'aplicada') {
    throw new SolidesError(
      409,
      'Esta importação já foi aplicada. Para desfazer, remova o diagnóstico do colaborador.',
    )
  }

  const { error: erroDelete } = await supabaseAdmin
    .from('solides_importacoes')
    .delete()
    .eq('id', id)
  if (erroDelete) throw erroDelete
  await supabaseAdmin.storage.from(BUCKET).remove([data.arquivo_path as string])
}

/* ────────────────────── Relatório de um colaborador ────────────────────── */

/**
 * Quem chama é o LÍDER de `donoId` — gestor direto dele ou líder da squad dele
 * (0098)?
 *
 * Pergunta ao banco (`lidera`) no servidor, e não confia no que a tela mandou —
 * a lista de alvos do frontend vem de uma consulta do navegador, e é justamente
 * ela que decide se o botão aparece. Aqui é onde o acesso é concedido.
 *
 * Exige `papel = 'lider'` ALÉM do vínculo: um `gestor_id` preenchido por engano
 * no cadastro não deve virar acesso a laudo comportamental por si só.
 */
export async function ehLiderDoDono(user: AuthUser, donoId: string): Promise<boolean> {
  if (user.papel !== 'lider') return false
  return lidera(user.id, donoId)
}

/**
 * GET /api/testes/solides/:userId/arquivo — signed URL de 300 s do PDF.
 *
 * Autorização condicional (dono, rh/cfo, ou GESTOR DIRETO do dono), por isso
 * fica aqui e não num `requireRole` na rota.
 *
 * O GESTOR ENTROU DEPOIS. Antes ele ficava fora, com o argumento de que já lê o
 * diagnóstico estruturado pelo RLS de `solides_perfil` e o laudo de 7 páginas
 * excederia a finalidade dele (LGPD art. 11, minimização). A decisão de produto
 * mudou: ele precisa do laudo para conduzir o PDI de quem lidera.
 *
 * O que sobrou do argumento é o LIMITE — o TIME do líder (gestor direto ou
 * squad, 0098), conferido no banco aqui e agora. Não vale o setor, e não vale
 * o `gestor_id` que o navegador afirmou: a tela usa a lista que ela carregou, e
 * esta função é a que responde pelo acesso a dado sensível.
 */
export async function arquivoSolidesSignedUrl(
  user: AuthUser,
  userId: string,
): Promise<{ url: string }> {
  const podeAdministrar = user.papel === 'rh' || user.papel === 'cfo'
  const ehDono = user.id === userId
  if (!ehDono && !podeAdministrar && !(await ehLiderDoDono(user, userId))) {
    if (!rhIrrestrito(user)) {
      throw new SolidesError(
        403,
        'Você só pode abrir o próprio relatório ou o de quem você lidera.',
      )
    }
  }

  const { data, error } = await supabaseAdmin
    .from('solides_perfil')
    .select('arquivo_path')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw error
  if (!data?.arquivo_path) throw new SolidesError(404, 'Sem relatório original guardado.')

  const { data: assinada, error: erroUrl } = await supabaseAdmin.storage
    .from(BUCKET)
    .createSignedUrl(data.arquivo_path as string, SIGNED_URL_SEGUNDOS)
  if (erroUrl) throw erroUrl
  return { url: assinada.signedUrl }
}

/** DELETE /api/testes/solides/:userId (RH) — tira o diagnóstico e o PDF. */
export async function removerDiagnostico(userId: string): Promise<void> {
  const { data } = await supabaseAdmin
    .from('solides_perfil')
    .select('arquivo_path')
    .eq('user_id', userId)
    .maybeSingle()

  const { error: erroComp } = await supabaseAdmin
    .from('solides_competencias')
    .delete()
    .eq('user_id', userId)
  if (erroComp) throw erroComp

  const { error } = await supabaseAdmin.from('solides_perfil').delete().eq('user_id', userId)
  if (error) throw error

  if (data?.arquivo_path != null) {
    await supabaseAdmin.storage.from(BUCKET).remove([data.arquivo_path as string])
  }
}
