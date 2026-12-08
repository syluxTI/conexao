import { useCallback, useEffect, useRef, useState } from 'react'
import { ImagePlus, Send, X } from 'lucide-react'
import {
  Button,
  EsqueletoDePilha,
  Field,
  PageHead,
  RestrictedBadge,
  Toast,
} from '../../../shared/components'
import { useDocumentTitle } from '../../../shared/hooks'
import { supabase } from '../../../shared/services/supabaseClient'
import { apiFetch } from '../../../shared/services/api'
import { comprimirImagem } from '../../../shared/lib/imagem'
import { useAuth } from '../../auth/useAuth'
import { EditorRico } from '../EditorRico'
import { PostCard } from '../PostCard'
import { resumirReacoes, temImagemSemCaminho } from '../lib'
import type { BlogPost, BlogReacao, Midias, ResumoReacao, TipoDeCapa } from '../lib'
import { LIMITE_CARACTERES, contarCaracteres, parseUrlDeVideo, type DocBlog } from '../conteudo'

/** As três formas de capa, com o rótulo que o formulário mostra. */
const CAPAS: { valor: TipoDeCapa | ''; label: string }[] = [
  { valor: '', label: 'Sem capa' },
  { valor: 'imagem', label: 'Imagem' },
  { valor: 'video_arquivo', label: 'Vídeo (arquivo)' },
  { valor: 'video_link', label: 'Vídeo (link do YouTube ou Vimeo)' },
]


type Aba = 'nova' | 'feed'

const AUTOR_PADRAO = 'RH BRL Educação'


/** Módulo Blog RH: feed de comunicados do RH com reações por emoji. */
export default function BlogPage() {
  useDocumentTitle('Blog RH')
  const { role, profile } = useAuth()
  const ehRh = role === 'rh'
  const meuId = profile?.id ?? null

  const [aba, setAba] = useState<Aba>('feed')
  const [toastMsg, setToastMsg] = useState('')
  const toastTimer = useRef<number | undefined>(undefined)

  // Feed (posts + reações), lidos via Supabase (RLS: todos os autenticados leem)
  const [posts, setPosts] = useState<BlogPost[] | null>(null)
  const [reacoes, setReacoes] = useState<BlogReacao[]>([])
  /**
   * Quantos comentários cada post tem, para o ícone mostrar o número com a
   * conversa FECHADA.
   *
   * Vem de uma RPC que agrega no banco (0067): uma linha por post que tem
   * comentário. A alternativa seria baixar uma linha por comentário já escrito
   * na história a cada carregamento do feed — que é o que esta mesma tela faz
   * com as reações, e é dívida, não padrão a repetir.
   */
  const [contagens, setContagens] = useState<Map<string, number>>(new Map())
  const [erroFeed, setErroFeed] = useState('')
  const [excluindoId, setExcluindoId] = useState<string | null>(null)

  // Formulário de nova postagem (RH)
  const [titulo, setTitulo] = useState('')
  const [conteudo, setConteudo] = useState<DocBlog | null>(null)
  /**
   * Post em edição. `null` = publicando um novo.
   *
   * A 0023 não previa edição; a 0066 passou a prever, porque com corpo
   * formatado um erro de digitação custaria excluir e republicar — e a exclusão
   * leva junto TODAS as reações.
   */
  const [editando, setEditando] = useState<BlogPost | null>(null)
  /** URLs assinadas das imagens do post em edição, para elas aparecerem. */
  const [urlsDaEdicao, setUrlsDaEdicao] = useState<Record<string, string>>({})
  const [autor, setAutor] = useState('')
  const [capaTipo, setCapaTipo] = useState<TipoDeCapa | ''>('')
  const [capaVideoUrl, setCapaVideoUrl] = useState('')
  /**
   * A pessoa MEXEU na capa nesta sessão de edição?
   *
   * Ao abrir um post para editar, o seletor é preenchido com o tipo atual —
   * para exibição. Se isso virasse pedido de troca, salvar uma correção de
   * vírgula mandaria "capa = imagem, arquivo nenhum", e o servidor entenderia
   * "troque para nenhuma" e apagaria o arquivo do Storage. Ausente é o que
   * significa "mantenha a que está".
   */
  const [capaTocada, setCapaTocada] = useState(false)
  /** O post aceita comentário? Ligado por padrão, como manda a 0067. */
  const [comentariosAbertos, setComentariosAbertos] = useState(true)
  const [imagem, setImagem] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [erroForm, setErroForm] = useState('')
  const [publicando, setPublicando] = useState(false)
  const imagemInputRef = useRef<HTMLInputElement>(null)

  const avisar = useCallback((msg: string) => {
    setToastMsg(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3200)
  }, [])

  /** Leitura via supabase (anon key): o RLS libera o feed a todos os autenticados. */
  const recarregarPosts = useCallback(async () => {
    const { data, error } = await supabase
      .from('blog_posts')
      .select('*')
      .order('created_at', { ascending: false })
    if (error) {
      setErroFeed('Não foi possível carregar as postagens.')
      setPosts([])
      return
    }
    setErroFeed('')
    setPosts((data ?? []) as BlogPost[])
  }, [])

  /** Leitura via supabase (anon key): o RLS libera as reações (com nomes) a todos. */
  const recarregarReacoes = useCallback(async () => {
    const { data } = await supabase
      .from('blog_reacoes')
      .select('post_id, user_id, user_nome, emoji')
    setReacoes((data ?? []) as BlogReacao[])
  }, [])

  /**
   * A contagem de comentários por post, numa chamada só para o feed inteiro.
   *
   * Uma RPC, e não uma consulta por post: N posts na tela não podem virar N
   * requisições. E não é `select('post_id')` da tabela inteira, que cresceria
   * com o histórico de comentários da empresa para sempre.
   */
  const recarregarContagens = useCallback(async () => {
    const { data } = await supabase.rpc('blog_comentarios_por_post')
    const mapa = new Map<string, number>()
    for (const linha of (data ?? []) as { post_id: string; total: number }[]) {
      // `bigint` sai do PostgREST como número JSON, mas o `Number` protege se um
      // dia sair como string — o `Map` viraria contagem sempre zero, calado.
      mapa.set(linha.post_id, Number(linha.total))
    }
    setContagens(mapa)
  }, [])

  useEffect(() => {
    void recarregarPosts()
    void recarregarReacoes()
    void recarregarContagens()
    return () => window.clearTimeout(toastTimer.current)
  }, [recarregarPosts, recarregarReacoes, recarregarContagens])

  // Escritor pré-preenchido com o nome do perfil (editável no formulário).
  useEffect(() => {
    setAutor((atual) => (atual !== '' ? atual : (profile?.nome ?? AUTOR_PADRAO)))
  }, [profile?.nome])

  // Preview da capa anexada (object URL, revogado na troca/limpeza).
  useEffect(() => {
    if (imagem == null) {
      setPreviewUrl(null)
      return
    }
    const url = URL.createObjectURL(imagem)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [imagem])

  /** As reações de UM post, agrupadas. O agrupamento é puro e testado. */
  function resumoDoPost(postId: string): Map<string, ResumoReacao> {
    return resumirReacoes(
      reacoes.filter((r) => r.post_id === postId),
      meuId,
    )
  }

  /* ─────────────────────── Nova postagem (RH) ─────────────────────── */

  /**
   * O arquivo de capa — imagem ou vídeo, conforme o tipo escolhido.
   *
   * A checagem de formato é aqui E no servidor. Aqui poupa a pessoa de subir
   * 40 MB para receber um 400; lá é o que vale, porque a tela não é autoridade.
   */
  function escolherArquivoDeCapa(file: File | null) {
    setErroForm('')
    if (file != null) {
      const esperado = capaTipo === 'video_arquivo' ? 'video/' : 'image/'
      if (!file.type.startsWith(esperado)) {
        setErroForm(
          capaTipo === 'video_arquivo'
            ? 'Selecione um arquivo de vídeo.'
            : 'Selecione um arquivo de imagem.',
        )
        return
      }
    }
    setImagem(file)
    setCapaTocada(true)
  }

  function removerImagem() {
    setImagem(null)
    if (imagemInputRef.current) imagemInputRef.current.value = ''
  }

  /** O documento tem alguma coisa escrita? Documento vazio ainda tem um nó. */
  function temTexto(doc: DocBlog | null): boolean {
    if (doc == null) return false
    const json = JSON.stringify(doc)
    return json.includes('"text"') || json.includes('"imagem"') || json.includes('"video"')
  }

  /**
   * Quantos caracteres o corpo tem — pela MESMA função que o servidor aplica.
   *
   * O `Array.isArray` não é zelo: o documento que o editor devolve antes da
   * primeira tecla pode vir sem `content`, e `contarCaracteres` percorre a
   * lista direto. Sem a guarda, abrir o formulário derrubaria a tela.
   */
  const caracteres =
    conteudo != null && Array.isArray(conteudo.content) ? contarCaracteres(conteudo) : 0

  function limparFormulario() {
    setTitulo('')
    setConteudo(null)
    setEditando(null)
    setUrlsDaEdicao({})
    setAutor(profile?.nome ?? AUTOR_PADRAO)
    setCapaTipo('')
    setCapaVideoUrl('')
    setCapaTocada(false)
    setComentariosAbertos(true)
    removerImagem()
  }

  /**
   * Abre um post no formulário para edição.
   *
   * Busca as URLs assinadas antes de trocar de aba: sem elas, as imagens já
   * gravadas apareceriam em branco no editor, e quem editasse acharia que
   * sumiram — e salvaria por cima achando que estava certo.
   */
  async function editar(post: BlogPost) {
    setErroForm('')
    /*
     * As URLs vêm ANTES de o editor aparecer, e não depois.
     *
     * O editor lê o documento uma vez, na montagem. Se as assinaturas
     * chegassem depois, ele já teria nascido com as imagens sem `src` — em
     * branco — e quem editasse acharia que sumiram. Buscar primeiro custa a
     * espera de uma requisição e evita o susto.
     */
    let urls: Record<string, string> = {}
    try {
      urls = (await apiFetch<Midias>(`/api/blog/posts/${post.id}/midias`)).imagens
    } catch {
      /* sem as URLs, o editor mostra o texto e as imagens ficam ocultas */
    }
    setUrlsDaEdicao(urls)
    setEditando(post)
    setTitulo(post.titulo)
    setConteudo(post.conteudo)
    setAutor(post.autor)
    setCapaTipo(post.capa_tipo ?? (post.imagem_path != null ? 'imagem' : ''))
    setCapaVideoUrl('')
    setCapaTocada(false)
    setComentariosAbertos(post.comentarios_abertos !== false)
    removerImagem()
    setAba('nova')
  }

  async function publicar() {
    setErroForm('')
    if (!titulo.trim()) {
      setErroForm('Informe o título da postagem.')
      return
    }
    if (!temTexto(conteudo)) {
      setErroForm('Escreva o texto da postagem.')
      return
    }
    // Imagem colada que ainda está subindo entra no documento sem `path`, e o
    // servidor recusa — o post inteiro — por causa dela. Esperar é melhor.
    if (conteudo != null && temImagemSemCaminho(conteudo)) {
      setErroForm('Aguarde o envio das imagens coladas terminar e publique de novo.')
      return
    }
    // A mesma régua do servidor, aplicada antes — e com o excedente na conta,
    // porque "passou de 12 mil" sem dizer quanto não ajuda a cortar.
    if (caracteres > LIMITE_CARACTERES) {
      setErroForm(
        `Postagem muito longa: ${caracteres.toLocaleString('pt-BR')} caracteres. ` +
          `O máximo é ${LIMITE_CARACTERES.toLocaleString('pt-BR')} — corte ${(
            caracteres - LIMITE_CARACTERES
          ).toLocaleString('pt-BR')}.`,
      )
      return
    }
    // A mesma régua do servidor (`parseUrlDeVideo`), aplicada antes: recusar
    // aqui poupa a pessoa de descobrir só depois de escrever o post inteiro.
    if (capaTipo === 'video_link' && parseUrlDeVideo(capaVideoUrl) == null) {
      setErroForm('Link de vídeo não reconhecido. Use um endereço do YouTube ou do Vimeo.')
      return
    }
    setPublicando(true)
    try {
      // Multipart via FormData: o apiFetch NÃO define Content-Type nesse caso —
      // o browser define o boundary sozinho. O documento viaja como JSON num
      // campo de texto; o servidor o normaliza contra a allowlist e deriva de
      // lá o `texto` plano da coluna.
      const formData = new FormData()
      formData.append('titulo', titulo.trim())
      formData.append('conteudo', JSON.stringify(conteudo))
      formData.append('autor', autor.trim() || AUTOR_PADRAO)
      /*
       * `capa_tipo` só viaja na publicação NOVA ou quando a pessoa mexeu na
       * capa. Ausente, o servidor mantém a que o post já tinha — editar o texto
       * não pode apagar a imagem em silêncio (ver `editarPost` no service).
       * String vazia é diferente de ausente: é o pedido explícito de remover.
       */
      formData.append('comentarios_abertos', String(comentariosAbertos))
      if (editando == null || capaTocada) formData.append('capa_tipo', capaTipo)
      if (capaTipo === 'video_link') formData.append('capa_video_url', capaVideoUrl.trim())
      if (imagem) formData.append('imagem', await comprimirImagem(imagem))

      if (editando != null) {
        await apiFetch(`/api/blog/posts/${editando.id}`, { method: 'PUT', body: formData })
        avisar('Postagem atualizada.')
      } else {
        await apiFetch('/api/blog/posts', { method: 'POST', body: formData })
        avisar('Postagem publicada.')
      }
      limparFormulario()
      setAba('feed')
      await recarregarPosts()
    } catch (e) {
      setErroForm(e instanceof Error ? e.message : 'Não foi possível publicar a postagem.')
    } finally {
      setPublicando(false)
    }
  }

  /* ─────────────────────── Feed: handlers ─────────────────────── */

  async function excluirPost(post: BlogPost) {
    if (!window.confirm(`Excluir a postagem "${post.titulo}"? As reações serão apagadas.`)) {
      return
    }
    setErroFeed('')
    setExcluindoId(post.id)
    try {
      await apiFetch(`/api/blog/posts/${post.id}`, { method: 'DELETE' })
      avisar('Postagem excluída.')
      await Promise.all([recarregarPosts(), recarregarReacoes()])
    } catch (e) {
      setErroFeed(e instanceof Error ? e.message : 'Não foi possível excluir a postagem.')
    } finally {
      setExcluindoId(null)
    }
  }

  async function reagir(post: BlogPost, emoji: string) {
    setErroFeed('')
    try {
      await apiFetch(`/api/blog/posts/${post.id}/reacoes`, {
        method: 'POST',
        body: JSON.stringify({ emoji }),
      })
      await recarregarReacoes()
    } catch (e) {
      setErroFeed(e instanceof Error ? e.message : 'Não foi possível registrar a reação.')
    }
  }

  return (
    <div className="wrap">
      <PageHead
        title="Blog RH"
        subtitle="Comunicados, novidades e conteúdos do RH da BRL Educação. Todo o time pode ler e reagir; a publicação é feita pelo RH."
        right={ehRh ? undefined : <RestrictedBadge>Publicação restrita ao RH</RestrictedBadge>}
      />

      <div className="ftabs">
        {ehRh && (
          <button
            type="button"
            className={`gtab ${aba === 'nova' ? 'active' : ''}`.trim()}
            onClick={() => setAba('nova')}
          >
            Nova postagem
          </button>
        )}
        <button
          type="button"
          className={`gtab ${aba === 'feed' ? 'active' : ''}`.trim()}
          onClick={() => setAba('feed')}
        >
          Postagens
        </button>
      </div>

      {/* ─────────────────── Aba Nova postagem (RH) ─────────────────── */}
      {aba === 'nova' && ehRh && (
        <>
          <div className="bg-intro">
            {editando != null ? (
              <>
                Editando <b>“{editando.titulo}”</b>. As reações e a data de publicação são
                preservadas; o feed passa a mostrar quando o post foi editado.
              </>
            ) : (
              <>
                Escreva um comunicado ou conteúdo para o time. Ao publicar, ele aparece na aba{' '}
                <b>Postagens</b> para todos lerem e reagirem.
              </>
            )}
          </div>
          <form className="bg-form" onSubmit={(e) => e.preventDefault()}>
            <Field label="Título" required htmlFor="bgTitulo">
              <input
                id="bgTitulo"
                type="text"
                placeholder="Título da postagem"
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
              />
            </Field>
            {/* Sem `htmlFor`: o editor não é um controle de formulário, é uma
                `<div contenteditable>`. O rótulo acessível dele vem do
                `aria-label` que o próprio editor põe na área de escrita. */}
            <div className="f">
              <label>
                Texto do blog <span className="req">*</span>
              </label>
              {/* O `key` é o que troca o documento do editor: TipTap lê o
                  conteúdo só na montagem, então mudar de post precisa remontar.
                  A alternativa — um efeito chamando `setContent` — quebrava a
                  página, porque o React remonta efeitos em desenvolvimento e o
                  segundo rodava sobre um editor já destruído. */}
              <EditorRico
                key={editando?.id ?? 'nova'}
                valor={conteudo}
                urls={urlsDaEdicao}
                aoMudar={setConteudo}
                aoAvisar={avisar}
              />
              {/* O contador existe porque o teto é do SERVIDOR: sem ele, passar
                  de 12 mil caracteres só aparecia no 400, depois do post
                  inteiro escrito. Mede pela mesma função que valida. */}
              <div className={`bg-contador${caracteres > LIMITE_CARACTERES ? ' estourou' : ''}`}>
                {caracteres.toLocaleString('pt-BR')} / {LIMITE_CARACTERES.toLocaleString('pt-BR')}{' '}
                caracteres
              </div>
            </div>
            <Field label="Tipo de capa" hint="· opcional" htmlFor="bgCapaTipo">
              <select
                id="bgCapaTipo"
                value={capaTipo}
                onChange={(e) => {
                  setCapaTipo(e.target.value as TipoDeCapa | '')
                  setCapaTocada(true)
                  // Trocar de tipo descarta o que foi escolhido para o anterior:
                  // um mp4 pendurado depois de voltar para "Imagem" subiria com
                  // o tipo errado.
                  removerImagem()
                  setCapaVideoUrl('')
                  setErroForm('')
                }}
              >
                {CAPAS.map((c) => (
                  <option key={c.valor} value={c.valor}>
                    {c.label}
                  </option>
                ))}
              </select>
            </Field>

            {capaTipo === 'video_link' && (
              <Field
                label="Link do vídeo"
                required
                hint="· YouTube ou Vimeo"
                htmlFor="bgCapaVideo"
              >
                <input
                  id="bgCapaVideo"
                  type="url"
                  placeholder="https://youtu.be/…"
                  value={capaVideoUrl}
                  onChange={(e) => setCapaVideoUrl(e.target.value)}
                />
              </Field>
            )}

            {(capaTipo === 'imagem' || capaTipo === 'video_arquivo') && (
              <div className="f">
                <label htmlFor="bgImagem">
                  {capaTipo === 'video_arquivo' ? 'Vídeo de capa' : 'Imagem de capa'}
                  <span className="hint">
                    {capaTipo === 'video_arquivo'
                      ? ' · até 50 MB. Acima disso, use o link — carrega mais rápido para quem lê.'
                      : ' · até 10 MB'}
                  </span>
                </label>
                <div className="bg-imgrow">
                  <label className="bg-upl">
                    <ImagePlus size={16} />
                    <span>{capaTipo === 'video_arquivo' ? 'Anexar vídeo' : 'Anexar imagem'}</span>
                    <input
                      ref={imagemInputRef}
                      id="bgImagem"
                      type="file"
                      accept={capaTipo === 'video_arquivo' ? 'video/*' : 'image/*'}
                      hidden
                      onChange={(e) => escolherArquivoDeCapa(e.target.files?.[0] ?? null)}
                    />
                  </label>
                  {imagem != null && <span className="bg-imgname">{imagem.name}</span>}
                </div>
                {previewUrl != null && capaTipo === 'imagem' && (
                  <div className="bg-imgprev">
                    <img src={previewUrl} alt="Prévia da imagem de capa" />
                    <button type="button" className="bg-imgrm" onClick={removerImagem}>
                      Remover imagem
                    </button>
                  </div>
                )}
              </div>
            )}
            <div className="f">
              <label className="bg-check" htmlFor="bgComentarios">
                <input
                  id="bgComentarios"
                  type="checkbox"
                  checked={comentariosAbertos}
                  onChange={(e) => setComentariosAbertos(e.target.checked)}
                />
                <span>
                  Permitir comentários
                  <span className="hint">
                    {' '}
                    · desligue em comunicado sensível — reestruturação, política salarial, aviso
                    disciplinar
                  </span>
                </span>
              </label>
            </div>
            <Field label="Escritor" htmlFor="bgAutor">
              <input
                id="bgAutor"
                type="text"
                placeholder="Quem está publicando"
                value={autor}
                onChange={(e) => setAutor(e.target.value)}
              />
            </Field>
            {erroForm && (
              <p className="login-err" style={{ marginBottom: 12 }}>
                {erroForm}
              </p>
            )}
            <div className="bg-form-acoes">
              <Button variant="pri" disabled={publicando} onClick={() => void publicar()}>
                <Send size={16} />{' '}
                {publicando
                  ? 'Salvando…'
                  : editando != null
                    ? 'Salvar alterações'
                    : 'Publicar postagem'}
              </Button>
              {editando != null && (
                <Button variant="ghost" disabled={publicando} onClick={limparFormulario}>
                  <X size={16} /> Cancelar edição
                </Button>
              )}
            </div>
          </form>
        </>
      )}

      {/* ─────────────────────── Aba Postagens ─────────────────────── */}
      {aba === 'feed' && (
        <>
          {erroFeed && (
            <p className="login-err" style={{ marginBottom: 12 }}>
              {erroFeed}
            </p>
          )}
          {posts == null && !erroFeed && (
            <EsqueletoDePilha
              className="bg-feed"
              quantidade={2}
              altura={280}
              rotulo="Carregando postagens…"
            />
          )}
          {posts != null && posts.length === 0 && !erroFeed && (
            <div className="bg-empty">
              Nenhuma postagem ainda.{' '}
              {ehRh ? 'Crie a primeira na aba Nova postagem.' : 'Assim que o RH publicar, aparece aqui.'}
            </div>
          )}
          {posts != null && posts.length > 0 && (
            <div className="bg-feed">
              {posts.map((post) => (
                <PostCard
                  key={post.id}
                  post={post}
                  resumo={resumoDoPost(post.id)}
                  ehRh={ehRh}
                  excluindo={excluindoId === post.id}
                  onReagir={(emoji) => void reagir(post, emoji)}
                  onExcluir={() => void excluirPost(post)}
                  onEditar={() => void editar(post)}
                  comentarios={contagens.get(post.id) ?? 0}
                  meuId={meuId}
                  papel={role}
                  aoAvisar={avisar}
                />
              ))}
            </div>
          )}
        </>
      )}

      <Toast show={toastMsg !== ''}>{toastMsg}</Toast>
    </div>
  )
}
