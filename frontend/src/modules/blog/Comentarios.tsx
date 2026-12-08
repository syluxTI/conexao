import { useState } from 'react'
import { MessageCircle, Pencil, Trash2, X } from 'lucide-react'
import { Button, EsqueletoDeLista } from '../../shared/components'
import { COMENTARIO_MAX, podeApagarComentario, podeEditarComentario } from './comentario'
import { useComentarios } from './useComentarios'
import {
  REACOES,
  formatarDataHora,
  iniciais,
  resumirReacoes,
  type BlogComentario,
  type BlogComentarioReacao,
} from './lib'

/**
 * A conversa embaixo do post.
 *
 * ─── NASCE FECHADA, E ABRIR É UM CLIQUE SÓ ─────────────────────────────────
 *
 * Com a seção fechada o card mostra só a contagem. Clicar no ícone expande a
 * lista E abre o campo de escrever ao mesmo tempo — é o que foi pedido, e evita
 * o "expandir, procurar, clicar de novo" que a maioria dos feeds impõe.
 *
 * ─── A CONTAGEM DA RPC É ESTIMATIVA; A LISTA É A VERDADE ───────────────────
 *
 * Antes de carregar, o número vem da RPC, tirado no momento em que a página
 * abriu. Depois de carregar, quem manda é `comentarios.length`. Isso NÃO é
 * divergência a consertar: refazer a RPC a cada frase reintroduziria a viagem
 * extra que o desenho existe para evitar.
 */

interface Props {
  postId: string
  /** Contagem vinda da RPC, para o ícone antes de abrir. */
  contagemInicial: number
  meuId: string | null
  /** Papel de quem está olhando — decide quem vê "apagar". */
  papel: string | null
  /** O post aceita comentário? Falso mostra o aviso no lugar do campo. */
  aberto: boolean
  /** Já nasce expandida (a página de um post só). */
  abertoInicial?: boolean
  aoAvisar: (msg: string) => void
}

export function Comentarios({
  postId,
  contagemInicial,
  meuId,
  papel,
  aberto: aceitaComentario,
  abertoInicial = false,
  aoAvisar,
}: Props) {
  const conversa = useComentarios(postId, abertoInicial)
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')

  // Antes de carregar, a RPC; depois, a lista. Ver o cabeçalho.
  const total = conversa.carregado ? conversa.comentarios.length : contagemInicial

  async function enviar() {
    setErro('')
    if (texto.trim() === '') return
    setEnviando(true)
    try {
      await conversa.enviar(texto.trim())
      setTexto('')
    } catch (e) {
      // O texto NÃO é limpo no erro: quem escreveu três parágrafos não pode
      // perdê-los porque a rede caiu.
      setErro(e instanceof Error ? e.message : 'Não foi possível enviar o comentário.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div className="bg-cmts">
      <button
        type="button"
        className={`bg-abtn ${conversa.aberto ? 'on' : ''}`.trim()}
        onClick={conversa.alternar}
        aria-expanded={conversa.aberto}
      >
        <MessageCircle size={15} />
        {total === 0 ? 'Comentar' : `${total} ${total === 1 ? 'comentário' : 'comentários'}`}
      </button>

      {conversa.aberto && (
        <div className="bg-cmts-corpo">
          {conversa.carregando && (
            <EsqueletoDeLista quantidade={2} comFoto rotulo="Carregando comentários…" />
          )}
          {conversa.erro !== '' && <p className="login-err">{conversa.erro}</p>}

          {conversa.carregado && conversa.comentarios.length === 0 && (
            <p className="bg-cmt-vazio">
              Nenhum comentário ainda. {aceitaComentario && 'Seja a primeira pessoa a comentar.'}
            </p>
          )}

          {conversa.comentarios.map((c) => (
            <ComentarioItem
              key={c.id}
              comentario={c}
              reacoes={conversa.reacoes.filter((r) => r.comentario_id === c.id)}
              meuId={meuId}
              papel={papel}
              aoReagir={(emoji) => void conversa.reagir(c.id, emoji)}
              aoApagar={() => void conversa.apagar(c.id)}
              aoEditar={(novo) => conversa.editar(c.id, novo)}
              aoAvisar={aoAvisar}
            />
          ))}

          {aceitaComentario ? (
            <div className="bg-cmt-form">
              <textarea
                value={texto}
                maxLength={COMENTARIO_MAX}
                placeholder="Escreva um comentário…"
                aria-label="Escreva um comentário"
                onChange={(e) => setTexto(e.target.value)}
              />
              {erro !== '' && <p className="login-err">{erro}</p>}
              <div className="bg-cmt-form-pe">
                <span className="hint">
                  {texto.length}/{COMENTARIO_MAX}
                </span>
                <Button
                  variant="pri"
                  disabled={enviando || texto.trim() === ''}
                  onClick={() => void enviar()}
                >
                  {enviando ? 'Enviando…' : 'Comentar'}
                </Button>
              </div>
            </div>
          ) : (
            <p className="bg-cmt-vazio">Comentários desativados nesta postagem.</p>
          )}
        </div>
      )}
    </div>
  )
}

/* ──────────────────────────── Um comentário ────────────────────────────── */

function ComentarioItem({
  comentario,
  reacoes,
  meuId,
  papel,
  aoReagir,
  aoApagar,
  aoEditar,
  aoAvisar,
}: {
  comentario: BlogComentario
  reacoes: BlogComentarioReacao[]
  meuId: string | null
  papel: string | null
  aoReagir: (emoji: string) => void
  aoApagar: () => void
  aoEditar: (texto: string) => Promise<void>
  aoAvisar: (msg: string) => void
}) {
  const [editando, setEditando] = useState(false)
  const [rascunho, setRascunho] = useState(comentario.texto)
  const [salvando, setSalvando] = useState(false)

  const quem = { meuId, papel, autorId: comentario.user_id }
  // As mesmas regras que o SERVIDOR aplica — aqui só escondem o botão que ele
  // recusaria. Quem decide é ele, contra o `user_id` que está no banco.
  const podeApagar = podeApagarComentario(quem)
  const podeEditar = podeEditarComentario(quem)

  const resumo = resumirReacoes(reacoes, meuId)

  async function salvar() {
    if (rascunho.trim() === '') return
    setSalvando(true)
    try {
      await aoEditar(rascunho.trim())
      setEditando(false)
    } catch (e) {
      aoAvisar(e instanceof Error ? e.message : 'Não foi possível salvar o comentário.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <article className="bg-cmt">
      {/* Chip de iniciais: não existe avatar acessível no portal — a foto é de
          bucket privado e a rota de terceiro exige RH/C-Level. */}
      <span className="bg-cmt-av" aria-hidden="true">
        {iniciais(comentario.user_nome)}
      </span>
      <div className="bg-cmt-corpo">
        <div className="bg-cmt-cab">
          <b>{comentario.user_nome}</b>
          <span>{formatarDataHora(comentario.created_at)}</span>
          {/* Só rotula quando HÁ edição: `updated_at` nulo é comentário escrito
              e nunca alterado, e chamá-lo de editado seria mentira. */}
          {comentario.updated_at != null && <span className="bg-cmt-edit">· editado</span>}
        </div>

        {editando ? (
          <div className="bg-cmt-form">
            <textarea
              value={rascunho}
              maxLength={COMENTARIO_MAX}
              aria-label="Editar o comentário"
              onChange={(e) => setRascunho(e.target.value)}
            />
            <div className="bg-cmt-form-pe">
              <button
                type="button"
                className="bg-cmt-acao"
                onClick={() => {
                  setRascunho(comentario.texto)
                  setEditando(false)
                }}
              >
                <X size={13} /> Cancelar
              </button>
              <Button variant="pri" disabled={salvando} onClick={() => void salvar()}>
                {salvando ? 'Salvando…' : 'Salvar'}
              </Button>
            </div>
          </div>
        ) : (
          <p className="bg-cmt-txt">{comentario.texto}</p>
        )}

        <div className="bg-react mini">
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
                onClick={() => aoReagir(emoji)}
              >
                {emoji}
                {info != null && info.total > 0 && <span className="bg-rc">{info.total}</span>}
              </button>
            )
          })}

          {podeEditar && !editando && (
            <button type="button" className="bg-cmt-acao" onClick={() => setEditando(true)}>
              <Pencil size={13} /> Editar
            </button>
          )}
          {podeApagar && (
            <button type="button" className="bg-cmt-acao del" onClick={aoApagar}>
              <Trash2 size={13} /> Apagar
            </button>
          )}
        </div>
      </div>
    </article>
  )
}
