import type { DocBlog, NoBlog } from './conteudo'

/**
 * Tipos e constantes do módulo Blog RH.
 * `BlogPost` espelha a tabela `blog_posts`; `BlogReacao` espelha o recorte
 * lido de `blog_reacoes` (post, quem reagiu e com qual emoji).
 * A lista de emojis é FIXA (mesma do check da migration 0023).
 */

/** Como ler a capa do post (0066). NULL = post sem capa. */
export type TipoDeCapa = 'imagem' | 'video_arquivo' | 'video_link'

/** Postagem do RH — espelha `blog_posts`. */
export interface BlogPost {
  id: string
  titulo: string
  autor: string
  /**
   * Texto plano. No post LEGADO é o corpo inteiro, e é dele que a tela lê; no
   * post novo é o espelho achatado de `conteudo`, guardado para fallback e
   * busca. Segue NOT NULL nos dois casos.
   */
  texto: string
  /**
   * O corpo formatado (0066). `null` no post antigo — e fica assim: converter
   * texto puro em documento perderia espaçamento que o `white-space: pre-wrap`
   * hoje desenha certo. Quem decide qual dos dois renderizar é este campo.
   */
  conteudo: DocBlog | null
  /** Key do ARQUIVO de capa no bucket — imagem OU vídeo, conforme `capa_tipo`. */
  imagem_path: string | null
  imagem_nome: string | null
  capa_tipo: TipoDeCapa | null
  capa_video_provedor: string | null
  capa_video_id: string | null
  created_at: string
  /** Última edição. `null` = nunca editado — o feed só rotula quando há valor. */
  updated_at: string | null
  /**
   * O post aceita comentário? (0067) Ligado por padrão.
   *
   * Comunicado sensível sai sem caixa de comentário — e o servidor recusa mesmo
   * que a tela ofereça, porque a tela não é autoridade.
   */
  comentarios_abertos: boolean
}

/** Reação de um usuário a um post — recorte lido de `blog_reacoes`. */
export interface BlogReacao {
  post_id: string
  user_id: string
  user_nome: string
  emoji: string
}

/** Emojis fixos da barra de reações, com o rótulo pt-BR (tooltip). */
export const REACOES = [
  { emoji: '👍', label: 'Curti' },
  { emoji: '❤️', label: 'Amei' },
  { emoji: '👏', label: 'Parabéns' },
  { emoji: '💡', label: 'Inspirador' },
  { emoji: '😂', label: 'Haha' },
  { emoji: '😮', label: 'Uau' },
] as const

/** '2026-07-24' (ou ISO com hora) → '24/07/2026' (sem passar por Date, evita fuso). */
export function formatarData(iso: string | null | undefined): string {
  if (!iso) return '—'
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

/**
 * O documento com as URLs assinadas coladas nas imagens, para o EDITOR desenhar.
 *
 * O banco guarda o `path` da imagem, nunca a URL — assinatura expira, path não.
 * Mas o editor precisa de um `src` para mostrar a foto enquanto a pessoa
 * escreve, e ao abrir um post para edição só existe o path.
 *
 * O `src` que esta função cola é DESCARTÁVEL: ele viaja de volta ao servidor no
 * documento e é simplesmente não copiado, porque `src` não está entre os
 * atributos que o tipo `imagem` declara em `conteudo.ts`. Ou seja, ele existe
 * enquanto a tela precisa dele e some sozinho na gravação.
 *
 * Imagem cuja URL ainda não chegou fica sem `src` — o renderizador e o editor
 * tratam isso como "ainda não desenhar", que é melhor que o ícone de imagem
 * quebrada piscando.
 */
export function comUrlsDeImagem(doc: DocBlog, urls: Record<string, string>): DocBlog {
  function no(n: NoBlog): NoBlog {
    const filhos = n.content != null ? { content: n.content.map(no) } : {}
    if (n.type !== 'imagem') return { ...n, ...filhos }
    const path = n.attrs?.path
    const url = typeof path === 'string' ? urls[path] : undefined
    if (url == null) return { ...n, ...filhos }
    return { ...n, attrs: { ...n.attrs, src: url }, ...filhos }
  }
  return { ...doc, content: doc.content.map(no) }
}

/**
 * Alguma imagem do corpo ainda está sem caminho no bucket?
 *
 * É o estado de uma imagem COLADA enquanto o upload não terminou: o nó já
 * aparece na tela, com o `src` que veio do clipboard, mas ainda não tem o
 * `path` que o documento guarda. Publicar nesse instante morre com 400 —
 * `caminhoDeBucket` recusa nulo, e com razão —, e quem perde é quem escreveu.
 * A tela prefere pedir um segundo a entregar um erro.
 */
export function temImagemSemCaminho(doc: DocBlog): boolean {
  function no(n: NoBlog): boolean {
    if (n.type === 'imagem') {
      const path = n.attrs?.path
      if (typeof path !== 'string' || path === '') return true
    }
    return (n.content ?? []).some(no)
  }
  return (doc.content ?? []).some(no)
}

/* ─────────────────────────────── Comentários ───────────────────────────── */

/** Um comentário — espelha `blog_comentarios` (0067). */
export interface BlogComentario {
  id: string
  post_id: string
  user_id: string
  user_nome: string
  texto: string
  created_at: string
  /** Última edição pelo autor. `null` = escrito e nunca alterado. */
  updated_at: string | null
}

/** Uma reação a um comentário — recorte lido de `blog_comentario_reacoes`. */
export interface BlogComentarioReacao {
  comentario_id: string
  user_id: string
  user_nome: string
  emoji: string
}

/** Resumo de UM emoji em UM alvo: contagem, quem reagiu e se EU reagi. */
export interface ResumoReacao {
  total: number
  nomes: string[]
  reagi: boolean
}

/**
 * Agrupa reações por emoji para um alvo (post ou comentário).
 *
 * Sai daqui, e não da página, porque a mesma forma serve aos dois — e porque
 * função pura é o que a suíte alcança de verdade.
 */
export function resumirReacoes(
  reacoes: { user_id: string; user_nome: string; emoji: string }[],
  meuId: string | null,
): Map<string, ResumoReacao> {
  const mapa = new Map<string, ResumoReacao>()
  for (const r of reacoes) {
    const info = mapa.get(r.emoji) ?? { total: 0, nomes: [], reagi: false }
    info.total += 1
    info.nomes.push(r.user_nome)
    if (meuId != null && r.user_id === meuId) info.reagi = true
    mapa.set(r.emoji, info)
  }
  return mapa
}

/**
 * Iniciais para o chip do comentário.
 *
 * Mesma forma do `initialsOf` da `Topbar`, que não é exportada. Seis linhas
 * duplicadas valem mais que um import de `shared/layouts` dentro de um módulo —
 * e esta cópia ganha teste, o que a original não tem.
 *
 * O chip existe porque NÃO HÁ avatar acessível: `fichas.foto_path` é bucket
 * privado e a rota de foto de terceiro exige `requireRole('rh','cfo')`.
 */
export function iniciais(nome: string | null | undefined): string {
  const partes = (nome ?? '').trim().split(/\s+/).filter(Boolean)
  if (partes.length === 0) return '?'
  const primeira = partes[0][0] ?? ''
  const ultima = partes.length > 1 ? (partes[partes.length - 1][0] ?? '') : ''
  return (primeira + ultima).toUpperCase()
}

/**
 * '2026-08-19T14:30:00Z' → '19/08/2026 às 14:30'.
 *
 * Conversa precisa de hora, ao contrário do post. Mesmo truque de
 * `formatarData`: fatiar a string, SEM passar por `Date`, para não reintroduzir
 * o deslocamento de fuso que aquele comentário já alerta.
 */
export function formatarDataHora(iso: string | null | undefined): string {
  if (!iso) return '—'
  const data = formatarData(iso)
  const hora = iso.slice(11, 16)
  return hora === '' ? data : `${data} às ${hora}`
}

/** As mídias assinadas de um post: a capa e as imagens do corpo, por path. */
export interface Midias {
  capa: string | null
  imagens: Record<string, string>
}

export const SEM_MIDIAS: Midias = { capa: null, imagens: {} }
