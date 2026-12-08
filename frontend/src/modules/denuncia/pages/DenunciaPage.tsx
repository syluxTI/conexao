import { useCallback, useEffect, useRef, useState } from 'react'
import { CheckCircle2, ClipboardCheck, Copy, Inbox, Search, Send, ShieldAlert } from 'lucide-react'
import {
  Block,
  Button,
  EsqueletoDePilha,
  Field,
  PageHead,
  Pill,
  RestrictedBadge,
  SmallButton,
  Toast,
} from '../../../shared/components'
import { useDocumentTitle } from '../../../shared/hooks'
import { supabase } from '../../../shared/services/supabaseClient'
import { apiFetch } from '../../../shared/services/api'
import { useAuth } from '../../auth/useAuth'
import { STATUS_LABEL, STATUS_PILL, TEMAS, formatarData } from '../lib'
import type {
  Denuncia,
  DenunciaAcompanhamento,
  DenunciaRecibo,
  StatusDenuncia,
  TemaDenuncia,
} from '../lib'

type Aba = 'fazer' | 'gestao'

/**
 * Módulo Canal de denúncia — 100% ANÔNIMO.
 * Nada é persistido no navegador (sem localStorage/sessionStorage): o protocolo
 * aparece UMA única vez no bloco de sucesso e não pode ser recuperado.
 */
export default function DenunciaPage() {
  useDocumentTitle('Canal de denúncia')
  const { role } = useAuth()
  const ehGestao = role === 'rh' || role === 'cfo'

  const [aba, setAba] = useState<Aba>('fazer')
  const [toastMsg, setToastMsg] = useState('')
  const toastTimer = useRef<number | undefined>(undefined)

  const avisar = useCallback((msg: string) => {
    setToastMsg(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3200)
  }, [])

  useEffect(() => () => window.clearTimeout(toastTimer.current), [])

  return (
    <div className="wrap">
      <PageHead
        title="Canal de denúncia"
        subtitle="Canal seguro e anônimo para relatar condutas que violem os nossos valores, o Código de Ética ou a lei. A sua identidade não é registrada."
      />

      <div className="ftabs">
        <button
          type="button"
          className={`gtab ${aba === 'fazer' ? 'active' : ''}`.trim()}
          onClick={() => setAba('fazer')}
        >
          Fazer denúncia
        </button>
        {ehGestao && (
          <button
            type="button"
            className={`gtab ${aba === 'gestao' ? 'active' : ''}`.trim()}
            onClick={() => setAba('gestao')}
          >
            Gestão de denúncias
          </button>
        )}
      </div>

      {aba === 'fazer' && <AbaFazer avisar={avisar} />}
      {aba === 'gestao' && ehGestao && <AbaGestao avisar={avisar} />}

      <Toast show={toastMsg !== ''}>{toastMsg}</Toast>
    </div>
  )
}

/* ─────────────────────────── Aba Fazer denúncia ────────────────────────── */

function AbaFazer({ avisar }: { avisar: (msg: string) => void }) {
  return (
    <>
      {/* Faixa, e não card: no original a garantia de anonimato vem antes de
          qualquer cartão, sem cabeçalho e sem selo. Um card com título e tag
          compete com o formulário; a faixa é lida como aviso e sai da frente. */}
      <div className="dn-anon">
        <ShieldAlert size={20} style={{ flex: 'none', marginTop: 1 }} />
        <div>
          <b>Esta denúncia é 100% anônima.</b> Você não precisa se identificar e o sistema não
          guarda quem você é: nenhum dado seu (nome, login, e-mail) fica vinculado ao que você
          escrever. Relate com tranquilidade.
        </div>
      </div>

      <BlocoFormulario avisar={avisar} />
      <BlocoApuracao />
      <BlocoAcompanhar />
    </>
  )
}

/* ─────────────── Formulário de envio + bloco de sucesso ────────────────── */

function BlocoFormulario({ avisar }: { avisar: (msg: string) => void }) {
  const [tema, setTema] = useState<TemaDenuncia | ''>('')
  const [area, setArea] = useState('')
  const [ocorrencia, setOcorrencia] = useState('')
  const [descricao, setDescricao] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  // O recibo vive SÓ neste estado (na tela) — nunca em localStorage/sessionStorage.
  const [recibo, setRecibo] = useState<DenunciaRecibo | null>(null)

  async function enviar() {
    setErro('')
    if (!tema) {
      setErro('Escolha o tema da denúncia.')
      return
    }
    if (descricao.trim().length < 15) {
      setErro('A descrição deve ter pelo menos 15 caracteres.')
      return
    }
    setEnviando(true)
    try {
      const resposta = await apiFetch<DenunciaRecibo>('/api/denuncia', {
        method: 'POST',
        body: JSON.stringify({
          tema,
          area: area.trim() || null,
          ocorrencia_texto: ocorrencia.trim() || null,
          descricao: descricao.trim(),
        }),
      })
      setTema('')
      setArea('')
      setOcorrencia('')
      setDescricao('')
      setRecibo(resposta)
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível enviar a denúncia.')
    } finally {
      setEnviando(false)
    }
  }

  async function copiarProtocolo() {
    if (!recibo) return
    try {
      await navigator.clipboard.writeText(recibo.protocolo)
      avisar('Protocolo copiado.')
    } catch {
      avisar('Não foi possível copiar. Anote o código manualmente.')
    }
  }

  if (recibo != null) {
    return (
      <section className="block mt-4">
        <div className="dn-done">
          <CheckCircle2 size={38} style={{ color: 'var(--green)' }} />
          <h3>Denúncia registrada com segurança.</h3>
          <p>
            Guarde bem o número de protocolo abaixo. Ele é <b>secreto e único</b>: é a sua forma de
            acompanhar o andamento e <b>ver a resposta do RH</b>, sem revelar quem você é. Ninguém
            consegue ver a sua denúncia ou a resposta sem esse código, então não o compartilhe.
          </p>
          <div className="dn-proto">{recibo.protocolo}</div>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
            <Button variant="sec" onClick={() => void copiarProtocolo()}>
              <Copy size={16} /> Copiar protocolo
            </Button>
            <Button variant="sec" onClick={() => setRecibo(null)}>
              Fazer outra denúncia
            </Button>
          </div>
        </div>
      </section>
    )
  }

  return (
    <Block
      number={<Send size={15} />}
      title="Registrar denúncia"
      subtitle="Escolha o tema e descreva o que aconteceu"
      className="mt-4"
    >
      <div className="grid">
        <Field label="Tema da denúncia" required>
          <select value={tema} onChange={(e) => setTema(e.target.value as TemaDenuncia | '')}>
            <option value="">— Escolha o tema —</option>
            {(Object.keys(TEMAS) as TemaDenuncia[]).map((t) => (
              <option key={t} value={t}>
                {TEMAS[t]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Área ou setor envolvido" hint="· opcional">
          <input
            type="text"
            placeholder="Ex.: Comercial, Marketing, Financeiro..."
            value={area}
            onChange={(e) => setArea(e.target.value)}
          />
        </Field>
      </div>

      {/* Descrição ANTES de "quando", como no original: o relato é o que a
          pessoa veio escrever, e pedir a data primeiro faz parar para lembrar
          de um detalhe opcional antes de contar o principal. */}
      <div className="f full" style={{ marginTop: 14 }}>
        <label>
          Descrição do problema a ser verificado <span className="req">*</span>
        </label>
        <textarea
          rows={5}
          placeholder="Descreva o que aconteceu com o máximo de detalhes: o quê, quando, onde e quem esteve envolvido, se você souber. Quanto mais detalhes, melhor a apuração."
          value={descricao}
          onChange={(e) => setDescricao(e.target.value)}
        />
      </div>

      <div className="f" style={{ maxWidth: 280, marginTop: 14 }}>
        <label>
          Quando aconteceu <span className="hint">· opcional</span>
        </label>
        <input
          type="text"
          placeholder="Ex.: semana passada, 05/07/2026..."
          value={ocorrencia}
          onChange={(e) => setOcorrencia(e.target.value)}
        />
      </div>

      <div className="dn-note">
        <b>Não escreva o seu nome</b> nem informações que identifiquem você. Após enviar, guarde o
        número de protocolo: é por ele que você acompanha o andamento, sem revelar quem é.
      </div>

      {erro && <p className="login-err">{erro}</p>}

      <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end' }}>
        <Button variant="pri" onClick={() => void enviar()} disabled={enviando}>
          <Send size={16} /> {enviando ? 'Enviando…' : 'Enviar denúncia anônima'}
        </Button>
      </div>
    </Block>
  )
}

/* ──────────────────── Como apuramos cada denúncia ──────────────────────── */

/** Os cinco passos da apuração e o prazo de 48h — texto do original. */
function BlocoApuracao() {
  return (
    <Block
      number={<Search size={15} />}
      title="Como apuramos cada denúncia"
      subtitle="Processo confidencial, com resposta em até 48 horas"
      className="mt-4"
    >
      <ol className="dn-steps">
        <li>
          <b>Registro anônimo.</b> A sua denúncia recebe um número de protocolo e é registrada sem
          qualquer identificação sua.
        </li>
        <li>
          <b>Análise de admissibilidade.</b> O RH e o Comitê de Ética avaliam o relato, verificam a
          consistência e classificam a gravidade.
        </li>
        <li>
          <b>Apuração confidencial.</b> Coleta de evidências, entrevistas reservadas e checagem dos
          fatos, sempre preservando o sigilo e a imparcialidade.
        </li>
        <li>
          <b>Conclusão e medidas.</b> Definição das providências cabíveis (orientação, advertência,
          desligamento ou outras), conforme o Código de Ética e a legislação.
        </li>
        <li>
          <b>Retorno pelo protocolo.</b> Você acompanha o andamento e o desfecho usando o número de
          protocolo, sem quebra do anonimato. Retaliação contra quem denuncia de boa-fé é proibida.
        </li>
      </ol>
      <div className="dn-sla">
        <div>
          <b>Prazo de resposta:</b> a primeira devolutiva sobre a sua denúncia acontece em até{' '}
          <b>48 horas</b> após o registro.
        </div>
      </div>
    </Block>
  )
}

/* ───────────────────── Acompanhamento por protocolo ────────────────────── */

function BlocoAcompanhar() {
  const [protocolo, setProtocolo] = useState('')
  const [resultado, setResultado] = useState<DenunciaAcompanhamento | null>(null)
  const [erro, setErro] = useState('')
  const [consultando, setConsultando] = useState(false)

  async function consultar() {
    setErro('')
    setResultado(null)
    if (!protocolo.trim()) {
      setErro('Informe o protocolo da denúncia.')
      return
    }
    setConsultando(true)
    try {
      const dados = await apiFetch<DenunciaAcompanhamento>(
        `/api/denuncia/acompanhar?protocolo=${encodeURIComponent(protocolo.trim())}`,
      )
      setResultado(dados)
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível consultar o protocolo.')
    } finally {
      setConsultando(false)
    }
  }

  return (
    <Block
      number={<Search size={15} />}
      title="Acompanhar e ver a resposta"
      subtitle="Digite o seu protocolo para ver o status e a resposta do RH à sua denúncia"
      className="mt-4"
    >
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 14, flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 260px' }}>
          <Field label="Protocolo">
            <input
              type="text"
              placeholder="Ex.: DEN-2026-0001-ABCDE"
              value={protocolo}
              onChange={(e) => setProtocolo(e.target.value)}
            />
          </Field>
        </div>
        <div style={{ paddingBottom: 2 }}>
          <Button variant="sec" onClick={() => void consultar()} disabled={consultando}>
            <Search size={16} /> {consultando ? 'Consultando…' : 'Consultar'}
          </Button>
        </div>
      </div>

      {erro && <p className="login-err">{erro}</p>}

      {consultando && (
        <EsqueletoDePilha
          quantidade={1}
          altura={150}
          rotulo="Consultando o protocolo…"
          className="mt-4"
        />
      )}

      {resultado != null && (
        <div className="tr-card" style={{ marginTop: 14, marginBottom: 0 }}>
          <div className="tr-head">
            <h4>{TEMAS[resultado.tema]}</h4>
            <Pill variant={STATUS_PILL[resultado.status]}>{STATUS_LABEL[resultado.status]}</Pill>
            <span className="tr-data">
              {resultado.protocolo} · enviada em {formatarData(resultado.created_at)}
            </span>
          </div>
          <p className="tr-txt">
            <b>Resposta do RH:</b>{' '}
            {resultado.resposta != null
              ? `${resultado.resposta}${resultado.resposta_data != null ? ` (em ${formatarData(resultado.resposta_data)})` : ''}`
              : 'Ainda sem resposta registrada.'}
          </p>
        </div>
      )}

      <p className="priv-note">
        A consulta mostra apenas o andamento e a resposta do RH — o protocolo é a única chave, sem
        qualquer vínculo com quem enviou.
      </p>
    </Block>
  )
}

/* ─────────────────────── Aba Gestão de denúncias ───────────────────────── */

function AbaGestao({ avisar }: { avisar: (msg: string) => void }) {
  const [denuncias, setDenuncias] = useState<Denuncia[]>([])
  /**
   * A primeira leitura ainda está em voo.
   *
   * "Nenhuma denúncia registrada no canal." é a frase que o RH mais quer ler e
   * a que ele não pode ler por engano: um canal de denúncia que parece vazio
   * meio segundo é um canal que ninguém confere.
   */
  const [carregando, setCarregando] = useState(true)

  /** Leitura via supabase (anon key): o RLS libera o select só a RH/C-Level. */
  const recarregar = useCallback(async () => {
    const { data } = await supabase
      .from('denuncias')
      .select('*')
      .order('created_at', { ascending: false })
    setDenuncias((data ?? []) as Denuncia[])
  }, [])

  useEffect(() => {
    void recarregar().finally(() => setCarregando(false))
  }, [recarregar])

  const recebidas = denuncias.filter((d) => d.status === 'recebida').length
  const emApuracao = denuncias.filter((d) => d.status === 'em_apuracao').length
  const concluidas = denuncias.filter((d) => d.status === 'concluida').length

  return (
    <>
      <div className="tr-kpis">
        <Block number={<ShieldAlert size={15} />} title="Total de denúncias">
          <div className="tr-kpi">
            <b>{denuncias.length}</b>
            <span>registradas no canal</span>
          </div>
        </Block>
        <Block number={<Inbox size={15} />} title="Recebidas">
          <div className="tr-kpi">
            <b>{recebidas}</b>
            <span>aguardando triagem</span>
          </div>
        </Block>
        <Block number={<Search size={15} />} title="Em apuração">
          <div className="tr-kpi">
            <b>{emApuracao}</b>
            <span>investigação em andamento</span>
          </div>
        </Block>
        <Block number={<CheckCircle2 size={15} />} title="Concluídas">
          <div className="tr-kpi">
            <b>{concluidas}</b>
            <span>com apuração encerrada</span>
          </div>
        </Block>
      </div>

      <Block
        number={<ClipboardCheck size={15} />}
        title="Denúncias recebidas"
        subtitle="Atualize o status da apuração e registre a resposta ao denunciante"
        headerRight={<RestrictedBadge>Acesso restrito ao RH e ao C-Level</RestrictedBadge>}
        className="mt-4"
      >
        {carregando && (
          <EsqueletoDePilha quantidade={2} altura={120} rotulo="Carregando as denúncias…" />
        )}
        {!carregando && denuncias.length === 0 && (
          <p style={{ textAlign: 'center', padding: 12, color: 'var(--muted)' }}>
            Nenhuma denúncia registrada no canal.
          </p>
        )}
        {denuncias.map((d) => (
          <CardDenuncia key={d.id} denuncia={d} recarregar={recarregar} avisar={avisar} />
        ))}
        <p className="priv-note">
          Denúncias anônimas. Nenhum dado identifica quem denunciou.
        </p>
      </Block>
    </>
  )
}

/* ────────────────────── Cartão de gestão da denúncia ───────────────────── */

/** Meta-linha do cartão: "protocolo · data · área · quando" (quando houver). */
function metaDoCard(d: Denuncia): string {
  const partes = [d.protocolo, formatarData(d.created_at)]
  if (d.area) partes.push(d.area)
  if (d.ocorrencia_texto) partes.push(d.ocorrencia_texto)
  return partes.join(' · ')
}

function CardDenuncia({
  denuncia,
  recarregar,
  avisar,
}: {
  denuncia: Denuncia
  recarregar: () => Promise<void>
  avisar: (msg: string) => void
}) {
  const [status, setStatus] = useState<StatusDenuncia>(denuncia.status)
  const [resposta, setResposta] = useState(denuncia.resposta ?? '')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  async function salvar() {
    setErro('')
    setSalvando(true)
    try {
      await apiFetch(`/api/denuncia/${denuncia.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, resposta: resposta.trim() || null }),
      })
      avisar('Denúncia atualizada.')
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível atualizar a denúncia.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <div className="tr-card">
      <div className="tr-head">
        <h4>{TEMAS[denuncia.tema]}</h4>
        <Pill variant={STATUS_PILL[denuncia.status]}>{STATUS_LABEL[denuncia.status]}</Pill>
      </div>
      <p className="tr-meta">{metaDoCard(denuncia)}</p>
      <p className="tr-txt">{denuncia.descricao}</p>

      <div className="grid" style={{ marginTop: 12 }}>
        <Field label="Status da apuração">
          <select value={status} onChange={(e) => setStatus(e.target.value as StatusDenuncia)}>
            {(Object.keys(STATUS_LABEL) as StatusDenuncia[]).map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Resposta ao denunciante" hint="· visível a quem consultar o protocolo">
          <textarea
            rows={2}
            placeholder="Devolutiva do RH…"
            value={resposta}
            onChange={(e) => setResposta(e.target.value)}
          />
        </Field>
      </div>

      {erro && <p className="login-err">{erro}</p>}

      <div style={{ marginTop: 12, display: 'flex', justifyContent: 'flex-end' }}>
        <SmallButton tone="approve" disabled={salvando} onClick={() => void salvar()}>
          {salvando ? 'Salvando…' : 'Salvar'}
        </SmallButton>
      </div>
    </div>
  )
}
