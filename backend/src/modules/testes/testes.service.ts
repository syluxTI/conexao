import { rhIrrestrito } from '../../lib/rhIrrestrito'
import { supabaseAdmin } from '../../config/supabaseAdmin'
import { urlsDeImagens } from '../../lib/imagem'
import type { AuthUser } from '../../types'
import { ehLiderDoDono } from './solides.service'

/**
 * Service do módulo Testes comportamentais.
 *
 * ATENÇÃO: o client supabaseAdmin usa a service_role key e IGNORA o RLS.
 * Toda autorização é REVALIDADA aqui, manualmente, a partir do req.user
 * autenticado — nunca confie no frontend.
 *
 * Regras: o PRÓPRIO usuário salva o resultado dos testes que responde
 * (upsert por user_id + teste — refazer sobrescreve). A exclusão é do dono do
 * resultado ou do RH/C-Level.
 *
 * O RH ANEXA o relatório de um teste feito fora do portal (0110) — só o
 * arquivo, sem números. Não é resultado: vai para `teste_anexos`, não entra no
 * compilado e é a base da análise comportamental no PDI.
 *
 * QUEM VÊ (decisão de 28/09/2026): o compilado e os gráficos são de TODOS os
 * colaboradores — sai de `listarCompilado`. O relatório anexado fica com o
 * dono, o líder direto e o RH/C-Level — sai de `listarAnexos`.
 */

/** Erro de domínio com status HTTP — o controller traduz em `{ error }`. */
export class TestesError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message)
    this.name = 'TestesError'
  }
}

export const TESTES = ['perfil', 'disc', 'mbti', 'ie'] as const
export type TesteId = (typeof TESTES)[number]

export type TestesBody = Record<string, unknown>

/**
 * Arquivo recebido via multipart — o `req.file` do multer. `buffer` é
 * Uint8Array (o Buffer do Node é um) para o tipo servir aos dois runtimes.
 */
export interface ArquivoUpload {
  originalname: string
  mimetype: string
  size: number
  buffer: Uint8Array
}

interface TesteResultado {
  id: string
  user_id: string
  teste: TesteId
  respostas: Record<string, unknown> | null
  resultado: Record<string, unknown> | null
  origem: 'autorrespondido' | 'rh'
  lancado_por: string | null
  anexo_path: string | null
  anexo_nome: string | null
  created_at: string
  updated_at: string
}

/** O relatório anexado vai para o mesmo bucket privado do laudo Sólides. */
const BUCKET = 'documentos-pessoais'
const SIGNED_URL_SEGUNDOS = 300
/** Teto do anexo — o mesmo do laudo Sólides e dos anexos de meta. */
export const ANEXO_TESTE_MAX = 10 * 1024 * 1024

/**
 * Formatos aceitos no anexo, conferidos pelo mimetype E pelos bytes iniciais:
 * o mimetype vem do browser e é palpite; a assinatura é o arquivo dizendo o
 * que é. PDF é o relatório de sempre; imagem cobre o print da plataforma.
 */
const FORMATOS: { mimetype: string; assinatura: number[] }[] = [
  { mimetype: 'application/pdf', assinatura: [0x25, 0x50, 0x44, 0x46, 0x2d] }, // %PDF-
  { mimetype: 'image/png', assinatura: [0x89, 0x50, 0x4e, 0x47] },
  { mimetype: 'image/jpeg', assinatura: [0xff, 0xd8, 0xff] },
]

/** Objeto JSON simples (jsonb) ou null; 400 com o rótulo quando inválido. */
function objetoOuNull(value: unknown, rotulo: string): Record<string, unknown> | null {
  if (value == null) return null
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new TestesError(400, `${rotulo} inválido: envie um objeto JSON.`)
  }
  return value as Record<string, unknown>
}

/** Nome de arquivo seguro para a key do Storage (mesma regra do Sólides). */
function sanitizarNomeArquivo(nome: string): string {
  const limpo = nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_{2,}/g, '_')
    .slice(-80)
  return limpo === '' ? 'relatorio' : limpo
}

function validarAnexo(file: ArquivoUpload | undefined): ArquivoUpload {
  if (!file) {
    throw new TestesError(400, 'Anexe o relatório do teste (PDF, PNG ou JPG) no campo "arquivo".')
  }
  if (file.size > ANEXO_TESTE_MAX) {
    throw new TestesError(400, 'Arquivo muito grande. O tamanho máximo é 10 MB.')
  }
  const formato = FORMATOS.find((f) => f.mimetype === file.mimetype)
  const confere = formato != null && formato.assinatura.every((b, i) => file.buffer[i] === b)
  if (!confere) {
    throw new TestesError(400, `"${file.originalname}" não é um PDF nem uma imagem PNG/JPG.`)
  }
  return file
}

/**
 * Tira o arquivo do Storage. Falha aqui não desfaz a operação que já valeu —
 * sobra um objeto órfão no bucket privado, que ninguém alcança sem a key.
 */
async function removerArquivo(path: string | null): Promise<void> {
  if (path == null) return
  await supabaseAdmin.storage.from(BUCKET).remove([path])
}

/**
 * POST /api/testes/resultado — o PRÓPRIO usuário salva o resultado de um
 * teste respondido. Upsert por (user_id, teste): refazer sobrescreve —
 * inclusive o que o RH lançou com números antes da 0110.
 *
 * O relatório anexado NÃO sai junto: desde a 0110 ele é de `teste_anexos`, e
 * a key que a linha antiga guardava aponta para o mesmo arquivo de lá.
 */
export async function salvarResultado(user: AuthUser, body: TestesBody): Promise<TesteResultado> {
  const teste = typeof body.teste === 'string' ? body.teste.trim() : ''
  if (!(TESTES as readonly string[]).includes(teste)) {
    throw new TestesError(400, 'Teste inválido. Use perfil, disc, mbti ou ie.')
  }

  const respostas = objetoOuNull(body.respostas, 'Formato das respostas')
  const resultado = objetoOuNull(body.resultado, 'Formato do resultado')
  if (resultado == null) {
    throw new TestesError(400, 'Informe o resultado calculado do teste.')
  }

  const { data, error } = await supabaseAdmin
    .from('teste_resultados')
    .upsert(
      {
        user_id: user.id,
        teste,
        respostas,
        resultado,
        origem: 'autorrespondido',
        lancado_por: null,
        anexo_path: null,
        anexo_nome: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id,teste' },
    )
    .select('*')
    .single()
  if (error) throw error
  return data as TesteResultado
}

export interface RespostaPublica {
  id: string
  teste: TesteId
  nome: string
  email: string
  created_at: string
}

const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export async function responderTestePublico(body: TestesBody): Promise<RespostaPublica> {
  const teste = typeof body.teste === 'string' ? body.teste.trim() : ''
  if (!(TESTES as readonly string[]).includes(teste)) {
    throw new TestesError(404, 'Este teste não existe.')
  }
  const nome = typeof body.nome === 'string' ? body.nome.trim().replace(/\s+/g, ' ') : ''
  if (nome.length < 2 || nome.length > 120) {
    throw new TestesError(400, 'Informe seu nome.')
  }
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
  if (email.length < 5 || email.length > 160 || !RE_EMAIL.test(email)) {
    throw new TestesError(400, 'Informe um e-mail válido.')
  }

  const respostas = objetoOuNull(body.respostas, 'Formato das respostas')
  if (respostas == null || Object.keys(respostas).length === 0) {
    throw new TestesError(400, 'Responda todas as questões antes de enviar.')
  }
  if (Object.values(respostas).some((v) => !Number.isInteger(v))) {
    throw new TestesError(400, 'Formato das respostas inválido.')
  }
  const resultado = objetoOuNull(body.resultado, 'Formato do resultado')
  if (resultado == null) {
    throw new TestesError(400, 'Informe o resultado calculado do teste.')
  }

  const { data: dono, error: erroDono } = await supabaseAdmin.rpc('usuario_por_email', {
    p_email: email,
  })
  if (erroDono != null && erroDono.code !== 'PGRST202' && erroDono.code !== '42883') {
    throw erroDono
  }
  const donoId = typeof dono === 'string' && dono !== '' ? dono : null

  if (donoId != null) {
    const { data: existente, error: erroExistente } = await supabaseAdmin
      .from('teste_resultados')
      .select('id')
      .eq('user_id', donoId)
      .eq('teste', teste)
      .maybeSingle()
    if (erroExistente) throw erroExistente
    if (existente != null) {
      throw new TestesError(409, 'Você já respondeu a este teste, obrigado por tudo.')
    }

    const { data: linha, error: erroLinha } = await supabaseAdmin
      .from('teste_resultados')
      .insert({
        user_id: donoId,
        teste,
        respostas,
        resultado,
        origem: 'autorrespondido',
        lancado_por: null,
      })
      .select('id, created_at')
      .single()
    if (erroLinha) {
      if (erroLinha.code === '23505') {
        throw new TestesError(409, 'Você já respondeu a este teste, obrigado por tudo.')
      }
      throw erroLinha
    }
    const gravada = linha as { id: string; created_at: string }
    return {
      id: gravada.id,
      teste: teste as TesteId,
      nome,
      email,
      created_at: gravada.created_at,
    }
  }

  const { data, error } = await supabaseAdmin
    .from('teste_respostas_publicas')
    .insert({ teste, nome, email, respostas, resultado })
    .select('id, teste, nome, email, created_at')
    .single()
  if (error) {
    if (error.code === '23505') {
      throw new TestesError(409, 'Você já respondeu a este teste, obrigado por tudo.')
    }
    throw error
  }
  return data as RespostaPublica
}

/**
 * DELETE /api/testes/resultado/:id — exclui um resultado.
 * Autorizado para o DONO do resultado ou para RH/C-Level; 403 para os demais.
 */
export async function excluirResultado(user: AuthUser, id: string): Promise<TesteResultado> {
  const { data, error } = await supabaseAdmin
    .from('teste_resultados')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new TestesError(404, 'Resultado de teste não encontrado.')

  const registro = data as TesteResultado
  if (registro.user_id !== user.id && user.papel !== 'rh' && user.papel !== 'cfo') {
    if (!rhIrrestrito(user)) {
      throw new TestesError(403, 'Você só pode excluir os próprios resultados de teste.')
    }
  }

  // O relatório anexado (`anexo_path`, de antes da 0110) fica: ele é de
  // `teste_anexos`, e sai por `excluirAnexo`.
  const { error: delError } = await supabaseAdmin.from('teste_resultados').delete().eq('id', id)
  if (delError) throw delError
  return registro
}

/* ─────────────────────── Testes anexados pelo RH ─────────────────────── */

/** Os testes que o RH anexa: os que têm versão fora do portal. O QE (`ie`) entrou na 0124. */
export const TESTES_ANEXAVEIS = ['perfil', 'disc', 'mbti', 'ie'] as const
export type TesteAnexavel = (typeof TESTES_ANEXAVEIS)[number]

/** Linha da tabela `teste_anexos` (0110). */
interface TesteAnexo {
  id: string
  user_id: string
  teste: TesteAnexavel
  arquivo_path: string
  arquivo_nome: string
  mimetype: string | null
  enviado_por: string | null
  created_at: string
}

/**
 * O anexo como a tela recebe: sem a key do Storage, com o link assinado de
 * 300 s. `url` null quando o arquivo sumiu do bucket — a lista sai do mesmo
 * jeito, em vez de cair inteira por um arquivo.
 */
export interface TesteAnexoParaTela {
  id: string
  user_id: string
  teste: TesteAnexavel
  arquivo_nome: string
  mimetype: string | null
  created_at: string
  url: string | null
  miniatura: string | null
}

function paraTela(
  linha: TesteAnexo,
  url: string | null,
  miniatura: string | null = null,
): TesteAnexoParaTela {
  return {
    id: linha.id,
    user_id: linha.user_id,
    teste: linha.teste,
    arquivo_nome: linha.arquivo_nome,
    mimetype: linha.mimetype,
    created_at: linha.created_at,
    url,
    miniatura,
  }
}

/**
 * POST /api/testes/anexos (RH) — o relatório de um teste feito FORA do portal.
 *
 * Só o arquivo, sem números (0110): não vira resultado, não entra no compilado
 * e não toca o teste que a pessoa respondeu aqui. Cada envio é UM arquivo e uma
 * linha nova — o relatório que vem em várias imagens chega em vários envios.
 */
export async function anexarTeste(
  user: AuthUser,
  body: TestesBody,
  file: ArquivoUpload | undefined,
): Promise<TesteAnexoParaTela> {
  const userId = typeof body.user_id === 'string' ? body.user_id.trim() : ''
  if (userId === '') throw new TestesError(400, 'Escolha o colaborador.')
  const teste = typeof body.teste === 'string' ? body.teste.trim() : ''
  if (!(TESTES_ANEXAVEIS as readonly string[]).includes(teste)) {
    throw new TestesError(400, 'Teste inválido. Use perfil, disc, mbti ou ie.')
  }
  const arquivo = validarAnexo(file)

  const { data: perfil, error: erroPerfil } = await supabaseAdmin
    .from('profiles')
    .select('id')
    .eq('id', userId)
    .maybeSingle()
  if (erroPerfil) throw erroPerfil
  if (!perfil) throw new TestesError(404, 'Colaborador não encontrado.')

  // Sobe ANTES de gravar a linha: se o Storage falhar, não sobra anexo
  // apontando para arquivo inexistente.
  const destino = `${userId}/testes/${teste}-${crypto.randomUUID()}-${sanitizarNomeArquivo(arquivo.originalname)}`
  const { error: erroUpload } = await supabaseAdmin.storage
    .from(BUCKET)
    .upload(destino, arquivo.buffer, { contentType: arquivo.mimetype })
  if (erroUpload) throw erroUpload

  const { data, error } = await supabaseAdmin
    .from('teste_anexos')
    .insert({
      user_id: userId,
      teste,
      arquivo_path: destino,
      arquivo_nome: arquivo.originalname,
      mimetype: arquivo.mimetype,
      enviado_por: user.id,
    })
    .select('*')
    .single()
  if (error) {
    await removerArquivo(destino)
    throw error
  }
  return paraTela(data as TesteAnexo, null)
}

/**
 * GET /api/testes/anexos/:userId — os relatórios anexados de uma pessoa, do
 * mais novo para o mais antigo, cada um com signed URL de 300 s.
 *
 * Mesma régua do laudo Sólides (`arquivoSolidesSignedUrl`): o dono, o
 * RH/C-Level e o LÍDER do time do dono. O compilado e os gráficos são de todos;
 * o relatório original, não — ele traz mais do que o resultado (nome, e-mail,
 * textos).
 */
export async function listarAnexos(
  user: AuthUser,
  donoId: string,
): Promise<TesteAnexoParaTela[]> {
  const podeVer =
    user.id === donoId ||
    user.papel === 'rh' ||
    user.papel === 'cfo' ||
    (await ehLiderDoDono(user, donoId))
  if (!podeVer) {
    if (!rhIrrestrito(user)) {
      throw new TestesError(403, 'Os testes anexados ficam com o dono, o líder dele e o RH.')
    }
  }

  const { data, error } = await supabaseAdmin
    .from('teste_anexos')
    .select('*')
    .eq('user_id', donoId)
    .order('created_at', { ascending: false })
  if (error) throw error
  const linhas = (data ?? []) as TesteAnexo[]
  if (linhas.length === 0) return []

  const { data: assinadas, error: erroUrl } = await supabaseAdmin.storage
    .from(BUCKET)
    .createSignedUrls(
      linhas.map((l) => l.arquivo_path),
      SIGNED_URL_SEGUNDOS,
    )
  if (erroUrl) throw erroUrl
  const urlDe = new Map<string, string>()
  for (const item of assinadas ?? []) {
    // Uma entrada por key, com `error` na que falhou (arquivo apagado à mão).
    if (item.signedUrl != null && item.path != null) urlDe.set(item.path, item.signedUrl)
  }

  const miniaturaDe = await urlsDeImagens(
    supabaseAdmin.storage,
    BUCKET,
    linhas
      .filter((l) => l.mimetype?.startsWith('image/') === true)
      .map((l) => l.arquivo_path),
    'miniatura',
    SIGNED_URL_SEGUNDOS,
  )

  return linhas.map((l) =>
    paraTela(l, urlDe.get(l.arquivo_path) ?? null, miniaturaDe.get(l.arquivo_path) ?? null),
  )
}

/** DELETE /api/testes/anexos/:id (RH) — tira o anexo e o arquivo. */
export async function excluirAnexo(id: string): Promise<TesteAnexoParaTela> {
  const { data, error } = await supabaseAdmin
    .from('teste_anexos')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new TestesError(404, 'Anexo não encontrado.')

  const anexo = data as TesteAnexo
  const { error: delError } = await supabaseAdmin.from('teste_anexos').delete().eq('id', id)
  if (delError) throw delError
  await removerArquivo(anexo.arquivo_path)
  return paraTela(anexo, null)
}

/* ──────────────────────── Compilado para todos ──────────────────────── */

export interface PessoaCompilado {
  id: string
  nome: string | null
  setor: string | null
}

export interface ResultadoCompilado {
  id: string
  user_id: string
  teste: TesteId
  resultado: Record<string, unknown> | null
  origem: 'autorrespondido' | 'rh'
  updated_at: string
}

/** Só o que o radar do Profile usa — o laudo (talento, aderentes, PDF) não sai. */
export interface SolidesCompilado {
  user_id: string
  perfil: string | null
  fator_executor: number | null
  fator_comunicador: number | null
  fator_planejador: number | null
  fator_analista: number | null
  atualizado_em: string | null
}

export interface Compilado {
  pessoas: PessoaCompilado[]
  resultados: ResultadoCompilado[]
  solides: SolidesCompilado[]
}

/**
 * GET /api/testes/compilado — o compilado e os gráficos de TODO MUNDO, para
 * qualquer colaborador (decisão de 28/09/2026).
 *
 * Sai do backend, e não de uma leitura direta, porque o RLS de
 * `teste_resultados`, `solides_perfil` e `profiles` não foi aberto: abrir
 * entregaria também as respostas brutas do questionário, o laudo Sólides e o
 * cadastro inteiro. Daqui sai o recorte que foi decidido — nome, setor e o
 * resultado — e nada mais.
 *
 * Quem aparece: para o RH e o C-Level, todos, como a leitura direta já dava.
 * Para os demais, o quadro ativo — sem desligados e sem a conta protegida
 * (0074), que é administração do portal e não gente do quadro.
 */
export async function listarCompilado(user: AuthUser): Promise<Compilado> {
  const [perfis, desligamentos, testes, solides] = await Promise.all([
    supabaseAdmin.from('profiles').select('id, nome, setor, protegido'),
    supabaseAdmin.from('desligamentos').select('user_id'),
    supabaseAdmin
      .from('teste_resultados')
      .select('id, user_id, teste, resultado, origem, updated_at'),
    supabaseAdmin
      .from('solides_perfil')
      .select(
        'user_id, perfil, fator_executor, fator_comunicador, fator_planejador, fator_analista, atualizado_em',
      ),
  ])
  for (const r of [perfis, desligamentos, testes, solides]) if (r.error) throw r.error

  const verTodos = user.papel === 'rh' || user.papel === 'cfo'
  const saiu = new Set((desligamentos.data ?? []).map((d) => d.user_id as string))
  const linhasPerfil = (perfis.data ?? []) as {
    id: string
    nome: string | null
    setor: string | null
    protegido: boolean | null
  }[]
  const visiveis = linhasPerfil.filter(
    (p) => verTodos || p.id === user.id || (!saiu.has(p.id) && p.protegido !== true),
  )
  const ids = new Set(visiveis.map((p) => p.id))

  const resultados = ((testes.data ?? []) as TesteResultado[])
    .filter((t) => ids.has(t.user_id))
    .map((t) => ({
      id: t.id,
      user_id: t.user_id,
      teste: t.teste,
      resultado: t.resultado,
      origem: t.origem,
      updated_at: t.updated_at,
    }))

  return {
    pessoas: visiveis
      .map((p) => ({ id: p.id, nome: p.nome, setor: p.setor }))
      .sort((a, b) => (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR')),
    resultados,
    solides: ((solides.data ?? []) as SolidesCompilado[]).filter((s) => ids.has(s.user_id)),
  }
}
