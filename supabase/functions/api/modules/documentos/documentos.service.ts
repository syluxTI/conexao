import { randomUUID } from 'node:crypto'
import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { AppError } from '../../_shared/errors.ts'
import type { ArquivoUpload } from '../../_shared/multipart.ts'
import type { AuthUser } from '../../_shared/types.ts'

/**
 * Service do módulo Documentos: cofre de documentos institucionais no Storage.
 * Reaproveita a tabela genérica `documentos` e o bucket privado 'documentos'
 * (migration 0012), segmentados pela coluna `categoria`. A categoria 'cultura'
 * é EXCLUSIVA do módulo Cultura — este módulo recusa criá-la, editá-la,
 * removê-la ou servir os arquivos dela.
 *
 * ATENÇÃO: o client supabaseAdmin usa a service_role key e IGNORA o RLS.
 * A autorização das rotas é garantida pelos middlewares (requireAuth +
 * requireRole('rh', 'cfo') em TODAS as rotas); aqui validamos a FORMA dos
 * campos — nunca confie no frontend.
 */

/** Erro de domínio com status HTTP — o controller traduz em `{ error }`. */
export class DocumentosError extends AppError {
  constructor(status: number, message: string) {
    super(status, message)
    this.name = 'DocumentosError'
  }
}

export type DocumentosBody = Record<string, unknown>

/** Arquivo de upload (buffer: Uint8Array) — reexporta o tipo compartilhado. */
export type { ArquivoUpload }

const BUCKET_DOCUMENTOS = 'documentos'
const CATEGORIA_CULTURA = 'cultura'
const ARQUIVO_TAMANHO_MAX = 10 * 1024 * 1024 // 10 MB
const SIGNED_URL_SEGUNDOS = 300

/** Mimetypes de documento aceitos além de imagens: PDF e Word (doc/docx). */
const MIMETYPES_DOCUMENTO = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]

interface Documento {
  id: string
  titulo: string
  descricao: string | null
  categoria: string
  arquivo_path: string | null
  arquivo_nome: string | null
  ordem: number
  criado_por: string | null
  created_at: string
}

/** '' e undefined viram null; strings são aparadas. */
function textoOuNull(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const aparado = value.trim()
  return aparado === '' ? null : aparado
}

/** É a categoria reservada 'cultura'? (sem diferenciar maiúsculas/minúsculas) */
function ehCategoriaCultura(categoria: string): boolean {
  return categoria.toLocaleLowerCase('pt-BR') === CATEGORIA_CULTURA
}

/** Categoria do body: obrigatória e NUNCA 'cultura' (gerida pelo módulo Cultura). */
function categoriaValidada(value: unknown): string {
  const categoria = textoOuNull(value)
  if (categoria == null) {
    throw new DocumentosError(400, 'Informe a categoria do documento.')
  }
  if (ehCategoriaCultura(categoria)) {
    throw new DocumentosError(
      400,
      'A categoria "cultura" é gerida pelo módulo Cultura organizacional.',
    )
  }
  return categoria
}

/** Texto seguro para compor a key do Storage (sem acentos/caracteres especiais). */
function sanitizarParaKey(texto: string, fallback: string): string {
  const limpo = texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // remove acentos (marcas combinantes do NFD)
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_{2,}/g, '_')
    .slice(-80) // preserva o fim (extensão)
  return limpo === '' ? fallback : limpo
}

/** Valida o arquivo enviado: PDF, Word ou imagem, até 10 MB. */
function validarArquivo(file: ArquivoUpload): void {
  const mimetypeAceito =
    MIMETYPES_DOCUMENTO.includes(file.mimetype) || file.mimetype.startsWith('image/')
  if (!mimetypeAceito) {
    throw new DocumentosError(400, 'Formato de arquivo inválido. Envie PDF, Word ou imagem.')
  }
  if (file.size > ARQUIVO_TAMANHO_MAX) {
    throw new DocumentosError(400, 'Arquivo muito grande. O tamanho máximo é 10 MB.')
  }
}

/** Sobe o arquivo no bucket privado (`<categoria>/<uuid>-<nome>`) e devolve a key. */
async function uploadArquivo(categoria: string, file: ArquivoUpload): Promise<string> {
  const pasta = sanitizarParaKey(categoria, 'geral').toLocaleLowerCase('pt-BR')
  const key = `${pasta}/${randomUUID()}-${sanitizarParaKey(file.originalname, 'documento')}`
  const { error } = await supabaseAdmin.storage
    .from(BUCKET_DOCUMENTOS)
    .upload(key, file.buffer, { contentType: file.mimetype })
  if (error) throw error
  return key
}

/**
 * Busca o documento ou lança 404. Documentos da categoria 'cultura' também
 * viram 404: eles não pertencem ao cofre — nem revelamos que existem.
 */
async function buscarDocumentoDoCofre(id: string): Promise<Documento> {
  const { data, error } = await supabaseAdmin
    .from('documentos')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data || ehCategoriaCultura((data as Documento).categoria)) {
    throw new DocumentosError(404, 'Documento não encontrado.')
  }
  return data as Documento
}

/** POST /api/documentos (RH/C-Level, multipart) — sobe o arquivo e insere a linha. */
export async function criarDocumento(
  user: AuthUser,
  body: DocumentosBody,
  file: ArquivoUpload | undefined,
): Promise<Documento> {
  const titulo = textoOuNull(body.titulo)
  if (titulo == null) throw new DocumentosError(400, 'Informe o título do documento.')
  const categoria = categoriaValidada(body.categoria)
  if (!file) throw new DocumentosError(400, 'Anexe o arquivo do documento (campo "arquivo").')
  validarArquivo(file)

  const key = await uploadArquivo(categoria, file)

  const { data, error } = await supabaseAdmin
    .from('documentos')
    .insert({
      titulo,
      descricao: textoOuNull(body.descricao),
      categoria,
      arquivo_path: key,
      arquivo_nome: file.originalname,
      criado_por: user.id,
    })
    .select('*')
    .single()
  if (error) throw error
  return data as Documento
}

/**
 * PUT /api/documentos/:id (RH/C-Level, multipart) — edita título/descrição/categoria;
 * se vier um novo arquivo, sobe o novo e remove o antigo do Storage. Recusa
 * mudar PARA 'cultura' (400) e mexer em docs DE 'cultura' (404 no buscar).
 */
export async function editarDocumento(
  id: string,
  body: DocumentosBody,
  file: ArquivoUpload | undefined,
): Promise<Documento> {
  const existente = await buscarDocumentoDoCofre(id)

  const campos: Record<string, unknown> = {}
  if ('titulo' in body) {
    const titulo = textoOuNull(body.titulo)
    if (titulo == null) throw new DocumentosError(400, 'Informe o título do documento.')
    campos.titulo = titulo
  }
  if ('descricao' in body) campos.descricao = textoOuNull(body.descricao)
  if ('categoria' in body) campos.categoria = categoriaValidada(body.categoria)

  if (file) {
    validarArquivo(file)
    const categoria = (campos.categoria as string | undefined) ?? existente.categoria
    campos.arquivo_path = await uploadArquivo(categoria, file)
    campos.arquivo_nome = file.originalname
  }

  if (Object.keys(campos).length === 0) {
    throw new DocumentosError(400, 'Informe ao menos um campo para atualizar.')
  }

  const { data, error } = await supabaseAdmin
    .from('documentos')
    .update(campos)
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error

  // Troca de arquivo: remove o antigo do Storage só depois do update dar certo.
  if (file && existente.arquivo_path) {
    const { error: erroStorage } = await supabaseAdmin.storage
      .from(BUCKET_DOCUMENTOS)
      .remove([existente.arquivo_path])
    if (erroStorage) throw erroStorage
  }

  return data as Documento
}

/** DELETE /api/documentos/:id (RH/C-Level) — apaga o arquivo do Storage e a linha. */
export async function removerDocumento(id: string): Promise<void> {
  const documento = await buscarDocumentoDoCofre(id)

  if (documento.arquivo_path) {
    const { error: erroStorage } = await supabaseAdmin.storage
      .from(BUCKET_DOCUMENTOS)
      .remove([documento.arquivo_path])
    if (erroStorage) throw erroStorage
  }

  const { error } = await supabaseAdmin.from('documentos').delete().eq('id', id)
  if (error) throw error
}

/**
 * GET /api/documentos/:id/arquivo (RH/C-Level) — signed URL de 300s. Documentos da
 * categoria 'cultura' são servidos pelo módulo Cultura (aqui viram 404).
 */
export async function arquivoSignedUrl(id: string): Promise<{ url: string }> {
  const documento = await buscarDocumentoDoCofre(id)
  if (!documento.arquivo_path) {
    throw new DocumentosError(404, 'Este documento não tem arquivo anexado.')
  }

  const { data, error } = await supabaseAdmin.storage
    .from(BUCKET_DOCUMENTOS)
    .createSignedUrl(documento.arquivo_path, SIGNED_URL_SEGUNDOS)
  if (error) throw error
  return { url: data.signedUrl }
}
