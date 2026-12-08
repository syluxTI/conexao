import { useEffect, useState } from 'react'
import { rotuloDoColaborador } from '../../../shared/lib/pessoas'
import { Cake, Eye, EyeOff, Pencil, Plus, Trash2, X } from 'lucide-react'
import { Button, Field, Modal, SmallButton } from '../../../shared/components'
import { apiFetch } from '../../../shared/services/api'
import {
  COR_PADRAO,
  EMOJIS,
  EMOJI_PADRAO,
  PALETA,
  TIPOS_AGENDA,
  TIPO_AGENDA_LABEL,
  dataPorExtenso,
  problemaNoEvento,
  textoSobre,
  type EventoAgenda,
  type TipoAgenda,
} from '../agenda'
import {
  MESES_LONGOS,
  TIPOS_DO_RH,
  TIPO_COR,
  TIPO_LABEL,
  formatarPeriodo,
  type Aniversario,
  type Ausencia,
  type PerfilResumo,
  type TipoAusencia,
} from '../lib'

/**
 * Pop-up de um dia do mapa do time.
 *
 * Abre para QUALQUER pessoa — clicar num dia e ver o que acontece nele é útil
 * para todo mundo. Só o RH vê os formulários e os botões de mexer, e é o
 * `requireRole('rh')` das rotas que barra de verdade: esconder é conveniência.
 *
 * ELE LISTA OS TRÊS CHIPS QUE A CÉLULA PINTA, e não só o evento da agenda.
 * Antes listava um, e a consequência era a tela mentir: num dia com o recesso
 * de alguém e o bolo de outro alguém, a célula mostrava dois chips e o pop-up
 * dizia "Nenhum evento neste dia". Quem abria para tirar aquele chip não
 * encontrava por onde.
 *
 * Os três saem por caminhos DIFERENTES, porque são coisas diferentes:
 *
 *   evento da agenda → linha própria em `agenda_eventos`: cria, edita e apaga;
 *   ausência         → `retirarDoCalendario` escolhe entre apagar o lançamento
 *                      do RH e cancelar o pedido do colaborador, que preserva
 *                      quem aprovou. Registrar uma nova é o retroativo, a mesma
 *                      rota da aba Solicitar;
 *   aniversário      → DERIVADO de `fichas.nascimento`. Não há linha para
 *                      apagar, e limpar a data de nascimento para limpar o
 *                      calendário destruiria cadastro por aparência: o que se
 *                      faz é ocultar (0126), e dá para desfazer.
 */

interface DiaDoCalendarioProps {
  /** 'AAAA-MM-DD' do dia aberto; `null` fecha. */
  dia: string | null
  /** Eventos da agenda que caem neste dia. */
  eventos: EventoAgenda[]
  /** Ausências aprovadas que COBREM este dia (já filtradas pela página). */
  ausencias: Ausencia[]
  /** Aniversariantes deste dia — com os ocultos, que só o RH recebe. */
  aniversarios: Aniversario[]
  /** Nome do dono de cada ausência (user_id → nome). */
  nomes: Record<string, string | null>
  /** Quem pode receber uma ausência lançada daqui, já em ordem alfabética. */
  pessoas: PerfilResumo[]
  podeEditar: boolean
  onFechar: () => void
  /** Recarrega agenda, ausências e aniversários depois de qualquer mudança. */
  aoMudar: () => Promise<void>
}

/** O formulário de evento está criando ou editando uma linha que já existe? */
type Rascunho = {
  /** `null` = novo evento. */
  id: string | null
  data: string
  tipo: TipoAgenda
  titulo: string
  cor: string
  emoji: string
}

function rascunhoVazio(dia: string): Rascunho {
  return { id: null, data: dia, tipo: 'marca', titulo: '', cor: COR_PADRAO, emoji: EMOJI_PADRAO }
}

export function DiaDoCalendario({
  dia,
  eventos,
  ausencias,
  aniversarios,
  nomes,
  pessoas,
  podeEditar,
  onFechar,
  aoMudar,
}: DiaDoCalendarioProps) {
  const [rascunho, setRascunho] = useState<Rascunho>(rascunhoVazio(dia ?? ''))
  const [quem, setQuem] = useState('')
  const [tipoAusencia, setTipoAusencia] = useState<TipoAusencia>('folga')
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState<string | null>(null)

  // Trocar de dia limpa tudo: sem isto, o texto digitado num dia reaparece no
  // próximo e o RH grava sem perceber no lugar errado — e uma edição deixada
  // pela metade continuaria apontando para o evento do dia anterior.
  useEffect(() => {
    setRascunho(rascunhoVazio(dia ?? ''))
    setQuem('')
    setTipoAusencia('folga')
    setErro('')
  }, [dia])

  const editando = rascunho.id != null

  /** Roda a ação, prendendo o botão e traduzindo a falha numa frase. */
  async function agir(chave: string, falha: string, acao: () => Promise<void>) {
    setErro('')
    setOcupado(chave)
    try {
      await acao()
      await aoMudar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : falha)
    } finally {
      setOcupado(null)
    }
  }

  /* ───────────────────────── Eventos da agenda ──────────────────────────── */

  async function salvarEvento() {
    const problema = problemaNoEvento(rascunho)
    if (problema != null) return setErro(problema)
    const corpo = JSON.stringify({
      data: rascunho.data,
      tipo: rascunho.tipo,
      titulo: rascunho.titulo,
      cor: rascunho.cor,
      emoji: rascunho.emoji,
    })
    await agir('evento', 'Não foi possível salvar o evento.', async () => {
      await apiFetch(
        rascunho.id == null ? '/api/folgas/agenda' : `/api/folgas/agenda/${rascunho.id}`,
        { method: rascunho.id == null ? 'POST' : 'PATCH', body: corpo },
      )
      // Volta ao modo "novo", e não some: depois de lançar o Iron Times do dia
      // o próximo gesto costuma ser lançar outro evento no mesmo dia.
      setRascunho(rascunhoVazio(dia ?? ''))
    })
  }

  async function removerEvento(evento: EventoAgenda) {
    // Apagar do calendário da empresa inteira não devia sair de um clique
    // errado numa lista curta.
    if (!window.confirm(`Remover "${evento.titulo}" deste dia?`)) return
    await agir(evento.id, 'Não foi possível remover o evento.', async () => {
      await apiFetch(`/api/folgas/agenda/${evento.id}`, { method: 'DELETE' })
      // A edição aberta pode ser deste evento — e um formulário apontando para
      // uma linha que já não existe só produz 404 no próximo salvar.
      if (rascunho.id === evento.id) setRascunho(rascunhoVazio(dia ?? ''))
    })
  }

  /* ──────────────────────────── Ausências ───────────────────────────────── */

  async function removerAusencia(a: Ausencia) {
    const nome = nomes[a.user_id] ?? 'esta pessoa'
    const aviso =
      a.origem === 'rh_retroativo'
        ? `Remover a ausência de ${nome}? O lançamento será apagado.`
        : `Tirar a ausência de ${nome} do calendário? O pedido fica no histórico como cancelado.`
    if (!window.confirm(aviso)) return
    await agir(a.id, 'Não foi possível tirar a ausência do calendário.', async () => {
      await apiFetch(`/api/folgas/ausencia/${a.id}`, { method: 'DELETE' })
    })
  }

  async function registrarAusencia() {
    if (dia == null) return
    if (quem === '') return setErro('Escolha quem fica fora neste dia.')
    await agir('ausencia', 'Não foi possível registrar a ausência.', async () => {
      // Um dia só: `data_fim` igual ao início. Intervalo maior continua sendo a
      // aba Solicitar — aqui o contexto é um dia, e inventar um campo de fim
      // num pop-up intitulado "14 de agosto" só confundiria.
      await apiFetch('/api/folgas/retroativo', {
        method: 'POST',
        body: JSON.stringify({
          user_ids: [quem],
          tipo: tipoAusencia,
          data_inicio: dia,
          data_fim: dia,
          motivo: null,
        }),
      })
      setQuem('')
    })
  }

  /* ─────────────────────────── Aniversários ─────────────────────────────── */

  async function alternarAniversario(b: Aniversario) {
    const oculto = b.oculto === true
    if (!oculto && !window.confirm(`Tirar o aniversário de ${b.nome} do mapa do time?`)) return
    await agir(
      b.user_id,
      oculto ? 'Não foi possível devolver o aniversário ao mapa.' : 'Não foi possível ocultar o aniversário.',
      async () => {
        await apiFetch(`/api/folgas/aniversario/${b.user_id}/ocultar`, {
          method: oculto ? 'DELETE' : 'POST',
        })
      },
    )
  }

  /* ──────────────────────────────── Tela ────────────────────────────────── */

  const vazio = eventos.length === 0 && ausencias.length === 0 && aniversarios.length === 0

  return (
    <Modal
      open={dia != null}
      title={dia != null ? dataPorExtenso(dia, MESES_LONGOS) : ''}
      subtitle={
        podeEditar
          ? 'Tudo o que acontece neste dia. Você pode adicionar, editar e remover.'
          : 'Eventos, ausências e aniversários deste dia.'
      }
      onClose={onFechar}
    >
      {erro !== '' && (
        <p className="login-err" role="alert">
          {erro}
        </p>
      )}

      {/* Só para quem não edita: o RH já recebe o "Ninguém de folga neste dia"
          da seção abaixo e o formulário de evento, e as duas frases juntas
          dizem a mesma coisa duas vezes. */}
      {vazio && !podeEditar && <p className="ev-empty">Nada marcado neste dia.</p>}

      {/* ── Eventos do calendário ─────────────────────────────────────────── */}
      {eventos.length > 0 && (
        <div className="dia-sec">
          <h4>Eventos do calendário</h4>
          <div className="dia-eventos">
            {eventos.map((e) => (
              <div className={`dia-ev ${rascunho.id === e.id ? 'editando' : ''}`.trim()} key={e.id}>
                <span
                  className="dia-ev-chip"
                  style={{ background: e.cor, color: textoSobre(e.cor) }}
                  title={TIPO_AGENDA_LABEL[e.tipo]}
                >
                  {e.emoji} {e.titulo}
                </span>
                <span className="dia-ev-tipo">{TIPO_AGENDA_LABEL[e.tipo]}</span>
                {podeEditar && (
                  <>
                    <SmallButton
                      tone="neutral"
                      className="ev-del"
                      aria-label={`Editar ${e.titulo}`}
                      onClick={() => {
                        setErro('')
                        setRascunho({ ...e })
                      }}
                    >
                      <Pencil size={13} />
                    </SmallButton>
                    <SmallButton
                      tone="reject"
                      className="ev-del"
                      disabled={ocupado === e.id}
                      aria-label={`Remover ${e.titulo}`}
                      onClick={() => void removerEvento(e)}
                    >
                      <Trash2 size={13} />
                    </SmallButton>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Quem está fora ────────────────────────────────────────────────── */}
      {(ausencias.length > 0 || podeEditar) && (
        <div className="dia-sec">
          <h4>Quem está fora</h4>
          <div className="dia-eventos">
            {ausencias.length === 0 && <p className="ev-empty">Ninguém de folga neste dia.</p>}
            {ausencias.map((a) => (
              <div className="dia-ev" key={a.id}>
                <span
                  className="dia-ev-chip"
                  style={{ background: TIPO_COR[a.tipo], color: textoSobre(TIPO_COR[a.tipo]) }}
                  title={TIPO_LABEL[a.tipo]}
                >
                  {nomes[a.user_id] ?? '—'}
                </span>
                {/* `formatarPeriodo` já resolve data única, intervalo e o
                    meio-período da liberação — é a mesma frase das tabelas do
                    módulo, e repeti-la aqui à mão só criaria duas versões. */}
                <span className="dia-ev-tipo">
                  {TIPO_LABEL[a.tipo]} · {formatarPeriodo(a)}
                </span>
                {podeEditar && (
                  <SmallButton
                    tone="reject"
                    className="ev-del"
                    disabled={ocupado === a.id}
                    aria-label={`Tirar do calendário a ausência de ${nomes[a.user_id] ?? 'colaborador'}`}
                    onClick={() => void removerAusencia(a)}
                  >
                    <Trash2 size={13} />
                  </SmallButton>
                )}
              </div>
            ))}
          </div>

          {podeEditar && (
            <div className="ev-inline">
              <Field label="Colaborador" htmlFor="dia-quem">
                <select id="dia-quem" value={quem} onChange={(e) => setQuem(e.target.value)}>
                  <option value="">Selecione…</option>
                  {pessoas.map((p) => (
                    <option key={p.id} value={p.id}>
                      {rotuloDoColaborador(p)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Tipo de ausência" htmlFor="dia-tipo-aus">
                <select
                  id="dia-tipo-aus"
                  value={tipoAusencia}
                  onChange={(e) => setTipoAusencia(e.target.value as TipoAusencia)}
                >
                  {TIPOS_DO_RH.map((t) => (
                    <option key={t} value={t}>
                      {TIPO_LABEL[t]}
                    </option>
                  ))}
                </select>
              </Field>
              <Button
                variant="sec"
                disabled={ocupado === 'ausencia'}
                onClick={() => void registrarAusencia()}
              >
                <Plus size={15} /> {ocupado === 'ausencia' ? 'Registrando…' : 'Registrar neste dia'}
              </Button>
            </div>
          )}
          {podeEditar && (
            <p className="priv-note">
              Entra como lançamento do RH, já aprovado, de um dia só — o mesmo da aba Solicitar.
              Para um intervalo maior, use “Registrar ausências”.
            </p>
          )}
        </div>
      )}

      {/* ── Aniversários ──────────────────────────────────────────────────── */}
      {aniversarios.length > 0 && (
        <div className="dia-sec">
          <h4>Aniversários</h4>
          <div className="dia-eventos">
            {aniversarios.map((b) => (
              <div className={`dia-ev ${b.oculto === true ? 'oculto' : ''}`.trim()} key={b.user_id}>
                <span className="abs-chip aniversario">
                  <Cake size={12} /> {b.nome}
                </span>
                <span className="dia-ev-tipo">
                  {b.oculto === true ? 'Fora do mapa' : 'Aniversário'}
                </span>
                {podeEditar && (
                  <SmallButton
                    tone={b.oculto === true ? 'approve' : 'reject'}
                    className="ev-del"
                    disabled={ocupado === b.user_id}
                    aria-label={
                      b.oculto === true
                        ? `Devolver ao mapa o aniversário de ${b.nome}`
                        : `Tirar do mapa o aniversário de ${b.nome}`
                    }
                    onClick={() => void alternarAniversario(b)}
                  >
                    {b.oculto === true ? <Eye size={13} /> : <EyeOff size={13} />}
                  </SmallButton>
                )}
              </div>
            ))}
          </div>
          {podeEditar && (
            <p className="priv-note">
              O aniversário vem da data de nascimento da ficha: aqui ele sai do mapa do time, e a
              ficha não é alterada. Para corrigir a data, abra a ficha no Cadastro.
            </p>
          )}
        </div>
      )}

      {/* ── Formulário de evento: adicionar ou editar ──────────────────────── */}
      {podeEditar && (
        <div className="ev-novo">
          <h4>{editando ? 'Editar evento' : 'Adicionar evento neste dia'}</h4>
          <div className="grid">
            <Field label="Nome do evento" htmlFor="ev-titulo" required className="full">
              <input
                id="ev-titulo"
                value={rascunho.titulo}
                onChange={(e) => setRascunho((r) => ({ ...r, titulo: e.target.value }))}
                placeholder="Ex.: Iron Times"
              />
            </Field>
            <Field label="Tipo" htmlFor="ev-tipo" required>
              <select
                id="ev-tipo"
                value={rascunho.tipo}
                onChange={(e) => setRascunho((r) => ({ ...r, tipo: e.target.value as TipoAgenda }))}
              >
                {TIPOS_AGENDA.map((t) => (
                  <option key={t} value={t}>
                    {TIPO_AGENDA_LABEL[t]}
                  </option>
                ))}
              </select>
            </Field>
            {/*
              A DATA É EDITÁVEL, e vem pré-preenchida com o dia aberto. Corrigir
              o dia de um evento ("Salus é 15, não 14") era o único conserto que
              exigia apagar e redigitar nome, tipo, cor e emoji.
            */}
            <Field label="Data" htmlFor="ev-data" required hint="o dia aberto, se não mudar">
              <input
                id="ev-data"
                type="date"
                value={rascunho.data}
                onChange={(e) => setRascunho((r) => ({ ...r, data: e.target.value }))}
              />
            </Field>
          </div>

          <div className="ev-escolha">
            <span className="ev-escolha-rot">Cor</span>
            <div className="ev-cores" role="radiogroup" aria-label="Cor do evento">
              {PALETA.map((p) => (
                <button
                  key={p.cor}
                  type="button"
                  role="radio"
                  aria-checked={rascunho.cor === p.cor}
                  aria-label={p.nome}
                  title={p.nome}
                  className={`ev-cor ${rascunho.cor === p.cor ? 'sel' : ''}`.trim()}
                  style={{ background: p.cor }}
                  onClick={() => setRascunho((r) => ({ ...r, cor: p.cor }))}
                />
              ))}
            </div>
          </div>

          <div className="ev-escolha">
            <span className="ev-escolha-rot">Emoji</span>
            <div className="ev-emojis" role="radiogroup" aria-label="Emoji do evento">
              {EMOJIS.map((e) => (
                <button
                  key={e}
                  type="button"
                  role="radio"
                  aria-checked={rascunho.emoji === e}
                  aria-label={`Emoji ${e}`}
                  className={`ev-emoji ${rascunho.emoji === e ? 'sel' : ''}`.trim()}
                  onClick={() => setRascunho((r) => ({ ...r, emoji: e }))}
                >
                  {e}
                </button>
              ))}
            </div>
          </div>

          <div className="ev-previa">
            <span className="ev-escolha-rot">Fica assim</span>
            <span
              className="dia-ev-chip"
              style={{ background: rascunho.cor, color: textoSobre(rascunho.cor) }}
            >
              {rascunho.emoji}{' '}
              {rascunho.titulo.trim() === '' ? 'Nome do evento' : rascunho.titulo}
            </span>
          </div>

          <div className="ev-acoes">
            {editando && (
              <Button variant="ghost" onClick={() => setRascunho(rascunhoVazio(dia ?? ''))}>
                <X size={15} /> Cancelar edição
              </Button>
            )}
            <Button
              variant="pri"
              disabled={ocupado === 'evento'}
              onClick={() => void salvarEvento()}
            >
              {editando ? <Pencil size={15} /> : <Plus size={15} />}{' '}
              {ocupado === 'evento' ? 'Salvando…' : editando ? 'Salvar alterações' : 'Adicionar'}
            </Button>
          </div>
        </div>
      )}
    </Modal>
  )
}
