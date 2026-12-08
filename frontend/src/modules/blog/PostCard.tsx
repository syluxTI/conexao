import { useEffect, useState } from 'react'
import { Link2, Pencil } from 'lucide-react'
import { Esqueleto } from '../../shared/components'
import { apiFetch } from '../../shared/services/api'
import { Comentarios } from './Comentarios'
import { ConteudoRender } from './ConteudoRender'
import { VideoEmbed } from './VideoEmbed'
import { REACOES, formatarData } from './lib'
import { SEM_MIDIAS } from './lib'
import type { BlogPost, Midias, ResumoReacao } from './lib'

/**
 * O LUGAR DA CAPA, enquanto a URL assinada não volta.
 *
 * O bucket é privado: a capa não vem no post, vem numa segunda requisição
 * (`/midias`). Até ela voltar não havia nada no lugar — e o card crescia 420px
 * de uma vez, empurrando para baixo o post que a pessoa estava lendo. Com o
 * osso, o espaço já está reservado.
 *
 * A condição é haver CAPA para esperar, e quem diz isso é o arquivo no bucket
 * (`imagem_path`) — nada mais. Capa de vídeo por LINK não tem arquivo, e post
 * sem capa não tem o que chegar: reservar espaço nesses casos deixaria um
 * retângulo cinza para sempre.
 *
 * E não é `temMidia`: aquele inclui `conteudo != null`, que é o CORPO formatado
 * de todo post novo. Com ele aqui, postagem criada no Blog RH sem mídia nenhuma
 * pulsava um osso eterno acima do texto, esperando uma capa que não existe. As
 * imagens do corpo não precisam de osso — `ConteudoRender` não desenha nada até
 * a URL chegar, e aí não há salto de layout a evitar.
 */
function EsqueletoDaCapa({ temArquivoDeCapa }: { temArquivoDeCapa: boolean }) {
  if (!temArquivoDeCapa) return null
  // A mesma altura e o mesmo raio do `.bg-img` que vai ocupar este lugar.
  return <Esqueleto altura={260} radius={10} style={{ margin: '0 0 14px' }} />
}

/* ──────────────────────────── Card de postagem ─────────────────────────────── */

/**
 * Card de UM post do feed (.bg-post): ações do RH no canto, título, meta
 * "Por <autor> · data", capa e a barra fixa de 6 reações.
 *
 * O CORPO TEM DOIS CAMINHOS, e é a distinção que importa:
 *
 *   `conteudo != null` → post formatado, desenhado por `ConteudoRender`.
 *   `conteudo == null` → post LEGADO, desenhado como sempre foi: `{post.texto}`
 *                        dentro de `.bg-text`, cujo `white-space: pre-wrap` é o
 *                        que preserva as quebras de linha.
 *
 * O ramo legado fica byte a byte o que já estava aqui. Converter o texto antigo
 * em documento na leitura perderia sequências de espaço que hoje aparecem
 * certas — é a mesma disciplina do `cabeNaMascara()` que o CLAUDE.md descreve
 * para dado legado.
 */
export function PostCard({
  post,
  resumo,
  ehRh,
  excluindo,
  onReagir,
  onExcluir,
  onEditar,
  comentarios,
  meuId,
  papel,
  aoAvisar,
  comentariosDeInicio = false,
}: {
  post: BlogPost
  resumo: Map<string, ResumoReacao>
  ehRh: boolean
  excluindo: boolean
  onReagir: (emoji: string) => void
  onExcluir: () => void
  onEditar: () => void
  /** Contagem vinda da RPC, para o ícone antes de a conversa abrir. */
  comentarios: number
  meuId: string | null
  papel: string | null
  aoAvisar: (msg: string) => void
  /** A conversa já nasce aberta (a página de um post só). */
  comentariosDeInicio?: boolean
}) {
  const [midias, setMidias] = useState<Midias>(SEM_MIDIAS)

  /**
   * Capa e imagens do corpo numa requisição só (`/midias`), assinadas pelo
   * backend porque o bucket é privado.
   *
   * `recarga` existe para a rebusca: a assinatura dura uma hora, e um feed
   * aberto e esquecido numa aba passa disso. Quando um `<img>` falha, o
   * renderizador avisa, isto incrementa, e as URLs são pedidas de novo.
   */
  const [recarga, setRecarga] = useState(0)
  // Vídeo por LINK não tem arquivo no bucket: pedir `/midias` seria uma
  // requisição para nada em todo post desse tipo. `conteudo` entra porque as
  // imagens do CORPO também são assinadas na mesma resposta.
  const temMidia = post.imagem_path != null || post.conteudo != null
  // Já o OSSO da capa é outra pergunta: há um arquivo de capa a caminho?
  const temArquivoDeCapa = post.imagem_path != null

  useEffect(() => {
    let ativo = true
    if (!temMidia) {
      setMidias(SEM_MIDIAS)
      return
    }
    apiFetch<Midias>(`/api/blog/posts/${post.id}/midias`)
      .then((m) => {
        if (ativo) setMidias(m)
      })
      .catch(() => {
        /* sem mídia: o post fica só com o texto */
      })
    return () => {
      ativo = false
    }
  }, [post.id, temMidia, recarga])

  /**
   * Copia o endereço do post.
   *
   * O link exige login para abrir — nada de conteúdo sai do portal. E o `catch`
   * MOSTRA o endereço em vez de só dizer que falhou: `navigator.clipboard` é
   * recusada em contexto não-seguro e em várias WebViews, e um aviso que só diz
   * "não deu" deixa a pessoa sem nada na mão. É o mesmo padrão que Vagas,
   * Cadastro e People já usam.
   */
  async function compartilhar() {
    const link = `${window.location.origin}/blog/${post.id}`
    try {
      await navigator.clipboard.writeText(link)
      aoAvisar('Link da postagem copiado.')
    } catch {
      aoAvisar(`Não foi possível copiar. Use este endereço: ${link}`)
    }
  }

  return (
    <article className="bg-post">
      {ehRh && (
        <div className="bg-acoes">
          <button type="button" className="bg-edit" onClick={onEditar}>
            <Pencil size={13} /> Editar
          </button>
          <button type="button" className="bg-del" disabled={excluindo} onClick={onExcluir}>
            {excluindo ? 'Excluindo…' : 'Excluir'}
          </button>
        </div>
      )}
      <h3>{post.titulo}</h3>
      <div className="bg-meta">
        Por <b>{post.autor}</b> · {formatarData(post.created_at)}
        {/* Só rotula quando HÁ edição: `updated_at` nulo é post publicado e
            nunca alterado, e chamá-lo de editado seria mentira. */}
        {post.updated_at != null && <> · editado em {formatarData(post.updated_at)}</>}
      </div>
      {/* A capa tem três formas, e `capa_tipo` é quem diz qual: `imagem_path`
          guarda a key tanto da imagem quanto do vídeo enviado. Post anterior à
          0066 tem o tipo nulo e uma imagem — cai no ramo de baixo, certo. */}
      {post.capa_tipo === 'video_link' ? (
        <VideoEmbed
          provedor={post.capa_video_provedor}
          videoId={post.capa_video_id}
          titulo={`Vídeo de capa: ${post.titulo}`}
        />
      ) : post.capa_tipo === 'video_arquivo' ? (
        midias.capa != null ? (
          <video className="bg-img" src={midias.capa} controls preload="metadata" />
        ) : (
          <EsqueletoDaCapa temArquivoDeCapa={temArquivoDeCapa} />
        )
      ) : midias.capa != null ? (
        <img className="bg-img" src={midias.capa} alt="" loading="lazy" decoding="async" />
      ) : (
        <EsqueletoDaCapa temArquivoDeCapa={temArquivoDeCapa} />
      )}
      {post.conteudo != null ? (
        <div className="bg-rich">
          <ConteudoRender
            doc={post.conteudo}
            urls={midias.imagens}
            aoFalharImagem={() => setRecarga((n) => n + 1)}
          />
        </div>
      ) : (
        <div className="bg-text">{post.texto}</div>
      )}
      <div className="bg-react">
        {REACOES.map(({ emoji, label }) => {
          const info = resumo.get(emoji)
          const nomes = info?.nomes ?? []
          const title = nomes.length > 0 ? `${label}: ${nomes.join(', ')}` : label
          return (
            <button
              key={emoji}
              type="button"
              className={`bg-rbtn ${info?.reagi ? 'on' : ''}`.trim()}
              title={title}
              aria-label={title}
              onClick={() => onReagir(emoji)}
            >
              {emoji}
              {info != null && info.total > 0 && <span className="bg-rc">{info.total}</span>}
            </button>
          )
        })}
      </div>

      {/* O rodapé: comentar e compartilhar. Fica DEPOIS da barra de reações, e
          separado dela, porque reagir é um gesto e as duas ações abaixo levam
          a algum lugar. */}
      <div className="bg-rodape">
        <Comentarios
          postId={post.id}
          contagemInicial={comentarios}
          meuId={meuId}
          papel={papel}
          aberto={post.comentarios_abertos !== false}
          abertoInicial={comentariosDeInicio}
          aoAvisar={aoAvisar}
        />
        <button type="button" className="bg-abtn" onClick={() => void compartilhar()}>
          <Link2 size={15} /> Compartilhar
        </button>
      </div>
    </article>
  )
}
