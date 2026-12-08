import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { rotuloDoColaborador } from '../../../shared/lib/pessoas'
import { Download, Sparkles } from 'lucide-react'
import {
  Button,
  Esqueleto,
  EsqueletoDePilha,
  Field,
  PageHead,
  Tag,
  Toast,
} from '../../../shared/components'
import { useDocumentTitle } from '../../../shared/hooks'
import { nomeCurto } from '../../../shared/lib/nomes'
import { supabase } from '../../../shared/services/supabaseClient'
import { useAuth } from '../../auth/useAuth'
import { buildSVG, carregarLogoDataUrl, downloadFoto, downloadPNG } from '../svg'
import type { TipoArte } from '../svg'
import { carregarFoto, diaMesLabel, mesDiaDeIso } from '../lib'
import type { Colaborador, FichaRow, PerfilRow } from '../lib'

type Aba = 'welcome' | 'birthday' | 'ascensao' | 'fotos'

const ABAS: { id: Aba; label: string }[] = [
  { id: 'welcome', label: 'Boas-vindas' },
  { id: 'birthday', label: 'Aniversariantes' },
  { id: 'ascensao', label: 'Em ascensão' },
  { id: 'fotos', label: 'Fotos Colaboradores' },
]

/** Quantos admitidos recentes aparecem na galeria de boas-vindas. */
const RECENTES_MAX = 12

/** '2026-07-28' → '28/07/2026' (sem passar por Date, evita fuso). */
function formatarDataIso(iso: string | null): string {
  if (!iso) return ''
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

/** Arte "Em ascensão" gerada manualmente (novo cargo digitado pelo RH). */
interface ArteAscensao {
  id: string
  novoCargo: string
}

/**
 * Módulo Criativos: artes de RH no padrão visual da BRL (boas-vindas,
 * aniversariantes do mês e em ascensão) geradas 100% no cliente (SVG → PNG),
 * mais o acervo de fotos dos colaboradores. Acesso restrito a RH/C-Level.
 */
export default function CriativosPage() {
  useDocumentTitle('Criativos')
  const { role } = useAuth()
  const ehRh = role === 'rh'

  const [aba, setAba] = useState<Aba>('welcome')
  const [ativos, setAtivos] = useState<Colaborador[] | null>(null)
  const [erro, setErro] = useState('')
  const [logo, setLogo] = useState<string | null>(null)

  // Gerações manuais (sem persistência — somem ao sair da página).
  const [geradosWelcome, setGeradosWelcome] = useState<string[]>([])
  const [geradosAscensao, setGeradosAscensao] = useState<ArteAscensao[]>([])
  const [selWelcome, setSelWelcome] = useState('')
  const [selAscensao, setSelAscensao] = useState('')
  const [novoCargo, setNovoCargo] = useState('')

  const [toastMsg, setToastMsg] = useState('')
  const toastTimer = useRef<number | undefined>(undefined)

  const avisar = useCallback((msg: string) => {
    setToastMsg(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3200)
  }, [])

  // Logo BRL como dataURL (uma vez): evita canvas "tainted" no download em PNG.
  useEffect(() => {
    let ativo = true
    carregarLogoDataUrl()
      .then((data) => {
        if (ativo) setLogo(data)
      })
      .catch(() => {
        if (ativo) setErro('Não foi possível carregar o logo da BRL.')
      })
    return () => {
      ativo = false
    }
  }, [])

  /** Leituras via supabase (anon key): o RLS limita profiles/fichas/desligamentos a RH/C-Level. */
  const recarregar = useCallback(async () => {
    const [perfisRes, fichasRes, desligRes] = await Promise.all([
      supabase.from('profiles').select('id, nome, cargo, setor, data_contrato').order('nome'),
      supabase.from('fichas').select('user_id, nascimento, foto_path'),
      supabase.from('desligamentos').select('user_id'),
    ])
    if (perfisRes.error || fichasRes.error || desligRes.error) {
      setErro('Não foi possível carregar os colaboradores.')
      setAtivos([])
      return
    }
    const fichasPorId = new Map<string, FichaRow>()
    for (const f of (fichasRes.data ?? []) as FichaRow[]) fichasPorId.set(f.user_id, f)
    const desligados = new Set(
      ((desligRes.data ?? []) as { user_id: string }[]).map((d) => d.user_id),
    )
    // ATIVO = sem linha em `desligamentos`; junta a ficha por id = user_id.
    const lista: Colaborador[] = ((perfisRes.data ?? []) as PerfilRow[])
      .filter((p) => !desligados.has(p.id))
      .map((p) => {
        const ficha = fichasPorId.get(p.id)
        return {
          id: p.id,
          nome: p.nome ?? '—',
          cargo: p.cargo,
          setor: p.setor,
          data_contrato: p.data_contrato,
          nascimento: ficha?.nascimento ?? null,
          foto_path: ficha?.foto_path ?? null,
        }
      })
    setErro('')
    setAtivos(lista)
  }, [])

  useEffect(() => {
    void recarregar()
    return () => window.clearTimeout(toastTimer.current)
  }, [recarregar])

  const porId = useMemo(() => {
    const mapa = new Map<string, Colaborador>()
    for (const c of ativos ?? []) mapa.set(c.id, c)
    return mapa
  }, [ativos])

  /* ─────────── Boas-vindas: gerados manualmente + admitidos recentes ─────────── */

  const cardsWelcome = useMemo(() => {
    const lista = ativos ?? []
    const recentes = lista
      .filter((c) => c.data_contrato != null)
      .sort((a, b) => (b.data_contrato ?? '').localeCompare(a.data_contrato ?? ''))
      .slice(0, RECENTES_MAX)
    const manuais = geradosWelcome
      .map((id) => porId.get(id))
      .filter((c): c is Colaborador => c != null)
    const jaListados = new Set(manuais.map((c) => c.id))
    return [...manuais, ...recentes.filter((c) => !jaListados.has(c.id))]
  }, [ativos, geradosWelcome, porId])

  function gerarWelcome() {
    if (!selWelcome) {
      avisar('Selecione o colaborador.')
      return
    }
    setGeradosWelcome((prev) => [selWelcome, ...prev.filter((id) => id !== selWelcome)])
    const nome = porId.get(selWelcome)?.nome ?? ''
    avisar(`Arte de boas-vindas gerada para ${nome}.`)
  }

  /* ──────────────── Aniversariantes do mês corrente (por dia) ────────────────── */

  const aniversariantes = useMemo(() => {
    const mesCorrente = new Date().getMonth() + 1
    return (ativos ?? [])
      .filter((c) => c.nascimento != null && mesDiaDeIso(c.nascimento).mes === mesCorrente)
      .sort((a, b) => mesDiaDeIso(a.nascimento as string).dia - mesDiaDeIso(b.nascimento as string).dia)
  }, [ativos])

  /* ─────────────────────── Em ascensão (gerador manual) ──────────────────────── */

  function gerarAscensao() {
    if (!selAscensao) {
      avisar('Selecione o colaborador.')
      return
    }
    if (!novoCargo.trim()) {
      avisar('Informe o novo cargo.')
      return
    }
    const cargo = novoCargo.trim()
    setGeradosAscensao((prev) => [
      { id: selAscensao, novoCargo: cargo },
      ...prev.filter((a) => a.id !== selAscensao),
    ])
    setNovoCargo('')
    const nome = porId.get(selAscensao)?.nome ?? ''
    avisar(`Arte de ascensão gerada para ${nome}.`)
  }

  /* ─────────────────────────── Acervo de fotos ───────────────────────────────── */

  const comFoto = useMemo(() => (ativos ?? []).filter((c) => c.foto_path != null), [ativos])

  const carregando = ativos == null || logo == null

  return (
    <div className="wrap">
      <PageHead
        title="Criativos"
        subtitle="Artes de RH no padrão visual da BRL: boas-vindas para novos colaboradores, aniversariantes do mês e colaboradores em ascensão. Baixe cada arte em imagem para publicar."
        right={ehRh ? <Tag>Visão do RH</Tag> : <Tag>Visão do C-Level</Tag>}
      />

      <div className="cr-tabs">
        {ABAS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`cr-tab ${aba === t.id ? 'active' : ''}`.trim()}
            onClick={() => setAba(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {erro && (
        <p className="login-err" style={{ marginBottom: 12 }}>
          {erro}
        </p>
      )}
      {carregando && !erro && (
        <>
          <Esqueleto altura={56} radius={10} style={{ marginBottom: 12 }} />
          <EsqueletoDePilha quantidade={1} altura={320} rotulo="Carregando colaboradores…" />
        </>
      )}

      {!carregando && aba === 'welcome' && (
        <>
          <div className="cr-genbar">
            <Field label="Gerar boas-vindas para" htmlFor="crGenW">
              <select id="crGenW" value={selWelcome} onChange={(e) => setSelWelcome(e.target.value)}>
                <option value="">Selecionar colaborador…</option>
                {(ativos ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {rotuloDoColaborador(c)}
                  </option>
                ))}
              </select>
            </Field>
            <Button variant="sec" onClick={gerarWelcome}>
              <Sparkles size={16} /> Gerar arte
            </Button>
            <span className="cr-note">Admitidos recentes aparecem automaticamente.</span>
          </div>
          {cardsWelcome.length === 0 ? (
            <div className="cr-empty">
              Nenhum colaborador com data de contrato ainda. Gere uma arte manualmente acima.
            </div>
          ) : (
            <div className="cr-gallery">
              {cardsWelcome.map((c) => (
                <CardArte
                  key={c.id}
                  tipo="welcome"
                  userId={c.id}
                  nome={c.nome}
                  cargo={c.cargo ?? ''}
                  meta={`Boas-vindas${c.cargo ? ` · ${c.cargo}` : ''}${c.data_contrato ? ` · ${formatarDataIso(c.data_contrato)}` : ''}`}
                  pref="Boas-vindas"
                  logo={logo as string}
                  avisar={avisar}
                />
              ))}
            </div>
          )}
        </>
      )}

      {!carregando && aba === 'birthday' && (
        <>
          <p className="cr-intro">
            Aniversariantes do mês — arte gerada automaticamente para cada colaborador ativo que faz
            aniversário no mês corrente.
          </p>
          {aniversariantes.length === 0 ? (
            <div className="cr-empty">Nenhum aniversariante neste mês.</div>
          ) : (
            <div className="cr-gallery">
              {aniversariantes.map((c) => (
                <CardArte
                  key={c.id}
                  tipo="birthday"
                  userId={c.id}
                  nome={c.nome}
                  cargo=""
                  meta={`Aniversário dia ${diaMesLabel(c.nascimento as string)}`}
                  pref="Aniversario"
                  logo={logo as string}
                  avisar={avisar}
                />
              ))}
            </div>
          )}
        </>
      )}

      {!carregando && aba === 'ascensao' && (
        <>
          <div className="cr-genbar">
            <Field label="Colaborador" htmlFor="crGenA">
              <select
                id="crGenA"
                value={selAscensao}
                onChange={(e) => setSelAscensao(e.target.value)}
              >
                <option value="">Selecionar colaborador…</option>
                {(ativos ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {rotuloDoColaborador(c)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Novo cargo" htmlFor="crGenACargo">
              <input
                id="crGenACargo"
                type="text"
                placeholder="Ex.: Coordenadora de Consultoria"
                value={novoCargo}
                onChange={(e) => setNovoCargo(e.target.value)}
              />
            </Field>
            <Button variant="sec" onClick={gerarAscensao}>
              <Sparkles size={16} /> Gerar arte
            </Button>
            <span className="cr-note">Sem histórico — a arte existe só nesta tela.</span>
          </div>
          {geradosAscensao.length === 0 ? (
            <div className="cr-empty">
              Nenhuma arte de ascensão ainda. Selecione o colaborador, informe o novo cargo e clique
              em Gerar arte.
            </div>
          ) : (
            <div className="cr-gallery">
              {geradosAscensao.map((a) => {
                const c = porId.get(a.id)
                if (!c) return null
                return (
                  <CardArte
                    key={a.id}
                    tipo="ascensao"
                    userId={c.id}
                    nome={c.nome}
                    cargo={a.novoCargo}
                    meta={`Em ascensão · ${a.novoCargo}`}
                    pref="Em ascensao"
                    logo={logo as string}
                    avisar={avisar}
                  />
                )
              })}
            </div>
          )}
        </>
      )}

      {!carregando && aba === 'fotos' && (
        <>
          <p className="cr-intro">
            Acervo de fotos dos colaboradores ativos. Sempre que uma foto é anexada na ficha de
            Cadastro, o colaborador entra automaticamente neste acervo.{' '}
            <b>{comFoto.length}</b> colaborador{comFoto.length === 1 ? '' : 'es'} com foto.
          </p>
          {comFoto.length === 0 ? (
            <div className="cr-empty">
              Nenhuma foto anexada ainda. Anexe a foto de um colaborador na ficha (módulo Cadastro,
              botão Anexar foto) e ele aparece aqui automaticamente.
            </div>
          ) : (
            <div className="cr-facervo">
              {comFoto.map((c) => (
                <CardFoto key={c.id} colaborador={c} avisar={avisar} />
              ))}
            </div>
          )}
        </>
      )}

      <Toast show={toastMsg !== ''}>{toastMsg}</Toast>
    </div>
  )
}

/* ─────────────────────────────── Card de arte ──────────────────────────────── */

/**
 * Card de UMA arte: prévia do SVG (a foto chega async como dataURL — enquanto
 * carrega, o template mostra as iniciais) + botão de download em PNG.
 */
function CardArte({
  tipo,
  userId,
  nome,
  cargo,
  meta,
  pref,
  logo,
  avisar,
}: {
  tipo: TipoArte
  userId: string
  nome: string
  cargo: string
  meta: string
  pref: string
  logo: string
  avisar: (msg: string) => void
}) {
  const [foto, setFoto] = useState<string | null>(null)
  const [baixando, setBaixando] = useState(false)

  useEffect(() => {
    let ativo = true
    void carregarFoto(userId, 'arte').then((data) => {
      if (ativo) setFoto(data)
    })
    return () => {
      ativo = false
    }
  }, [userId])

  const svg = useMemo(() => buildSVG(tipo, nome, cargo, logo, foto), [tipo, nome, cargo, logo, foto])

  async function baixar() {
    setBaixando(true)
    try {
      await downloadPNG(tipo, nome, cargo, pref, foto)
      avisar(`Imagem baixada, ${nome}.`)
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível gerar a imagem.')
    } finally {
      setBaixando(false)
    }
  }

  return (
    <div className="cr-card">
      {/* SVG gerado localmente a partir de dados do banco (nunca HTML de usuário). */}
      <div className="cr-prev" dangerouslySetInnerHTML={{ __html: svg }} />
      <b>{nomeCurto(nome)}</b>
      <span className="cr-meta">{meta}</span>
      <div className="cr-acts">
        <Button variant="pri" disabled={baixando} onClick={() => void baixar()}>
          <Download size={16} /> {baixando ? 'Gerando…' : 'Baixar imagem'}
        </Button>
      </div>
    </div>
  )
}

/* ─────────────────────────────── Card de foto ──────────────────────────────── */

/** Card do acervo: a foto original (dataURL via signed URL) + nome/cargo + download. */
function CardFoto({
  colaborador,
  avisar,
}: {
  colaborador: Colaborador
  avisar: (msg: string) => void
}) {
  const [foto, setFoto] = useState<string | null>(null)

  useEffect(() => {
    let ativo = true
    void carregarFoto(colaborador.id).then((data) => {
      if (ativo) setFoto(data)
    })
    return () => {
      ativo = false
    }
  }, [colaborador.id])

  async function baixar() {
    try {
      downloadFoto(colaborador.nome, await carregarFoto(colaborador.id, 'original'))
      avisar(`Foto baixada, ${colaborador.nome}.`)
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível baixar a foto.')
    }
  }

  return (
    <figure className="cr-fcard">
      <div className="cr-fimg">
        {foto != null && (
          <img src={foto} alt={colaborador.nome} loading="lazy" decoding="async" />
        )}
      </div>
      <figcaption>
        <b>{nomeCurto(colaborador.nome)}</b>
        <span>{colaborador.cargo ?? 'Cargo não informado'}</span>
      </figcaption>
      <button type="button" className="cr-fdl" onClick={() => void baixar()}>
        <Download size={15} /> Baixar foto
      </button>
    </figure>
  )
}
