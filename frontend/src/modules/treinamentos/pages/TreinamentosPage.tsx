import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BarChart3, CalendarRange, GraduationCap, Plus, UserCog, Users } from 'lucide-react'
import {
  Block,
  Button,
  EsqueletoDePilha,
  Field,
  Modal,
  PageHead,
  Pill,
  SmallButton,
  Tag,
  Toast,
} from '../../../shared/components'
import { useDocumentTitle } from '../../../shared/hooks'
import { supabase } from '../../../shared/services/supabaseClient'
import { apiFetch } from '../../../shared/services/api'
import { useAuth } from '../../auth/useAuth'
import {
  FORMATO_LABEL,
  VALIDADE_LABEL,
  agruparPorMes,
  barrasPorLider,
  barrasPorMes,
  barrasPorSetor,
  calcularKpis,
  formatarData,
} from '../lib'
import type { BarraDado, FormatoTreinamento, Treinamento, ValidadeTreinamento } from '../lib'

type Aba = 'painel' | 'plano'

/** Módulo Treinamentos: catálogo / plano de desenvolvimento de 6 meses. */
export default function TreinamentosPage() {
  useDocumentTitle('Treinamentos')
  const { role } = useAuth()
  const podeGerir = role === 'lider' || role === 'rh' || role === 'cfo'

  const [aba, setAba] = useState<Aba>('painel')
  const [treinamentos, setTreinamentos] = useState<Treinamento[]>([])
  /** A primeira leitura: sem ela, o plano abre dizendo que está vazio. */
  const [carregando, setCarregando] = useState(true)
  const [modal, setModal] = useState<{ alvo: Treinamento | null } | null>(null)
  const [toastMsg, setToastMsg] = useState('')
  const toastTimer = useRef<number | undefined>(undefined)

  const avisar = useCallback((msg: string) => {
    setToastMsg(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3200)
  }, [])

  /** Leitura via supabase (anon key): o RLS libera o catálogo a todos os logados. */
  const recarregar = useCallback(async () => {
    const { data } = await supabase.from('treinamentos').select('*').order('data', {
      ascending: true,
    })
    setTreinamentos((data ?? []) as Treinamento[])
  }, [])

  useEffect(() => {
    void recarregar().finally(() => setCarregando(false))
    return () => window.clearTimeout(toastTimer.current)
  }, [recarregar])

  async function excluir(t: Treinamento) {
    if (!window.confirm(`Excluir o treinamento "${t.nome}"? Esta ação não pode ser desfeita.`)) {
      return
    }
    try {
      await apiFetch(`/api/treinamentos/${t.id}`, { method: 'DELETE' })
      avisar('Treinamento excluído.')
      await recarregar()
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível excluir o treinamento.')
    }
  }

  return (
    <div className="wrap">
      <PageHead
        title="Treinamentos"
        subtitle="Catálogo e plano de desenvolvimento de 6 meses: o que será treinado, quando, com quem e por quem. Visível a todos; a gestão mantém o catálogo."
        right={
          podeGerir && (
            <Button variant="pri" onClick={() => setModal({ alvo: null })}>
              <Plus size={16} /> Criar treinamento
            </Button>
          )
        }
      />

      <div className="ftabs">
        <button
          type="button"
          className={`gtab ${aba === 'painel' ? 'active' : ''}`.trim()}
          onClick={() => setAba('painel')}
        >
          Painel
        </button>
        <button
          type="button"
          className={`gtab ${aba === 'plano' ? 'active' : ''}`.trim()}
          onClick={() => setAba('plano')}
        >
          Plano de 6 meses
        </button>
      </div>

      {/* As duas abas saem da MESMA leitura, e nenhuma delas tem o que mostrar
          sem ela: um esqueleto para as duas, no lugar de dois iguais. */}
      {carregando && (
        <EsqueletoDePilha quantidade={2} altura={180} rotulo="Carregando os treinamentos…" />
      )}
      {!carregando && aba === 'painel' && <AbaPainel treinamentos={treinamentos} />}
      {!carregando && aba === 'plano' && (
        <AbaPlano
          treinamentos={treinamentos}
          podeGerir={podeGerir}
          aoEditar={(t) => setModal({ alvo: t })}
          aoExcluir={(t) => void excluir(t)}
        />
      )}

      {modal != null && (
        <ModalTreinamento
          alvo={modal.alvo}
          aoFechar={() => setModal(null)}
          aoSalvo={async (msg) => {
            setModal(null)
            avisar(msg)
            await recarregar()
          }}
        />
      )}

      <Toast show={toastMsg !== ''}>{toastMsg}</Toast>
    </div>
  )
}

/* ────────────────────────────── Aba Painel ─────────────────────────────── */

function AbaPainel({ treinamentos }: { treinamentos: Treinamento[] }) {
  const kpis = useMemo(() => calcularKpis(treinamentos), [treinamentos])
  const porMes = useMemo(() => barrasPorMes(treinamentos), [treinamentos])
  const porSetor = useMemo(() => barrasPorSetor(treinamentos), [treinamentos])
  const porLider = useMemo(() => barrasPorLider(treinamentos), [treinamentos])

  return (
    <>
      <div className="tr-kpis">
        <Block number={<GraduationCap size={15} />} title="Total de treinamentos">
          <div className="tr-kpi">
            <b>{kpis.total}</b>
            <span>no catálogo</span>
          </div>
        </Block>
        <Block number={<Users size={15} />} title="Total de participantes">
          <div className="tr-kpi">
            <b>{kpis.participantes.toLocaleString('pt-BR')}</b>
            <span>soma dos participantes</span>
          </div>
        </Block>
        <Block number={<BarChart3 size={15} />} title="Média de participantes">
          <div className="tr-kpi">
            <b>{kpis.media}</b>
            <span>por treinamento</span>
          </div>
        </Block>
        <Block number={<UserCog size={15} />} title="Realizados pelo RH">
          <div className="tr-kpi">
            <b>{kpis.doRh}</b>
            <span>setor ou líder do RH</span>
          </div>
        </Block>
      </div>

      <BlocoBarras
        titulo="Treinamentos por mês"
        subtitulo="Quantidade de treinamentos com data marcada em cada mês"
        dados={porMes}
        vazio="Nenhum treinamento com data definida."
      />
      <BlocoBarras
        titulo="Treinamentos por setor"
        subtitulo="Distribuição do catálogo entre os setores"
        dados={porSetor}
        vazio="Nenhum treinamento cadastrado."
      />
      <BlocoBarras
        titulo="Treinamentos por líder responsável"
        subtitulo="Quem conduz cada frente do plano"
        dados={porLider}
        vazio="Nenhum treinamento cadastrado."
      />
    </>
  )
}

function BlocoBarras({
  titulo,
  subtitulo,
  dados,
  vazio,
}: {
  titulo: string
  subtitulo: string
  dados: BarraDado[]
  vazio: string
}) {
  return (
    <Block
      number={<BarChart3 size={15} />}
      title={titulo}
      subtitle={subtitulo}
      headerRight={<Tag>Painel</Tag>}
      className="mt-4"
    >
      {dados.length === 0 ? (
        <p style={{ textAlign: 'center', padding: 12, color: 'var(--muted)' }}>{vazio}</p>
      ) : (
        <div className="tr-bars">
          {dados.map((d) => (
            <div className="tr-bar" key={d.rotulo}>
              <span className="lbl" title={d.rotulo}>
                {d.rotulo}
              </span>
              <div className="track">
                <div className="fill" style={{ width: `${d.pct}%` }} />
              </div>
              <span className="val">{d.valor}</span>
            </div>
          ))}
        </div>
      )}
    </Block>
  )
}

/* ─────────────────────────── Aba Plano de 6 meses ──────────────────────── */

/** Meta-linha do card: "Setor · Líder responsável · Participantes (n)". */
function metaDoCard(t: Treinamento): string {
  const partes: string[] = []
  if (t.setor) partes.push(t.setor)
  if (t.lider_responsavel) partes.push(t.lider_responsavel)
  if (t.participantes_label || t.n_participantes != null) {
    const rotulo = t.participantes_label ?? 'Participantes'
    partes.push(t.n_participantes != null ? `${rotulo} (${t.n_participantes})` : rotulo)
  }
  return partes.join(' · ')
}

function AbaPlano({
  treinamentos,
  podeGerir,
  aoEditar,
  aoExcluir,
}: {
  treinamentos: Treinamento[]
  podeGerir: boolean
  aoEditar: (t: Treinamento) => void
  aoExcluir: (t: Treinamento) => void
}) {
  const grupos = useMemo(() => agruparPorMes(treinamentos), [treinamentos])

  return (
    <Block
      number={<CalendarRange size={15} />}
      title="Plano de desenvolvimento"
      subtitle="Treinamentos ordenados por data e agrupados por mês"
      headerRight={<Tag>Plano de 6 meses</Tag>}
    >
      {grupos.length === 0 && (
        <p style={{ textAlign: 'center', padding: 12, color: 'var(--muted)' }}>
          Nenhum treinamento cadastrado no plano.
        </p>
      )}
      {grupos.map((grupo) => (
        <div key={grupo.chave}>
          <h3 className="tr-mes">{grupo.rotulo}</h3>
          {grupo.itens.map((t) => (
            <div className="tr-card" key={t.id}>
              <div className="tr-head">
                <h4>{t.nome}</h4>
                <span className="tr-data">{formatarData(t.data)}</span>
                {podeGerir && (
                  <div className="tr-act">
                    <SmallButton tone="approve" onClick={() => aoEditar(t)}>
                      Editar
                    </SmallButton>
                    <SmallButton tone="reject" onClick={() => aoExcluir(t)}>
                      Excluir
                    </SmallButton>
                  </div>
                )}
              </div>
              {(t.formato != null || t.carga != null || t.validade != null) && (
                <div className="tr-tags">
                  {t.formato != null && <Pill variant="info">{FORMATO_LABEL[t.formato]}</Pill>}
                  {t.carga != null && <Pill variant="draft">{t.carga}</Pill>}
                  {t.validade != null && <Pill variant="ok">{VALIDADE_LABEL[t.validade]}</Pill>}
                </div>
              )}
              {t.objetivo != null && (
                <p className="tr-txt">
                  <b>Objetivo:</b> {t.objetivo}
                </p>
              )}
              {t.conteudo != null && (
                <p className="tr-txt">
                  <b>Conteúdo:</b> {t.conteudo}
                </p>
              )}
              {metaDoCard(t) !== '' && <p className="tr-meta">{metaDoCard(t)}</p>}
            </div>
          ))}
        </div>
      ))}
      <p className="priv-note">
        O catálogo é visível a todos. Líderes, RH e C-Level podem criar, editar e excluir treinamentos.
      </p>
    </Block>
  )
}

/* ───────────────────── Modal de criar / editar treinamento ─────────────── */

function ModalTreinamento({
  alvo,
  aoFechar,
  aoSalvo,
}: {
  alvo: Treinamento | null
  aoFechar: () => void
  aoSalvo: (msg: string) => Promise<void>
}) {
  const [nome, setNome] = useState(alvo?.nome ?? '')
  const [carga, setCarga] = useState(alvo?.carga ?? '')
  const [objetivo, setObjetivo] = useState(alvo?.objetivo ?? '')
  const [conteudo, setConteudo] = useState(alvo?.conteudo ?? '')
  const [formato, setFormato] = useState<FormatoTreinamento | ''>(alvo?.formato ?? '')
  const [validade, setValidade] = useState<ValidadeTreinamento | ''>(alvo?.validade ?? '')
  const [lider, setLider] = useState(alvo?.lider_responsavel ?? '')
  const [setor, setSetor] = useState(alvo?.setor ?? '')
  const [participantesLabel, setParticipantesLabel] = useState(alvo?.participantes_label ?? '')
  const [nParticipantes, setNParticipantes] = useState(
    alvo?.n_participantes != null ? String(alvo.n_participantes) : '',
  )
  const [data, setData] = useState(alvo?.data ?? '')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function salvar() {
    setErro('')
    if (!nome.trim()) {
      setErro('Informe o nome do treinamento.')
      return
    }
    const numParticipantes = nParticipantes === '' ? null : Number(nParticipantes)
    if (numParticipantes != null && (!Number.isInteger(numParticipantes) || numParticipantes < 0)) {
      setErro('Número de participantes inválido. Informe um inteiro maior ou igual a zero.')
      return
    }
    setEnviando(true)
    try {
      const body = JSON.stringify({
        nome: nome.trim(),
        carga: carga.trim() || null,
        objetivo: objetivo.trim() || null,
        conteudo: conteudo.trim() || null,
        formato: formato || null,
        validade: validade || null,
        lider_responsavel: lider.trim() || null,
        setor: setor.trim() || null,
        participantes_label: participantesLabel.trim() || null,
        n_participantes: numParticipantes,
        data: data || null,
      })
      if (alvo == null) {
        await apiFetch('/api/treinamentos', { method: 'POST', body })
        await aoSalvo('Treinamento criado.')
      } else {
        await apiFetch(`/api/treinamentos/${alvo.id}`, { method: 'PUT', body })
        await aoSalvo('Treinamento atualizado.')
      }
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar o treinamento.')
      setEnviando(false)
    }
  }

  return (
    <Modal
      open
      title={alvo == null ? 'Criar treinamento' : 'Editar treinamento'}
      subtitle="O treinamento entra no catálogo visível a todos os colaboradores."
      onClose={aoFechar}
    >
      <div className="grid">
        <div className="f full">
          <label>
            Nome do treinamento <span className="req">*</span>
          </label>
          <input
            type="text"
            placeholder="Ex.: Comunicação não violenta"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
          />
        </div>
        <Field label="Carga horária" hint="· texto livre, ex.: 8h">
          <input
            type="text"
            placeholder="Ex.: 8h"
            value={carga}
            onChange={(e) => setCarga(e.target.value)}
          />
        </Field>
        <Field label="Data">
          <input type="date" value={data} onChange={(e) => setData(e.target.value)} />
        </Field>
      </div>

      <div className="f full" style={{ marginTop: 16 }}>
        <label>Formato</label>
        <div className="seg">
          {(Object.keys(FORMATO_LABEL) as FormatoTreinamento[]).map((f) => (
            <label key={f}>
              <input
                type="radio"
                name="trformato"
                value={f}
                checked={formato === f}
                onChange={() => setFormato(f)}
              />
              <span>{FORMATO_LABEL[f]}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="f full" style={{ marginTop: 16 }}>
        <label>Validade do certificado</label>
        <div className="seg">
          {(Object.keys(VALIDADE_LABEL) as ValidadeTreinamento[]).map((v) => (
            <label key={v}>
              <input
                type="radio"
                name="trvalidade"
                value={v}
                checked={validade === v}
                onChange={() => setValidade(v)}
              />
              <span>{v === '6_meses' ? '6 meses' : '12 meses'}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="grid" style={{ marginTop: 16 }}>
        <Field label="Líder responsável">
          <input
            type="text"
            placeholder="Ex.: Fernanda (RH)"
            value={lider}
            onChange={(e) => setLider(e.target.value)}
          />
        </Field>
        <Field label="Setor">
          <input
            type="text"
            placeholder="Ex.: Comercial"
            value={setor}
            onChange={(e) => setSetor(e.target.value)}
          />
        </Field>
        <Field label="Participantes" hint="· descrição livre">
          <input
            type="text"
            placeholder="Ex.: Todos os líderes"
            value={participantesLabel}
            onChange={(e) => setParticipantesLabel(e.target.value)}
          />
        </Field>
        <Field label="Nº de participantes">
          <input
            type="number"
            min={0}
            step={1}
            placeholder="Ex.: 12"
            value={nParticipantes}
            onChange={(e) => setNParticipantes(e.target.value)}
          />
        </Field>
      </div>

      <div className="f full" style={{ marginTop: 16 }}>
        <label>Objetivo</label>
        <textarea
          rows={3}
          placeholder="O que este treinamento desenvolve…"
          value={objetivo}
          onChange={(e) => setObjetivo(e.target.value)}
        />
      </div>
      <div className="f full" style={{ marginTop: 16 }}>
        <label>Conteúdo</label>
        <textarea
          rows={3}
          placeholder="Tópicos abordados…"
          value={conteudo}
          onChange={(e) => setConteudo(e.target.value)}
        />
      </div>

      {erro && (
        <p className="login-err" style={{ marginTop: 12 }}>
          {erro}
        </p>
      )}

      <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
        <Button variant="sec" onClick={aoFechar}>
          Cancelar
        </Button>
        <Button variant="pri" disabled={enviando} onClick={() => void salvar()}>
          {enviando ? 'Salvando…' : alvo == null ? 'Criar treinamento' : 'Salvar alterações'}
        </Button>
      </div>
    </Modal>
  )
}
