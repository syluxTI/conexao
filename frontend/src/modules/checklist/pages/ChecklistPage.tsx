import { useCallback, useEffect, useRef, useState } from 'react'
import { rotuloDoColaborador } from '../../../shared/lib/pessoas'
import { ArrowDown, ArrowUp, BookmarkPlus, ClipboardCheck, Info, Pencil, Plus, Printer, Trash2 } from 'lucide-react'
import {
  Button,
  Esqueleto,
  EsqueletoDePilha,
  Field,
  Modal,
  PageHead,
  Select,
  Toast,
} from '../../../shared/components'
import { useDocumentTitle } from '../../../shared/hooks'
import { apiFetch } from '../../../shared/services/api'
import { useAuth } from '../../auth/useAuth'
import { ICONES_DO_ITEM, iconeDoItem, imprimirChecklist, progresso, quando } from '../lib'
import type { Checklist, ChecklistItem, ChecklistModelo, PainelDeChecklists } from '../lib'

/**
 * CHECKLISTS DO RH (0121) — checklists operacionais, como os de admissão e
 * demissão. Assunto exclusivo do RH: só o RH vê e marca.
 *
 * Cada checklist tem um RESPONSÁVEL do RH, trocável a qualquer momento, e cada
 * item guarda quem o marcou e quando. Novos checklists saem dos modelos
 * (Admissão, Demissão e os que o RH salvar) ou em branco. "Imprimir / PDF" abre
 * a impressão do navegador, que também salva em PDF.
 *
 * Toda escrita passa pelo backend (`/api/checklists`, `requireRole('rh')`); a
 * marcação aparece na hora e, se o servidor recusar, a tela recarrega e avisa.
 */

const OPCOES_DE_ICONE = Object.entries(ICONES_DO_ITEM).map(([valor, { rotulo }]) => ({ valor, label: rotulo }))

interface FormNovo {
  modeloId: string
  titulo: string
  responsavelId: string
}

export default function ChecklistPage() {
  useDocumentTitle('Checklist')
  const { profile } = useAuth()
  const [painel, setPainel] = useState<PainelDeChecklists | null>(null)
  const [selecionadoId, setSelecionadoId] = useState<string | null>(null)
  const [erro, setErro] = useState('')
  const [editando, setEditando] = useState(false)
  const [novo, setNovo] = useState<FormNovo | null>(null)
  const [erroNovo, setErroNovo] = useState('')
  const [criando, setCriando] = useState(false)
  const [itemNovo, setItemNovo] = useState({ texto: '', icone: 'check' })
  const [toastMsg, setToastMsg] = useState('')
  const toastTimer = useRef<number | undefined>(undefined)

  const avisar = useCallback((msg: string) => {
    setToastMsg(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3200)
  }, [])

  const carregar = useCallback(async () => {
    try {
      const dados = await apiFetch<PainelDeChecklists>('/api/checklists')
      setPainel(dados)
      setSelecionadoId((atual) => (dados.checklists.some((c) => c.id === atual) ? atual : (dados.checklists[0]?.id ?? null)))
      setErro('')
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar os checklists.')
    }
  }, [])

  useEffect(() => {
    void carregar()
    return () => window.clearTimeout(toastTimer.current)
  }, [carregar])

  const checklist = painel?.checklists.find((c) => c.id === selecionadoId) ?? null

  /** Troca o checklist na lista pelo que o servidor devolveu. */
  const substituir = (c: Checklist) =>
    setPainel((p) => (p ? { ...p, checklists: p.checklists.map((x) => (x.id === c.id ? c : x)) } : p))

  /** Escrita que devolve o checklist atualizado; se falhar, recarrega e mostra o erro. */
  async function escrever(caminho: string, metodo: string, corpo?: unknown): Promise<Checklist | null> {
    setErro('')
    try {
      const { checklist: atualizado } = await apiFetch<{ checklist: Checklist }>(caminho, {
        method: metodo,
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
      })
      substituir(atualizado)
      return atualizado
    } catch (e) {
      await carregar()
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar.')
      return null
    }
  }

  function marcar(item: ChecklistItem, feito: boolean) {
    if (!checklist) return
    // Aparece na hora; o servidor confirma com o horário e o nome dele
    substituir({
      ...checklist,
      itens: checklist.itens.map((i) =>
        i.id === item.id
          ? { ...i, feito_em: feito ? new Date().toISOString() : null, feito_por_nome: feito ? (profile?.nome ?? null) : null }
          : i,
      ),
    })
    void escrever(`/api/checklists/itens/${item.id}`, 'PATCH', { feito })
  }

  async function trocarResponsavel(responsavelId: string) {
    if (!checklist) return
    const c = await escrever(`/api/checklists/${checklist.id}`, 'PATCH', { responsavel_id: responsavelId || null })
    if (c) avisar(c.responsavel_nome ? `Responsável: ${c.responsavel_nome}.` : 'Checklist sem responsável.')
  }

  async function renomear(titulo: string) {
    if (!checklist || titulo.trim() === checklist.titulo) return
    await escrever(`/api/checklists/${checklist.id}`, 'PATCH', { titulo })
  }

  async function adicionarItem() {
    if (!checklist || !itemNovo.texto.trim()) return
    const c = await escrever(`/api/checklists/${checklist.id}/itens`, 'POST', itemNovo)
    if (c) setItemNovo({ texto: '', icone: 'check' })
  }

  async function excluirChecklist() {
    if (!checklist) return
    if (!window.confirm(`Excluir o checklist “${checklist.titulo}” e os ${checklist.itens.length} itens dele?`)) return
    try {
      await apiFetch(`/api/checklists/${checklist.id}`, { method: 'DELETE' })
      setEditando(false)
      avisar('Checklist excluído.')
      await carregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível excluir o checklist.')
    }
  }

  async function salvarComoModelo() {
    if (!checklist) return
    const nome = window.prompt('Nome do modelo (um nome que já existe atualiza aquele modelo):', checklist.titulo)
    if (nome == null || !nome.trim()) return
    try {
      const { modelo } = await apiFetch<{ modelo: ChecklistModelo }>(`/api/checklists/${checklist.id}/modelo`, {
        method: 'POST',
        body: JSON.stringify({ nome }),
      })
      avisar(`Modelo “${modelo.nome}” salvo com ${modelo.itens.length} itens.`)
      await carregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar o modelo.')
    }
  }

  function imprimir() {
    if (checklist && !imprimirChecklist(checklist, profile?.nome ?? null)) {
      setErro('Não foi possível abrir a impressão. Libere pop-ups para este site.')
    }
  }

  async function criar() {
    if (!novo) return
    setErroNovo('')
    setCriando(true)
    try {
      const { checklist: criado } = await apiFetch<{ checklist: Checklist }>('/api/checklists', {
        method: 'POST',
        body: JSON.stringify({ titulo: novo.titulo, modelo_id: novo.modeloId || null, responsavel_id: novo.responsavelId || null }),
      })
      setNovo(null)
      await carregar()
      setSelecionadoId(criado.id)
      setEditando(criado.itens.length === 0)
      avisar(`Checklist “${criado.titulo}” criado.`)
    } catch (e) {
      setErroNovo(e instanceof Error ? e.message : 'Não foi possível criar o checklist.')
    } finally {
      setCriando(false)
    }
  }

  async function excluirModelo(modelo: ChecklistModelo) {
    if (!window.confirm(`Excluir o modelo “${modelo.nome}”? Os checklists feitos com ele continuam como estão.`)) return
    try {
      await apiFetch(`/api/checklists/modelos/${modelo.id}`, { method: 'DELETE' })
      setNovo((n) => (n ? { ...n, modeloId: '' } : n))
      await carregar()
    } catch (e) {
      setErroNovo(e instanceof Error ? e.message : 'Não foi possível excluir o modelo.')
    }
  }

  const responsaveis = painel?.responsaveis ?? []
  const opcoesResponsavel = [
    { valor: '', label: 'Sem responsável' },
    ...responsaveis.map((r) => ({ valor: r.id, label: rotuloDoColaborador(r) })),
    // Quem deixou de ser do RH continua aparecendo no checklist em que já estava
    ...(checklist?.responsavel_id && !responsaveis.some((r) => r.id === checklist.responsavel_id)
      ? [{ valor: checklist.responsavel_id, label: `${checklist.responsavel_nome ?? 'Sem nome'} (fora do RH)` }]
      : []),
  ]
  const modeloEscolhido = painel?.modelos.find((m) => m.id === novo?.modeloId) ?? null

  return (
    <div className="wrap">
      <PageHead
        title="Checklist"
        subtitle="Checklists operacionais do RH. Use os modelos de admissão e demissão, crie novos checklists, marque os itens concluídos e gere o PDF de cada um."
      />
      <p className="ck-aviso">
        <Info size={14} /> Assunto exclusivo do RH: apenas o RH visualiza e operacionaliza os checklists.
      </p>

      {erro !== '' && <p className="login-err">{erro}</p>}
      {!painel && erro === '' && (
        <>
          {/* A barra de abas primeiro, depois o painel do checklist aberto: é
              nessa ordem que a tela se monta quando a leitura chega. */}
          <Esqueleto altura={36} radius={10} style={{ marginBottom: 12 }} />
          <EsqueletoDePilha quantidade={2} altura={190} rotulo="Carregando os checklists…" />
        </>
      )}

      {painel && (
        <>
          <div className="ck-abas" role="tablist" aria-label="Checklists">
            {painel.checklists.map((c) => {
              const { feitos, total } = progresso(c)
              return (
                <button
                  key={c.id}
                  type="button"
                  role="tab"
                  aria-selected={c.id === selecionadoId}
                  className={`ck-aba${c.id === selecionadoId ? ' on' : ''}${total > 0 && feitos === total ? ' completa' : ''}`}
                  onClick={() => {
                    setSelecionadoId(c.id)
                    setEditando(false)
                  }}
                >
                  {c.titulo}
                  <span className="ck-aba-conta">
                    {feitos}/{total}
                  </span>
                </button>
              )
            })}
            <button
              type="button"
              className="ck-aba ck-aba-nova"
              onClick={() => {
                setErroNovo('')
                setNovo({ modeloId: '', titulo: '', responsavelId: profile?.papel === 'rh' ? profile.id : '' })
              }}
            >
              <Plus size={15} /> Adicionar checklist
            </button>
          </div>

          {!checklist ? (
            <div className="ck-cartao ck-vazio">
              <ClipboardCheck size={28} />
              <p>Nenhum checklist ainda. Crie um a partir dos modelos de admissão e demissão, ou em branco.</p>
            </div>
          ) : (
            <section className="ck-cartao" aria-label={checklist.titulo}>
              <header className="ck-topo">
                <div className="ck-titulo">
                  {editando ? (
                    <input
                      className="ck-titulo-input"
                      defaultValue={checklist.titulo}
                      maxLength={120}
                      aria-label="Título do checklist"
                      onBlur={(e) => void renomear(e.target.value)}
                    />
                  ) : (
                    <h2>{checklist.titulo}</h2>
                  )}
                  <span className="ck-conta">
                    {progresso(checklist).feitos}/{progresso(checklist).total}
                  </span>
                </div>
                <div className="ck-acoes">
                  <Button variant="sec" onClick={imprimir}>
                    <Printer size={16} /> Imprimir / PDF
                  </Button>
                  <Button variant={editando ? 'pri' : 'sec'} onClick={() => setEditando((v) => !v)}>
                    <Pencil size={16} /> {editando ? 'Concluir edição' : 'Editar itens'}
                  </Button>
                </div>
              </header>

              <div className="ck-meta">
                <Field label="Responsável" htmlFor="ck-responsavel">
                  <Select
                    id="ck-responsavel"
                    value={checklist.responsavel_id ?? ''}
                    onChange={(v) => void trocarResponsavel(v)}
                    opcoes={opcoesResponsavel}
                  />
                </Field>
                {checklist.modelo && <span className="ck-modelo">Modelo: {checklist.modelo}</span>}
              </div>

              <div className="ck-barra" aria-hidden>
                <span style={{ width: `${progresso(checklist).total ? (progresso(checklist).feitos / progresso(checklist).total) * 100 : 0}%` }} />
              </div>

              {checklist.itens.length === 0 && !editando && (
                <p className="flow-note">Este checklist ainda não tem itens. Use “Editar itens” para adicionar.</p>
              )}

              <ol className="ck-itens">
                {checklist.itens.map((item, i) => {
                  const Icone = iconeDoItem(item.icone)
                  if (editando) {
                    return (
                      <li key={item.id} className="ck-item editando">
                        <Select
                          className="ck-icone-select"
                          value={item.icone}
                          onChange={(icone) => void escrever(`/api/checklists/itens/${item.id}`, 'PATCH', { icone })}
                          opcoes={OPCOES_DE_ICONE}
                          aria-label="Ícone do item"
                        />
                        <input
                          defaultValue={item.texto}
                          maxLength={300}
                          aria-label={`Texto do item ${i + 1}`}
                          onBlur={(e) => {
                            if (e.target.value.trim() && e.target.value.trim() !== item.texto) {
                              void escrever(`/api/checklists/itens/${item.id}`, 'PATCH', { texto: e.target.value })
                            }
                          }}
                        />
                        <span className="ck-item-ordem">
                          <button type="button" className="icon-btn" disabled={i === 0} aria-label="Subir" onClick={() => void escrever(`/api/checklists/itens/${item.id}/mover`, 'POST', { direcao: 'cima' })}>
                            <ArrowUp size={15} />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            disabled={i === checklist.itens.length - 1}
                            aria-label="Descer"
                            onClick={() => void escrever(`/api/checklists/itens/${item.id}/mover`, 'POST', { direcao: 'baixo' })}
                          >
                            <ArrowDown size={15} />
                          </button>
                          <button type="button" className="icon-btn" aria-label="Excluir item" onClick={() => void escrever(`/api/checklists/itens/${item.id}`, 'DELETE')}>
                            <Trash2 size={15} />
                          </button>
                        </span>
                      </li>
                    )
                  }
                  const feito = item.feito_em != null
                  return (
                    <li key={item.id} className={`ck-item${feito ? ' feito' : ''}`}>
                      <label>
                        <input type="checkbox" checked={feito} onChange={(e) => marcar(item, e.target.checked)} />
                        <Icone size={17} className="ck-item-icone" />
                        <span className="ck-item-texto">
                          {i + 1}. {item.texto}
                        </span>
                      </label>
                      {feito && (
                        <span className="ck-item-quem" title={quando(item.feito_em)}>
                          ✓ {item.feito_por_nome ?? '—'} · {quando(item.feito_em)}
                        </span>
                      )}
                    </li>
                  )
                })}
              </ol>

              {editando && (
                <>
                  <div className="ck-item-novo">
                    <Select
                      className="ck-icone-select"
                      value={itemNovo.icone}
                      onChange={(icone) => setItemNovo((n) => ({ ...n, icone }))}
                      opcoes={OPCOES_DE_ICONE}
                      aria-label="Ícone do novo item"
                    />
                    <input
                      value={itemNovo.texto}
                      maxLength={300}
                      placeholder="Novo item (ex.: Enviar contrato e NDA)"
                      aria-label="Texto do novo item"
                      onChange={(e) => setItemNovo((n) => ({ ...n, texto: e.target.value }))}
                      onKeyDown={(e) => e.key === 'Enter' && void adicionarItem()}
                    />
                    <Button variant="pri" disabled={!itemNovo.texto.trim()} onClick={() => void adicionarItem()}>
                      <Plus size={16} /> Adicionar
                    </Button>
                  </div>
                  <div className="ck-rodape">
                    <Button variant="sec" onClick={() => void salvarComoModelo()}>
                      <BookmarkPlus size={16} /> Salvar como modelo
                    </Button>
                    <Button variant="sec" className="ck-excluir" onClick={() => void excluirChecklist()}>
                      <Trash2 size={16} /> Excluir checklist
                    </Button>
                  </div>
                </>
              )}
            </section>
          )}
        </>
      )}

      {novo && painel && (
        <Modal open title="Adicionar checklist" subtitle="A partir de um modelo ou em branco" onClose={() => setNovo(null)}>
          <Field label="Modelo" htmlFor="ck-modelo">
            <Select
              id="ck-modelo"
              value={novo.modeloId}
              onChange={(modeloId) => {
                const m = painel.modelos.find((x) => x.id === modeloId)
                setNovo({ ...novo, modeloId, titulo: novo.titulo || (m?.nome ?? '') })
              }}
              opcoes={[
                { valor: '', label: 'Em branco' },
                ...painel.modelos.map((m) => ({ valor: m.id, label: `${m.nome} (${m.itens.length} itens)` })),
              ]}
            />
          </Field>
          {modeloEscolhido && (
            <div className="ck-modelo-previa">
              <ol>
                {modeloEscolhido.itens.slice(0, 6).map((it, i) => (
                  <li key={i}>{it.texto}</li>
                ))}
              </ol>
              {modeloEscolhido.itens.length > 6 && <small className="muted">e mais {modeloEscolhido.itens.length - 6}…</small>}
              <button type="button" className="ck-link-perigo" onClick={() => void excluirModelo(modeloEscolhido)}>
                Excluir este modelo
              </button>
            </div>
          )}
          <Field label="Título" htmlFor="ck-novo-titulo" required>
            <input
              id="ck-novo-titulo"
              value={novo.titulo}
              maxLength={120}
              placeholder="Ex.: Admissão — outubro"
              onChange={(e) => setNovo({ ...novo, titulo: e.target.value })}
            />
          </Field>
          <Field label="Responsável" htmlFor="ck-novo-responsavel">
            <Select
              id="ck-novo-responsavel"
              value={novo.responsavelId}
              onChange={(responsavelId) => setNovo({ ...novo, responsavelId })}
              opcoes={[{ valor: '', label: 'Sem responsável' }, ...responsaveis.map((r) => ({ valor: r.id, label: rotuloDoColaborador(r) }))]}
            />
          </Field>
          {erroNovo !== '' && <p className="login-err">{erroNovo}</p>}
          <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button variant="sec" onClick={() => setNovo(null)}>
              Cancelar
            </Button>
            <Button variant="pri" disabled={criando || !novo.titulo.trim()} onClick={() => void criar()}>
              {criando ? 'Criando…' : 'Criar checklist'}
            </Button>
          </div>
        </Modal>
      )}

      <Toast show={toastMsg !== ''}>{toastMsg}</Toast>
    </div>
  )
}
