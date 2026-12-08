import { rhIrrestrito } from '../../_shared/rhIrrestrito.ts'
import { randomUUID } from 'node:crypto'
import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import type { AuthUser } from '../../_shared/types.ts'
import { FeedbackPdiError } from './feedbackPdi.service.ts'
import type { ArquivoUpload } from '../../_shared/multipart.ts'

/** Arquivo de upload (buffer: Uint8Array) — reexporta o tipo compartilhado. */
export type { ArquivoUpload }

/**
 * Atas de reunião — a quarta aba do módulo, portada do original.
 *
 * O `setor` da ata é o que decide quem a enxerga (é assim no original: "Setor
 * da reunião · define quem pode ver a ata"), e a regra completa mora na policy
 * da migration 0032. Aqui só se escreve; a leitura o frontend faz direto do
 * Supabase, escopada pelo RLS, como no resto do projeto.
 */

const BUCKET_DOCUMENTOS = 'documentos'
const SIGNED_URL_SEGUNDOS = 300
const ARQUIVO_MAX = 10 * 1024 * 1024 // 10 MB

/** Transcrição: PDF, Word ou imagem — mesma lista do módulo Documentos. */
const MIMETYPES_TRANSCRICAO = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export interface Ata {
  id: string
  tema: string
  data: string
  setor: string | null
  notas: string | null
  decisoes: string | null
  prox_data: string | null
  arquivo_path: string | null
  arquivo_nome: string | null
  autor_id: string
  created_at: string
}

function texto(valor: unknown): string {
  return typeof valor === 'string' ? valor.trim() : ''
}

function sanitizarNomeArquivo(nome: string): string {
  return nome.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9.\-_]/g, '_')
}

function validarTranscricao(file: ArquivoUpload): void {
  const ok = MIMETYPES_TRANSCRICAO.includes(file.mimetype) || file.mimetype.startsWith('image/')
  if (!ok) {
    throw new FeedbackPdiError(400, 'Formato inválido para a transcrição. Envie PDF, Word ou imagem.')
  }
  if (file.size > ARQUIVO_MAX) {
    throw new FeedbackPdiError(400, 'Arquivo muito grande. O tamanho máximo é 10 MB.')
  }
}

/** Lista de uuids de participantes vinda do corpo (JSON ou multipart). */
function participantesDoCorpo(valor: unknown): string[] {
  if (Array.isArray(valor)) return valor.filter((v): v is string => typeof v === 'string')
  // No multipart tudo chega como texto; o frontend manda a lista em JSON.
  if (typeof valor === 'string' && valor.trim() !== '') {
    try {
      const lista: unknown = JSON.parse(valor)
      if (Array.isArray(lista)) return lista.filter((v): v is string => typeof v === 'string')
    } catch {
      /* não é JSON: cai no split por vírgula, tolerante */
      return valor.split(',').map((s) => s.trim()).filter((s) => s !== '')
    }
  }
  return []
}

/**
 * POST /api/feedback-pdi/atas (líder/RH/C-Level, multipart) — registra a ata.
 *
 * A transcrição vai junto no mesmo envio: a ata sem o arquivo já é útil, mas um
 * segundo passo separado deixaria o RH com meia ata gravada se falhasse.
 */
export async function criarAta(
  user: AuthUser,
  body: Record<string, unknown>,
  arquivo: ArquivoUpload | undefined,
): Promise<Ata> {
  const tema = texto(body.tema)
  if (!tema) throw new FeedbackPdiError(400, 'Informe o tema da reunião.')

  const data = texto(body.data)
  if (!DATE_RE.test(data)) {
    throw new FeedbackPdiError(400, 'Data da reunião inválida. Use o formato AAAA-MM-DD.')
  }

  const proxData = texto(body.prox_data)
  if (proxData !== '' && !DATE_RE.test(proxData)) {
    throw new FeedbackPdiError(400, 'Data da próxima reunião inválida. Use o formato AAAA-MM-DD.')
  }

  const participantes = [...new Set(participantesDoCorpo(body.participantes))]

  if (arquivo) validarTranscricao(arquivo)

  const { data: criada, error } = await supabaseAdmin
    .from('atas_reuniao')
    .insert({
      tema,
      data,
      // Vazio = reunião da empresa toda. A policy trata NULL como "todo mundo vê".
      setor: texto(body.setor) || null,
      notas: texto(body.notas) || null,
      decisoes: texto(body.decisoes) || null,
      prox_data: proxData || null,
      autor_id: user.id,
    })
    .select('*')
    .single()
  if (error) throw error
  const ata = criada as Ata

  if (participantes.length > 0) {
    const { error: erroPart } = await supabaseAdmin
      .from('ata_participantes')
      .insert(participantes.map((user_id) => ({ ata_id: ata.id, user_id })))
    if (erroPart) throw erroPart
  }

  // O arquivo vai por último: se falhar, a ata já existe com o conteúdo escrito,
  // que é o que importa — o RH reanexa. Na ordem inversa sobraria arquivo órfão
  // no bucket sem nenhuma linha apontando para ele.
  if (arquivo) {
    const key = `atas/${ata.id}/${randomUUID()}-${sanitizarNomeArquivo(arquivo.originalname)}`
    const { error: erroUpload } = await supabaseAdmin.storage
      .from(BUCKET_DOCUMENTOS)
      .upload(key, arquivo.buffer, { contentType: arquivo.mimetype })
    if (erroUpload) throw erroUpload

    const { data: atualizada, error: erroPath } = await supabaseAdmin
      .from('atas_reuniao')
      .update({ arquivo_path: key, arquivo_nome: arquivo.originalname })
      .eq('id', ata.id)
      .select('*')
      .single()
    if (erroPath) throw erroPath
    return atualizada as Ata
  }

  return ata
}

/** Busca a ata; 404 se não existir. */
async function buscarAta(id: string): Promise<Ata> {
  const { data, error } = await supabaseAdmin
    .from('atas_reuniao')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new FeedbackPdiError(404, 'Ata não encontrada.')
  return data as Ata
}

/**
 * GET /api/feedback-pdi/atas/:id/transcricao — signed URL de 300s.
 *
 * Confere a visibilidade AQUI, no servidor: a leitura da lista passa pelo RLS,
 * mas esta rota usa service_role, então precisa repetir a regra da policy —
 * senão bastaria adivinhar um uuid para baixar a transcrição de outro setor.
 */
export async function transcricaoSignedUrl(
  user: AuthUser,
  id: string,
): Promise<{ url: string }> {
  const ata = await buscarAta(id)
  if (!ata.arquivo_path) throw new FeedbackPdiError(404, 'Esta ata não tem transcrição anexada.')

  const ehGestao = user.papel === 'rh' || user.papel === 'cfo'
  let pode = ehGestao || ata.setor == null || ata.setor === user.setor
  if (!pode) {
    const { data, error } = await supabaseAdmin
      .from('ata_participantes')
      .select('user_id')
      .eq('ata_id', id)
      .eq('user_id', user.id)
      .maybeSingle()
    if (error) throw error
    pode = data != null
  }
  // Mesmo 404 de "não existe": dizer "sem permissão" confirmaria que a ata
  // existe e de que setor ela é.
  if (!pode) throw new FeedbackPdiError(404, 'Ata não encontrada.')

  const { data, error } = await supabaseAdmin.storage
    .from(BUCKET_DOCUMENTOS)
    .createSignedUrl(ata.arquivo_path, SIGNED_URL_SEGUNDOS)
  if (error) throw error
  return { url: data.signedUrl }
}

/**
 * DELETE /api/feedback-pdi/atas/:id — remove a ata.
 *
 * Só o RH ou quem registrou. O líder apagar a ata de outro líder seria apagar
 * registro de reunião alheia.
 */
export async function removerAta(user: AuthUser, id: string): Promise<void> {
  const ata = await buscarAta(id)
  const ehRh = user.papel === 'rh' || user.papel === 'cfo'
  if (!ehRh && ata.autor_id !== user.id) {
    if (!rhIrrestrito(user)) {
      throw new FeedbackPdiError(403, 'Só o RH ou quem registrou pode remover a ata.')
    }
  }

  // A linha primeiro: `ata_participantes` cai por cascade, e um arquivo órfão no
  // bucket é barato. Na ordem inversa, uma falha aqui deixaria a ata apontando
  // para transcrição que não existe mais.
  const { error } = await supabaseAdmin.from('atas_reuniao').delete().eq('id', id)
  if (error) throw error

  if (ata.arquivo_path) {
    const { error: erroStorage } = await supabaseAdmin.storage
      .from(BUCKET_DOCUMENTOS)
      .remove([ata.arquivo_path])
    if (erroStorage) throw erroStorage
  }
}
