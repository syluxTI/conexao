import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { EsqueletoDePilha, PageHead, Toast } from '../../../shared/components'
import { useDocumentTitle } from '../../../shared/hooks'
import { supabase } from '../../../shared/services/supabaseClient'
import { apiFetch } from '../../../shared/services/api'
import { useAuth } from '../../auth/useAuth'
import { PostCard } from '../PostCard'
import { resumirReacoes } from '../lib'
import type { BlogPost, BlogReacao } from '../lib'

/**
 * UM post, no seu próprio endereço — o alvo do botão "compartilhar".
 *
 * Quem recebe o link e não está logado cai no `/login` e volta para cá sozinho:
 * `ProtectedRoute` guarda o caminho em `state.from` e o `LoginPage` navega para
 * ele. Nada a fazer aqui.
 *
 * A CONVERSA JÁ NASCE ABERTA nesta página, ao contrário do feed. Fechar existe
 * para encurtar uma lista de vinte posts; quem chega por um link veio pela
 * conversa, e obrigá-lo a um clique a mais seria cerimônia.
 */
export default function PostPage() {
  const { id = '' } = useParams()
  const { role, profile } = useAuth()
  const meuId = profile?.id ?? null
  useDocumentTitle('Postagem')

  const [post, setPost] = useState<BlogPost | null>(null)
  const [reacoes, setReacoes] = useState<BlogReacao[]>([])
  const [carregando, setCarregando] = useState(true)
  const [toastMsg, setToastMsg] = useState('')
  const toastTimer = useRef<number | undefined>(undefined)

  const avisar = useCallback((msg: string) => {
    setToastMsg(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3200)
  }, [])

  /*
   * A guarda de uuid vem ANTES da consulta, e não é preciosismo: `/blog/foo`
   * faz o Postgres devolver 22P02, e a tela mostraria um erro de banco em
   * inglês. Com ela, um endereço torto cai na mesma tela amigável do
   * "não encontrada".
   */
  const ehUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)

  /** As reações DESTE post — escopadas, ao contrário do feed, que baixa todas. */
  const recarregarReacoes = useCallback(async () => {
    const { data } = await supabase
      .from('blog_reacoes')
      .select('post_id, user_id, user_nome, emoji')
      .eq('post_id', id)
    setReacoes((data ?? []) as BlogReacao[])
  }, [id])

  useEffect(() => {
    let ativo = true
    if (!ehUuid) {
      setCarregando(false)
      return
    }
    void (async () => {
      const [p] = await Promise.all([
        supabase.from('blog_posts').select('*').eq('id', id).maybeSingle(),
        recarregarReacoes(),
      ])
      if (!ativo) return
      setPost((p.data as BlogPost | null) ?? null)
      setCarregando(false)
    })()
    return () => {
      ativo = false
      window.clearTimeout(toastTimer.current)
    }
  }, [id, ehUuid, recarregarReacoes])

  /**
   * Reagir aqui é reagir de verdade.
   *
   * A primeira versão desta página passava um aviso no lugar da ação —
   * "abra o Blog RH para reagir" — para alguém que está logado e olhando o
   * post. Era placeholder que escapou; a rota é a mesma do feed.
   */
  async function reagir(emoji: string) {
    try {
      await apiFetch(`/api/blog/posts/${id}/reacoes`, {
        method: 'POST',
        body: JSON.stringify({ emoji }),
      })
      await recarregarReacoes()
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível registrar a reação.')
    }
  }

  return (
    <div className="wrap">
      <PageHead title="Blog RH" subtitle="Uma postagem do time." />

      <p className="bg-voltar">
        <Link to="/blog">
          <ArrowLeft size={14} /> Voltar ao Blog RH
        </Link>
      </p>

      {carregando && (
        <EsqueletoDePilha
          className="bg-feed"
          quantidade={1}
          altura={360}
          rotulo="Carregando a postagem…"
        />
      )}

      {/*
        Não encontrada mostra um aviso, e NÃO redireciona para o feed em
        silêncio: cair no feed faz um link de post excluído parecer aplicativo
        quebrado, e quem recebeu o link fica sem saber o que aconteceu.
      */}
      {!carregando && post == null && (
        <div className="bg-empty">
          Postagem não encontrada. Ela pode ter sido excluída.
          <br />
          <Link to="/blog">Ver todas as postagens</Link>
        </div>
      )}

      {!carregando && post != null && (
        <div className="bg-feed">
          {/*
            O MESMO card do feed. Duplicar a lógica de capa e de mídia assinada
            aqui é o que produziria o clássico "o vídeo funciona no feed e não
            na página do post".

            Sem as ações do RH: editar e excluir vivem no feed, que é onde o RH
            já trabalha. Uma página aberta por link compartilhado não é o lugar
            de oferecer o botão de apagar.
          */}
          <PostCard
            post={post}
            resumo={resumirReacoes(reacoes, meuId)}
            ehRh={false}
            excluindo={false}
            onReagir={(emoji) => void reagir(emoji)}
            onExcluir={() => undefined}
            onEditar={() => undefined}
            comentarios={0}
            meuId={meuId}
            papel={role}
            aoAvisar={avisar}
            comentariosDeInicio
          />
        </div>
      )}

      <Toast show={toastMsg !== ''}>{toastMsg}</Toast>
    </div>
  )
}
