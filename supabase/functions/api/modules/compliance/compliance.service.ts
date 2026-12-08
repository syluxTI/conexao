import { createHash } from 'node:crypto'
import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { AppError } from '../../_shared/errors.ts'
import type { AuthUser } from '../../_shared/types.ts'

/**
 * Service do módulo Compliance — políticas versionadas + trilha de aceite
 * IMUTÁVEL com valor jurídico.
 *
 * ATENÇÃO: o client supabaseAdmin usa a service_role key e IGNORA o RLS.
 * Toda autorização é revalidada aqui a partir do usuário autenticado.
 *
 * Regras centrais (espelham a migration 0020):
 *   * `politica_versoes` e `aceites_conduta` são imutáveis: triggers no banco
 *     bloqueiam UPDATE/DELETE até para o service_role. Publicar nova versão é
 *     sempre uma NOVA linha; só o ponteiro `politicas.versao_atual_id` muda.
 *   * Cada aceite grava snapshots de `versao` e `hash_sha256` (SHA-256 do
 *     `conteudo` aceito) — prova de QUEM aceitou O QUÊ e QUANDO.
 *   * O RH cria políticas e publica versões (requireRole nas rotas); qualquer
 *     autenticado aceita para SI MESMO.
 */

/** Erro de domínio com status HTTP — o controller traduz em `{ error }`. */
export class ComplianceError extends AppError {
  constructor(status: number, message: string) {
    super(status, message)
    this.name = 'ComplianceError'
  }
}

export type ComplianceBody = Record<string, unknown>

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** '' e undefined viram null; strings são aparadas. */
function textoOuNull(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const aparado = value.trim()
  return aparado === '' ? null : aparado
}

/** Data AAAA-MM-DD ou null; 400 com o rótulo do campo quando inválida. */
function dataOuNull(value: unknown, rotulo: string): string | null {
  const data = textoOuNull(value)
  if (data != null && !DATE_RE.test(data)) {
    throw new ComplianceError(400, `${rotulo} inválida. Use o formato AAAA-MM-DD.`)
  }
  return data
}

/**
 * SHA-256 (hex) do conteúdo — a mesma prova de conteúdo gravada no aceite.
 * MESMO byte stream do Express (`createHash('sha256').update(conteudo, 'utf8')`),
 * então o hash bate com o já gravado no Postgres.
 */
export function sha256Hex(conteudo: string): string {
  return createHash('sha256').update(conteudo, 'utf8').digest('hex')
}

/* ─────────────────────────── Tipos do domínio ──────────────────────────── */

interface Politica {
  id: string
  chave: string
  titulo: string
  categoria: string | null
  obrigatoria: boolean
  ativo: boolean
  versao_atual_id: string | null
  created_at: string
  updated_at: string
}

interface PoliticaVersao {
  id: string
  politica_id: string
  versao: string
  vigencia: string | null
  conteudo: string
  resumo: string | null
  termo: string | null
  hash_sha256: string | null
  criado_por: string | null
  created_at: string
}

interface Aceite {
  id: string
  user_id: string
  politica_id: string
  politica_versao_id: string
  versao: string | null
  hash_sha256: string | null
  aceito_em: string
}

/* ─────────────────────────────── Buscas ────────────────────────────────── */

/** Busca a política; 404 se não existir. */
async function buscarPolitica(id: string): Promise<Politica> {
  const { data, error } = await supabaseAdmin
    .from('politicas')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new ComplianceError(404, 'Política não encontrada.')
  return data as Politica
}

/** Busca uma versão pelo id; 404 se não existir. */
async function buscarVersao(id: string): Promise<PoliticaVersao> {
  const { data, error } = await supabaseAdmin
    .from('politica_versoes')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new ComplianceError(404, 'Versão da política não encontrada.')
  return data as PoliticaVersao
}

/* ─────────────────────────────── Aceitar ───────────────────────────────── */

/**
 * POST /api/compliance/aceitar — registra o aceite do PRÓPRIO usuário na
 * versão ATUAL da política. Idempotente: se o último aceite já é da versão
 * atual, devolve `{ ja_aceito: true }` sem inserir de novo (a trilha não
 * ganha linhas redundantes). O aceite grava snapshots de versão e hash.
 */
export async function aceitarPolitica(
  user: AuthUser,
  body: ComplianceBody,
): Promise<{ ja_aceito: boolean; aceite?: Aceite }> {
  const politicaId = textoOuNull(body.politica_id)
  if (!politicaId) throw new ComplianceError(400, 'Informe a política a aceitar (politica_id).')

  const politica = await buscarPolitica(politicaId)
  if (!politica.ativo) {
    throw new ComplianceError(400, 'Esta política está inativa e não aceita novos aceites.')
  }
  if (!politica.versao_atual_id) {
    throw new ComplianceError(400, 'Esta política ainda não tem versão publicada.')
  }
  const versao = await buscarVersao(politica.versao_atual_id)

  // Último aceite do usuário para esta política: já é da versão atual?
  const { data: ultimo, error: ultimoError } = await supabaseAdmin
    .from('aceites_conduta')
    .select('id, politica_versao_id')
    .eq('user_id', user.id)
    .eq('politica_id', politica.id)
    .order('aceito_em', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (ultimoError) throw ultimoError
  if (ultimo && (ultimo as Aceite).politica_versao_id === versao.id) {
    return { ja_aceito: true }
  }

  // Hash do conteúdo aceito: usa o da versão; se NULL no banco (seed sem
  // pgcrypto), calcula agora e persiste na versão — o trigger de imutabilidade
  // permite APENAS este backfill (hash NULL → preenchido, nada mais muda).
  let hash = versao.hash_sha256
  if (hash == null) {
    hash = sha256Hex(versao.conteudo)
    const { error: hashError } = await supabaseAdmin
      .from('politica_versoes')
      .update({ hash_sha256: hash })
      .eq('id', versao.id)
      .is('hash_sha256', null)
    if (hashError) throw hashError
  }

  const { data, error } = await supabaseAdmin
    .from('aceites_conduta')
    .insert({
      user_id: user.id,
      politica_id: politica.id,
      politica_versao_id: versao.id,
      versao: versao.versao,
      hash_sha256: hash,
      aceito_em: new Date().toISOString(),
    })
    .select('*')
    .single()
  if (error) throw error

  return { ja_aceito: false, aceite: data as Aceite }
}

/* ──────────────────── Gestão de políticas (RH) ─────────────────────────── */

/** Campos da versão aceitos no body (criação e publicação). */
function extrairVersao(body: ComplianceBody): {
  versao: string
  vigencia: string | null
  conteudo: string
  resumo: string | null
  termo: string | null
} {
  const versao = textoOuNull(body.versao)
  if (!versao) throw new ComplianceError(400, 'Informe o número da versão (ex.: 1.0).')
  const conteudo = textoOuNull(body.conteudo)
  if (!conteudo) throw new ComplianceError(400, 'Informe o conteúdo da política.')
  return {
    versao,
    vigencia: dataOuNull(body.vigencia, 'Vigência'),
    conteudo,
    resumo: textoOuNull(body.resumo),
    termo: textoOuNull(body.termo),
  }
}

/**
 * POST /api/compliance/politicas — RH cria a política + a 1ª versão (com o
 * hash SHA-256 do conteúdo) e aponta `versao_atual_id`. 409 se a chave existe.
 */
export async function criarPolitica(
  user: AuthUser,
  body: ComplianceBody,
): Promise<{ politica: Politica; versao: PoliticaVersao }> {
  const chave = textoOuNull(body.chave)
  if (!chave) throw new ComplianceError(400, 'Informe a chave da política (ex.: home-office).')
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(chave)) {
    throw new ComplianceError(400, 'Chave inválida. Use letras minúsculas, números, hífen e underline.')
  }
  const titulo = textoOuNull(body.titulo)
  if (!titulo) throw new ComplianceError(400, 'Informe o título da política.')
  const dadosVersao = extrairVersao(body)

  const { data: existente, error: existeError } = await supabaseAdmin
    .from('politicas')
    .select('id')
    .eq('chave', chave)
    .maybeSingle()
  if (existeError) throw existeError
  if (existente) throw new ComplianceError(409, 'Já existe uma política com esta chave.')

  const { data: dataPolitica, error: politicaError } = await supabaseAdmin
    .from('politicas')
    .insert({
      chave,
      titulo,
      categoria: textoOuNull(body.categoria),
      obrigatoria: body.obrigatoria == null ? true : Boolean(body.obrigatoria),
    })
    .select('*')
    .single()
  if (politicaError) throw politicaError
  const politica = dataPolitica as Politica

  const versao = await inserirVersao(politica.id, dadosVersao, user)
  return { politica: await apontarVersaoAtual(politica.id, versao.id), versao }
}

/**
 * POST /api/compliance/politicas/:id/versao — RH publica NOVA versão
 * (nova linha imutável, hash calculado) e move o ponteiro `versao_atual_id`.
 * O histórico anterior fica preservado. 409 se a versão já existe.
 */
export async function publicarVersao(
  user: AuthUser,
  id: string,
  body: ComplianceBody,
): Promise<{ politica: Politica; versao: PoliticaVersao }> {
  const politica = await buscarPolitica(id)
  const dadosVersao = extrairVersao(body)

  const { data: existente, error: existeError } = await supabaseAdmin
    .from('politica_versoes')
    .select('id')
    .eq('politica_id', politica.id)
    .eq('versao', dadosVersao.versao)
    .maybeSingle()
  if (existeError) throw existeError
  if (existente) {
    throw new ComplianceError(409, 'Esta política já tem uma versão com este número.')
  }

  const versao = await inserirVersao(politica.id, dadosVersao, user)
  return { politica: await apontarVersaoAtual(politica.id, versao.id), versao }
}

/** Insere uma linha de versão com o hash SHA-256 do conteúdo. */
async function inserirVersao(
  politicaId: string,
  dados: ReturnType<typeof extrairVersao>,
  user: AuthUser,
): Promise<PoliticaVersao> {
  const { data, error } = await supabaseAdmin
    .from('politica_versoes')
    .insert({
      politica_id: politicaId,
      ...dados,
      hash_sha256: sha256Hex(dados.conteudo),
      criado_por: user.id,
    })
    .select('*')
    .single()
  if (error) throw error
  return data as PoliticaVersao
}

/** Move o ponteiro `versao_atual_id` (único campo que muda ao publicar). */
async function apontarVersaoAtual(politicaId: string, versaoId: string): Promise<Politica> {
  const { data, error } = await supabaseAdmin
    .from('politicas')
    .update({ versao_atual_id: versaoId, updated_at: new Date().toISOString() })
    .eq('id', politicaId)
    .select('*')
    .single()
  if (error) throw error
  return data as Politica
}

/**
 * PUT /api/compliance/politicas/:id — RH edita METADADOS da política
 * (título, categoria, obrigatoriedade, ativo). O conteúdo NUNCA é editado por
 * aqui: mudança de texto = nova versão publicada.
 */
export async function editarPolitica(
  _user: AuthUser,
  id: string,
  body: ComplianceBody,
): Promise<Politica> {
  await buscarPolitica(id)

  const mudancas: Record<string, unknown> = { updated_at: new Date().toISOString() }
  const titulo = textoOuNull(body.titulo)
  if (titulo != null) mudancas.titulo = titulo
  if ('categoria' in body) mudancas.categoria = textoOuNull(body.categoria)
  if (body.obrigatoria != null) mudancas.obrigatoria = Boolean(body.obrigatoria)
  if (body.ativo != null) mudancas.ativo = Boolean(body.ativo)

  const { data, error } = await supabaseAdmin
    .from('politicas')
    .update(mudancas)
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  return data as Politica
}
