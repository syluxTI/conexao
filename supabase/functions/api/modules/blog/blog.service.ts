import { rhIrrestrito } from '../../_shared/rhIrrestrito.ts'
import { randomUUID } from 'node:crypto'
import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { urlDeImagem, urlsDeImagens } from '../../_shared/imagem.ts'
import { AppError } from '../../_shared/errors.ts'
import type { ArquivoUpload } from '../../_shared/multipart.ts'
import type { AuthUser } from '../../_shared/types.ts'
import type { DocBlog } from './blog.conteudo.ts'
import {
  ComentarioInvalido,
  podeApagarComentario,
  podeEditarComentario,
  textoDoComentario,
} from './blog.comentario.ts'
import {
  ConteudoInvalido,
  arquivosParaRemover,
  caminhosDeImagem,
  normalizarConteudo,
  parseUrlDeVideo,
} from './blog.conteudo.ts'

/**
 * Service do módulo Blog RH: postagens do RH (blog_posts, com capa opcional
 * no bucket privado 'blog') e reações por emoji (blog_reacoes — uma linha por
 * post/usuário/emoji, com o nome de quem reagiu, visível a todos).
 *
 * ATENÇÃO: o client supabaseAdmin usa a service_role key e IGNORA o RLS.
 * A autorização das rotas é garantida pelos middlewares (requireAuth em tudo;
 * requireRole('rh') em publicar/excluir); aqui validamos a FORMA dos campos —
 * nunca confie no frontend. O feed e as reações são lidos pelo frontend direto
 * no Supabase (RLS: todos os autenticados leem).
 */

/** Erro de domínio com status HTTP — o controller traduz em `{ error }`. */
export class BlogError extends AppError {
  constructor(status: number, message: string) {
    super(status, message)
    this.name = 'BlogError'
  }
}

export type BlogBody = Record<string, unknown>

/** Arquivo de upload (buffer: Uint8Array) — reexporta o tipo compartilhado. */
export type { ArquivoUpload }

const BUCKET_BLOG = 'blog'
const IMG_MAX = 10 * 1024 * 1024 // 10 MB
/**
 * Vídeo de capa. Bem acima da imagem, e ainda assim um teto: Storage privado
 * com signed URL não é CDN de vídeo, então arquivo grande carrega devagar para
 * QUEM LÊ — e quem lê é a empresa inteira. Acima disto o caminho é o link do
 * YouTube/Vimeo, que não custa Storage nem espera.
 */
const VIDEO_MAX = 50 * 1024 * 1024 // 50 MB
const SIGNED_URL_SEGUNDOS = 300
/**
 * As mídias do corpo vivem mais que a capa: uma imagem abaixo da dobra só é
 * requisitada quando a pessoa rola até lá, e um vídeo toca por minutos. Com os
 * 300 s da capa, o post aberto e deixado numa aba perderia as imagens.
 */
const MIDIA_URL_SEGUNDOS = 3600
const AUTOR_PADRAO = 'RH BRL Educação'
/** Como ler a capa de um post. Espelha o check da migration 0066. */
const TIPOS_DE_CAPA = ['imagem', 'video_arquivo', 'video_link'] as const
type TipoDeCapa = (typeof TIPOS_DE_CAPA)[number]

/** Emojis fixos da barra de reações (mesma lista do check da migration 0023). */
export const REACOES = ['👍', '❤️', '👏', '💡', '😂', '😮'] as const

interface BlogPost {
  id: string
  titulo: string
  texto: string
  autor: string
  /** Documento do corpo (0066). NULL = post legado, cujo corpo está em `texto`. */
  conteudo: DocBlog | null
  /** Key do ARQUIVO de capa — imagem OU vídeo, conforme `capa_tipo`. */
  imagem_path: string | null
  imagem_nome: string | null
  capa_tipo: TipoDeCapa | null
  capa_video_provedor: string | null
  capa_video_id: string | null
  criado_por: string | null
  created_at: string
  updated_at: string | null
  editado_por: string | null
  comentarios_abertos: boolean
}

/** Um comentário — espelha `blog_comentarios` (0067). */
export interface BlogComentario {
  id: string
  post_id: string
  user_id: string
  user_nome: string
  texto: string
  created_at: string
  updated_at: string | null
}

/** '' e undefined viram null; strings são aparadas. */
function textoOuNull(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const aparado = value.trim()
  return aparado === '' ? null : aparado
}

/** Nome de arquivo seguro para a key do Storage (sem acentos/caracteres especiais). */
function sanitizarNomeArquivo(nome: string): string {
  const limpo = nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // remove acentos (marcas combinantes do NFD)
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_{2,}/g, '_')
    .slice(-80) // preserva o fim (extensão)
  return limpo === '' ? 'imagem' : limpo
}

/** Valida a imagem enviada: imagem, até 10 MB. Vale para a capa e para o corpo. */
function validarImagem(file: ArquivoUpload): void {
  if (!file.mimetype.startsWith('image/')) {
    throw new BlogError(400, 'Formato de arquivo inválido. Envie uma imagem.')
  }
  if (file.size > IMG_MAX) {
    throw new BlogError(400, 'Arquivo muito grande. O tamanho máximo é 10 MB.')
  }
}

/** Valida o vídeo de capa: vídeo, até 50 MB. */
function validarVideo(file: ArquivoUpload): void {
  if (!file.mimetype.startsWith('video/')) {
    throw new BlogError(400, 'Formato de arquivo inválido. Envie um vídeo.')
  }
  if (file.size > VIDEO_MAX) {
    throw new BlogError(
      400,
      'Vídeo muito grande. O máximo é 50 MB — acima disso, use o link do YouTube ou Vimeo.',
    )
  }
}

/**
 * Sobe o arquivo no bucket privado e devolve a key gerada.
 *
 * `prefixo` separa o que é capa do que foi inserido no meio do texto — é o que
 * torna possível varrer os rascunhos um dia sem tocar nas capas.
 */
async function uploadArquivo(file: ArquivoUpload, prefixo: string): Promise<string> {
  const key = `${prefixo}/${randomUUID()}-${sanitizarNomeArquivo(file.originalname)}`
  const { error } = await supabaseAdmin.storage
    .from(BUCKET_BLOG)
    .upload(key, file.buffer, { contentType: file.mimetype })
  if (error) throw error
  return key
}

/**
 * O documento do corpo, vindo como JSON num campo de texto do multipart.
 *
 * Devolve `null` quando o campo não veio — é o post em texto puro, que a tela
 * antiga ainda publica e que continua válido.
 *
 * Traduzir `ConteudoInvalido` em `BlogError` aqui é o que faz o RH receber
 * "Endereço de link não permitido" com 400 em vez de um 500 sem explicação.
 */
function conteudoDoCorpo(body: BlogBody): { doc: DocBlog; texto: string; paths: string[] } | null {
  const bruto = body.conteudo
  if (bruto == null || bruto === '') return null
  let arvore: unknown
  if (typeof bruto === 'string') {
    try {
      arvore = JSON.parse(bruto)
    } catch {
      throw new BlogError(400, 'Conteúdo da postagem malformado.')
    }
  } else {
    arvore = bruto
  }
  try {
    return normalizarConteudo(arvore)
  } catch (e) {
    if (e instanceof ConteudoInvalido) throw new BlogError(400, e.message)
    throw e
  }
}

/** As colunas de capa que vão para o banco, a partir do corpo e do arquivo. */
interface CapaGravavel {
  imagem_path: string | null
  imagem_nome: string | null
  capa_tipo: TipoDeCapa | null
  capa_video_provedor: string | null
  capa_video_id: string | null
}

const SEM_CAPA: CapaGravavel = {
  imagem_path: null,
  imagem_nome: null,
  capa_tipo: null,
  capa_video_provedor: null,
  capa_video_id: null,
}

/**
 * Resolve a capa do post: arquivo de imagem, arquivo de vídeo ou link.
 *
 * O ARQUIVO CHEGA SEMPRE NO CAMPO `imagem` do multipart, seja imagem ou vídeo.
 * O nome é herança de quando só havia imagem — o mesmo motivo pelo qual
 * `imagem_path` foi reaproveitada em vez de renomeada (ver 0066). Quem decide
 * como lê-lo é `capa_tipo`.
 */
async function capaDoCorpo(body: BlogBody, file: ArquivoUpload | undefined): Promise<CapaGravavel> {
  const tipo = textoOuNull(body.capa_tipo)
  if (tipo != null && !(TIPOS_DE_CAPA as readonly string[]).includes(tipo)) {
    throw new BlogError(400, 'Tipo de capa inválido.')
  }

  if (tipo === 'video_link') {
    const video = parseUrlDeVideo(textoOuNull(body.capa_video_url))
    if (video == null) {
      throw new BlogError(400, 'Link de vídeo não reconhecido. Use um endereço do YouTube ou do Vimeo.')
    }
    return {
      ...SEM_CAPA,
      capa_tipo: 'video_link',
      capa_video_provedor: video.provedor,
      capa_video_id: video.videoId,
    }
  }

  if (file == null) return SEM_CAPA

  // Sem `capa_tipo` declarado é a tela antiga publicando: arquivo é imagem.
  const ehVideo = tipo === 'video_arquivo'
  if (ehVideo) validarVideo(file)
  else validarImagem(file)

  return {
    ...SEM_CAPA,
    imagem_path: await uploadArquivo(file, 'capa'),
    imagem_nome: file.originalname,
    capa_tipo: ehVideo ? 'video_arquivo' : 'imagem',
  }
}

/** Busca a postagem ou lança 404. */
async function buscarPost(id: string): Promise<BlogPost> {
  const { data, error } = await supabaseAdmin
    .from('blog_posts')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new BlogError(404, 'Postagem não encontrada.')
  return data as BlogPost
}

/**
 * O corpo do post: documento novo OU texto puro.
 *
 * `texto` continua NOT NULL no banco e passa a ser DERIVADO quando há
 * documento — assim o legado e o novo sempre têm o campo, o feed tem fallback,
 * e uma busca futura tem onde procurar. Guardar os dois em desacordo seria pior
 * que não guardar nenhum.
 */
function corpoDoPost(body: BlogBody): { conteudo: DocBlog | null; texto: string; paths: string[] } {
  const rico = conteudoDoCorpo(body)
  if (rico != null) return { conteudo: rico.doc, texto: rico.texto, paths: rico.paths }

  const texto = textoOuNull(body.texto)
  if (texto == null) throw new BlogError(400, 'Escreva o texto da postagem.')
  return { conteudo: null, texto, paths: [] }
}

/**
 * A chave de comentários vinda do multipart.
 *
 * `undefined` significa "não mexeram nisso" — na edição, mantém o que o post
 * já tinha. Só string explícita liga ou desliga. Campo de multipart chega
 * sempre como texto, daí a comparação com 'false'/'0'.
 */
function comentariosDoCorpo(body: BlogBody): boolean | undefined {
  const bruto = body.comentarios_abertos
  if (bruto === undefined) return undefined
  const texto = String(bruto).trim().toLowerCase()
  return !(texto === 'false' || texto === '0' || texto === '')
}

/** POST /api/blog/posts (RH, multipart) — sobe a capa (opcional) e insere o post. */
export async function criarPost(
  user: AuthUser,
  body: BlogBody,
  file: ArquivoUpload | undefined,
): Promise<BlogPost> {
  const titulo = textoOuNull(body.titulo)
  if (titulo == null) throw new BlogError(400, 'Informe o título da postagem.')
  const { conteudo, texto } = corpoDoPost(body)
  const capa = await capaDoCorpo(body, file)

  const { data, error } = await supabaseAdmin
    .from('blog_posts')
    .insert({
      titulo,
      texto,
      conteudo,
      autor: textoOuNull(body.autor) ?? AUTOR_PADRAO,
      ...capa,
      comentarios_abertos: comentariosDoCorpo(body) ?? true,
      criado_por: user.id,
    })
    .select('*')
    .single()
  if (error) throw error
  return data as BlogPost
}

/**
 * PUT /api/blog/posts/:id (RH) — reescreve a postagem.
 *
 * A 0023 dizia "sem edição: criado e, se preciso, excluído". Com corpo
 * formatado isso vira armadilha: uma vírgula errada custaria excluir e
 * republicar, e a exclusão leva junto TODAS as reações (`on delete cascade`).
 * A decisão foi revista na 0066.
 *
 * A CAPA SÓ MUDA SE ALGUÉM MANDAR TROCÁ-LA. Sem `capa_tipo` e sem arquivo, o
 * post guarda a que tinha — editar o texto não pode apagar a imagem em
 * silêncio. Para remover, manda-se `capa_tipo` vazio explicitamente.
 *
 * As imagens do corpo que saíram do documento são removidas do Storage: sem
 * isso, cada edição deixaria arquivo sem dono no bucket.
 */
export async function editarPost(
  user: AuthUser,
  id: string,
  body: BlogBody,
  file: ArquivoUpload | undefined,
): Promise<BlogPost> {
  const antes = await buscarPost(id)

  const titulo = textoOuNull(body.titulo)
  if (titulo == null) throw new BlogError(400, 'Informe o título da postagem.')
  const { conteudo, texto, paths } = corpoDoPost(body)

  const trocaDeCapa = body.capa_tipo !== undefined || file != null
  const capa = trocaDeCapa ? await capaDoCorpo(body, file) : null

  const { data, error } = await supabaseAdmin
    .from('blog_posts')
    .update({
      titulo,
      texto,
      conteudo,
      autor: textoOuNull(body.autor) ?? AUTOR_PADRAO,
      ...(capa ?? {}),
      // `undefined` some do objeto e a coluna fica como está — editar o texto
      // não pode desligar os comentários sem ninguém pedir.
      comentarios_abertos: comentariosDoCorpo(body),
      updated_at: new Date().toISOString(),
      editado_por: user.id,
    })
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error

  // A limpeza vem DEPOIS do update: se ela falhasse antes, o post ficaria
  // apontando para arquivo que já não existe. Sobrar arquivo é recuperável;
  // faltar não é. A regra de QUEM sai é pura e testada — ver
  // `arquivosParaRemover` e o teste que a originou.
  await removerDoStorage(
    arquivosParaRemover({
      capaAntiga: antes.imagem_path,
      trocaDeCapa: capa != null,
      corpoAntes: antes.conteudo != null ? caminhosDeImagem(antes.conteudo) : [],
      corpoDepois: paths,
    }),
  )

  return data as BlogPost
}

/**
 * POST /api/blog/midias (RH, multipart) — sobe UMA imagem para o corpo.
 *
 * Devolve o PATH e uma URL assinada só para o editor mostrar a prévia. O que
 * entra no documento é o path: URL assinada expira, e um documento com URL
 * gravada teria imagem quebrada pouco depois de publicado.
 */
export async function subirMidia(file: ArquivoUpload | undefined): Promise<{ path: string; url: string }> {
  if (file == null) throw new BlogError(400, 'Envie o arquivo da imagem.')
  validarImagem(file)
  const path = await uploadArquivo(file, 'corpo')

  const url = await urlDeImagem(supabaseAdmin.storage, {
    bucket: BUCKET_BLOG,
    path,
    medida: 'conteudo',
    segundos: MIDIA_URL_SEGUNDOS,
  })
  return { path, url }
}

/**
 * GET /api/blog/posts/:id/midias (todos) — as URLs assinadas do post, de uma vez.
 *
 * O CLIENTE NÃO MANDA CAMINHOS. O servidor lê o `conteudo` daquele post, extrai
 * os paths com `caminhosDeImagem` e assina exatamente esse conjunto. Aceitar
 * uma lista do navegador transformaria a rota num oráculo para assinar qualquer
 * key do bucket — inclusive as de outros módulos, que também são privadas.
 */
export async function midiasDoPost(
  id: string,
): Promise<{ capa: string | null; imagens: Record<string, string> }> {
  const post = await buscarPost(id)

  let capa: string | null = null
  if (post.imagem_path) {
    capa = await urlDeImagem(supabaseAdmin.storage, {
      bucket: BUCKET_BLOG,
      path: post.imagem_path,
      medida: post.capa_tipo === 'video_arquivo' ? 'original' : 'capa',
      segundos: MIDIA_URL_SEGUNDOS,
    })
  }

  const paths = post.conteudo != null ? caminhosDeImagem(post.conteudo) : []
  const imagens: Record<string, string> = {}
  if (paths.length > 0) {
    const assinadas = await urlsDeImagens(
      supabaseAdmin.storage,
      BUCKET_BLOG,
      paths,
      'conteudo',
      MIDIA_URL_SEGUNDOS,
    )
    for (const [caminho, url] of assinadas) imagens[caminho] = url
  }

  return { capa, imagens }
}

/** Todo arquivo que este post referencia: a capa e as imagens do corpo. */
function caminhosDoPost(post: BlogPost): string[] {
  const doCorpo = post.conteudo != null ? caminhosDeImagem(post.conteudo) : []
  return post.imagem_path != null ? [post.imagem_path, ...doCorpo] : doCorpo
}

/**
 * Remove arquivos do bucket, sem derrubar a operação se algum já não estiver lá.
 *
 * Falhar aqui é diferente de falhar no banco: a linha já foi apagada ou
 * atualizada, e devolver erro faria o RH achar que a operação não aconteceu.
 * Arquivo que sobra é lixo; operação que parece não ter acontecido é retrabalho.
 */
async function removerDoStorage(paths: string[]): Promise<void> {
  if (paths.length === 0) return
  await supabaseAdmin.storage.from(BUCKET_BLOG).remove(paths)
}

/**
 * DELETE /api/blog/posts/:id (RH) — apaga a linha (as reações caem em cascata)
 * e depois remove do Storage a capa E as imagens do corpo.
 */
export async function removerPost(id: string): Promise<void> {
  const post = await buscarPost(id)

  const { error } = await supabaseAdmin.from('blog_posts').delete().eq('id', id)
  if (error) throw error

  await removerDoStorage(caminhosDoPost(post))
}

/** GET /api/blog/posts/:id/imagem (todos) — signed URL da capa (300s). */
export async function imagemSignedUrl(id: string): Promise<{ url: string }> {
  const post = await buscarPost(id)
  if (!post.imagem_path) {
    throw new BlogError(404, 'Esta postagem não tem imagem de capa.')
  }

  const url = await urlDeImagem(supabaseAdmin.storage, {
    bucket: BUCKET_BLOG,
    path: post.imagem_path,
    medida: 'capa',
    segundos: SIGNED_URL_SEGUNDOS,
  })
  return { url }
}

/**
 * POST /api/blog/posts/:id/reacoes (todos) — TOGGLE da reação do usuário:
 * se a linha (post, usuário, emoji) já existe, remove (`reacted: false`);
 * senão insere com o nome do perfil (`reacted: true`). O nome fica gravado
 * na linha porque a barra de reações mostra QUEM reagiu a todos.
 */
export async function alternarReacao(
  user: AuthUser,
  postId: string,
  body: BlogBody,
): Promise<{ reacted: boolean }> {
  const emoji = textoOuNull(body.emoji)
  if (emoji == null || !(REACOES as readonly string[]).includes(emoji)) {
    throw new BlogError(400, 'Reação inválida. Use um dos emojis disponíveis.')
  }
  await buscarPost(postId)

  const { data: existente, error: erroBusca } = await supabaseAdmin
    .from('blog_reacoes')
    .select('id')
    .eq('post_id', postId)
    .eq('user_id', user.id)
    .eq('emoji', emoji)
    .maybeSingle()
  if (erroBusca) throw erroBusca

  if (existente) {
    const { error } = await supabaseAdmin.from('blog_reacoes').delete().eq('id', existente.id)
    if (error) throw error
    return { reacted: false }
  }

  const { data: perfil, error: erroPerfil } = await supabaseAdmin
    .from('profiles')
    .select('nome')
    .eq('id', user.id)
    .maybeSingle()
  if (erroPerfil) throw erroPerfil
  const userNome = textoOuNull(perfil?.nome) ?? user.email ?? 'Usuário'

  const { error } = await supabaseAdmin.from('blog_reacoes').insert({
    post_id: postId,
    user_id: user.id,
    user_nome: userNome,
    emoji,
  })
  if (error) throw error
  return { reacted: true }
}

/* ─────────────────────────────── Comentários ───────────────────────────── */

/**
 * O nome do perfil, com reserva.
 *
 * Fica GRAVADO na linha da reação e do comentário porque `profiles_select_own`
 * (0001) só deixa cada um ler a própria linha — o navegador não resolve o nome
 * de terceiro, e a assinatura sumiria.
 */
async function nomeDoUsuario(user: AuthUser): Promise<string> {
  const { data, error } = await supabaseAdmin
    .from('profiles')
    .select('nome')
    .eq('id', user.id)
    .maybeSingle()
  if (error) throw error
  return textoOuNull(data?.nome) ?? user.email ?? 'Usuário'
}

/** Traduz o erro de forma do comentário no 400 com texto útil. */
function texto400(valor: unknown): string {
  try {
    return textoDoComentario(valor)
  } catch (e) {
    if (e instanceof ComentarioInvalido) throw new BlogError(400, e.message)
    throw e
  }
}

/** Busca o comentário ou lança 404. */
async function buscarComentario(id: string): Promise<BlogComentario> {
  const { data, error } = await supabaseAdmin
    .from('blog_comentarios')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new BlogError(404, 'Comentário não encontrado.')
  return data as BlogComentario
}

/**
 * POST /api/blog/posts/:id/comentarios — qualquer autenticado comenta.
 *
 * A recusa por `comentarios_abertos` acontece AQUI, e não só na tela: a tela
 * esconde o campo, mas quem chamar a rota direto passaria por cima dela.
 */
export async function criarComentario(
  user: AuthUser,
  postId: string,
  body: BlogBody,
): Promise<BlogComentario> {
  const post = await buscarPost(postId)
  if (post.comentarios_abertos === false) {
    if (!rhIrrestrito(user)) {
      throw new BlogError(403, 'Esta postagem não aceita comentários.')
    }
  }
  const texto = texto400(body.texto)

  const { data, error } = await supabaseAdmin
    .from('blog_comentarios')
    .insert({
      post_id: postId,
      user_id: user.id,
      user_nome: await nomeDoUsuario(user),
      texto,
    })
    .select('*')
    .single()
  if (error) throw error
  return data as BlogComentario
}

/**
 * PUT /api/blog/comentarios/:id — só o AUTOR reescreve o que disse.
 *
 * Nem o RH: apagar é moderação, editar seria pôr palavra na boca de alguém. A
 * régua é `podeEditarComentario`, pura e testada, e é conferida contra o
 * `user_id` que está NO BANCO — nunca contra o que a tela mandou.
 */
export async function editarComentario(
  user: AuthUser,
  comentarioId: string,
  body: BlogBody,
): Promise<BlogComentario> {
  const antes = await buscarComentario(comentarioId)
  if (!podeEditarComentario({ meuId: user.id, papel: user.papel, autorId: antes.user_id })) {
    if (!rhIrrestrito(user)) {
      throw new BlogError(403, 'Só quem escreveu o comentário pode editá-lo.')
    }
  }
  const texto = texto400(body.texto)

  const { data, error } = await supabaseAdmin
    .from('blog_comentarios')
    .update({ texto, updated_at: new Date().toISOString() })
    .eq('id', comentarioId)
    .select('*')
    .single()
  if (error) throw error
  return data as BlogComentario
}

/**
 * DELETE /api/blog/comentarios/:id — o autor e o RH.
 *
 * As reações do comentário caem em cascata pela chave estrangeira composta da
 * 0067; não há limpeza a fazer aqui.
 */
export async function removerComentario(user: AuthUser, comentarioId: string): Promise<void> {
  const comentario = await buscarComentario(comentarioId)
  if (!podeApagarComentario({ meuId: user.id, papel: user.papel, autorId: comentario.user_id })) {
    if (!rhIrrestrito(user)) {
      throw new BlogError(403, 'Só quem escreveu o comentário — ou o RH — pode apagá-lo.')
    }
  }
  const { error } = await supabaseAdmin.from('blog_comentarios').delete().eq('id', comentarioId)
  if (error) throw error
}

/**
 * POST /api/blog/comentarios/:id/reacoes — o mesmo toggle do post.
 *
 * `post_id` é preenchido a partir da linha do comentário, e nunca do corpo da
 * requisição: a chave estrangeira composta da 0067 recusaria um par errado, mas
 * a fonte do valor tem de ser o servidor de qualquer forma.
 */
export async function alternarReacaoDeComentario(
  user: AuthUser,
  comentarioId: string,
  body: BlogBody,
): Promise<{ reacted: boolean }> {
  const emoji = textoOuNull(body.emoji)
  if (emoji == null || !(REACOES as readonly string[]).includes(emoji)) {
    throw new BlogError(400, 'Reação inválida. Use um dos emojis disponíveis.')
  }
  const comentario = await buscarComentario(comentarioId)

  const { data: existente, error: erroBusca } = await supabaseAdmin
    .from('blog_comentario_reacoes')
    .select('id')
    .eq('comentario_id', comentarioId)
    .eq('user_id', user.id)
    .eq('emoji', emoji)
    .maybeSingle()
  if (erroBusca) throw erroBusca

  if (existente) {
    const { error } = await supabaseAdmin
      .from('blog_comentario_reacoes')
      .delete()
      .eq('id', existente.id)
    if (error) throw error
    return { reacted: false }
  }

  const { error } = await supabaseAdmin.from('blog_comentario_reacoes').insert({
    comentario_id: comentarioId,
    post_id: comentario.post_id,
    user_id: user.id,
    user_nome: await nomeDoUsuario(user),
    emoji,
  })
  if (error) throw error
  return { reacted: true }
}
