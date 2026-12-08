import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  BookOpenCheck,
  Download,
  FileCheck2,
  FilePlus2,
  Pencil,
  ShieldCheck,
  Users,
} from 'lucide-react'
import {
  Block,
  Button,
  EsqueletoDeCards,
  EsqueletoDeTabela,
  Field,
  Modal,
  PageHead,
  Pill,
  RestrictedBadge,
  SmallButton,
  Table,
  Tag,
  Toast,
} from '../../../shared/components'
import { useDocumentTitle } from '../../../shared/hooks'
import { supabase } from '../../../shared/services/supabaseClient'
import { apiFetch } from '../../../shared/services/api'
import { useAuth } from '../../auth/useAuth'
import {
  LGPD_DIREITOS,
  LGPD_DIREITOS_NOTA,
  LGPD_INCIDENTE,
  LGPD_LEAD,
  LGPD_MAPA_DADOS,
  LGPD_MEDIDAS,
  LGPD_NOTA,
  STATUS_ACEITE_LABEL,
  STATUS_ACEITE_PILL,
  aceiteAtual,
  baixarCsv,
  formatarData,
  formatarDataHora,
  hashResumido,
  needsAceite,
  parseConteudo,
  statusAceite,
} from '../lib'
import type { Aceite, PerfilResumo, Politica } from '../lib'

type Aba = 'politicas' | 'lgpd' | 'trilha'

/**
 * Módulo Compliance: políticas versionadas com trilha de aceite IMUTÁVEL.
 * Leituras via Supabase (RLS); escritas (aceite e gestão) via backend.
 */
export default function CompliancePage() {
  useDocumentTitle('Compliance')
  const { role, session } = useAuth()
  const meuId = session?.user.id ?? ''
  const ehRh = role === 'rh'
  const ehGestao = role === 'rh' || role === 'cfo'

  const [aba, setAba] = useState<Aba>('politicas')
  const [politicas, setPoliticas] = useState<Politica[]>([])
  const [aceites, setAceites] = useState<Aceite[]>([])
  /**
   * A PRIMEIRA leitura ainda está em voo.
   *
   * Aqui a frase errada é mais cara do que em outras telas: "Nenhuma política
   * publicada até o momento" diante de um código de conduta que a pessoa tem
   * de aceitar é a tela dizendo que não há nada a aceitar.
   */
  const [carregando, setCarregando] = useState(true)
  const [perfis, setPerfis] = useState<PerfilResumo[]>([])
  const [toastMsg, setToastMsg] = useState('')
  const toastTimer = useRef<number | undefined>(undefined)

  const avisar = useCallback((msg: string) => {
    setToastMsg(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3200)
  }, [])

  /** Leituras via supabase (anon key): o RLS escopa os aceites (dono ou RH/C-Level). */
  const recarregar = useCallback(async () => {
    const [{ data: dataPoliticas }, { data: dataAceites }, { data: dataPerfis }] =
      await Promise.all([
        supabase
          .from('politicas')
          .select('*, versao_atual:politica_versoes!versao_atual_id(*)')
          .order('created_at', { ascending: true }),
        supabase.from('aceites_conduta').select('*').order('aceito_em', { ascending: false }),
        supabase.from('profiles').select('id, nome, setor'),
      ])
    setPoliticas((dataPoliticas ?? []) as unknown as Politica[])
    setAceites((dataAceites ?? []) as Aceite[])
    setPerfis((dataPerfis ?? []) as PerfilResumo[])
  }, [])

  useEffect(() => {
    void recarregar().finally(() => setCarregando(false))
    return () => window.clearTimeout(toastTimer.current)
  }, [recarregar])

  const meusAceites = useMemo(() => aceites.filter((a) => a.user_id === meuId), [aceites, meuId])

  return (
    <div className="wrap">
      <PageHead
        title="Compliance"
        subtitle="Código de conduta, políticas internas e a trilha de aceite com valor jurídico: quem aceitou, quando e qual versão — registro imutável."
      />

      <div className="ftabs">
        <button
          type="button"
          className={`gtab ${aba === 'politicas' ? 'active' : ''}`.trim()}
          onClick={() => setAba('politicas')}
        >
          Políticas & Código de Conduta
        </button>
        <button
          type="button"
          className={`gtab ${aba === 'lgpd' ? 'active' : ''}`.trim()}
          onClick={() => setAba('lgpd')}
        >
          LGPD & dados
        </button>
        {ehGestao && (
          <button
            type="button"
            className={`gtab ${aba === 'trilha' ? 'active' : ''}`.trim()}
            onClick={() => setAba('trilha')}
          >
            Trilha de aceites
          </button>
        )}
      </div>

      {aba === 'politicas' && (
        <AbaPoliticas
          carregando={carregando}
          politicas={politicas}
          meusAceites={meusAceites}
          aceites={aceites}
          perfis={perfis}
          ehRh={ehRh}
          recarregar={recarregar}
          avisar={avisar}
        />
      )}
      {aba === 'lgpd' && <AbaLgpd />}
      {aba === 'trilha' && ehGestao && (
        <AbaTrilha
          carregando={carregando}
          politicas={politicas}
          aceites={aceites}
          perfis={perfis}
          ehRh={ehRh}
          recarregar={recarregar}
          avisar={avisar}
        />
      )}

      <Toast show={toastMsg !== ''}>{toastMsg}</Toast>
    </div>
  )
}

/* ──────────────── Aba 1 · Políticas & Código de Conduta ────────────────── */

interface AbaPoliticasProps {
  /** A primeira leitura da página ainda está em voo — desenha esqueleto. */
  carregando: boolean
  politicas: Politica[]
  meusAceites: Aceite[]
  aceites: Aceite[]
  perfis: PerfilResumo[]
  ehRh: boolean
  recarregar: () => Promise<void>
  avisar: (msg: string) => void
}

function AbaPoliticas({
  carregando,
  politicas,
  meusAceites,
  aceites,
  perfis,
  ehRh,
  recarregar,
  avisar,
}: AbaPoliticasProps) {
  const [lendo, setLendo] = useState<Politica | null>(null)
  const [aceitando, setAceitando] = useState(false)
  const [erro, setErro] = useState('')

  const vigentes = politicas.filter((p) => p.ativo && p.versao_atual != null)
  const pendentes = vigentes.filter((p) => needsAceite(meusAceites, p)).length

  /** Adesão média (só RH): % médio de quem aceitou a versão atual de cada política. */
  const adesaoMedia = useMemo(() => {
    if (!ehRh || perfis.length === 0 || vigentes.length === 0) return null
    const soma = vigentes.reduce((acc, p) => {
      const aceitaram = new Set(
        aceites.filter((a) => a.politica_versao_id === p.versao_atual_id).map((a) => a.user_id),
      ).size
      return acc + aceitaram / perfis.length
    }, 0)
    return Math.round((soma / vigentes.length) * 100)
  }, [ehRh, perfis.length, vigentes, aceites])

  async function registrarAceite(politica: Politica) {
    setErro('')
    setAceitando(true)
    try {
      const resultado = await apiFetch<{ ja_aceito: boolean }>('/api/compliance/aceitar', {
        method: 'POST',
        body: JSON.stringify({ politica_id: politica.id }),
      })
      setLendo(null)
      avisar(
        resultado.ja_aceito
          ? 'Você já havia aceitado esta versão — nada foi registrado de novo.'
          : `Aceite registrado · ${politica.titulo} (v${politica.versao_atual?.versao ?? '—'}).`,
      )
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível registrar o aceite.')
    } finally {
      setAceitando(false)
    }
  }

  const versaoLendo = lendo?.versao_atual ?? null
  const precisaAceitar = lendo != null && needsAceite(meusAceites, lendo)

  return (
    <>
      <div className="cp-kpis">
        <div className="cp-kpi">
          <b>{vigentes.length}</b>
          <span>Políticas vigentes</span>
        </div>
        <div className="cp-kpi">
          <b>{pendentes}</b>
          <span>Seus aceites pendentes</span>
        </div>
        {adesaoMedia != null && (
          <div className="cp-kpi">
            <b>{adesaoMedia}%</b>
            <span>Adesão média do time (versão atual)</span>
          </div>
        )}
      </div>

      <Block
        number={<ShieldCheck size={15} />}
        title="Políticas & Código de Conduta"
        subtitle="Leia cada documento e registre o seu aceite — nova versão publicada exige reaceite"
        headerRight={<Tag>Aceite com valor jurídico</Tag>}
      >
        {carregando && (
          <EsqueletoDeCards
            quantidade={3}
            altura={168}
            minimo={260}
            rotulo="Carregando as políticas…"
          />
        )}
        {!carregando && vigentes.length === 0 && (
          <p className="cp-empty">Nenhuma política publicada até o momento.</p>
        )}
        <div className="cp-cards">
          {vigentes.map((p) => {
            const status = statusAceite(meusAceites, p)
            const aceite = aceiteAtual(meusAceites, p)
            return (
              <article key={p.id} className="cp-card">
                <div className="cp-card-top">
                  {p.categoria && <span className="cp-cat">{p.categoria}</span>}
                  {p.obrigatoria && <span className="cp-obr">Obrigatória</span>}
                </div>
                <h3>{p.titulo}</h3>
                <p className="cp-meta">
                  v{p.versao_atual?.versao ?? '—'}
                  {p.versao_atual?.vigencia &&
                    ` · vigência ${formatarData(p.versao_atual.vigencia)}`}
                </p>
                {p.versao_atual?.resumo && <p className="cp-resumo">{p.versao_atual.resumo}</p>}
                <div className="cp-card-foot">
                  <Pill variant={STATUS_ACEITE_PILL[status]}>
                    {status === 'aceito' && aceite
                      ? `Aceito em ${formatarData(aceite.aceito_em.slice(0, 10))} · v${aceite.versao ?? '—'}`
                      : STATUS_ACEITE_LABEL[status]}
                  </Pill>
                  <Button
                    variant={status === 'aceito' ? 'sec' : 'pri'}
                    onClick={() => {
                      setErro('')
                      setLendo(p)
                    }}
                  >
                    <BookOpenCheck size={16} />
                    {status === 'aceito' ? 'Ler novamente' : 'Ler e aceitar'}
                  </Button>
                </div>
              </article>
            )
          })}
        </div>
        <p className="priv-note">
          Cada aceite grava a versão e o hash SHA-256 do conteúdo aceito, com data e hora. O
          registro é imutável: não pode ser alterado nem apagado, nem pelo RH.
        </p>
      </Block>

      <Modal
        open={lendo != null}
        title={lendo?.titulo ?? ''}
        subtitle={
          versaoLendo
            ? `Versão ${versaoLendo.versao}${versaoLendo.vigencia ? ` · vigência ${formatarData(versaoLendo.vigencia)}` : ''}`
            : undefined
        }
        onClose={() => setLendo(null)}
      >
        {versaoLendo && (
          <>
            {versaoLendo.resumo && <p className="cp-lead">{versaoLendo.resumo}</p>}
            <ConteudoDocumento conteudo={versaoLendo.conteudo} />
            {versaoLendo.termo && (
              <div className="cp-termo">
                <h4>Termo de aceite</h4>
                <p>{versaoLendo.termo}</p>
              </div>
            )}
            {erro && <p className="login-err">{erro}</p>}
            <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <Button variant="sec" onClick={() => setLendo(null)}>
                Fechar
              </Button>
              {precisaAceitar && (
                <Button
                  variant="pri"
                  disabled={aceitando}
                  onClick={() => lendo && void registrarAceite(lendo)}
                >
                  <FileCheck2 size={16} />
                  {aceitando ? 'Registrando…' : 'Li e concordo · registrar meu aceite'}
                </Button>
              )}
            </div>
          </>
        )}
      </Modal>
    </>
  )
}

/** Render do conteúdo do documento (markdown simples, preservando quebras). */
function ConteudoDocumento({ conteudo }: { conteudo: string }) {
  const blocos = parseConteudo(conteudo)
  return (
    <div className="cp-doc">
      {blocos.map((b, i) => {
        if (b.tipo === 'h') return <h4 key={i}>{b.texto}</h4>
        if (b.tipo === 'l')
          return (
            <ul key={i}>
              {b.itens.map((item, j) => (
                <li key={j}>{item}</li>
              ))}
            </ul>
          )
        return <p key={i}>{b.texto}</p>
      })}
    </div>
  )
}

/* ─────────────────────── Aba 2 · LGPD & dados ──────────────────────────── */

function AbaLgpd() {
  return (
    <Block
      number={<Users size={15} />}
      title="LGPD & dados"
      subtitle="Como a BRL trata dados pessoais — mapa de dados, direitos e resposta a incidentes"
      headerRight={<Tag>Lei 13.709/2018</Tag>}
    >
      <p className="cp-lead">{LGPD_LEAD}</p>

      <div className="cp-block">
        <h4>Mapa de dados tratados</h4>
        <div className="cp-tbl-wrap">
          <table className="cp-tbl">
            <thead>
              <tr>
                <th>Dado</th>
                <th>Finalidade</th>
                <th>Base legal</th>
                <th>Retenção</th>
              </tr>
            </thead>
            <tbody>
              {LGPD_MAPA_DADOS.map((l) => (
                <tr key={l.dado}>
                  <td>{l.dado}</td>
                  <td>{l.finalidade}</td>
                  <td>{l.base}</td>
                  <td>{l.retencao}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="cp-2">
        <div className="cp-block">
          <h5>Direitos dos titulares</h5>
          <ul className="cp-list">
            {LGPD_DIREITOS.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
          <p className="cp-sub">{LGPD_DIREITOS_NOTA}</p>
        </div>
        <div className="cp-block">
          <h5>Medidas de segurança</h5>
          <ul className="cp-list">
            {LGPD_MEDIDAS.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      </div>

      <div className="cp-block">
        <h4>Como agir em um incidente de dados</h4>
        <ol className="cp-steps">
          {LGPD_INCIDENTE.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ol>
      </div>

      <div className="cp-note">{LGPD_NOTA}</div>
    </Block>
  )
}

/* ──────────────────── Aba 3 · Trilha de aceites (RH/C-Level) ───────────────── */

interface AbaTrilhaProps {
  carregando: boolean
  politicas: Politica[]
  aceites: Aceite[]
  perfis: PerfilResumo[]
  ehRh: boolean
  recarregar: () => Promise<void>
  avisar: (msg: string) => void
}

interface FormPolitica {
  chave: string
  titulo: string
  categoria: string
  obrigatoria: boolean
  ativo: boolean
  versao: string
  vigencia: string
  resumo: string
  termo: string
  conteudo: string
}

const FORM_VAZIO: FormPolitica = {
  chave: '',
  titulo: '',
  categoria: '',
  obrigatoria: true,
  ativo: true,
  versao: '',
  vigencia: '',
  resumo: '',
  termo: '',
  conteudo: '',
}

function AbaTrilha({
  carregando,
  politicas,
  aceites,
  perfis,
  ehRh,
  recarregar,
  avisar,
}: AbaTrilhaProps) {
  const [pendentesDe, setPendentesDe] = useState<Politica | null>(null)
  const [novaAberta, setNovaAberta] = useState(false)
  const [versaoDe, setVersaoDe] = useState<Politica | null>(null)
  const [editando, setEditando] = useState<Politica | null>(null)
  const [form, setForm] = useState<FormPolitica>(FORM_VAZIO)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  const nomes = useMemo(() => {
    const mapa: Record<string, string | null> = {}
    for (const p of perfis) mapa[p.id] = p.nome
    return mapa
  }, [perfis])

  const tituloDaPolitica = useMemo(() => {
    const mapa: Record<string, string> = {}
    for (const p of politicas) mapa[p.id] = p.titulo
    return mapa
  }, [politicas])

  /** Quem ainda NÃO aceitou a versão atual da política. */
  const pendentesDaPolitica = useCallback(
    (p: Politica): PerfilResumo[] => {
      if (!p.versao_atual_id) return perfis
      const aceitaram = new Set(
        aceites.filter((a) => a.politica_versao_id === p.versao_atual_id).map((a) => a.user_id),
      )
      return perfis.filter((perfil) => !aceitaram.has(perfil.id))
    },
    [aceites, perfis],
  )

  function abrirNova() {
    setForm(FORM_VAZIO)
    setErro('')
    setNovaAberta(true)
  }

  function abrirVersao(p: Politica) {
    setForm({
      ...FORM_VAZIO,
      resumo: p.versao_atual?.resumo ?? '',
      termo: p.versao_atual?.termo ?? '',
      conteudo: p.versao_atual?.conteudo ?? '',
    })
    setErro('')
    setVersaoDe(p)
  }

  function abrirEdicao(p: Politica) {
    setForm({
      ...FORM_VAZIO,
      titulo: p.titulo,
      categoria: p.categoria ?? '',
      obrigatoria: p.obrigatoria,
      ativo: p.ativo,
    })
    setErro('')
    setEditando(p)
  }

  function fecharModais() {
    setNovaAberta(false)
    setVersaoDe(null)
    setEditando(null)
    setErro('')
  }

  async function salvar(caminho: string, metodo: 'POST' | 'PUT', body: unknown, sucesso: string) {
    setErro('')
    setSalvando(true)
    try {
      await apiFetch(caminho, { method: metodo, body: JSON.stringify(body) })
      fecharModais()
      avisar(sucesso)
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar.')
    } finally {
      setSalvando(false)
    }
  }

  function exportarCsv() {
    const linhas: string[][] = [
      ['Colaborador', 'Política', 'Versão', 'Data/hora do aceite', 'Hash SHA-256'],
      ...aceites.map((a) => [
        nomes[a.user_id] ?? a.user_id,
        tituloDaPolitica[a.politica_id] ?? a.politica_id,
        a.versao ?? '—',
        formatarDataHora(a.aceito_em),
        a.hash_sha256 ?? '—',
      ]),
    ]
    baixarCsv('trilha-de-aceites.csv', linhas)
  }

  /** Campos compartilhados entre "Nova política" e "Publicar nova versão". */
  const camposVersao = (
    <>
      <div className="grid" style={{ marginTop: 14 }}>
        <Field label="Versão" required hint="· ex.: 1.1 ou 2026.2">
          <input
            value={form.versao}
            onChange={(e) => setForm({ ...form, versao: e.target.value })}
            placeholder="1.0"
          />
        </Field>
        <Field label="Início de vigência">
          <input
            type="date"
            value={form.vigencia}
            onChange={(e) => setForm({ ...form, vigencia: e.target.value })}
          />
        </Field>
      </div>
      <div className="f full" style={{ marginTop: 14 }}>
        <label>Resumo</label>
        <textarea
          rows={2}
          value={form.resumo}
          onChange={(e) => setForm({ ...form, resumo: e.target.value })}
          placeholder="Resumo exibido no card da política…"
        />
      </div>
      <div className="f full" style={{ marginTop: 14 }}>
        <label>
          Conteúdo <span className="req">*</span>
          <span className="hint">· "## Título" abre seção; "- item" cria lista</span>
        </label>
        <textarea
          rows={10}
          value={form.conteudo}
          onChange={(e) => setForm({ ...form, conteudo: e.target.value })}
          placeholder={'## Seção\n\nTexto do documento…\n\n- item de lista'}
        />
      </div>
      <div className="f full" style={{ marginTop: 14 }}>
        <label>Termo de aceite</label>
        <textarea
          rows={3}
          value={form.termo}
          onChange={(e) => setForm({ ...form, termo: e.target.value })}
          placeholder="Declaro que li e compreendi…"
        />
      </div>
    </>
  )

  return (
    <>
      <Block
        number={<Users size={15} />}
        title="Adesão por política"
        subtitle="Quem já aceitou a versão atual de cada documento"
        headerRight={<RestrictedBadge>Acesso restrito ao RH/C-Level</RestrictedBadge>}
      >
        {ehRh && (
          <div className="cp-gestao">
            <Button variant="pri" onClick={abrirNova}>
              <FilePlus2 size={16} /> Nova política
            </Button>
          </div>
        )}
        <Table>
          <thead>
            <tr>
              <th>Política</th>
              <th>Versão atual</th>
              <th>Adesão</th>
              <th>Pendentes</th>
              {ehRh && <th>Gestão</th>}
            </tr>
          </thead>
          <tbody>
            {carregando && (
              <EsqueletoDeTabela colunas={ehRh ? 5 : 4} rotulo="Carregando as políticas…" />
            )}
            {!carregando && politicas.length === 0 && (
              <tr>
                <td
                  colSpan={ehRh ? 5 : 4}
                  style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}
                >
                  Nenhuma política cadastrada.
                </td>
              </tr>
            )}
            {politicas.map((p) => {
              const pend = pendentesDaPolitica(p)
              const total = perfis.length
              const aceitaram = total - pend.length
              const pct = total > 0 && p.versao_atual_id ? Math.round((aceitaram / total) * 100) : 0
              return (
                <tr key={p.id}>
                  <td>
                    {p.titulo}
                    {!p.ativo && <span className="cp-inativa"> · inativa</span>}
                  </td>
                  <td className="num">v{p.versao_atual?.versao ?? '—'}</td>
                  <td>
                    <div className="cp-adesao">
                      <div className="cp-adesao-track">
                        <div className="cp-adesao-fill" style={{ width: `${pct}%` }} />
                      </div>
                      <span className="num">
                        {aceitaram}/{total} · {pct}%
                      </span>
                    </div>
                  </td>
                  <td>
                    {pend.length === 0 ? (
                      <span className="cp-ok-txt">Todos aceitaram</span>
                    ) : (
                      <SmallButton tone="reject" onClick={() => setPendentesDe(p)}>
                        Ver pendentes ({pend.length})
                      </SmallButton>
                    )}
                  </td>
                  {ehRh && (
                    <td>
                      <div className="act">
                        <SmallButton tone="approve" onClick={() => abrirVersao(p)}>
                          Publicar nova versão
                        </SmallButton>
                        <SmallButton tone="approve" onClick={() => abrirEdicao(p)}>
                          <Pencil size={12} /> Editar
                        </SmallButton>
                      </div>
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </Table>
        <p className="priv-note">
          Publicar uma nova versão nunca sobrescreve a anterior: o histórico completo fica
          preservado e cada aceite antigo continua apontando para a versão que foi lida.
        </p>
      </Block>

      <Block
        number={<FileCheck2 size={15} />}
        title="Log de aceites"
        subtitle="Registro imutável: colaborador, versão, data/hora e hash do conteúdo aceito"
        headerRight={<RestrictedBadge>Acesso restrito ao RH/C-Level</RestrictedBadge>}
        className="mt-4"
      >
        <div className="cp-gestao">
          <Button variant="sec" onClick={exportarCsv} disabled={aceites.length === 0}>
            <Download size={16} /> Baixar CSV
          </Button>
        </div>
        <Table>
          <thead>
            <tr>
              <th>Colaborador</th>
              <th>Política</th>
              <th>Versão</th>
              <th>Data/hora</th>
              <th>Hash (SHA-256)</th>
            </tr>
          </thead>
          <tbody>
            {carregando && <EsqueletoDeTabela colunas={5} rotulo="Carregando a trilha…" />}
            {!carregando && aceites.length === 0 && (
              <tr>
                <td colSpan={5} style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}>
                  Nenhum aceite registrado até o momento.
                </td>
              </tr>
            )}
            {aceites.map((a) => (
              <tr key={a.id}>
                <td>{nomes[a.user_id] ?? '—'}</td>
                <td>{tituloDaPolitica[a.politica_id] ?? '—'}</td>
                <td className="num">v{a.versao ?? '—'}</td>
                <td className="num">{formatarDataHora(a.aceito_em)}</td>
                <td>
                  <code className="cp-hash" title={a.hash_sha256 ?? undefined}>
                    {hashResumido(a.hash_sha256)}
                  </code>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
        <p className="priv-note">
          A tabela de aceites é protegida por trigger no banco: UPDATE e DELETE são bloqueados
          para qualquer papel — inclusive administradores. O hash SHA-256 prova o conteúdo aceito.
        </p>
      </Block>

      {/* Pendentes de uma política */}
      <Modal
        open={pendentesDe != null}
        title="Aceites pendentes"
        subtitle={
          pendentesDe
            ? `${pendentesDe.titulo} · v${pendentesDe.versao_atual?.versao ?? '—'}`
            : undefined
        }
        onClose={() => setPendentesDe(null)}
      >
        {pendentesDe && (
          <ul className="cp-pend-list">
            {pendentesDaPolitica(pendentesDe).map((perfil) => (
              <li key={perfil.id}>
                <b>{perfil.nome ?? '—'}</b>
                {perfil.setor && <span> · {perfil.setor}</span>}
              </li>
            ))}
          </ul>
        )}
      </Modal>

      {/* Nova política */}
      <Modal
        open={novaAberta}
        title="Nova política"
        subtitle="Cria a política e publica a 1ª versão (hash calculado automaticamente)"
        onClose={fecharModais}
      >
        <div className="grid">
          <Field label="Chave" required hint="· slug estável, ex.: home-office">
            <input
              value={form.chave}
              onChange={(e) => setForm({ ...form, chave: e.target.value })}
              placeholder="home-office"
            />
          </Field>
          <Field label="Categoria">
            <input
              value={form.categoria}
              onChange={(e) => setForm({ ...form, categoria: e.target.value })}
              placeholder="Pessoas & ambiente"
            />
          </Field>
        </div>
        <div className="f full" style={{ marginTop: 14 }}>
          <label>
            Título <span className="req">*</span>
          </label>
          <input
            value={form.titulo}
            onChange={(e) => setForm({ ...form, titulo: e.target.value })}
            placeholder="Política de…"
          />
        </div>
        <label className="cp-check">
          <input
            type="checkbox"
            checked={form.obrigatoria}
            onChange={(e) => setForm({ ...form, obrigatoria: e.target.checked })}
          />
          Aceite obrigatório para todo o time
        </label>
        {camposVersao}
        {novaAberta && erro && <p className="login-err">{erro}</p>}
        <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <Button variant="sec" onClick={fecharModais}>
            Cancelar
          </Button>
          <Button
            variant="pri"
            disabled={salvando}
            onClick={() =>
              void salvar(
                '/api/compliance/politicas',
                'POST',
                {
                  chave: form.chave,
                  titulo: form.titulo,
                  categoria: form.categoria || null,
                  obrigatoria: form.obrigatoria,
                  versao: form.versao,
                  vigencia: form.vigencia || null,
                  conteudo: form.conteudo,
                  resumo: form.resumo || null,
                  termo: form.termo || null,
                },
                'Política criada e 1ª versão publicada.',
              )
            }
          >
            {salvando ? 'Salvando…' : 'Criar política'}
          </Button>
        </div>
      </Modal>

      {/* Publicar nova versão */}
      <Modal
        open={versaoDe != null}
        title="Publicar nova versão"
        subtitle={
          versaoDe
            ? `${versaoDe.titulo} · versão atual v${versaoDe.versao_atual?.versao ?? '—'}. Todos precisarão reaceitar.`
            : undefined
        }
        onClose={fecharModais}
      >
        {camposVersao}
        {versaoDe != null && erro && <p className="login-err">{erro}</p>}
        <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <Button variant="sec" onClick={fecharModais}>
            Cancelar
          </Button>
          <Button
            variant="pri"
            disabled={salvando}
            onClick={() =>
              versaoDe &&
              void salvar(
                `/api/compliance/politicas/${versaoDe.id}/versao`,
                'POST',
                {
                  versao: form.versao,
                  vigencia: form.vigencia || null,
                  conteudo: form.conteudo,
                  resumo: form.resumo || null,
                  termo: form.termo || null,
                },
                'Nova versão publicada — o histórico e os aceites anteriores ficam preservados.',
              )
            }
          >
            {salvando ? 'Publicando…' : 'Publicar versão'}
          </Button>
        </div>
      </Modal>

      {/* Editar metadados */}
      <Modal
        open={editando != null}
        title="Editar metadados"
        subtitle="Título, categoria, obrigatoriedade e ativação — o conteúdo só muda publicando nova versão"
        onClose={fecharModais}
      >
        <div className="f full">
          <label>
            Título <span className="req">*</span>
          </label>
          <input value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} />
        </div>
        <div className="f full" style={{ marginTop: 14 }}>
          <label>Categoria</label>
          <input
            value={form.categoria}
            onChange={(e) => setForm({ ...form, categoria: e.target.value })}
          />
        </div>
        <label className="cp-check">
          <input
            type="checkbox"
            checked={form.obrigatoria}
            onChange={(e) => setForm({ ...form, obrigatoria: e.target.checked })}
          />
          Aceite obrigatório para todo o time
        </label>
        <label className="cp-check">
          <input
            type="checkbox"
            checked={form.ativo}
            onChange={(e) => setForm({ ...form, ativo: e.target.checked })}
          />
          Política ativa (visível para aceite)
        </label>
        {editando != null && erro && <p className="login-err">{erro}</p>}
        <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <Button variant="sec" onClick={fecharModais}>
            Cancelar
          </Button>
          <Button
            variant="pri"
            disabled={salvando}
            onClick={() =>
              editando &&
              void salvar(
                `/api/compliance/politicas/${editando.id}`,
                'PUT',
                {
                  titulo: form.titulo,
                  categoria: form.categoria || null,
                  obrigatoria: form.obrigatoria,
                  ativo: form.ativo,
                },
                'Metadados da política atualizados.',
              )
            }
          >
            {salvando ? 'Salvando…' : 'Salvar'}
          </Button>
        </div>
      </Modal>
    </>
  )
}
