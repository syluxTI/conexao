import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties, DragEvent } from 'react'
import { Check, Pencil, Plus, Trash2, X } from 'lucide-react'
import {
  Button,
  EsqueletoDeCards,
  Field,
  Modal,
  PageHead,
  Select,
  Toast,
} from '../../../shared/components'
import { useDocumentTitle } from '../../../shared/hooks'
import { apiFetch } from '../../../shared/services/api'
import {
  CORES_DE_COLUNA,
  cartoesDaColuna,
  hojeLocalIso,
  moverNoQuadro,
  rotuloDoVencimento,
  situacaoDoVencimento,
} from '../lib'
import type { KanbanCartao, KanbanColuna, KanbanQuadro } from '../lib'

/**
 * Kanban do RH (0116) — o quadro de controle de demandas.
 *
 * Um quadro só, de todo o RH. As colunas e os cartões são editáveis; o cartão
 * tem data de vencimento; "concluir" leva o cartão ao topo da coluna de
 * concluídos. O cartão se move ARRASTANDO, e também pelo campo "Coluna" do
 * formulário — que é o caminho de quem está no celular, onde arrastar não há.
 *
 * Toda escrita passa pelo backend (`/api/kanban`, `requireRole('rh')`); a tela
 * atualiza o quadro na hora e, se o servidor recusar, recarrega e avisa.
 */

/** O formulário do cartão: novo (sem `id`) ou edição. */
interface FormCartao {
  id: string | null
  coluna_id: string
  titulo: string
  descricao: string
  vencimento: string
}

/** O formulário da coluna: nova (sem `id`) ou edição. */
interface FormColuna {
  id: string | null
  nome: string
  cor: string
}

/** Onde o cartão arrastado vai cair: a coluna e a posição nela (null = fim). */
interface Alvo {
  colunaId: string
  indice: number | null
}

export default function KanbanPage() {
  useDocumentTitle('Kanban')
  const [quadro, setQuadro] = useState<KanbanQuadro | null>(null)
  const [erro, setErro] = useState('')
  const [toastMsg, setToastMsg] = useState('')
  const toastTimer = useRef<number | undefined>(undefined)

  const [formCartao, setFormCartao] = useState<FormCartao | null>(null)
  const [formColuna, setFormColuna] = useState<FormColuna | null>(null)
  const [erroForm, setErroForm] = useState('')
  const [salvando, setSalvando] = useState(false)

  const [arrastando, setArrastando] = useState<string | null>(null)
  const [alvo, setAlvo] = useState<Alvo | null>(null)

  const hoje = hojeLocalIso()

  const avisar = useCallback((msg: string) => {
    setToastMsg(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3200)
  }, [])

  const carregar = useCallback(async () => {
    try {
      setQuadro(await apiFetch<KanbanQuadro>('/api/kanban'))
      setErro('')
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar o quadro.')
    }
  }, [])

  useEffect(() => {
    void carregar()
    return () => window.clearTimeout(toastTimer.current)
  }, [carregar])

  /**
   * Uma escrita que não precisa de formulário (mover, concluir, excluir). Se o
   * servidor recusar, o quadro é RELIDO: a tela pode já ter aplicado a mudança,
   * e o que vale é o que está gravado.
   */
  async function escrever(acao: () => Promise<unknown>, ok?: string) {
    try {
      await acao()
      if (ok) avisar(ok)
      await carregar()
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível salvar.')
      await carregar()
    }
  }

  /* ─────────────────────────── Cartões ─────────────────────────── */

  function novoCartao(coluna: KanbanColuna) {
    setErroForm('')
    setFormCartao({ id: null, coluna_id: coluna.id, titulo: '', descricao: '', vencimento: '' })
  }

  function editarCartao(cartao: KanbanCartao) {
    setErroForm('')
    setFormCartao({
      id: cartao.id,
      coluna_id: cartao.coluna_id,
      titulo: cartao.titulo,
      descricao: cartao.descricao ?? '',
      vencimento: cartao.vencimento ?? '',
    })
  }

  async function salvarCartao() {
    if (formCartao == null) return
    setErroForm('')
    if (formCartao.titulo.trim() === '') return setErroForm('Informe o título do cartão.')
    setSalvando(true)
    const corpo = {
      coluna_id: formCartao.coluna_id,
      titulo: formCartao.titulo.trim(),
      descricao: formCartao.descricao.trim(),
      vencimento: formCartao.vencimento,
    }
    try {
      if (formCartao.id == null) {
        await apiFetch('/api/kanban/cartoes', { method: 'POST', body: JSON.stringify(corpo) })
        avisar('Cartão criado.')
      } else {
        await apiFetch(`/api/kanban/cartoes/${formCartao.id}`, {
          method: 'PATCH',
          body: JSON.stringify(corpo),
        })
        avisar('Cartão atualizado.')
      }
      setFormCartao(null)
      await carregar()
    } catch (e) {
      setErroForm(e instanceof Error ? e.message : 'Não foi possível salvar o cartão.')
    } finally {
      setSalvando(false)
    }
  }

  function concluir(cartao: KanbanCartao) {
    const concluidos = quadro?.colunas.find((c) => c.concluidos)
    if (quadro != null && concluidos != null) {
      setQuadro(moverNoQuadro(quadro, cartao.id, concluidos.id, 0))
    }
    void escrever(
      () => apiFetch(`/api/kanban/cartoes/${cartao.id}/concluir`, { method: 'POST' }),
      `“${cartao.titulo}” foi para ${concluidos?.nome ?? 'Concluídos'}.`,
    )
  }

  function excluirCartao(cartao: KanbanCartao) {
    if (!window.confirm(`Excluir o cartão “${cartao.titulo}”? Não há como desfazer.`)) return
    if (quadro != null) {
      setQuadro({ ...quadro, cartoes: quadro.cartoes.filter((c) => c.id !== cartao.id) })
    }
    void escrever(
      () => apiFetch(`/api/kanban/cartoes/${cartao.id}`, { method: 'DELETE' }),
      'Cartão excluído.',
    )
  }

  /* ─────────────────────────── Colunas ─────────────────────────── */

  function novaColuna() {
    setErroForm('')
    setFormColuna({ id: null, nome: '', cor: CORES_DE_COLUNA[5].cor })
  }

  function editarColuna(coluna: KanbanColuna) {
    setErroForm('')
    setFormColuna({ id: coluna.id, nome: coluna.nome, cor: coluna.cor.toUpperCase() })
  }

  async function salvarColuna() {
    if (formColuna == null) return
    setErroForm('')
    if (formColuna.nome.trim() === '') return setErroForm('Informe o nome da coluna.')
    setSalvando(true)
    const corpo = { nome: formColuna.nome.trim(), cor: formColuna.cor }
    try {
      if (formColuna.id == null) {
        await apiFetch('/api/kanban/colunas', { method: 'POST', body: JSON.stringify(corpo) })
        avisar('Coluna criada.')
      } else {
        await apiFetch(`/api/kanban/colunas/${formColuna.id}`, {
          method: 'PATCH',
          body: JSON.stringify(corpo),
        })
        avisar('Coluna atualizada.')
      }
      setFormColuna(null)
      await carregar()
    } catch (e) {
      setErroForm(e instanceof Error ? e.message : 'Não foi possível salvar a coluna.')
    } finally {
      setSalvando(false)
    }
  }

  function excluirColuna(coluna: KanbanColuna) {
    const n = quadro == null ? 0 : cartoesDaColuna(quadro, coluna.id).length
    const pergunta =
      n === 0
        ? `Excluir a coluna “${coluna.nome}”?`
        : `Excluir a coluna “${coluna.nome}” e ${n === 1 ? 'o cartão' : `os ${n} cartões`} dela? Não há como desfazer.`
    if (!window.confirm(pergunta)) return
    void escrever(
      () => apiFetch(`/api/kanban/colunas/${coluna.id}`, { method: 'DELETE' }),
      'Coluna excluída.',
    )
  }

  /* ──────────────────────── Arrastar e soltar ──────────────────────── */

  function aoComecarArrastar(e: DragEvent, cartao: KanbanCartao) {
    e.dataTransfer.effectAllowed = 'move'
    // Firefox só inicia o arrasto com algum dado no dataTransfer.
    e.dataTransfer.setData('text/plain', cartao.id)
    setArrastando(cartao.id)
  }

  function aoTerminarArrastar() {
    setArrastando(null)
    setAlvo(null)
  }

  /** Sobre um cartão: cai ANTES dele, ou depois se o cursor passou da metade. */
  function aoPassarSobreCartao(e: DragEvent, coluna: KanbanColuna, indice: number) {
    if (arrastando == null) return
    e.preventDefault()
    e.stopPropagation()
    const caixa = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const depois = e.clientY > caixa.top + caixa.height / 2
    setAlvo({ colunaId: coluna.id, indice: depois ? indice + 1 : indice })
  }

  /** Sobre a coluna, fora dos cartões: cai no fim dela. */
  function aoPassarSobreColuna(e: DragEvent, coluna: KanbanColuna) {
    if (arrastando == null) return
    e.preventDefault()
    if (alvo?.colunaId !== coluna.id || alvo.indice !== null) {
      setAlvo({ colunaId: coluna.id, indice: null })
    }
  }

  function aoSoltar(e: DragEvent) {
    e.preventDefault()
    const id = arrastando
    const destino = alvo
    aoTerminarArrastar()
    if (id == null || destino == null || quadro == null) return

    const cartao = quadro.cartoes.find((c) => c.id === id)
    if (cartao == null) return
    // O índice foi medido com o próprio cartão na lista; sem ele, quem estava
    // abaixo sobe uma casa.
    let indice = destino.indice
    if (indice != null && cartao.coluna_id === destino.colunaId) {
      const atual = cartoesDaColuna(quadro, destino.colunaId).findIndex((c) => c.id === id)
      if (atual !== -1 && atual < indice) indice -= 1
      if (atual === indice) return
    }
    setQuadro(moverNoQuadro(quadro, id, destino.colunaId, indice))
    void escrever(() =>
      apiFetch(`/api/kanban/cartoes/${id}/mover`, {
        method: 'POST',
        body: JSON.stringify({ coluna_id: destino.colunaId, indice }),
      }),
    )
  }

  /* ───────────────────────────── Tela ───────────────────────────── */

  const colunas = quadro?.colunas ?? []

  return (
    <div className="wrap">
      <PageHead
        title="Kanban"
        subtitle="Quadro de controle de demandas do RH. Colunas e cartões editáveis, com data de vencimento. Marque um cartão como concluído para movê-lo à coluna Concluídos. Assunto exclusivo do RH."
      />

      {erro !== '' && <p className="login-err">{erro}</p>}
      {quadro == null && erro === '' && (
        <EsqueletoDeCards quantidade={4} altura={280} minimo={240} rotulo="Carregando o quadro…" />
      )}

      {quadro != null && (
        <>
          <div className="kb-topo">
            <h2 className="kb-titulo">BRL RH · Controle de demanda</h2>
            <Button variant="sec" onClick={novaColuna}>
              <Plus size={15} /> Nova coluna
            </Button>
          </div>

          <div className="kb-quadro">
            {colunas.map((coluna) => {
              const cartoes = cartoesDaColuna(quadro, coluna.id)
              const alvoAqui = alvo?.colunaId === coluna.id
              return (
                <section
                  key={coluna.id}
                  className={`kb-coluna${alvoAqui ? ' kb-alvo' : ''}`}
                  style={{ '--kb-cor': coluna.cor } as CSSProperties}
                  aria-label={coluna.nome}
                  onDragOver={(e) => aoPassarSobreColuna(e, coluna)}
                  onDrop={aoSoltar}
                >
                  <header className="kb-cab">
                    <span className="kb-marca" aria-hidden="true" />
                    <button
                      type="button"
                      className="kb-nome"
                      title="Editar coluna"
                      onClick={() => editarColuna(coluna)}
                    >
                      {coluna.nome}
                    </button>
                    <span className="kb-conta" aria-label={`${cartoes.length} cartões`}>
                      {cartoes.length}
                    </span>
                    {/* A de concluídos não sai: é o destino do "concluir". */}
                    {!coluna.concluidos && (
                      <button
                        type="button"
                        className="kb-icone"
                        aria-label={`Excluir a coluna ${coluna.nome}`}
                        title="Excluir coluna"
                        onClick={() => excluirColuna(coluna)}
                      >
                        <X size={14} />
                      </button>
                    )}
                  </header>

                  <div className="kb-cartoes">
                    {cartoes.map((cartao, i) => {
                      const situacao = situacaoDoVencimento(cartao, hoje)
                      const marcaAntes = alvoAqui && alvo?.indice === i && arrastando !== cartao.id
                      return (
                        <article
                          key={cartao.id}
                          className={`kb-cartao${arrastando === cartao.id ? ' kb-arrastando' : ''}${marcaAntes ? ' kb-cai-antes' : ''}`}
                          draggable
                          onDragStart={(e) => aoComecarArrastar(e, cartao)}
                          onDragEnd={aoTerminarArrastar}
                          onDragOver={(e) => aoPassarSobreCartao(e, coluna, i)}
                          onDrop={aoSoltar}
                        >
                          <p className="kb-texto">{cartao.titulo}</p>
                          {cartao.descricao != null && (
                            <p className="kb-desc">{cartao.descricao}</p>
                          )}
                          <div className="kb-rodape">
                            {cartao.vencimento != null && situacao != null && (
                              <span className={`kb-venc kb-venc-${situacao}`}>
                                {rotuloDoVencimento(cartao.vencimento, situacao)}
                              </span>
                            )}
                            <span className="kb-acoes">
                              {!coluna.concluidos && (
                                <button
                                  type="button"
                                  className="kb-icone"
                                  aria-label={`Concluir ${cartao.titulo}`}
                                  title="Concluir"
                                  onClick={() => concluir(cartao)}
                                >
                                  <Check size={15} />
                                </button>
                              )}
                              <button
                                type="button"
                                className="kb-icone"
                                aria-label={`Editar ${cartao.titulo}`}
                                title="Editar"
                                onClick={() => editarCartao(cartao)}
                              >
                                <Pencil size={14} />
                              </button>
                              <button
                                type="button"
                                className="kb-icone kb-risco"
                                aria-label={`Excluir ${cartao.titulo}`}
                                title="Excluir"
                                onClick={() => excluirCartao(cartao)}
                              >
                                <Trash2 size={14} />
                              </button>
                            </span>
                          </div>
                        </article>
                      )
                    })}
                    {alvoAqui && alvo?.indice == null && arrastando != null && (
                      <div className="kb-cai-fim" aria-hidden="true" />
                    )}
                  </div>

                  <button type="button" className="kb-add" onClick={() => novoCartao(coluna)}>
                    + Adicionar cartão
                  </button>
                </section>
              )
            })}
          </div>
        </>
      )}

      {formCartao != null && (
        <Modal
          open
          title={formCartao.id == null ? 'Novo cartão' : 'Editar cartão'}
          subtitle="Controle de demandas do RH"
          onClose={() => setFormCartao(null)}
        >
          <div className="grid">
            <Field label="Título" required htmlFor="kb-titulo" className="full">
              <input
                id="kb-titulo"
                value={formCartao.titulo}
                maxLength={200}
                onChange={(e) => setFormCartao({ ...formCartao, titulo: e.target.value })}
                placeholder="O que precisa ser feito"
              />
            </Field>
            <Field label="Vencimento" htmlFor="kb-vencimento" hint="· opcional">
              <input
                id="kb-vencimento"
                type="date"
                value={formCartao.vencimento}
                onChange={(e) => setFormCartao({ ...formCartao, vencimento: e.target.value })}
              />
            </Field>
            <Field label="Coluna" htmlFor="kb-coluna">
              <Select
                id="kb-coluna"
                value={formCartao.coluna_id}
                onChange={(v) => setFormCartao({ ...formCartao, coluna_id: v })}
                opcoes={colunas.map((c) => ({ valor: c.id, label: c.nome }))}
              />
            </Field>
          </div>
          <div className="f full" style={{ marginTop: 16 }}>
            <label htmlFor="kb-descricao">
              Descrição <span className="hint">· opcional</span>
            </label>
            <textarea
              id="kb-descricao"
              value={formCartao.descricao}
              maxLength={2000}
              onChange={(e) => setFormCartao({ ...formCartao, descricao: e.target.value })}
              placeholder="Detalhes, contexto, links…"
            />
          </div>
          {erroForm !== '' && <p className="login-err">{erroForm}</p>}
          <div className="kb-botoes">
            <Button variant="sec" onClick={() => setFormCartao(null)}>
              Cancelar
            </Button>
            <Button variant="pri" disabled={salvando} onClick={() => void salvarCartao()}>
              {salvando ? 'Salvando…' : formCartao.id == null ? 'Criar cartão' : 'Salvar'}
            </Button>
          </div>
        </Modal>
      )}

      {formColuna != null && (
        <Modal
          open
          title={formColuna.id == null ? 'Nova coluna' : 'Editar coluna'}
          subtitle="Controle de demandas do RH"
          onClose={() => setFormColuna(null)}
        >
          <Field label="Nome" required htmlFor="kb-col-nome">
            <input
              id="kb-col-nome"
              value={formColuna.nome}
              maxLength={60}
              onChange={(e) => setFormColuna({ ...formColuna, nome: e.target.value })}
              placeholder="Ex.: Aguardando retorno"
            />
          </Field>
          <div className="f" style={{ marginTop: 16 }}>
            <label>Cor</label>
            <div className="kb-cores" role="radiogroup" aria-label="Cor da coluna">
              {CORES_DE_COLUNA.map((c) => (
                <button
                  key={c.cor}
                  type="button"
                  role="radio"
                  aria-checked={formColuna.cor === c.cor}
                  aria-label={c.nome}
                  title={c.nome}
                  className={`kb-cor${formColuna.cor === c.cor ? ' kb-cor-on' : ''}`}
                  style={{ background: c.cor }}
                  onClick={() => setFormColuna({ ...formColuna, cor: c.cor })}
                />
              ))}
            </div>
          </div>
          {erroForm !== '' && <p className="login-err">{erroForm}</p>}
          <div className="kb-botoes">
            <Button variant="sec" onClick={() => setFormColuna(null)}>
              Cancelar
            </Button>
            <Button variant="pri" disabled={salvando} onClick={() => void salvarColuna()}>
              {salvando ? 'Salvando…' : formColuna.id == null ? 'Criar coluna' : 'Salvar'}
            </Button>
          </div>
        </Modal>
      )}

      <Toast show={toastMsg !== ''}>{toastMsg}</Toast>
    </div>
  )
}
