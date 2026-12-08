import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  Award,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Gauge,
  HeartPulse,
  Lock,
  Network,
  PieChart,
  Plus,
  Send,
  ShieldAlert,
  SlidersHorizontal,
  Target,
  Users,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import {
  Block,
  Button,
  Esqueleto,
  EsqueletoDePilha,
  Field,
  PageHead,
  Pill,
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
  DIMS,
  DIM_BY,
  PERGUNTAS,
  POLOS,
  SCALE,
  SETORES,
  STATUS_PLANO_LABEL,
  STATUS_PLANO_PILL,
  VINCULOS_AUTOAVALIACAO,
  VINCULO_LABEL,
  analisarAutoavaliacao,
  classify,
  fatiasDaPizza,
  formatarData,
  formatarMedia,
  pct,
  respostasDosItens,
  somarPolaridade,
  textoDaPergunta,
} from '../lib'
import type {
  Agregado,
  AgregadoPergunta,
  AgregadoPerguntaSetor,
  AnaliseAutoavaliacao,
  Ciclo,
  ContagemPolaridade,
  DimKey,
  FatiaPizza,
  Frequencia,
  MeuResultado,
  Polaridade,
  PlanoAcao,
  StatusPlano,
  Vinculo,
} from '../lib'

type Aba = 'fatores' | 'aval' | 'panorama' | 'painel'

/** Ícone de cada dimensão de risco (espelha o protótipo). */
const DIM_ICON: Record<DimKey, LucideIcon> = {
  demanda: Gauge,
  controle: SlidersHorizontal,
  apoio: Users,
  reconhecimento: Award,
  assedio: ShieldAlert,
  equilibrio: HeartPulse,
}

/** Módulo NR-1 · Saúde & riscos psicossociais: autoavaliação anônima + gestão. */
export default function Nr1Page() {
  useDocumentTitle('NR-1 · Saúde psicossocial')
  const { role, session } = useAuth()
  const meuId = session?.user.id ?? ''
  const podePanorama = role === 'lider' || role === 'rh' || role === 'cfo'
  const podePainel = role === 'rh' || role === 'cfo'

  const [aba, setAba] = useState<Aba>('fatores')
  const [ciclos, setCiclos] = useState<Ciclo[]>([])
  const [toastMsg, setToastMsg] = useState('')
  const toastTimer = useRef<number | undefined>(undefined)

  const avisar = useCallback((msg: string) => {
    setToastMsg(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3200)
  }, [])

  /** Ciclos são públicos dentro da empresa (RLS select true). */
  const recarregarCiclos = useCallback(async () => {
    const { data } = await supabase
      .from('nr1_ciclos')
      .select('id, titulo, status, data_abertura, data_fechamento, created_at')
      .order('data_abertura', { ascending: false })
    setCiclos((data ?? []) as Ciclo[])
  }, [])

  useEffect(() => {
    void recarregarCiclos()
    return () => window.clearTimeout(toastTimer.current)
  }, [recarregarCiclos])


  const cicloAberto = ciclos.find((c) => c.status === 'aberto') ?? null

  return (
    <div className="wrap">
      <PageHead
        title="NR-1 · Saúde & riscos psicossociais"
        subtitle="Gestão dos riscos psicossociais do trabalho na BRL Educação, conforme a atualização da NR-1. Autoavaliação anônima do time e plano de ação do RH."
      />

      <div className="ftabs">
        <button
          type="button"
          className={`gtab ${aba === 'fatores' ? 'active' : ''}`.trim()}
          onClick={() => setAba('fatores')}
        >
          Fatores de risco
        </button>
        <button
          type="button"
          className={`gtab ${aba === 'aval' ? 'active' : ''}`.trim()}
          onClick={() => setAba('aval')}
        >
          Autoavaliação
        </button>
        {podePanorama && (
          <button
            type="button"
            className={`gtab ${aba === 'panorama' ? 'active' : ''}`.trim()}
            onClick={() => setAba('panorama')}
          >
            Panorama
          </button>
        )}
        {podePainel && (
          <button
            type="button"
            className={`gtab ${aba === 'painel' ? 'active' : ''}`.trim()}
            onClick={() => setAba('painel')}
          >
            Painel & plano de ação
          </button>
        )}
      </div>


      {aba === 'fatores' && <AbaFatores />}
      {aba === 'aval' && (
        <AbaAutoavaliacao meuId={meuId} ciclos={ciclos} ciclo={cicloAberto} avisar={avisar} />
      )}
      {aba === 'panorama' && podePanorama && <AbaPanorama ciclos={ciclos} />}
      {aba === 'painel' && podePainel && (
        <AbaPainel
          ehRh={role === 'rh'}
          ciclos={ciclos}
          recarregarCiclos={recarregarCiclos}
          avisar={avisar}
        />
      )}

      <Toast show={toastMsg !== ''}>{toastMsg}</Toast>
    </div>
  )
}

/* ─────────────────────────── Aba Fatores de risco ──────────────────────── */

function AbaFatores() {
  return (
    <Block
      number={<ShieldAlert size={15} />}
      title="As 6 dimensões de risco psicossocial"
      subtitle="O que a BRL avalia e os sinais de alerta de cada dimensão"
      headerRight={<Tag>Visível a todos</Tag>}
    >
      <p className="nr1-intro">
        Os riscos psicossociais são aspectos da organização e das relações de trabalho que, quando
        mal geridos, aumentam a chance de estresse, adoecimento mental e afastamentos. A BRL avalia
        seis dimensões. Cada uma tem sinais de alerta que o líder e o RH devem acompanhar.
      </p>
      <div className="nr1-dims">
        {DIMS.map((dim) => {
          const Icon = DIM_ICON[dim.k]
          return (
            <div key={dim.k} className={`nr1-dim ${dim.sensivel ? 'sens' : ''}`.trim()}>
              <h4>
                <span className="nr1-dim-ic">
                  <Icon size={17} />
                </span>
                {dim.titulo}
              </h4>
              <p>{dim.descricao}</p>
              <div className="nr1-sinais">
                <b>Sinais de alerta:</b> {dim.sinais}
              </div>
            </div>
          )
        })}
      </div>
    </Block>
  )
}

/* ─────────────────────────── Aba Autoavaliação ─────────────────────────── */

/**
 * Os cinco passos do que acontece com a resposta, na ordem em que acontecem.
 *
 * O número exibido sai do índice, e não de um campo: numerar à mão sobrevive
 * mal à inserção de um passo no meio.
 */
const PASSOS: { titulo: string; descricao: string }[] = [
  {
    titulo: 'Fica anônimo',
    descricao:
      'Guardamos só o setor e o vínculo, nunca o seu nome. O RH enxerga apenas os totais.',
  },
  {
    titulo: 'Resultado na hora',
    descricao:
      'Assim que envia, você vê o seu nível de risco por dimensão — e ele fica guardado aqui, só para você, para reler quando quiser.',
  },
  {
    titulo: 'RH consolida e age',
    descricao:
      'As respostas viram uma matriz de risco e um plano de ação com responsáveis e prazos.',
  },
  {
    titulo: 'Assédio é prioridade',
    descricao:
      'Qualquer sinal de assédio ou violência vai na hora, com sigilo, ao canal de denúncia. Tolerância zero.',
  },
  {
    titulo: 'A empresa responde',
    descricao:
      'Comunicamos o que vai mudar e repetimos a avaliação para acompanhar a melhora.',
  },
]

/**
 * O caminho da resposta, do envio ao plano de ação.
 *
 * Existe para responder à pergunta que faz alguém desistir no meio do
 * questionário — "para onde isso vai?". Por isso o anonimato é o primeiro
 * passo: é a dúvida que pesa na hora de responder.
 */
interface AbaAutoavaliacaoProps {
  meuId: string
  /** Todos os ciclos, para nomear o resultado guardado de um ciclo já encerrado. */
  ciclos: Ciclo[]
  /** O ciclo ABERTO, se houver — é nele que se responde. */
  ciclo: Ciclo | null
  avisar: (msg: string) => void
}

/**
 * O conteúdo inteiro da aba: a orientação, o card do que acontece depois e o
 * questionário — os três no mesmo lugar, porque os três são esta aba.
 */
function AbaAutoavaliacao({ meuId, ciclos, ciclo, avisar }: AbaAutoavaliacaoProps) {
  /** null = ainda carregando a resposta de "já respondi este ciclo?". */
  const [jaRespondeu, setJaRespondeu] = useState<boolean | null>(null)
  const [setor, setSetor] = useState('')
  const [vinculo, setVinculo] = useState<Vinculo | ''>('')
  /** Índice da afirmação → posição na escala (1–5). */
  const [respostas, setRespostas] = useState<Record<number, number>>({})
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  /**
   * A análise das 18 respostas que ACABARAM de ser enviadas.
   *
   * Vive só nesta sessão de tela, e não tem como ser diferente: a resposta é
   * gravada sem identidade, então não existe consulta que devolva "as minhas
   * respostas" depois. Quem sair da página e voltar cai no agradecimento —
   * é o preço do anonimato, e o texto do resultado avisa isso enquanto ele
   * está na tela.
   */
  const [analise, setAnalise] = useState<AnaliseAutoavaliacao | null>(null)

  /**
   * Os resultados que esta pessoa já tem guardados (migration 0096).
   *
   * `null` = ainda carregando. A consulta vai direto ao Supabase com a anon
   * key, sem passar pelo backend: a RLS de `nr1_meu_resultado` tem uma policy
   * só, `user_id = auth.uid()`, então o banco já devolve apenas as linhas de
   * quem está pedindo. Uma rota de API aqui seria uma rota capaz de devolver o
   * resultado de outra pessoa se alguém errasse o filtro.
   *
   * O `.eq('user_id', meuId)` é redundante com a RLS e fica assim mesmo, como
   * em `nr1_participacao`: a intenção da consulta tem que ser legível sem
   * depender de saber a policy de cor.
   */
  const [guardados, setGuardados] = useState<MeuResultado[] | null>(null)
  /** Ciclo escolhido no seletor; '' = o mais recente. */
  const [cicloDoResultado, setCicloDoResultado] = useState('')

  const recarregarGuardados = useCallback(async () => {
    if (!meuId) {
      setGuardados([])
      return
    }
    const { data } = await supabase
      .from('nr1_meu_resultado')
      .select('ciclo_id, itens, created_at')
      .eq('user_id', meuId)
      .order('created_at', { ascending: false })
    setGuardados((data ?? []) as MeuResultado[])
  }, [meuId])

  useEffect(() => {
    void recarregarGuardados()
  }, [recarregarGuardados])

  // "Já respondi este ciclo?" — a policy de `nr1_participacao` só devolve a
  // PRÓPRIA linha, então nem esta consulta enxerga quem mais respondeu.
  useEffect(() => {
    let ativo = true
    if (!ciclo || !meuId) {
      setJaRespondeu(null)
      return
    }
    supabase
      .from('nr1_participacao')
      .select('id')
      .eq('ciclo_id', ciclo.id)
      .eq('user_id', meuId)
      .maybeSingle()
      .then(({ data }) => {
        if (ativo) setJaRespondeu(data != null)
      })
    return () => {
      ativo = false
    }
  }, [ciclo, meuId])

  async function enviar() {
    setErro('')
    if (!setor) {
      setErro('Selecione sua área / setor antes de enviar.')
      return
    }
    if (!vinculo) {
      setErro('Selecione o seu vínculo antes de enviar.')
      return
    }
    if (Object.keys(respostas).length < PERGUNTAS.length) {
      setErro(`Responda todas as ${PERGUNTAS.length} afirmações antes de enviar.`)
      return
    }
    setEnviando(true)
    try {
      /*
       * Vai o RÓTULO, não o número. A coluna do banco é o enum `nr1_frequencia`
       * (0091) com estes mesmos cinco textos, então o que está gravado se lê sem
       * legenda — e um valor fora da escala é recusado pelo Postgres, não aceito
       * em silêncio.
       *
       * As médias por dimensão NÃO são enviadas: o servidor as calcula a partir
       * daqui. Mandá-las prontas deixaria o índice de risco de um ciclo inteiro
       * na mão do navegador.
       */
      const escolhidas: Frequencia[] = PERGUNTAS.map((_, i) => SCALE[respostas[i] - 1])
      await apiFetch('/api/nr1/responder', {
        method: 'POST',
        body: JSON.stringify({
          setor: setor === 'Prefiro não informar' ? null : setor,
          vinculo,
          respostas: escolhidas,
        }),
      })
      setJaRespondeu(true)
      // A análise é feita DEPOIS do envio dar certo, e não antes: mostrar o
      // resultado de uma resposta que não foi gravada seria a pior das duas
      // saídas — a pessoa sai achando que participou.
      setAnalise(analisarAutoavaliacao(respostas))
      // E recarrega o guardado, para que a lista do seletor já inclua este
      // ciclo se a pessoa navegar sem recarregar a página.
      void recarregarGuardados()
      avisar('Autoavaliação registrada de forma anônima. Obrigado por contribuir!')
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível enviar a autoavaliação.')
    } finally {
      setEnviando(false)
    }
  }

  /*
   * O questionário sai numa variável, e não em `return` adiantado, porque os
   * três estados sem formulário (sem ciclo, já respondeu, carregando) trocam
   * SÓ esta parte: a orientação e o card do que acontece depois continuam na
   * tela nos quatro casos. Um `if (!ciclo) return <Block/>` levaria os dois
   * junto.
   */
  /*
   * O resultado a mostrar, e de onde ele vem.
   *
   * Duas fontes, nesta ordem: o envio que acabou de acontecer (instantâneo, sem
   * ida ao servidor) e, na falta dele, o guardado do ciclo escolhido no
   * seletor. As duas passam pela MESMA `analisarAutoavaliacao` — o relido não
   * tem cálculo próprio, senão viraria uma segunda fórmula capaz de divergir da
   * primeira em silêncio.
   */
  const lista = guardados ?? []
  const guardadoEscolhido =
    cicloDoResultado !== ''
      ? lista.find((g) => g.ciclo_id === cicloDoResultado)
      : // Sem escolha explícita, o mais recente — a consulta já vem ordenada.
        lista[0]

  const resultado: { analise: AnaliseAutoavaliacao; ciclo: Ciclo | null; quando?: string } | null =
    analise != null
      ? { analise, ciclo }
      : guardadoEscolhido != null
        ? {
            analise: analisarAutoavaliacao(respostasDosItens(guardadoEscolhido.itens)),
            ciclo: ciclos.find((c) => c.id === guardadoEscolhido.ciclo_id) ?? null,
            quando: guardadoEscolhido.created_at,
          }
        : null

  let questionario: ReactNode

  if (analise != null) {
    // Acabou de responder: o formulário sai, e o resultado (abaixo) entra no
    // lugar dele.
    questionario = null
  } else if (!ciclo) {
    // Sem ciclo aberto. Só vale dizer isso a quem NÃO tem resultado guardado —
    // para quem tem, o bloco do resultado abaixo já ocupa a tela, e um card de
    // "nada por aqui" em cima dele seria ruído.
    questionario =
      resultado != null ? null : (
        <Block
          number={<ClipboardList size={15} />}
          title="Autoavaliação"
          subtitle="Nenhum ciclo aberto no momento"
        >
          <div className="nr1-empty">
            Não há ciclo de autoavaliação aberto no momento. Quando o RH abrir um novo ciclo, o
            questionário aparece aqui.
          </div>
        </Block>
      )
  } else if (jaRespondeu && resultado != null) {
    // Já respondeu ESTE ciclo e o resultado está guardado: nada a dizer aqui.
    questionario = null
  } else if (jaRespondeu) {
    questionario = (
      <Block
        number={<CheckCircle2 size={15} />}
        title="Autoavaliação"
        subtitle={`Ciclo "${ciclo.titulo}"`}
      >
        <div className="nr1-empty">
          Você já respondeu este ciclo — obrigado por contribuir! Suas respostas foram registradas
          de forma anônima e entram apenas nos totais agregados.
        </div>
      </Block>
    )
  } else if (jaRespondeu == null) {
    // Ainda carregando o "já respondi?" — evita piscar as 18 afirmações na tela
    // de quem já respondeu.
    questionario = (
      <Block number={<ClipboardList size={15} />} title="Autoavaliação" subtitle="Carregando…">
        {/* Setor e as primeiras afirmações: a silhueta do formulário que vem.
            O esqueleto também é o que impede o pulo de "uma linha" para uma
            tela de 18 perguntas. */}
        <Esqueleto altura={40} radius={9} style={{ marginBottom: 14 }} />
        <EsqueletoDePilha quantidade={4} altura={64} rotulo="Carregando a autoavaliação…" />
      </Block>
    )
  } else {
    questionario = (
      <Block
        number={<ClipboardList size={15} />}
        title={`Autoavaliação — ${ciclo.titulo}`}
        subtitle="18 afirmações, uma resposta cada"
        headerRight={<Tag>Anônima</Tag>}
      >
        <div className="grid">
          <Field label="Sua área / setor" htmlFor="nr1-setor" required>
            <select id="nr1-setor" value={setor} onChange={(e) => setSetor(e.target.value)}>
              <option value="">Selecione…</option>
              {SETORES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Seu vínculo" htmlFor="nr1-vinculo" required>
            <select
              id="nr1-vinculo"
              value={vinculo}
              onChange={(e) => setVinculo(e.target.value as Vinculo | '')}
            >
              <option value="">Selecione…</option>
              {VINCULOS_AUTOAVALIACAO.map((v) => (
                <option key={v} value={v}>
                  {VINCULO_LABEL[v]}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div style={{ marginTop: 18 }}>
          {PERGUNTAS.map((q, i) => (
            <div key={q.t} className={`nr1-q ${q.sens ? 'nr1-q-sens' : ''}`.trim()}>
              <div className="nr1-q-cat">{DIM_BY[q.d].titulo}</div>
              <p id={`nr1-q-${i}`}>
                {i + 1}. {q.t}
              </p>
              <div className="nr1-scale" role="radiogroup" aria-labelledby={`nr1-q-${i}`}>
                {SCALE.map((label, j) => {
                  const valor = j + 1
                  const marcada = respostas[i] === valor
                  return (
                    <button
                      key={label}
                      type="button"
                      role="radio"
                      aria-checked={marcada}
                      className={marcada ? 'on' : ''}
                      onClick={() => setRespostas((r) => ({ ...r, [i]: valor }))}
                    >
                      {label}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>

        {erro && <p className="login-err">{erro}</p>}

        <div className="nr1-submit-bar">
          <Button variant="pri" onClick={() => void enviar()} disabled={enviando}>
            <Send size={16} /> {enviando ? 'Enviando…' : 'Enviar autoavaliação'}
          </Button>
          <span className="nr1-priv">
            <Lock size={15} /> Anônimo. Nenhum nome é registrado com as respostas.
          </span>
        </div>
      </Block>
    )
  }

  return (
    <>
      <p className="nr1-intro">
        Responda pensando nas <b>últimas 4 semanas</b>. Não existe resposta certa ou errada: o
        objetivo é entender como está o ambiente para cuidarmos dele. As respostas são{' '}
        <b>anônimas e agregadas</b>, o RH vê apenas os totais por setor e dimensão, nunca
        respostas individuais.
      </p>
      {/* <section> com `aria-labelledby`, e não <div>: o card é uma parte
          nomeada da página, e assim quem navega por landmarks chega nele
          pelo título. */}
      <section className="nr1-depois" aria-labelledby="nr1-depois-titulo">
        <h2 className="nr1-depois-titulo" id="nr1-depois-titulo">
          <Network size={17} aria-hidden />
          O que acontece depois que você responde
        </h2>

    
        <ol className="nr1-passos">
          {PASSOS.map((passo, i) => (
            <li key={passo.titulo} className="nr1-passo">
              <span className="nr1-passo-num" aria-hidden>
                {i + 1}
              </span>
              <div className="nr1-passo-texto">
                <h3>{passo.titulo}</h3>
                <p>{passo.descricao}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {questionario}

      {/*
        O seletor só aparece com DOIS ou mais resultados guardados. Com um, ele
        seria um campo de escolha única — ocupa espaço e não escolhe nada.
      */}
      {analise == null && lista.length > 1 && (
        <div className="grid" style={{ marginTop: 18 }}>
          <Field label="Ver o resultado de" htmlFor="nr1-meu-ciclo">
            <select
              id="nr1-meu-ciclo"
              value={cicloDoResultado === '' ? (lista[0]?.ciclo_id ?? '') : cicloDoResultado}
              onChange={(e) => setCicloDoResultado(e.target.value)}
            >
              {lista.map((g) => (
                <option key={g.ciclo_id} value={g.ciclo_id}>
                  {ciclos.find((c) => c.id === g.ciclo_id)?.titulo ?? 'Ciclo anterior'} ·{' '}
                  {formatarData(g.created_at.slice(0, 10))}
                </option>
              ))}
            </select>
          </Field>
        </div>
      )}

      {resultado != null && (
        <ResultadoPessoal
          analise={resultado.analise}
          ciclo={resultado.ciclo}
          quando={resultado.quando}
        />
      )}
    </>
  )
}

/* ─────────────── O resultado pessoal, logo depois do envio ──────────────── */

function ResultadoPessoal({
  analise,
  ciclo,
  quando,
}: {
  analise: AnaliseAutoavaliacao
  ciclo: Ciclo | null
  /** Quando a resposta foi enviada — só nos resultados relidos do banco. */
  quando?: string
}) {
  const { principal, faixaGeral, overall, dims, alertaAssedio } = analise

  return (
    <Block
      number={<Target size={15} />}
      title="Seu resultado"
      subtitle={
        ciclo
          ? `Ciclo "${ciclo.titulo}" — suas 18 respostas ponderadas nas 6 dimensões`
          : 'Suas 18 respostas ponderadas nas 6 dimensões'
      }
      headerRight={<Tag>Só você vê</Tag>}
    >
      <p className="nr1-res-ok">
        <CheckCircle2 size={15} aria-hidden />
        <span>
          Resposta registrada de forma anônima — obrigado por contribuir!
          {quando ? ' Enviada em ' : ' '}
          {quando ? <b>{formatarData(quando.slice(0, 10))}</b> : null}
          {quando ? '. ' : ''}
          Este resultado <b>fica guardado e é só seu</b>: você pode voltar aqui quando quiser, de
          qualquer aparelho. O RH não tem acesso a ele — recebe apenas os totais do ciclo, sem
          nome.
        </span>
      </p>

      {principal != null ? (
        <div className={`nr1-dor ${principal.k === 'assedio' ? 'sens' : ''}`.trim()}>
          <span className="nr1-dor-rot">Dimensão com maior afinidade de dor</span>
          <h3 className="nr1-dor-nome">{principal.titulo}</h3>
          <p className="nr1-dor-desc">{DIM_BY[principal.k].descricao}</p>
          <div className="nr1-dor-nums">
            <div className="nr1-dor-num">
              <b style={{ color: principal.faixa.c }}>{formatarMedia(principal.media)}</b>
              <span>média das 3 afirmações (1 a 5)</span>
            </div>
            <div className="nr1-dor-num">
              <b style={{ color: principal.faixa.c }}>{principal.faixa.t}</b>
              <span>faixa de risco desta dimensão</span>
            </div>
            <div className="nr1-dor-num">
              <b>
                {principal.desvio > 0 ? '+' : ''}
                {formatarMedia(principal.desvio)}
              </b>
              <span>
                {principal.desvio > 0
                  ? 'acima da sua própria média geral'
                  : 'em relação à sua média geral'}
              </span>
            </div>
            <div className="nr1-dor-num">
              <b>{principal.itensAltos} de 3</b>
              <span>afirmações em “Frequentemente” ou “Sempre”</span>
            </div>
          </div>
          <p className="nr1-dor-sinais">
            <b>Sinais de alerta desta dimensão:</b> {DIM_BY[principal.k].sinais}
          </p>
        </div>
      ) : (
        <div className="nr1-dor nr1-dor-sem">
          <span className="nr1-dor-rot">Dimensão com maior afinidade de dor</span>
          <h3 className="nr1-dor-nome">Nenhuma dimensão em risco</h3>
         
          {/*
            Aqui o certo é NÃO apontar dimensão nenhuma. Com todas as médias na
            faixa baixa, a primeira do ranking é primeira por aritmética — e
            chamá-la de "a sua dor" inventaria um problema que a pessoa não
            relatou, num módulo de saúde mental.
          */}


          <p className="nr1-dor-desc">
            Nenhuma das seis dimensões chegou à faixa de risco moderado nas suas respostas. O
            ranking abaixo continua valendo como leitura relativa, mas não aponta um problema.
          </p>
        </div>
      )}

      {alertaAssedio && (
        <div className="nr1-res-assedio">
          <ShieldAlert size={17} aria-hidden />
          <div>
            <b>Você marcou assédio ou violência como algo frequente.</b> Isso é tratado com
            prioridade e sigilo, independentemente do resto do resultado. O{' '}
            <b>Canal de denúncia</b> do portal recebe relatos anônimos e o RH tem obrigação de
            apurar. Tolerância zero.
          </div>
        </div>
      )}

      <h3 className="nr1-sech">Seu índice geral e as seis dimensões</h3>
      <div className="nr1-res-geral">
        <b style={{ color: faixaGeral.c }}>{formatarMedia(overall)}</b>
        <span>
          Índice geral de 1 a 5 — risco <b style={{ color: faixaGeral.c }}>{faixaGeral.t.toLowerCase()}</b>.
          É a média das seis dimensões, a mesma conta que entra nos totais do ciclo.
        </span>
      </div>

      {/*
        Ordenadas da maior dor para a menor, e não na ordem fixa das dimensões:
        o ranking é a informação, e a lista já começa pela que foi destacada.
      */}
      <div className="nr1-bars">
        {dims.map((d) => (
          <BarraRisco key={d.k} label={d.titulo} media={d.media} />
        ))}
      </div>

      <p className="priv-note">
        A escala vai de 1 (“Nunca”) a 5 (“Sempre”) e mede a frequência do incômodo: quanto menor,
        melhor. As faixas são &lt;2,34 baixo · &lt;3,67 moderado · ≥3,67 alto — as mesmas que o RH
        usa na matriz do ciclo. Este resultado não é diagnóstico clínico; se algo aqui pesa no seu
        dia a dia, procure sua liderança ou o RH.
      </p>
    </Block>
  )
}

/** Linha de barra: rótulo + trilho colorido pela faixa + tag da classificação. */
function BarraRisco({ label, media }: { label: string; media: number | null }) {
  const faixa = classify(media)
  const largura = media != null ? Math.round((media / 5) * 100) : 0
  return (
    <div className="nr1-bar-row">
      <span className="nr1-bar-lbl">{label}</span>
      <div className="nr1-bar-track">
        <div className="nr1-bar-fill" style={{ width: `${largura}%`, background: faixa.c }} />
      </div>
      <span className="nr1-bar-tag" style={{ color: faixa.c }}>
        {media != null ? `${formatarMedia(media)} · ${faixa.t}` : faixa.t}
      </span>
    </div>
  )
}

/* ────────────── Carregamento do agregado (Panorama e Painel) ───────────── */

function useAgregado(cicloId: string | null) {
  const [agregado, setAgregado] = useState<Agregado | null>(null)
  const [erro, setErro] = useState('')
  const [carregando, setCarregando] = useState(false)

  useEffect(() => {
    let ativo = true
    if (!cicloId) {
      setAgregado(null)
      return
    }
    setCarregando(true)
    setErro('')
    apiFetch<Agregado>(`/api/nr1/agregado?ciclo=${encodeURIComponent(cicloId)}`)
      .then((dados) => {
        if (ativo) setAgregado(dados)
      })
      .catch((e) => {
        if (ativo) setErro(e instanceof Error ? e.message : 'Não foi possível carregar o agregado.')
      })
      .finally(() => {
        if (ativo) setCarregando(false)
      })
    return () => {
      ativo = false
    }
  }, [cicloId])

  return { agregado, erro, carregando, setAgregado }
}

/** Seletor de ciclo compartilhado entre Panorama e Painel. */
function SeletorCiclo({
  ciclos,
  cicloId,
  onChange,
}: {
  ciclos: Ciclo[]
  cicloId: string | null
  onChange: (id: string) => void
}) {
  return (
    <Field label="Ciclo">
      <select value={cicloId ?? ''} onChange={(e) => onChange(e.target.value)}>
        {ciclos.length === 0 && <option value="">Nenhum ciclo criado</option>}
        {ciclos.map((c) => (
          <option key={c.id} value={c.id}>
            {c.titulo} · {c.status === 'aberto' ? 'aberto' : 'encerrado'}
          </option>
        ))}
      </select>
    </Field>
  )
}

/* ────────────────────────────── Aba Panorama ───────────────────────────── */

function AbaPanorama({ ciclos }: { ciclos: Ciclo[] }) {
  const [cicloId, setCicloId] = useState<string | null>(null)
  const cicloSel = cicloId ?? ciclos[0]?.id ?? null
  const { agregado, erro, carregando } = useAgregado(cicloSel)

  const kpis = agregado?.kpis ?? null
  const faixaGeral = classify(kpis?.indice_medio ?? null)
  const mediaPorDim = useMemo(() => {
    const mapa = new Map<DimKey, { media: number; n: number }>()
    for (const linha of agregado?.dimensao ?? []) {
      mapa.set(linha.dimensao, { media: Number(linha.media), n: Number(linha.n) })
    }
    return mapa
  }, [agregado])

  return (
    <Block
      number={<BarChart3 size={15} />}
      title="Panorama do ciclo"
      subtitle="Totais agregados com k-anonimato — células com menos de 5 respostas são suprimidas"
      headerRight={<Tag>Visão da gestão</Tag>}
    >
      <div className="grid" style={{ marginBottom: 16 }}>
        <SeletorCiclo ciclos={ciclos} cicloId={cicloSel} onChange={setCicloId} />
      </div>

      {erro && <p className="login-err">{erro}</p>}
      {carregando && (
        <>
          <Esqueleto altura={76} radius={12} style={{ marginBottom: 12 }} />
          <EsqueletoDePilha quantidade={2} altura={200} rotulo="Carregando os agregados…" />
        </>
      )}

      {!carregando && !erro && cicloSel && kpis == null && (
        <div className="nr1-empty">
          Dados insuficientes (n&lt;5). Para proteger o anonimato, os agregados só aparecem quando
          o ciclo tem pelo menos 5 respostas.
        </div>
      )}

      {!carregando && kpis != null && (
        <>
          <div className="nr1-kpis">
            <div className="nr1-kpi">
              <b>{kpis.total}</b>
              <span>
                Autoavaliações respondidas · {kpis.total_participacao} participações registradas
              </span>
            </div>
            <div className="nr1-kpi">
              <b style={{ color: faixaGeral.c }}>
                {formatarMedia(kpis.indice_medio)}{' '}
                <span className="nr1-kpi-faixa" style={{ color: faixaGeral.c }}>
                  {faixaGeral.t}
                </span>
              </b>
              <span>Índice médio de risco psicossocial (1 a 5)</span>
            </div>
            <div className="nr1-kpi">
              <b>{kpis.n_alto}</b>
              <span>
                Pessoas em risco alto
                {kpis.n_assedio > 0 && ` · ${kpis.n_assedio} sinalizaram assédio/violência`}
              </span>
            </div>
            <div className="nr1-kpi">
              <b>{kpis.n_baixo}</b>
              <span>Pessoas em risco baixo · {kpis.n_moderado} em risco moderado</span>
            </div>
          </div>

          <h3 className="nr1-sech">Risco médio por dimensão</h3>
          <div className="nr1-bars">
            {DIMS.map((dim) => {
              const celula = mediaPorDim.get(dim.k)
              if (!celula) {
                return (
                  <div key={dim.k} className="nr1-bar-row">
                    <span className="nr1-bar-lbl">{dim.titulo}</span>
                    <span className="nr1-suprimido">dados insuficientes (n&lt;5)</span>
                    <span />
                  </div>
                )
              }
              return <BarraRisco key={dim.k} label={dim.titulo} media={celula.media} />
            })}
          </div>

          <p className="priv-note">
            Os totais saem de funções agregadas no banco: ninguém — nem o RH — consegue ler
            respostas individuais, e qualquer recorte com menos de 5 respostas é suprimido.
          </p>
        </>
      )}
    </Block>
  )
}

/* ──────────── Pizza de polaridade das 18 afirmações (Painel) ───────────── */

/** Id do `<pattern>` da hachura — fixo, porque só existe uma pizza na tela. */
const HACHURA = 'nr1-hachura-negativa'

/**
 * A pizza propriamente dita.
 *
 * `role="img"` com `aria-label` montado a partir dos números: o desenho é uma
 * imagem só, e sem o rótulo o leitor de tela anunciaria três `<circle>` sem
 * significado. A tabela ao lado repete tudo, então o rótulo é resumo, não a
 * única saída.
 *
 * A HACHURA NA FATIA NEGATIVA NÃO É ENFEITE: o verde e o vermelho da régua de
 * risco do módulo têm ΔE ≈ 4,9 em deuteranopia (medido), ou seja, quem tem
 * daltonismo vermelho-verde não separa "positiva" de "negativa" pela cor. A
 * textura é a segunda codificação que torna as duas distinguíveis — junto com
 * a porcentagem escrita dentro de cada fatia.
 */
function PizzaPolaridade({
  fatias,
  rotulo,
}: {
  fatias: FatiaPizza[]
  rotulo: string
}) {
  return (
    <svg viewBox="0 0 100 100" className="nr1-pizza" role="img" aria-label={rotulo}>
      <defs>
        <pattern
          id={HACHURA}
          width="7"
          height="7"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect width="7" height="7" fill={POLOS[2].cor} />
          <line x1="0" y1="0" x2="0" y2="7" stroke="rgba(255,255,255,.62)" strokeWidth="2.6" />
        </pattern>
      </defs>

      {fatias.map((f) => (
        <circle
          key={f.k}
          cx="50"
          cy="50"
          r="25"
          fill="none"
          stroke={f.k === 'negativa' ? `url(#${HACHURA})` : f.cor}
          strokeWidth="50"
          strokeDasharray={f.dash}
          strokeDashoffset={f.offset}
          transform="rotate(-90 50 50)"
        />
      ))}

      {/*
        O vão entre fatias vizinhas. Só é desenhado com 2 fatias ou mais: numa
        fatia única, a divisa é o começo dela consigo mesma e o traço apareceria
        como um risco solto cortando o disco.
      */}
      {fatias.length > 1 &&
        fatias.map((f) => (
          <line
            key={`divisa-${f.k}`}
            x1="50"
            y1="50"
            x2={f.inicioX}
            y2={f.inicioY}
            className="nr1-pizza-divisa"
          />
        ))}

      {fatias
        .filter((f) => f.cabeRotulo)
        .map((f) => (
          <text key={`rot-${f.k}`} x={f.x} y={f.y} className="nr1-pizza-rot">
            {f.pct}%
          </text>
        ))}
    </svg>
  )
}

/** Legenda: cor (com a textura na negativa), rótulo, degraus da escala e número. */
function LegendaPolaridade({
  contagem,
  total,
}: {
  contagem: ContagemPolaridade
  total: number
}) {
  const valor: Record<Polaridade, number> = {
    positiva: contagem.positivas,
    neutra: contagem.neutras,
    negativa: contagem.negativas,
  }
  return (
    <div className="nr1-pz-leg">
      {POLOS.map((p) => (
        <div className="nr1-pz-leg-i" key={p.k}>
          <span
            className={`nr1-pz-dot ${p.k === 'negativa' ? 'hach' : ''}`.trim()}
            style={{ background: p.cor }}
            aria-hidden
          />
          <div className="nr1-pz-leg-txt">
            <b>{p.rotulo}</b>
            <span>{p.degraus}</span>
          </div>
          <div className="nr1-pz-leg-num">
            <b>{pct(valor[p.k], total)}%</b>
            <span>{valor[p.k].toLocaleString('pt-BR')} resp.</span>
          </div>
        </div>
      ))}
    </div>
  )
}

/**
 * O bloco inteiro: seletor, pizza, legenda e a tabela das 18 afirmações.
 *
 * A PIZZA MOSTRA UM RECORTE POR VEZ (as 18 juntas, ou uma afirmação). Dezoito
 * pizzas lado a lado seriam ilegíveis — comparar ângulo entre gráficos é
 * justamente o que a pizza faz mal. Quem compara as 18 é a tabela abaixo, com
 * barras empilhadas de base comum, que é a forma certa para isso.
 *
 * TRÊS FATIAS, E NÃO DUAS. "Às vezes" é o meio da escala: jogá-lo em positiva
 * ou negativa inflaria um dos lados com resposta que ninguém deu, e deixá-lo de
 * fora sumiria com respostas reais do gráfico. O corte de três é o mesmo da
 * `nr1_kpis` (0018) e vem pronto do banco (0094).
 */
function BlocoPolaridade({
  linhas,
  porSetor,
}: {
  linhas: AgregadoPergunta[]
  porSetor: AgregadoPerguntaSetor[]
}) {
  /** '' = todos os setores juntos; senão, o nome do setor. */
  const [setor, setSetor] = useState('')
  /** '' = todas as 18 juntas; senão, o número da afirmação. */
  const [foco, setFoco] = useState('')

  /**
   * Os setores que aparecem no seletor, em ordem alfabética brasileira.
   *
   * Saem dos DADOS, e não da constante `SETORES` da lib: a lista da lib é o que
   * se oferece a quem responde, e um setor sem nenhuma resposta neste ciclo
   * viraria uma opção que só produz gráfico vazio.
   */
  const setores = useMemo(
    () =>
      [...new Set(porSetor.map((l) => l.setor))].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [porSetor],
  )

  /*
   * A base do gráfico: a interseção dos dois seletores.
   *
   * "Todos os setores" usa a função consolidada (0094/0095) em vez de somar os
   * setores aqui — o consolidado e o recorte precisam fechar, e duas contas em
   * lugares diferentes divergem cedo ou tarde.
   */
  const base: AgregadoPergunta[] =
    setor === '' ? linhas : porSetor.filter((l) => l.setor === setor)
  const escolhidas = foco === '' ? base : base.filter((l) => String(l.pergunta) === foco)

  const contagem = somarPolaridade(escolhidas)
  const fatias = fatiasDaPizza(contagem)
  const total = contagem.positivas + contagem.neutras + contagem.negativas

  /** Quantas PESSOAS estão por trás do recorte — não quantas respostas. */
  const respondentes = base[0]?.n ?? 0

  const rotuloSetor = setor === '' ? 'toda a empresa' : `o setor ${setor}`
  const rotuloPergunta =
    foco === '' ? `as ${base.length} afirmações` : `a afirmação ${foco}`
  const rotuloRecorte = `${rotuloPergunta} em ${rotuloSetor}`

  if (linhas.length === 0) {
    return (
      <div className="nr1-empty">
        Ninguém respondeu a autoavaliação neste ciclo ainda. O gráfico aparece a partir da
        primeira resposta.
      </div>
    )
  }

  return (
    <>
      {/*
        Abaixo de 5 respondentes este bloco DEIXA DE SER UM AGREGADO, e quem
        está lendo precisa saber disso antes de olhar os números — não depois.

        O aviso é POR RECORTE, e não só do ciclo: a empresa inteira pode ter 40
        respostas e o setor selecionado ter duas. Foi o recorte por setor que
        tornou esse caso comum, e é nele que o aviso mais importa.
      */}
      {respondentes > 0 && respondentes < 5 && (
        <div className="nr1-pz-aviso">
          <ShieldAlert size={17} aria-hidden />
          <div>
            <b>
              {respondentes === 1
                ? `Só uma pessoa respondeu ${setor === '' ? 'este ciclo' : `em ${setor}`}.`
                : `Apenas ${respondentes} pessoas responderam ${
                    setor === '' ? 'este ciclo' : `em ${setor}`
                  }.`}
            </b>{' '}
            Abaixo de cinco respostas o gráfico não protege mais o anonimato:{' '}
            {respondentes === 1
              ? 'o que está abaixo é a resposta dessa pessoa'
              : 'cada fatia é rastreável até um grupo pequeno o bastante para ser identificado'}
            , incluindo as afirmações de assédio. Trate esta tela como dado identificável e não a
            compartilhe fora do RH.
          </div>
        </div>
      )}

      {/*
        Os dois seletores lado a lado, e nesta ordem: primeiro ONDE, depois O
        QUÊ. É a ordem em que a pergunta se forma na cabeça de quem usa o
        painel ("como está o Comercial?" antes de "na afirmação 7?"), e é a que
        deixa o segundo seletor refinando o primeiro em vez do contrário.
      */}
      <div className="grid" style={{ marginBottom: 14 }}>
        <Field label="Setor" htmlFor="nr1-pz-setor">
          <select id="nr1-pz-setor" value={setor} onChange={(e) => setSetor(e.target.value)}>
            <option value="">Todos os setores</option>
            {setores.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Afirmação" htmlFor="nr1-pz-foco">
          <select id="nr1-pz-foco" value={foco} onChange={(e) => setFoco(e.target.value)}>
            <option value="">Todas as {linhas.length} afirmações</option>
            {linhas.map((l) => (
              <option key={l.pergunta} value={String(l.pergunta)}>
                {l.pergunta}. {textoDaPergunta(l.pergunta)}
              </option>
            ))}
          </select>
        </Field>
      </div>

      {/*
        Um setor pode não ter resposta para o recorte pedido — não acontece hoje
        (toda resposta preenche as 18 afirmações), mas acontece no dia em que o
        questionário aceitar pergunta opcional. Sem esta saída, a tela
        desenharia uma pizza vazia e um "0%" que parecem dado.
      */}
      {total === 0 ? (
        <div className="nr1-empty">
          Nenhuma resposta para {rotuloRecorte}.
        </div>
      ) : (
        <>
          <div className="nr1-pz">
            <div className="nr1-pz-graf">
              <PizzaPolaridade
                fatias={fatias}
                rotulo={
                  `Polaridade das respostas em ${rotuloRecorte}: ` +
                  POLOS.map((p) => {
                    const f = fatias.find((x) => x.k === p.k)
                    return `${p.rotulo} ${f?.pct ?? 0}%`
                  }).join(', ') +
                  `. Total de ${total} respostas.`
                }
              />
            </div>
            <div className="nr1-pz-lado">
              <div className="nr1-pz-hero">
                <b style={{ color: POLOS[2].cor }}>{pct(contagem.negativas, total)}%</b>
                <span>
                  das respostas em {rotuloRecorte} são <b>negativas</b> — a situação descrita
                  acontece com frequência ou sempre.
                </span>
              </div>
              <LegendaPolaridade contagem={contagem} total={total} />
              <p className="nr1-pz-base">
                Base: {total.toLocaleString('pt-BR')} respostas
                {foco === '' && ` (${base.length} afirmações × ${respondentes} pessoas)`}
                {foco !== '' && ` de ${respondentes} pessoas`}.
                {setor !== '' && ` Setor: ${setor}.`}
              </p>
            </div>
          </div>

          {foco !== '' && (
            <p className="nr1-pz-texto">
              <b>Afirmação {foco}.</b> “{textoDaPergunta(Number(foco))}”
            </p>
          )}
        </>
      )}

      <p className="priv-note">
        Positiva = “Nunca” ou “Raramente” · Neutra = “Às vezes” · Negativa = “Frequentemente” ou
        “Sempre”. As 18 afirmações são escritas no negativo, então responder “Nunca” é a resposta
        boa. As contagens saem de função agregada no banco, que continua sem devolver a resposta
        individual de ninguém — mas, diferente da matriz de risco acima, este bloco{' '}
        <b>não suprime recortes pequenos</b>: ele aparece a partir da primeira resposta, em
        qualquer setor.
      </p>
    </>
  )
}

/* ──────────────────────── Aba Painel & plano de ação ───────────────────── */

interface AbaPainelProps {
  ehRh: boolean
  ciclos: Ciclo[]
  recarregarCiclos: () => Promise<void>
  avisar: (msg: string) => void
}

function AbaPainel({ ehRh, ciclos, recarregarCiclos, avisar }: AbaPainelProps) {
  const [cicloId, setCicloId] = useState<string | null>(null)
  const cicloSel = cicloId ?? ciclos[0]?.id ?? null
  const { agregado, erro: erroAgregado, carregando } = useAgregado(cicloSel)

  const [novoTitulo, setNovoTitulo] = useState('')
  const [erroCiclo, setErroCiclo] = useState('')
  const [agindo, setAgindo] = useState(false)

  const [plano, setPlano] = useState<PlanoAcao[]>([])
  const [erroPlano, setErroPlano] = useState('')
  const [novaDim, setNovaDim] = useState<DimKey | ''>('')
  const [novaMedida, setNovaMedida] = useState('')
  const [novoResp, setNovoResp] = useState('')
  const [novoPrazo, setNovoPrazo] = useState('')

  /** Plano de ação: leitura direta do Supabase (RLS restringe a rh/cfo). */
  const recarregarPlano = useCallback(async () => {
    if (!cicloSel) {
      setPlano([])
      return
    }
    const { data } = await supabase
      .from('nr1_plano_acao')
      .select('*')
      .eq('ciclo_id', cicloSel)
      .order('created_at', { ascending: true })
    setPlano((data ?? []) as PlanoAcao[])
  }, [cicloSel])

  useEffect(() => {
    void recarregarPlano()
  }, [recarregarPlano])

  async function criarCiclo() {
    setErroCiclo('')
    if (!novoTitulo.trim()) {
      setErroCiclo('Informe o título do novo ciclo.')
      return
    }
    setAgindo(true)
    try {
      await apiFetch('/api/nr1/ciclos', {
        method: 'POST',
        body: JSON.stringify({ titulo: novoTitulo.trim() }),
      })
      setNovoTitulo('')
      avisar('Ciclo aberto. O time já pode responder a autoavaliação.')
      await recarregarCiclos()
    } catch (e) {
      setErroCiclo(e instanceof Error ? e.message : 'Não foi possível criar o ciclo.')
    } finally {
      setAgindo(false)
    }
  }

  async function alternarCiclo(alvo: Ciclo) {
    setErroCiclo('')
    setAgindo(true)
    try {
      const novoStatus = alvo.status === 'aberto' ? 'encerrado' : 'aberto'
      await apiFetch(`/api/nr1/ciclos/${alvo.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status: novoStatus }),
      })
      avisar(novoStatus === 'encerrado' ? 'Ciclo encerrado.' : 'Ciclo reaberto.')
      await recarregarCiclos()
    } catch (e) {
      setErroCiclo(e instanceof Error ? e.message : 'Não foi possível atualizar o ciclo.')
    } finally {
      setAgindo(false)
    }
  }

  async function adicionarMedida() {
    setErroPlano('')
    if (!cicloSel) return
    if (!novaDim) {
      setErroPlano('Escolha a dimensão da medida.')
      return
    }
    if (!novaMedida.trim()) {
      setErroPlano('Descreva a medida do plano de ação.')
      return
    }
    setAgindo(true)
    try {
      await apiFetch('/api/nr1/plano', {
        method: 'POST',
        body: JSON.stringify({
          ciclo_id: cicloSel,
          dimensao: novaDim,
          medida: novaMedida.trim(),
          responsavel: novoResp.trim() || null,
          prazo: novoPrazo || null,
        }),
      })
      setNovaDim('')
      setNovaMedida('')
      setNovoResp('')
      setNovoPrazo('')
      avisar('Medida adicionada ao plano de ação.')
      await recarregarPlano()
    } catch (e) {
      setErroPlano(e instanceof Error ? e.message : 'Não foi possível salvar a medida.')
    } finally {
      setAgindo(false)
    }
  }

  async function mudarStatusMedida(item: PlanoAcao, status: StatusPlano) {
    setErroPlano('')
    try {
      await apiFetch(`/api/nr1/plano/${item.id}`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      })
      await recarregarPlano()
    } catch (e) {
      setErroPlano(e instanceof Error ? e.message : 'Não foi possível atualizar a medida.')
    }
  }

  async function excluirMedida(item: PlanoAcao) {
    setErroPlano('')
    try {
      await apiFetch(`/api/nr1/plano/${item.id}`, { method: 'DELETE' })
      avisar('Medida removida do plano de ação.')
      await recarregarPlano()
    } catch (e) {
      setErroPlano(e instanceof Error ? e.message : 'Não foi possível remover a medida.')
    }
  }

  const kpis = agregado?.kpis ?? null
  const mediaPorDim = new Map(
    (agregado?.dimensao ?? []).map((l) => [l.dimensao, { media: Number(l.media), n: Number(l.n) }]),
  )
  const setores = [...new Set((agregado?.setor ?? []).map((l) => l.setor))].sort((a, b) =>
    a.localeCompare(b, 'pt-BR'),
  )
  const celulaSetor = new Map(
    (agregado?.setor ?? []).map((l) => [`${l.setor}|${l.dimensao}`, Number(l.media)]),
  )
  const ranking = [...DIMS].sort(
    (a, b) => (mediaPorDim.get(b.k)?.media ?? 0) - (mediaPorDim.get(a.k)?.media ?? 0),
  )

  return (
    <>
      <Block
        number={<Plus size={15} />}
        title="Gestão de ciclos"
        subtitle="Abra um ciclo para coletar respostas e encerre ao final do período"
        headerRight={<Tag>{ehRh ? 'Visão do RH' : 'Somente leitura (C-Level)'}</Tag>}
      >
        {ehRh && (
          <div className="grid" style={{ marginBottom: 14 }}>
            <Field label="Título do novo ciclo" hint="· ex.: 1º semestre 2026">
              <input
                type="text"
                placeholder="Ex.: Avaliação psicossocial · 2º semestre 2026"
                value={novoTitulo}
                onChange={(e) => setNovoTitulo(e.target.value)}
              />
            </Field>
            <div className="f">
              <label>&nbsp;</label>
              <Button variant="pri" disabled={agindo} onClick={() => void criarCiclo()}>
                <Plus size={16} /> Abrir ciclo
              </Button>
            </div>
          </div>
        )}
        {erroCiclo && <p className="login-err">{erroCiclo}</p>}
        <Table>
          <thead>
            <tr>
              <th>Ciclo</th>
              <th>Abertura</th>
              <th>Fechamento</th>
              <th>Status</th>
              {ehRh && <th>Ação</th>}
            </tr>
          </thead>
          <tbody>
            {ciclos.length === 0 && (
              <tr>
                <td
                  colSpan={ehRh ? 5 : 4}
                  style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}
                >
                  Nenhum ciclo criado ainda.
                </td>
              </tr>
            )}
            {ciclos.map((c) => (
              <tr key={c.id}>
                <td>{c.titulo}</td>
                <td className="num">{formatarData(c.data_abertura)}</td>
                <td className="num">{formatarData(c.data_fechamento)}</td>
                <td>
                  <Pill variant={c.status === 'aberto' ? 'ok' : 'draft'}>
                    {c.status === 'aberto' ? 'Aberto' : 'Encerrado'}
                  </Pill>
                </td>
                {ehRh && (
                  <td>
                    <SmallButton
                      tone={c.status === 'aberto' ? 'reject' : 'approve'}
                      disabled={agindo}
                      onClick={() => void alternarCiclo(c)}
                    >
                      {c.status === 'aberto' ? 'Encerrar' : 'Reabrir'}
                    </SmallButton>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </Table>
      </Block>

      <Block
        number={<BarChart3 size={15} />}
        title="Matriz de risco do ciclo"
        subtitle="Médias agregadas por dimensão e por setor — n < 5 é suprimido"
        className="mt-4"
      >
        <div className="grid" style={{ marginBottom: 14 }}>
          <SeletorCiclo ciclos={ciclos} cicloId={cicloSel} onChange={setCicloId} />
        </div>
        {erroAgregado && <p className="login-err">{erroAgregado}</p>}
        {carregando && (
          <EsqueletoDePilha quantidade={1} altura={220} rotulo="Carregando os agregados…" />
        )}
        {!carregando && !erroAgregado && cicloSel && kpis == null && (
          <div className="nr1-empty">
            Dados insuficientes (n&lt;5). Peça ao time para responder na aba{' '}
            <b>Autoavaliação</b> — os agregados aparecem a partir de 5 respostas.
          </div>
        )}
        {!carregando && kpis != null && (
          <>
            <Table>
              <thead>
                <tr>
                  <th>Dimensão</th>
                  <th style={{ textAlign: 'center' }}>Média</th>
                  <th>Classificação</th>
                  <th className="num">n</th>
                </tr>
              </thead>
              <tbody>
                {ranking.map((dim) => {
                  const celula = mediaPorDim.get(dim.k)
                  const faixa = classify(celula?.media ?? null)
                  return (
                    <tr key={dim.k}>
                      <td>
                        <b>{dim.titulo}</b>
                        <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
                          {dim.descricao}
                        </div>
                      </td>
                      <td style={{ textAlign: 'center', fontWeight: 700, color: faixa.c }}>
                        {celula ? formatarMedia(celula.media) : '—'}
                      </td>
                      <td>
                        {celula ? (
                          <span className={`nr1-tag ${faixa.k}`}>
                            <span className="d" />
                            {faixa.t}
                          </span>
                        ) : (
                          <span className="nr1-suprimido">dados insuficientes (n&lt;5)</span>
                        )}
                      </td>
                      <td className="num">{celula?.n ?? '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </Table>

            <h3 className="nr1-sech">Risco por setor × dimensão</h3>
            {setores.length === 0 ? (
              <div className="nr1-empty">
                Nenhum setor com 5 ou mais respostas neste ciclo — recortes menores são suprimidos
                para proteger o anonimato.
              </div>
            ) : (
              <Table>
                <thead>
                  <tr>
                    <th>Setor</th>
                    {DIMS.map((dim) => (
                      <th key={dim.k} style={{ textAlign: 'center' }}>
                        {dim.titulo}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {setores.map((setor) => (
                    <tr key={setor}>
                      <td>
                        <b>{setor}</b>
                      </td>
                      {DIMS.map((dim) => {
                        const media = celulaSetor.get(`${setor}|${dim.k}`)
                        const faixa = classify(media ?? null)
                        return (
                          <td
                            key={dim.k}
                            style={{ textAlign: 'center', fontWeight: 700, color: faixa.c }}
                          >
                            {media != null ? formatarMedia(media) : '—'}
                          </td>
                        )
                      })}
                    </tr>
                  ))}
                </tbody>
              </Table>
            )}
            <p className="priv-note">
              Setores com menos de 5 respostas não aparecem (k-anonimato). As médias seguem a
              escala 1–5: &lt;2,34 baixo · &lt;3,67 moderado · ≥3,67 alto.
            </p>
          </>
        )}
      </Block>

      <Block
        number={<PieChart size={15} />}
        title="Positivas × negativas nas 18 afirmações"
        subtitle="Como o time respondeu cada afirmação — e quanto disso é resposta de risco"
        className="mt-4"
      >
        {erroAgregado && <p className="login-err">{erroAgregado}</p>}
        {carregando && (
          <EsqueletoDePilha quantidade={1} altura={260} rotulo="Carregando os agregados…" />
        )}
        {!carregando && !erroAgregado && cicloSel && (
          // `key` no ciclo: trocar de ciclo REMONTA o bloco e zera o recorte
          // escolhido. Sem isso, um "afirmação 7" selecionado sobreviveria à
          // troca e o gráfico mostraria a afirmação 7 de OUTRO ciclo sem que o
          // seletor tivesse mudado de posição.
          <BlocoPolaridade
            key={cicloSel}
            linhas={agregado?.pergunta ?? []}
            porSetor={agregado?.perguntaSetor ?? []}
          />
        )}
      </Block>

      <Block
        number={<ClipboardList size={15} />}
        title="Plano de ação"
        subtitle="Medidas por dimensão, com responsável, prazo e status — leve ao PGR formal"
        className="mt-4"
      >
        {ehRh && (
          <div className="nr1-plano-form">
            <Field label="Dimensão" required>
              <select value={novaDim} onChange={(e) => setNovaDim(e.target.value as DimKey | '')}>
                <option value="">Selecione…</option>
                {DIMS.map((dim) => (
                  <option key={dim.k} value={dim.k}>
                    {dim.titulo}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Medida" required>
              <input
                type="text"
                placeholder="O que será feito…"
                value={novaMedida}
                onChange={(e) => setNovaMedida(e.target.value)}
              />
            </Field>
            <Field label="Responsável">
              <input
                type="text"
                placeholder="Quem conduz"
                value={novoResp}
                onChange={(e) => setNovoResp(e.target.value)}
              />
            </Field>
            <Field label="Prazo">
              <input type="date" value={novoPrazo} onChange={(e) => setNovoPrazo(e.target.value)} />
            </Field>
            <div className="f">
              <label>&nbsp;</label>
              <Button variant="pri" disabled={agindo} onClick={() => void adicionarMedida()}>
                <Plus size={16} /> Adicionar
              </Button>
            </div>
          </div>
        )}
        {erroPlano && <p className="login-err">{erroPlano}</p>}
        <Table>
          <thead>
            <tr>
              <th>Dimensão</th>
              <th>Medida</th>
              <th>Responsável</th>
              <th>Prazo</th>
              <th>Status</th>
              {ehRh && <th>Ação</th>}
            </tr>
          </thead>
          <tbody>
            {plano.length === 0 && (
              <tr>
                <td
                  colSpan={ehRh ? 6 : 5}
                  style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}
                >
                  Nenhuma medida cadastrada para este ciclo. Priorize as dimensões em risco alto e
                  moderado.
                </td>
              </tr>
            )}
            {plano.map((item) => (
              <tr key={item.id}>
                <td>
                  <b>{DIM_BY[item.dimensao]?.titulo ?? item.dimensao}</b>
                </td>
                <td>{item.medida ?? '—'}</td>
                <td>{item.responsavel ?? '—'}</td>
                <td className="num">{formatarData(item.prazo)}</td>
                <td>
                  {ehRh ? (
                    <select
                      value={item.status}
                      onChange={(e) => void mudarStatusMedida(item, e.target.value as StatusPlano)}
                    >
                      {(Object.keys(STATUS_PLANO_LABEL) as StatusPlano[]).map((s) => (
                        <option key={s} value={s}>
                          {STATUS_PLANO_LABEL[s]}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <Pill variant={STATUS_PLANO_PILL[item.status]}>
                      {STATUS_PLANO_LABEL[item.status]}
                    </Pill>
                  )}
                </td>
                {ehRh && (
                  <td>
                    <SmallButton tone="reject" onClick={() => void excluirMedida(item)}>
                      Remover
                    </SmallButton>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </Table>
        <p className="priv-note">
          As medidas registradas aqui devem ser levadas ao plano de ação do PGR, com responsável e
          prazo formais. O ciclo selecionado na matriz acima define o ciclo das novas medidas.
        </p>
      </Block>
    </>
  )
}
