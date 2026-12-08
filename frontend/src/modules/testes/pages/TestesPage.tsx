import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { rotuloDoColaborador } from '../../../shared/lib/pessoas'
import type { CSSProperties } from 'react'
import {
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Clock,
  Link2,
  ListChecks,
  Sparkles,
  Trash2,
} from 'lucide-react'
import {
  Block,
  Button,
  EsqueletoDePilha,
  Field,
  PageHead,
  Pill,
  Select,
  SmallButton,
  Tag,
  Toast,
} from '../../../shared/components'
import { useDocumentTitle } from '../../../shared/hooks'
import { supabase } from '../../../shared/services/supabaseClient'
import { apiFetch } from '../../../shared/services/api'
import { useAuth } from '../../auth/useAuth'
import AbaAnexarTeste from '../components/AbaAnexarTeste'
import AbaSolides from '../components/AbaSolides'
import { ResultadoView } from '../components/ResultadoView'
import {
  ANIMAL,
  LIKERT_LABELS,
  PROFILE_INFO,
  TESTE_IDS,
  TESTS,
  calcular,
  formatarData,
  headline,
  linkPublicoDoTeste,
  modo,
  solidesParaResultado,
} from '../lib'
import type {
  CompiladoDoTime,
  PerfilResumo,
  Respostas,
  Resultado,
  ResultadoCompilado,
  ResultadosMapa,
  SolidesPerfil,
  TesteId,
  TesteResultadoRow,
} from '../lib'

type Aba = 'meus' | 'comp' | 'anexar' | 'solides'

/** Módulo Testes comportamentais: Perfil (IBC), DISC, 16 Tipos e IE. */
export default function TestesPage() {
  useDocumentTitle('Testes comportamentais')
  const { role, session } = useAuth()
  const meuId = session?.user.id ?? ''
  const ehRh = role === 'rh' || role === 'cfo'
  // Lançar resultado é do RH só — a rota é requireRole('rh'). O C-Level vê,
  // mas não lança, como na importação do Sólides.
  const podeAnexar = role === 'rh'

  const [aba, setAba] = useState<Aba>('meus')
  const [linhas, setLinhas] = useState<TesteResultadoRow[]>([])
  const [solides, setSolides] = useState<SolidesPerfil[]>([])
  const [perfis, setPerfis] = useState<PerfilResumo[]>([])
  const [toastMsg, setToastMsg] = useState('')
  const toastTimer = useRef<number | undefined>(undefined)

  const avisar = useCallback((msg: string) => {
    setToastMsg(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3200)
  }, [])

  /** Leituras via supabase (anon key): o RLS limita ao próprio + liderados + RH. */
  const recarregar = useCallback(async () => {
    const [resTestes, resSolides, resPerfis] = await Promise.all([
      supabase.from('teste_resultados').select('*').order('updated_at', { ascending: false }),
      supabase.from('solides_perfil').select('*'),
      supabase.from('profiles').select('id, nome, setor, papel, gestor_id').order('nome'),
    ])
    setLinhas((resTestes.data ?? []) as TesteResultadoRow[])
    setSolides((resSolides.data ?? []) as SolidesPerfil[])
    setPerfis((resPerfis.data ?? []) as PerfilResumo[])
  }, [])

  useEffect(() => {
    void recarregar()
    return () => window.clearTimeout(toastTimer.current)
  }, [recarregar])

  return (
    <div className="wrap">
      <PageHead
        title="Testes comportamentais"
        subtitle="Perfil Comportamental (IBC), DISC, 16 Tipos e Inteligência Emocional. Você responde, e o compilado alimenta o PDI e fica visível para todos. Teste feito fora do portal, o RH anexa ao PDI."
      />

      <div className="ftabs">
        <button
          type="button"
          className={`gtab ${aba === 'meus' ? 'active' : ''}`.trim()}
          onClick={() => setAba('meus')}
        >
          Meus testes
        </button>
        <button
          type="button"
          className={`gtab ${aba === 'comp' ? 'active' : ''}`.trim()}
          onClick={() => setAba('comp')}
        >
          Resultados &amp; compilado
        </button>
        {podeAnexar && (
          <button
            type="button"
            className={`gtab ${aba === 'anexar' ? 'active' : ''}`.trim()}
            onClick={() => setAba('anexar')}
          >
            Anexar testes
          </button>
        )}
        {/* O Sólides é aplicado PELO RH, não autorrespondido: a aba só
            existe para quem pode aplicar. */}
        {ehRh && (
          <button
            type="button"
            className={`gtab ${aba === 'solides' ? 'active' : ''}`.trim()}
            onClick={() => setAba('solides')}
          >
            Importar Sólides
          </button>
        )}
      </div>

      {aba === 'meus' && (
        <AbaMeusTestes
          meuId={meuId}
          linhas={linhas}
          solides={solides}
          recarregar={recarregar}
          avisar={avisar}
        />
      )}
      {aba === 'comp' && (
        <AbaCompilado meuId={meuId} ehRh={ehRh} recarregarMeus={recarregar} avisar={avisar} />
      )}

      {aba === 'anexar' && podeAnexar && (
        <AbaAnexarTeste perfis={perfis} avisar={avisar} />
      )}

      {aba === 'solides' && ehRh && (
        <AbaSolides avisar={avisar} recarregarTestes={recarregar} />
      )}

      <Toast show={toastMsg !== ''}>{toastMsg}</Toast>
    </div>
  )
}

/* ───────────────────────────── Aba Meus testes ─────────────────────────── */

interface AbaMeusProps {
  meuId: string
  linhas: TesteResultadoRow[]
  solides: SolidesPerfil[]
  recarregar: () => Promise<void>
  avisar: (msg: string) => void
}

function AbaMeusTestes({ meuId, linhas, solides, recarregar, avisar }: AbaMeusProps) {
  const [rodando, setRodando] = useState<TesteId | null>(null)
  const [respostas, setRespostas] = useState<Respostas>([])
  const [resultadoView, setResultadoView] = useState<{ teste: TesteId; res: Resultado } | null>(null)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  const minhas = useMemo(() => {
    const mapa: Partial<Record<TesteId, TesteResultadoRow>> = {}
    for (const l of linhas) if (l.user_id === meuId) mapa[l.teste] = l
    return mapa
  }, [linhas, meuId])

  const meuSolides = useMemo(() => solides.find((s) => s.user_id === meuId) ?? null, [solides, meuId])

  function iniciar(teste: TesteId) {
    setErro('')
    setResultadoView(null)
    setRespostas(Array<number | null>(TESTS[teste].q.length).fill(null))
    setRodando(teste)
  }

  function voltar() {
    setRodando(null)
    setResultadoView(null)
    setErro('')
  }

  function responder(indice: number, valor: number) {
    setRespostas((atual) => atual.map((r, i) => (i === indice ? valor : r)))
  }

  /** Calcula com as funções do lib e persiste via backend (upsert por teste). */
  async function concluir() {
    if (rodando == null) return
    setErro('')
    if (respostas.some((r) => r == null)) {
      setErro('Responda todas as questões para ver o resultado.')
      return
    }
    const res = calcular(rodando, respostas)
    setSalvando(true)
    try {
      await apiFetch('/api/testes/resultado', {
        method: 'POST',
        body: JSON.stringify({
          teste: rodando,
          respostas: Object.fromEntries(respostas.map((v, i) => [String(i), v])),
          resultado: res,
        }),
      })
      avisar('Resultado salvo. Ele entra no seu compilado, visível para todos os colaboradores.')
      setResultadoView({ teste: rodando, res })
      setRodando(null)
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar o resultado.')
    } finally {
      setSalvando(false)
    }
  }

  /* Runner (questionário) no lugar dos cards. */
  if (rodando != null) {
    const t = TESTS[rodando]
    return (
      <Block
        number={<ListChecks size={15} />}
        title={t.name}
        subtitle={t.tag}
        headerRight={
          <Button variant="ghost" onClick={voltar}>
            <ArrowLeft size={15} /> Voltar
          </Button>
        }
      >
        <p className="priv-note" style={{ margin: '0 0 6px' }}>
          {t.fmt === 'forced'
            ? 'Em cada questão, escolha a opção que MAIS combina com você.'
            : 'Marque o quanto você concorda com cada afirmação.'}
        </p>

        {t.fmt === 'forced'
          ? t.q.map(({ enunciado, opcoes }, qi) => (
              <div className="quiz-q" key={qi}>
                <div className="qt">
                  {qi + 1}. {enunciado}
                </div>
                {opcoes.map(([texto], oi) => (
                  <label className={`opt ${respostas[qi] === oi ? 'sel' : ''}`.trim()} key={oi}>
                    <input
                      type="radio"
                      name={`q${qi}`}
                      checked={respostas[qi] === oi}
                      onChange={() => responder(qi, oi)}
                    />
                    <span>{texto}</span>
                  </label>
                ))}
              </div>
            ))
          : t.q.map(([texto], qi) => (
              <div className="quiz-q" key={qi}>
                <div className="qt">
                  {qi + 1}. {texto}
                </div>
                <div className="likert">
                  {LIKERT_LABELS.map((rotulo, li) => (
                    <label key={rotulo}>
                      <input
                        type="radio"
                        name={`q${qi}`}
                        checked={respostas[qi] === li + 1}
                        onChange={() => responder(qi, li + 1)}
                      />
                      <span>{rotulo}</span>
                    </label>
                  ))}
                </div>
              </div>
            ))}

        {erro && <p className="login-err">{erro}</p>}
        <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end' }}>
          <Button variant="pri" disabled={salvando} onClick={() => void concluir()}>
            {salvando ? 'Salvando…' : 'Ver resultado'}
          </Button>
        </div>
      </Block>
    )
  }

  /* Resultado recém-concluído no lugar dos cards. */
  if (resultadoView != null) {
    const t = TESTS[resultadoView.teste]
    return (
      <Block
        number={<BarChart3 size={15} />}
        title={`${t.name} · resultado`}
        subtitle={t.tag}
        headerRight={
          <Button variant="ghost" onClick={voltar}>
            <ArrowLeft size={15} /> Voltar aos testes
          </Button>
        }
      >
        <ResultadoView teste={resultadoView.teste} res={resultadoView.res} />
        <p className="priv-note">
          Resultado guardado no seu compilado, visível para todos os colaboradores.
        </p>
      </Block>
    )
  }

  /* Cards dos 4 testes + Profile (Sólides). */
  return (
    <>
      <div className="tcards">
        {TESTE_IDS.map((k) => {
          const t = TESTS[k]
          const feito = minhas[k]
          return (
            <div className="tcard" key={k} style={{ '--tc-cor': t.color } as CSSProperties}>
              <div className="tc-topo">
                <div className="tc-ic" style={{ background: t.color }}>
                  <BarChart3 />
                </div>
                {/* Título e, embaixo, o NOME do teste na etiqueta — o mesmo
                    par do card do Profile, logo abaixo. Sem a etiqueta o card
                    dizia só "IE · domínios de Goleman", e não "Inteligência
                    Emocional": quem procura o teste pelo nome não o achava. */}
                <div className="tc-titulos">
                  <h3>{t.tag}</h3>
                  <span className="tc-tag">{t.name}</span>
                </div>
              </div>
              <p className="tc-desc">{t.desc}</p>
              {feito ? (
                <div className="tc-done">
                  <CheckCircle2 size={13} />{' '}
                  {feito.origem === 'rh' ? 'Lançado pelo RH em' : 'Realizado em'}{' '}
                  {formatarData(feito.updated_at)}
                </div>
              ) : (
                <div className="tc-pending">
                  <Clock size={13} /> Não realizado
                </div>
              )}
              <div className="tc-acoes">
                <Button variant={feito ? 'sec' : 'pri'} className="tc-btn" onClick={() => iniciar(k)}>
                  {feito ? 'Refazer' : 'Fazer teste'}
                </Button>
                <Button
                  variant="ghost"
                  className="tc-btn"
                  aria-label="Copiar link público"
                  title="Copiar o link para quem não tem conta no portal responder este teste"
                  onClick={() => {
                    void navigator.clipboard.writeText(linkPublicoDoTeste(k))
                    avisar('Link copiado. Quem abrir responde sem login, informando nome e e-mail.')
                  }}
                >
                  <Link2 size={14} /> Link
                </Button>
              </div>
            </div>
          )
        })}

        {/* Profile (Sólides Profiler) — aplicado pelo RH, não autorrespondido. */}
        <div className="tcard" style={{ '--tc-cor': PROFILE_INFO.color } as CSSProperties}>
          <div className="tc-topo">
            <div className="tc-ic" style={{ background: PROFILE_INFO.color }}>
              <BarChart3 />
            </div>
            <div className="tc-titulos">
              <h3>{PROFILE_INFO.tag}</h3>
              <span className="tc-tag">{PROFILE_INFO.name}</span>
            </div>
          </div>
          <p className="tc-desc">{PROFILE_INFO.desc}</p>
          {meuSolides ? (
            <>
              <div className="tc-done">
                <CheckCircle2 size={13} /> Perfil {meuSolides.perfil ?? '—'}
                {meuSolides.perfil != null && ANIMAL[meuSolides.perfil] != null && (
                  <> · {ANIMAL[meuSolides.perfil].e} {ANIMAL[meuSolides.perfil].n}</>
                )}
              </div>
              <p className="tc-ext">
                Atualizado em {formatarData(meuSolides.atualizado_em)} · veja o radar na aba
                “Resultados &amp; compilado”.
              </p>
            </>
          ) : (
            <div className="tc-acoes">
              <Pill variant="draft">Aplicado via Sólides · pendente</Pill>
            </div>
          )}
        </div>
      </div>
      <p className="priv-note">
        Refazer um teste sobrescreve o resultado anterior. O compilado e os gráficos ficam visíveis
        para todos os colaboradores; os testes que o RH anexa, só no seu PDI — para você, seu líder
        direto e o RH/C-Level.
      </p>
    </>
  )
}

/* ─────────────────────── Aba Resultados & compilado ────────────────────── */

interface AbaCompProps {
  meuId: string
  /** RH e C-Level excluem o resultado de qualquer pessoa; os demais, só o próprio. */
  ehRh: boolean
  /** A aba Meus testes lê direto do banco; excluir aqui precisa refletir lá. */
  recarregarMeus: () => Promise<void>
  avisar: (msg: string) => void
}

/**
 * O compilado de QUALQUER colaborador, para QUALQUER colaborador (28/09/2026).
 *
 * Lê de `GET /api/testes/compilado`, e não do banco: o RLS de `teste_resultados`,
 * `solides_perfil` e `profiles` continua dono / líder / RH. Abrir o RLS
 * entregaria as respostas brutas e o laudo, e a decisão foi abrir o compilado
 * e os gráficos — o recorte que o backend devolve.
 */
function AbaCompilado({ meuId, ehRh, recarregarMeus, avisar }: AbaCompProps) {
  const [dados, setDados] = useState<CompiladoDoTime | null>(null)
  const [alvoId, setAlvoId] = useState(meuId)
  const [erro, setErro] = useState('')
  const [agindo, setAgindo] = useState(false)

  const carregar = useCallback(async () => {
    try {
      setDados(await apiFetch<CompiladoDoTime>('/api/testes/compilado'))
      setErro('')
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar os resultados.')
    }
  }, [])

  useEffect(() => {
    void carregar()
  }, [carregar])

  const pessoas = dados?.pessoas ?? []
  const dono = pessoas.find((p) => p.id === alvoId)

  const doAlvo = useMemo(() => {
    const mapa: Partial<Record<TesteId, ResultadoCompilado>> = {}
    for (const l of dados?.resultados ?? []) {
      if (l.user_id === alvoId && l.resultado != null) mapa[l.teste] = l
    }
    return mapa
  }, [dados, alvoId])

  const solidesAlvo = useMemo(
    () => dados?.solides.find((s) => s.user_id === alvoId) ?? null,
    [dados, alvoId],
  )

  /** Mapa de lentes para o compilado (testes + Profile/Sólides). */
  const mapa = useMemo(() => {
    const r: ResultadosMapa = {}
    const perfil = doAlvo.perfil?.resultado
    const disc = doAlvo.disc?.resultado
    const mbti = doAlvo.mbti?.resultado
    const ie = doAlvo.ie?.resultado
    if (perfil?.chart === 'radar') r.perfil = perfil
    if (disc?.chart === 'radar') r.disc = disc
    if (mbti?.chart === 'bipolar') r.mbti = mbti
    if (ie?.chart === 'radar') r.ie = ie
    const profile = solidesParaResultado(solidesAlvo)
    if (profile) r.profile = profile
    return r
  }, [doAlvo, solidesAlvo])

  const compilado = useMemo(() => modo(mapa), [mapa])
  const feitos = TESTE_IDS.filter((k) => doAlvo[k] != null)
  const temLente = feitos.length > 0 || mapa.profile != null

  async function excluir(id: string) {
    setErro('')
    setAgindo(true)
    try {
      await apiFetch(`/api/testes/resultado/${id}`, { method: 'DELETE' })
      avisar('Resultado excluído.')
      await Promise.all([carregar(), recarregarMeus()])
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível excluir o resultado.')
    } finally {
      setAgindo(false)
    }
  }

  return (
    <>
      <Block
        number={<ListChecks size={15} />}
        title="Resultados por colaborador"
        subtitle="O compilado e os gráficos são visíveis para todos."
        headerRight={<Tag>Visível para todos</Tag>}
      >
        <div className="grid">
          <Field label="Colaborador" htmlFor="comp-colaborador">
            <Select
              id="comp-colaborador"
              value={alvoId}
              onChange={setAlvoId}
              opcoes={pessoas.map((p) => ({
                valor: p.id,
                label: p.id === meuId ? `${rotuloDoColaborador(p)} (você)` : rotuloDoColaborador(p),
              }))}
              buscavel
              placeholderDaBusca="Pesquisar pelo nome…"
              vazioDaBusca="Nenhum colaborador com esse nome."
            />
          </Field>
          <Field label="Lentes concluídas">
            <div className="ro val">
              <b>
                {temLente
                  ? [
                      ...feitos.map((k) => TESTS[k].name),
                      ...(mapa.profile ? [PROFILE_INFO.name] : []),
                    ].join(' · ')
                  : 'nenhuma'}
              </b>
            </div>
          </Field>
        </div>
      </Block>

      {erro && (
        <p className="login-err" style={{ marginTop: 12 }}>
          {erro}
        </p>
      )}

      {dados == null && erro === '' ? (
        <EsqueletoDePilha quantidade={2} altura={220} rotulo="Carregando os resultados…" />
      ) : !temLente ? (
        <Block
          number={<Sparkles size={15} />}
          title="Comportamento esperado (compilado)"
          subtitle="Triangulação das lentes comportamentais"
          className="mt-4"
        >
          <p className="priv-note" style={{ marginTop: 0 }}>
            {alvoId === meuId
              ? 'Você ainda não fez nenhum teste. Responda na aba “Meus testes” para gerar o compilado.'
              : `${dono?.nome ?? 'Este colaborador'} ainda não tem nenhum teste.`}
          </p>
        </Block>
      ) : (
        <Block
          number={<Sparkles size={15} />}
          title="Comportamento esperado (compilado)"
          subtitle={`Triangulação de ${feitos.length + (mapa.profile ? 1 : 0)} lente(s) concluída(s)`}
          headerRight={<Tag>Alimenta o PDI</Tag>}
          className="mt-4"
        >
          <p className="comp-title">Modo operante</p>
          <p className="comp-texto">
            {compilado.frases.join(' ')}
            {compilado.foco && (
              <>
                {' '}
                <b>Foco de desenvolvimento:</b> {compilado.foco}.
              </>
            )}
          </p>
          {compilado.sintese.length > 0 && (
            <p className="priv-note">
              Síntese de {compilado.sintese.join(' · ')}. Alimenta as metas comportamentais do PDI.
            </p>
          )}
        </Block>
      )}

      {mapa.profile != null && (
        <Block
          number={<BarChart3 size={15} />}
          title={`${PROFILE_INFO.name} (Sólides Profiler)`}
          subtitle={headline('profile', mapa.profile)}
          headerRight={<Tag>{PROFILE_INFO.tag}</Tag>}
          className="mt-4"
        >
          <ResultadoView teste="profile" res={mapa.profile} />
        </Block>
      )}

      {feitos.map((k) => {
        const linha = doAlvo[k]
        if (linha?.resultado == null) return null
        const podeExcluir = alvoId === meuId || ehRh
        const acoes = podeExcluir ? (
          <SmallButton tone="reject" disabled={agindo} onClick={() => void excluir(linha.id)}>
            <Trash2 size={13} /> Excluir
          </SmallButton>
        ) : undefined
        return (
          <Block
            key={k}
            number={<BarChart3 size={15} />}
            title={TESTS[k].name}
            subtitle={`${headline(k, linha.resultado)} · ${linha.origem === 'rh' ? 'lançado pelo RH' : 'realizado'} em ${formatarData(linha.updated_at)}`}
            headerRight={acoes}
            className="mt-4"
          >
            <ResultadoView teste={k} res={linha.resultado} />
          </Block>
        )
      })}
    </>
  )
}
