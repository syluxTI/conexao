import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../shared/services/supabaseClient'
import { apiFetch } from '../../shared/services/api'
import type { BlogComentario, BlogComentarioReacao } from './lib'

/**
 * O estado de uma conversa: abrir, carregar, escrever, apagar e reagir.
 *
 * ─── CARREGA UMA VEZ, NA PRIMEIRA VEZ QUE ABRE ─────────────────────────────
 *
 * Com a seção fechada, o card só conhece a CONTAGEM — que vem de uma RPC que
 * agrega no banco, uma linha por post. Os comentários mesmo só descem quando
 * alguém abre, e nunca mais: fechar não descarta, porque este hook continua
 * montado e reabrir tem de ser instantâneo.
 *
 * É o oposto do que o feed faz com as reações do post, que baixa todas de todos
 * a cada recarga. Aquilo é dívida do módulo, não padrão a estender.
 *
 * ─── DEPOIS DE ESCREVER, MUTA A LISTA — NÃO RECARREGA ──────────────────────
 *
 * A API devolve a linha criada; o hook a anexa. Recarregar a conversa inteira a
 * cada frase custaria uma viagem por comentário e faria a lista piscar.
 */

interface Estado {
  aberto: boolean
  carregando: boolean
  carregado: boolean
  erro: string
  comentarios: BlogComentario[]
  reacoes: BlogComentarioReacao[]
}

const VAZIO: Estado = {
  aberto: false,
  carregando: false,
  carregado: false,
  erro: '',
  comentarios: [],
  reacoes: [],
}

function mensagem(e: unknown, reserva: string): string {
  return e instanceof Error ? e.message : reserva
}

export function useComentarios(postId: string, abertoInicial = false) {
  const [estado, setEstado] = useState<Estado>({ ...VAZIO, aberto: abertoInicial })

  /**
   * Busca a conversa. As duas consultas vão EM PARALELO e as duas são escopadas
   * ao post — o que só é possível porque `blog_comentario_reacoes` guarda
   * `post_id` (0067). Sem essa coluna, as reações dependeriam dos ids dos
   * comentários e virariam uma segunda viagem, serial.
   */
  const carregar = useCallback(async () => {
    setEstado((e) => ({ ...e, carregando: true, erro: '' }))
    try {
      const [cs, rs] = await Promise.all([
        supabase
          .from('blog_comentarios')
          .select('id, post_id, user_id, user_nome, texto, created_at, updated_at')
          .eq('post_id', postId)
          .order('created_at', { ascending: true }),
        supabase
          .from('blog_comentario_reacoes')
          .select('comentario_id, user_id, user_nome, emoji')
          .eq('post_id', postId),
      ])
      setEstado((e) => ({
        ...e,
        carregando: false,
        carregado: true,
        comentarios: (cs.data ?? []) as BlogComentario[],
        reacoes: (rs.data ?? []) as BlogComentarioReacao[],
      }))
    } catch (erro) {
      setEstado((e) => ({
        ...e,
        carregando: false,
        erro: mensagem(erro, 'Não foi possível carregar os comentários.'),
      }))
    }
  }, [postId])

  /*
   * Nascer aberta TAMBÉM tem de buscar.
   *
   * `abertoInicial` marcava o estado como aberto e mais nada — só `alternar`
   * chamava o carregamento. Na página de um post, onde a conversa já vem
   * expandida, a seção ficava eternamente vazia: sem comentário, sem erro e sem
   * indício de que algo faltava.
   *
   * Roda uma vez, na montagem: as dependências são estáveis e `carregado` corta
   * qualquer repetição.
   */
  useEffect(() => {
    if (abertoInicial) void carregar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abertoInicial, postId])

  /** Abre ou fecha. Só a PRIMEIRA abertura busca. */
  const alternar = useCallback(() => {
    setEstado((e) => {
      const aberto = !e.aberto
      if (aberto && !e.carregado && !e.carregando) void carregar()
      return { ...e, aberto }
    })
  }, [carregar])

  const enviar = useCallback(
    async (texto: string) => {
      const { comentario } = await apiFetch<{ comentario: BlogComentario }>(
        `/api/blog/posts/${postId}/comentarios`,
        { method: 'POST', body: JSON.stringify({ texto }) },
      )
      setEstado((e) => ({ ...e, comentarios: [...e.comentarios, comentario] }))
    },
    [postId],
  )

  const editar = useCallback(async (id: string, texto: string) => {
    const { comentario } = await apiFetch<{ comentario: BlogComentario }>(
      `/api/blog/comentarios/${id}`,
      { method: 'PUT', body: JSON.stringify({ texto }) },
    )
    setEstado((e) => ({
      ...e,
      comentarios: e.comentarios.map((c) => (c.id === id ? comentario : c)),
    }))
  }, [])

  const apagar = useCallback(async (id: string) => {
    await apiFetch(`/api/blog/comentarios/${id}`, { method: 'DELETE' })
    // As reações caem em cascata no banco; aqui saem junto para a tela não
    // guardar contagem de um comentário que já não existe.
    setEstado((e) => ({
      ...e,
      comentarios: e.comentarios.filter((c) => c.id !== id),
      reacoes: e.reacoes.filter((r) => r.comentario_id !== id),
    }))
  }, [])

  /**
   * Reagir rebusca só as reações DESTE post — uma consulta escopada.
   *
   * Já é estritamente melhor que o `reagir` do post, que rebusca as reações de
   * todos os posts do feed. Não inventa padrão novo; só não repete o ruim.
   */
  const reagir = useCallback(
    async (comentarioId: string, emoji: string) => {
      await apiFetch(`/api/blog/comentarios/${comentarioId}/reacoes`, {
        method: 'POST',
        body: JSON.stringify({ emoji }),
      })
      const { data } = await supabase
        .from('blog_comentario_reacoes')
        .select('comentario_id, user_id, user_nome, emoji')
        .eq('post_id', postId)
      setEstado((e) => ({ ...e, reacoes: (data ?? []) as BlogComentarioReacao[] }))
    },
    [postId],
  )

  return { ...estado, alternar, enviar, editar, apagar, reagir }
}
