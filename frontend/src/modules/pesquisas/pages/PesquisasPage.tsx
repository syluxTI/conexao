import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BarChart3, ClipboardList, Info, Plus, Send, Trash2, UserMinus } from 'lucide-react'
import {
  Block,
  Button,
  EsqueletoDePilha,
  PageHead,
  RestrictedBadge,
  SmallButton,
  Table,
  Tag,
  Toast,
} from '../../../shared/components'
import { useDocumentTitle } from '../../../shared/hooks'
import { supabase } from '../../../shared/services/supabaseClient'
import { apiFetch } from '../../../shared/services/api'
import { copiarTexto } from '../../../shared/lib/areaDeTransferencia'
import { useAuth } from '../../auth/useAuth'
import { CartaoPesquisa } from '../CartaoPesquisa'
import { FaixaDoLink } from '../FaixaDoLink'
import { ModalLinkDeSaida } from '../ModalLinkDeSaida'
import { ModalEnvioDeFormulario } from '../ModalEnvioDeFormulario'
import { ModalEditor } from '../ModalEditor'
import { RespostasIndividuais } from '../RespostasIndividuais'
import { Barras, Chips, LegendaRosca, PainelGrafico, Rosca } from '../Graficos'
import {
  TIPOS_PERGUNTA,
  comSinal,
  corDoIndicador,
  ehEntrevistaDeDesligamento,
  linkDoFormulario,
  usaOpcoes,
  formatarMedia,
  pctBarra,
  ID_ENTREVISTA_DESLIGAMENTO,
} from '../lib'
import type {
  ApuracaoImportada,
  ItemApuracao,
  Pergunta,
  Pesquisa,
  RespostaResumo,
  ResultadoPergunta,
  Resultados,
  SegmentoRosca,
} from '../lib'

type Aba = 'pesquisas' | 'resultados'

/** Cores dos recortes do eNPS (mesma paleta dos chips do portal). */
const COR_ENPS = { promotores: '#8BBF4A', neutros: '#EF8219', detratores: '#b23b30' }

/**
 * Módulo Pesquisas: o RH monta o questionário, apura e lê os resultados.
 * A tela é só de GESTÃO, e por isso `RoleRoute` só deixa entrar 'rh'.
 *
 * Quem responde não entra aqui: recebe o link por e-mail (o "Link de
 * formulário" de cada cartão) e cai em `/formulario/:id`, que exige sessão mas
 * nenhum papel. A exceção é a Entrevista de Desligamento, que tem a porta dela
 * — o "Link de saída", nominal e de uso único.
 */
export default function PesquisasPage() {
  useDocumentTitle('Pesquisas')
  const { role } = useAuth()
  const ehRh = role === 'rh'

  const [aba, setAba] = useState<Aba>(ehRh ? 'pesquisas' : 'resultados')
  const [pesquisas, setPesquisas] = useState<Pesquisa[]>([])
  const [perguntas, setPerguntas] = useState<Pergunta[]>([])
  const [respostas, setRespostas] = useState<RespostaResumo[]>([])
  const [toastMsg, setToastMsg] = useState('')
  const toastTimer = useRef<number | undefined>(undefined)

  const avisar = useCallback((msg: string) => {
    setToastMsg(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3200)
  }, [])

  /** Leituras via supabase (anon key): o RLS libera pesquisas/perguntas a todos
   * os autenticados e respostas apenas às próprias (+ RH), que é quem lê aqui. */
  const recarregar = useCallback(async () => {
    const [{ data: dataPesquisas }, { data: dataPerguntas }, { data: dataRespostas }] =
      await Promise.all([
        supabase.from('pesquisas').select('*').order('created_at', { ascending: false }),
        supabase.from('pesquisa_perguntas').select('*').order('ordem', { ascending: true }),
        supabase.from('pesquisa_respostas').select('*'),
      ])
    setPesquisas((dataPesquisas ?? []) as Pesquisa[])
    setPerguntas((dataPerguntas ?? []) as Pergunta[])
    setRespostas((dataRespostas ?? []) as RespostaResumo[])
  }, [])

  useEffect(() => {
    void recarregar()
    return () => window.clearTimeout(toastTimer.current)
  }, [recarregar])

  const perguntasPorPesquisa = useMemo(() => {
    const mapa: Record<string, Pergunta[]> = {}
    for (const p of perguntas) (mapa[p.pesquisa_id] ??= []).push(p)
    return mapa
  }, [perguntas])

  return (
    <div className="wrap">
      <PageHead
        title="Pesquisas"
        subtitle="Pesquisas internas de clima, eNPS e feedback. O RH monta o questionário, acompanha a participação e lê os resultados."
      />

      <div className="ftabs">
        {ehRh && (
          <button
            type="button"
            className={`gtab ${aba === 'pesquisas' ? 'active' : ''}`.trim()}
            onClick={() => setAba('pesquisas')}
          >
            Pesquisas
          </button>
        )}
        <button
          type="button"
          className={`gtab ${aba === 'resultados' ? 'active' : ''}`.trim()}
          onClick={() => setAba('resultados')}
        >
          Resultados
        </button>
      </div>

      {ehRh && aba === 'pesquisas' && (
        <AbaGestao
          pesquisas={pesquisas}
          perguntasPorPesquisa={perguntasPorPesquisa}
          respostas={respostas}
          recarregar={recarregar}
          avisar={avisar}
        />
      )}
      {aba === 'resultados' && <AbaResultados pesquisas={pesquisas} avisar={avisar} />}

      <Toast show={toastMsg !== ''}>{toastMsg}</Toast>
    </div>
  )
}

/* ───────────────────────── Aba Pesquisas (RH) ──────────────────────────── */

interface AbaGestaoProps {
  pesquisas: Pesquisa[]
  perguntasPorPesquisa: Record<string, Pergunta[]>
  respostas: RespostaResumo[]
  recarregar: () => Promise<void>
  avisar: (msg: string) => void
}

function AbaGestao({
  pesquisas,
  perguntasPorPesquisa,
  respostas,
  recarregar,
  avisar,
}: AbaGestaoProps) {
  const [editorAberto, setEditorAberto] = useState(false)
  const [emEdicao, setEmEdicao] = useState<Pesquisa | null>(null)
  const [erro, setErro] = useState('')
  const [agindo, setAgindo] = useState(false)
  /**
   * De qual pesquisa a lista de desligados está aberta (0125).
   *
   * Era um painel no rodapé do cartão, e virou modal: o que ele mostra deixou
   * de ser um formulário de geração e passou a ser uma LISTA de pessoas com o
   * acesso de cada uma — conteúdo que não cabe embaixo de um cartão sem
   * empurrar os outros dez para fora da tela.
   */
  const [listaDeSaida, setListaDeSaida] = useState<string | null>(null)
  /**
   * De qual pesquisa o envio do formulário está aberto.
   *
   * Guarda a PESQUISA inteira, e não só o id como o de cima: o modal escreve o
   * nome dela no cabeçalho e precisa de `alvo`/`setor` para filtrar a lista de
   * quem pode responder. Ir buscar de novo o que a página já tem na mão seria
   * uma consulta a mais para mostrar um dado que não mudou.
   */
  const [envioDe, setEnvioDe] = useState<Pesquisa | null>(null)

  const respostasPorPesquisa = useMemo(() => {
    const mapa: Record<string, number> = {}
    for (const r of respostas) mapa[r.pesquisa_id] = (mapa[r.pesquisa_id] ?? 0) + 1
    return mapa
  }, [respostas])

  function abrirNova() {
    setEmEdicao(null)
    setEditorAberto(true)
  }

  function abrirEdicao(p: Pesquisa) {
    setEmEdicao(p)
    setEditorAberto(true)
  }

  /**
   * Encerrar/Reabrir: PUT só do cabeçalho (sem `perguntas`, preserva respostas).
   *
   * ⚠️ O CABEÇALHO INTEIRO VIAJA, inclusive o que este botão não muda. O PUT
   * substitui o cabeçalho, então campo omitido volta NULL do banco: foi por isso
   * que as duas mensagens (0103) entraram nesta lista. Encerrar um formulário em
   * dezembro apagaria, sem aviso e sem log, o texto de abertura escrito em março.
   */
  /**
   * Copia o link do formulário para o RH mandar à mão. Pesquisa encerrada
   * ainda copia, mas avisa: quem abrir o link agora não consegue responder.
   */
  async function copiarLink(p: Pesquisa) {
    const link = linkDoFormulario(window.location.origin, p.id)
    const aviso = p.status === 'ativa' ? '' : ' Atenção: a pesquisa está encerrada — reabra para receber respostas.'
    if (await copiarTexto(link)) {
      avisar(`Link do formulário copiado.${aviso}`)
      return
    }
    avisar(`Não consegui copiar sozinho. O link: ${link}${aviso}`)
  }

  async function alternarStatus(p: Pesquisa) {
    setErro('')
    setAgindo(true)
    try {
      await apiFetch(`/api/pesquisas/${p.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          nome: p.nome,
          descricao: p.descricao,
          alvo: p.alvo,
          setor: p.setor,
          data_expiracao: p.data_expiracao,
          mensagem_inicial: p.mensagem_inicial,
          mensagem_final: p.mensagem_final,
          status: p.status === 'ativa' ? 'encerrada' : 'ativa',
        }),
      })
      avisar(p.status === 'ativa' ? 'Pesquisa encerrada.' : 'Pesquisa reaberta.')
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível alterar o status da pesquisa.')
    } finally {
      setAgindo(false)
    }
  }

  /**
   * Devolve se a exclusão aconteceu — o editor precisa saber para se fechar.
   * Confirmar, falhar no servidor e o modal sumir mesmo assim diria ao RH que o
   * formulário foi apagado quando ele continua lá.
   */
  async function excluir(p: Pesquisa): Promise<boolean> {
    if (!window.confirm(`Excluir a pesquisa “${p.nome}”? As respostas também serão apagadas.`)) {
      return false
    }
    setErro('')
    setAgindo(true)
    try {
      await apiFetch(`/api/pesquisas/${p.id}`, { method: 'DELETE' })
      avisar('Pesquisa excluída.')
      await recarregar()
      return true
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível excluir a pesquisa.')
      return false
    } finally {
      setAgindo(false)
    }
  }

  return (
    <>
      <Block
        number={<ClipboardList size={15} />}
        title="Pesquisas da empresa"
        subtitle="Crie, edite, encerre e acompanhe a participação"
        headerRight={<RestrictedBadge />}
      >
        <div className="pq-bar">
          <span className="tr-legend">
            {pesquisas.length} {pesquisas.length === 1 ? 'pesquisa' : 'pesquisas'}
          </span>
          <Button variant="pri" onClick={abrirNova}>
            <Plus size={16} /> Criar nova pesquisa
          </Button>
        </div>
        {erro && (
          <p className="login-err" style={{ marginBottom: 12 }}>
            {erro}
          </p>
        )}
        {pesquisas.length === 0 && (
          <p className="pq-empty-r">
            Nenhuma pesquisa criada ainda. Comece por “Criar nova pesquisa”.
          </p>
        )}
        {pesquisas.map((p) => (
          <CartaoPesquisa
            key={p.id}
            pesquisa={p}
            perguntas={perguntasPorPesquisa[p.id] ?? []}
            respostas={respostasPorPesquisa[p.id] ?? 0}
            topo={
              <FaixaDoLink
                link={linkDoFormulario(window.location.origin, p.id)}
                encerrada={p.status !== 'ativa'}
                aoCopiar={() => void copiarLink(p)}
                avisoColetivo={ehEntrevistaDeDesligamento(p)}
              />
            }
            acoes={
              <div className="act">
                <SmallButton tone="approve" disabled={agindo} onClick={() => abrirEdicao(p)}>
                  Editar
                </SmallButton>
                {/*
                 * UM BOTÃO OU O OUTRO, NUNCA OS DOIS — e qual deles depende da
                 * pesquisa, não do gosto.
                 *
                 * "Link de saída" era o botão de TODO cartão, e ele só faz
                 * sentido na Entrevista de Desligamento: abre a lista de
                 * DESLIGADOS e mostra o acesso de uso único que cada um recebeu
                 * ao sair. Numa pesquisa de clima ele oferecia ao RH a lista
                 * errada de pessoas — gente que já não está na empresa — para
                 * um questionário que é de quem ficou.
                 *
                 * No lugar dele, nas demais, "Link de formulário": escolhe
                 * colaboradores ATIVOS e manda o endereço do questionário por
                 * e-mail. Pesquisa nova cai aqui sem precisar de nada — a
                 * condição é sobre o id da entrevista, não uma lista a manter.
                 */}
                {ehEntrevistaDeDesligamento(p) ? (
                  <SmallButton
                    tone="neutral"
                    disabled={agindo}
                    onClick={() => setListaDeSaida(p.id)}
                  >
                    <UserMinus size={12} /> Link de saída
                  </SmallButton>
                ) : (
                  <SmallButton tone="neutral" disabled={agindo} onClick={() => setEnvioDe(p)}>
                    <Send size={12} /> Link de formulário
                  </SmallButton>
                )}
                <SmallButton
                  tone="reject"
                  disabled={agindo}
                  onClick={() => void alternarStatus(p)}
                >
                  {p.status === 'ativa' ? 'Encerrar' : 'Reabrir'}
                </SmallButton>
                <SmallButton tone="reject" disabled={agindo} onClick={() => void excluir(p)}>
                  <Trash2 size={12} /> Excluir
                </SmallButton>
              </div>
            }
          />
        ))}
        <p className="priv-note">
          Encerrar/reabrir preserva o questionário e as respostas. Já salvar uma edição substitui
          as perguntas — as respostas dadas às perguntas alteradas são descartadas.
        </p>
      </Block>

      {listaDeSaida != null && (
        <ModalLinkDeSaida
          pesquisaId={listaDeSaida}
          avisar={avisar}
          aoFechar={() => setListaDeSaida(null)}
        />
      )}

      {envioDe != null && (
        <ModalEnvioDeFormulario
          pesquisa={envioDe}
          avisar={avisar}
          aoFechar={() => setEnvioDe(null)}
        />
      )}

      {editorAberto && (
        <ModalEditor
          pesquisa={emEdicao}
          perguntas={emEdicao != null ? (perguntasPorPesquisa[emEdicao.id] ?? []) : []}
          aoFechar={() => setEditorAberto(false)}
          aoExcluir={
            emEdicao != null
              ? async () => {
                  if (await excluir(emEdicao)) setEditorAberto(false)
                }
              : undefined
          }
          aoSalvo={async (mensagem, criada) => {
            setEditorAberto(false)
            avisar(mensagem)
            if (criada != null && !ehEntrevistaDeDesligamento(criada)) setEnvioDe(criada)
            await recarregar()
          }}
        />
      )}
    </>
  )
}

/* ───────────────────────────── Aba Resultados ──────────────────────────────── */

/**
 * A forma do painel de uma pesquisa — a mesma para as duas procedências.
 *
 * O portal anterior desenhava três painéis diferentes (eNPS, clima e
 * desligamento) a partir de três formatos de dado diferentes. Aqui eles
 * convergem para uma estrutura só, porque no fundo eram a mesma: um indicador
 * 0–10, um recorte de eNPS e uma lista de barras. Isso vale tanto para o número
 * que veio importado quanto para o que este portal calcula das respostas — e é
 * o que permite os dois aparecerem lado a lado, sem dois desenhos para manter.
 */
interface Painel {
  respostas: number
  indicador: number | null
  indicadorRotulo: string | null
  enps: { promotores: number; neutros: number; detratores: number; enps: number } | null
  itens: { rotulo: string; valor: number }[]
  /** 'media' desenha contra o 10; 'contagem' contra o maior da lista. */
  natureza: 'media' | 'contagem'
  /** Preenchido só quando o número veio de fora — a tela declara a procedência. */
  fonte: string | null
}

/** Painel a partir da apuração que veio importada de outro sistema. */
function painelImportado(a: ApuracaoImportada): Painel {
  return {
    respostas: a.respostas,
    indicador: a.indicador,
    indicadorRotulo: a.indicador_rotulo,
    enps:
      a.promotores != null && a.neutros != null && a.detratores != null && a.enps != null
        ? { promotores: a.promotores, neutros: a.neutros, detratores: a.detratores, enps: a.enps }
        : null,
    itens: a.itens.map((i: ItemApuracao) => ({ rotulo: i.rotulo, valor: i.valor })),
    natureza: a.itens[0]?.natureza ?? 'media',
    fonte: a.fonte,
  }
}

/**
 * Painel a partir do que ESTE portal apurou.
 *
 * Cada pergunta de escala vira uma barra, e a média delas vira o indicador — é
 * o mesmo desenho que o portal anterior fazia com as "médias por tema", só que
 * agora o tema é a própria pergunta, e o número é auditável até a resposta.
 */
function painelCalculado(r: Resultados): Painel | null {
  if (r.participacao.total === 0) return null
  const escalas = r.perguntas.filter((p) => p.tipo === 'escala' && p.media != null)
  const media =
    escalas.length > 0
      ? Math.round((escalas.reduce((s, p) => s + (p.media ?? 0), 0) / escalas.length) * 10) / 10
      : null
  return {
    respostas: r.participacao.total,
    indicador: media,
    indicadorRotulo: media != null ? 'Média geral' : null,
    enps: r.perguntas.find((p) => p.enps != null)?.enps ?? null,
    itens: escalas.map((p) => ({ rotulo: p.texto, valor: p.media ?? 0 })),
    natureza: 'media',
    fonte: null,
  }
}

function AbaResultados({
  pesquisas: todas,
  avisar,
}: {
  pesquisas: Pesquisa[]
  avisar: (msg: string) => void
}) {
  /**
   * A ENTREVISTA DE DESLIGAMENTO FICA DE FORA desta aba.
   *
   * Ela é uma pesquisa como as outras na tabela, e por isso ganhava painel
   * aqui de graça — mas não se lê como as outras: Clima e eNPS são anônimos e
   * existem no agregado, enquanto a de saída é identificada e se lê pessoa a
   * pessoa, no "Link de saída" da aba Pesquisas e, somada, no People
   * Analytics. Ver `ID_ENTREVISTA_DESLIGAMENTO`.
   *
   * O corte é AQUI, no começo, e não só na hora de desenhar: daqui saem também
   * os quatro indicadores do topo e as chamadas a `/resultados`. Escondido só
   * o painel, as respostas dela continuariam somando em "Total de respostas" —
   * um número sem nada na tela que o explicasse.
   */
  const pesquisas = useMemo(
    () => todas.filter((p) => p.id !== ID_ENTREVISTA_DESLIGAMENTO),
    [todas],
  )
  const [porPesquisa, setPorPesquisa] = useState<Record<string, Resultados>>({})
  const [erro, setErro] = useState('')
  const [carregando, setCarregando] = useState(false)
  const [detalhe, setDetalhe] = useState<string | null>(null)
  /** A pesquisa com as respostas individuais abertas — uma por vez. */
  const [individuais, setIndividuais] = useState<string | null>(null)

  /** Depois de excluir uma resposta, só a pesquisa dela é recalculada. */
  const recarregarUma = useCallback((id: string) => {
    apiFetch<Resultados>(`/api/pesquisas/${id}/resultados`)
      .then((r) => setPorPesquisa((atual) => ({ ...atual, [id]: r })))
      .catch(() => setErro('Não foi possível atualizar os resultados depois da exclusão.'))
  }, [])

  /**
   * Carrega TODAS as pesquisas de uma vez, como no portal anterior — a tela de
   * resultados de lá mostrava o quadro inteiro, sem escolher uma primeiro. São
   * três chamadas hoje; se um dia forem trinta, aqui é o lugar de paginar.
   */
  useEffect(() => {
    if (pesquisas.length === 0) return
    let ativo = true
    setErro('')
    setCarregando(true)
    Promise.all(
      pesquisas.map((p) =>
        apiFetch<Resultados>(`/api/pesquisas/${p.id}/resultados`)
          .then((r) => [p.id, r] as const)
          .catch(() => null),
      ),
    )
      .then((pares) => {
        if (!ativo) return
        const mapa: Record<string, Resultados> = {}
        for (const par of pares) if (par != null) mapa[par[0]] = par[1]
        setPorPesquisa(mapa)
        if (Object.keys(mapa).length < pesquisas.length) {
          setErro('Algumas pesquisas não puderam ser carregadas e ficaram de fora do quadro.')
        }
      })
      .finally(() => {
        if (ativo) setCarregando(false)
      })
    return () => {
      ativo = false
    }
  }, [pesquisas])

  const paineis = useMemo(
    () =>
      pesquisas.map((p) => {
        const r = porPesquisa[p.id]
        const importado = r?.apuracaoImportada != null ? painelImportado(r.apuracaoImportada) : null
        const calculado = r != null ? painelCalculado(r) : null
        return { pesquisa: p, resultados: r, importado, calculado }
      }),
    [pesquisas, porPesquisa],
  )

  /* Os quatro indicadores do topo, como no portal anterior. Somam as duas
     procedências: o histórico importado e o que já entrou por aqui. */
  const kpis = useMemo(() => {
    let respostas = 0
    let respondidas = 0
    let enps: number | null = null
    let clima: number | null = null
    for (const { pesquisa, importado, calculado } of paineis) {
      const total = (importado?.respostas ?? 0) + (calculado?.respostas ?? 0)
      respostas += total
      if (total > 0) respondidas += 1
      const e = importado?.enps ?? calculado?.enps ?? null
      if (e != null) enps = e.enps
      // A "média do clima" é a da pesquisa que se chama assim, como no original.
      if (/clima/i.test(pesquisa.nome)) {
        clima = importado?.indicador ?? calculado?.indicador ?? clima
      }
    }
    return { respostas, respondidas, enps, clima }
  }, [paineis])

  if (pesquisas.length === 0) {
    return (
      <Block number={<BarChart3 size={15} />} title="Resultados">
        <p className="pq-empty-r">
          <Info size={15} /> Nenhuma pesquisa cadastrada ainda.
        </p>
      </Block>
    )
  }

  return (
    <>
      <div className="tr-kpis">
        <div className="tr-kpi">
          <span>Pesquisas respondidas</span>
          <b>
            {kpis.respondidas}
            <span style={{ fontSize: 15, color: 'var(--muted)', fontWeight: 600 }}>
              {' / '}
              {pesquisas.length}
            </span>
          </b>
        </div>
        <div className="tr-kpi">
          <span>Total de respostas</span>
          <b>{kpis.respostas}</b>
        </div>
        <div className="tr-kpi">
          <span>eNPS atual</span>
          <b style={{ color: (kpis.enps ?? 0) >= 0 ? 'var(--ok-ink, #2f7d32)' : 'var(--erro-ink, #b23b30)' }}>
            {kpis.enps != null ? comSinal(kpis.enps) : '—'}
          </b>
        </div>
        <div className="tr-kpi">
          <span>Média do clima</span>
          <b>
            {kpis.clima != null ? formatarMedia(kpis.clima) : '—'}
            <span style={{ fontSize: 15, color: 'var(--muted)', fontWeight: 600 }}> /10</span>
          </b>
        </div>
      </div>

      {carregando && (
        <EsqueletoDePilha quantidade={2} altura={200} rotulo="Carregando os resultados…" />
      )}
      {erro && <p className="login-err">{erro}</p>}

      {paineis.map(({ pesquisa, resultados, importado, calculado }) => (
        <PainelDaPesquisa
          key={pesquisa.id}
          pesquisa={pesquisa}
          importado={importado}
          calculado={calculado}
          resultados={resultados}
          detalheAberto={detalhe === pesquisa.id}
          aoAlternarDetalhe={() => setDetalhe(detalhe === pesquisa.id ? null : pesquisa.id)}
          individuaisAbertas={individuais === pesquisa.id}
          aoAlternarIndividuais={() => setIndividuais(individuais === pesquisa.id ? null : pesquisa.id)}
          avisar={avisar}
          aoExcluirResposta={() => recarregarUma(pesquisa.id)}
        />
      ))}
    </>
  )
}

/* ──────────────── O painel de resultado de UMA pesquisa ────────────────── */

function PainelDaPesquisa({
  pesquisa,
  importado,
  calculado,
  resultados,
  detalheAberto,
  aoAlternarDetalhe,
  individuaisAbertas,
  aoAlternarIndividuais,
  avisar,
  aoExcluirResposta,
}: {
  pesquisa: Pesquisa
  importado: Painel | null
  calculado: Painel | null
  resultados: Resultados | undefined
  detalheAberto: boolean
  aoAlternarDetalhe: () => void
  individuaisAbertas: boolean
  aoAlternarIndividuais: () => void
  avisar: (msg: string) => void
  aoExcluirResposta: () => void
}) {
  const total = (importado?.respostas ?? 0) + (calculado?.respostas ?? 0)

  if (total === 0) {
    return (
      <Block
        number={<ClipboardList size={15} />}
        title={pesquisa.nome}
        subtitle="Ainda sem respostas"
        className="mt-4"
      >
        <p className="pq-empty-r">
          <Info size={15} /> Esta pesquisa ainda não foi respondida. Os gráficos aparecem aqui
          assim que houver respostas.
        </p>
      </Block>
    )
  }

  return (
    <Block
      number={<BarChart3 size={15} />}
      title={pesquisa.nome}
      subtitle={`${total} ${total === 1 ? 'resposta' : 'respostas'}`}
      headerRight={
        <div className="act">
          {/* Só há resposta individual para o que entrou por este portal: a
              apuração importada é agregada, sem formulário por trás. */}
          {(resultados?.participacao.total ?? 0) > 0 && (
            <SmallButton tone="neutral" onClick={aoAlternarIndividuais}>
              {individuaisAbertas ? 'Ocultar respostas' : 'Respostas individuais'}
            </SmallButton>
          )}
          <SmallButton tone="approve" onClick={aoAlternarDetalhe}>
            {detalheAberto ? 'Ocultar detalhe' : 'Detalhe por pergunta'}
          </SmallButton>
        </div>
      }
      className="mt-4"
    >
      {importado != null && <Grafico painel={importado} />}
      {calculado != null && (
        <>
          {importado != null && (
            <h4 style={{ fontSize: 13, fontWeight: 800, margin: '18px 0 10px' }}>
              Respostas recebidas por este portal
            </h4>
          )}
          <Grafico painel={calculado} />
        </>
      )}

      {individuaisAbertas && resultados != null && (
        <div style={{ marginTop: 18 }}>
          <h4 style={{ fontSize: 13, fontWeight: 800, margin: '0 0 10px' }}>Respostas individuais</h4>
          <RespostasIndividuais
            pesquisaId={pesquisa.id}
            perguntas={resultados.perguntas}
            avisar={avisar}
            aoExcluir={aoExcluirResposta}
          />
        </div>
      )}

      {detalheAberto && resultados != null && (
        <div style={{ marginTop: 18 }}>
          {resultados.participacao.total === 0 ? (
            <p className="pq-empty-r">
              <Info size={15} /> O detalhe por pergunta sai das respostas deste portal, e ainda
              não há nenhuma. O quadro acima é a apuração importada, que é agregada — ela não
              tem resposta individual por trás.
            </p>
          ) : (
            resultados.perguntas.map((pergunta, indice) => (
              <BlocoResultadoPergunta key={pergunta.id} pergunta={pergunta} numero={indice + 1} />
            ))
          )}
        </div>
      )}
    </Block>
  )
}

/** A rosca, os destaques e as barras de um painel. */
function Grafico({ painel }: { painel: Painel }) {
  const { enps, indicador, itens, natureza } = painel

  /* A rosca mostra o recorte de eNPS quando existe; senão, o indicador 0–10
     como anel de progresso; senão, a própria distribuição das barras. */
  const segmentos: SegmentoRosca[] =
    enps != null
      ? [
          { rotulo: 'Promotores (9-10)', valor: enps.promotores, cor: '#2f8f57' },
          { rotulo: 'Neutros (7-8)', valor: enps.neutros, cor: '#E6A817' },
          { rotulo: 'Detratores (0-6)', valor: enps.detratores, cor: '#C0392B' },
        ]
      : indicador != null
        ? [
            { rotulo: painel.indicadorRotulo ?? 'Média', valor: indicador, cor: corDoIndicador(indicador) },
            { rotulo: 'Restante', valor: Math.max(0, 10 - indicador), cor: 'var(--line)' },
          ]
        : itens.map((i) => ({ rotulo: i.rotulo, valor: i.valor }))

  const mostraLegenda = enps != null || indicador == null

  const chips: { rotulo: string; valor: string; cor?: string }[] = []
  if (enps != null) {
    chips.push({
      rotulo: 'eNPS',
      valor: comSinal(enps.enps),
      cor: enps.enps >= 0 ? 'var(--ok-ink, #2f7d32)' : 'var(--erro-ink, #b23b30)',
    })
    chips.push({
      rotulo: 'Promotores',
      valor: `${pctBarra(enps.promotores, painel.respostas)}%`,
    })
    chips.push({
      rotulo: 'Detratores',
      valor: `${pctBarra(enps.detratores, painel.respostas)}%`,
    })
  } else if (indicador != null) {
    const ordenados = [...itens].sort((a, b) => b.valor - a.valor)
    chips.push({
      rotulo: painel.indicadorRotulo ?? 'Média geral',
      valor: `${formatarMedia(indicador)}/10`,
      cor: corDoIndicador(indicador),
    })
    if (ordenados.length > 0) {
      chips.push({ rotulo: 'Melhor avaliada', valor: ordenados[0].rotulo })
      chips.push({ rotulo: 'A melhorar', valor: ordenados[ordenados.length - 1].rotulo })
    }
  } else {
    chips.push({ rotulo: 'Respostas', valor: String(painel.respostas) })
    if (itens.length > 0) chips.push({ rotulo: 'Mais citado', valor: itens[0].rotulo })
  }

  return (
    <>
      {painel.fonte != null && (
        <p className="pq-fonte">
          <Info size={15} />
          <span>
            Apuração importada do <b>{painel.fonte}</b> — são os totais que aquele sistema
            exibia. Não há respostas individuais por trás deste quadro, então ele não abre em
            detalhe por pessoa.
          </span>
        </p>
      )}
      <PainelGrafico
        visual={
          <>
            <Rosca
              segmentos={segmentos}
              centro={
                enps != null || indicador == null
                  ? String(painel.respostas)
                  : formatarMedia(indicador)
              }
              legendaCentro={enps != null || indicador == null ? 'respostas' : 'de 10'}
            />
            {mostraLegenda && <LegendaRosca segmentos={segmentos} />}
          </>
        }
        lado={
          <>
            <Chips itens={chips} />
            <Barras
              itens={itens}
              maximo={natureza === 'media' ? 10 : undefined}
              casasDecimais={natureza === 'media' ? 1 : 0}
            />
          </>
        }
      />
    </>
  )
}

/* ─────────────────── Bloco de resultado de uma pergunta ────────────────── */

function BlocoResultadoPergunta({
  pergunta,
  numero,
}: {
  pergunta: ResultadoPergunta
  numero: number
}) {
  return (
    <Block
      number={numero}
      title={pergunta.texto}
      subtitle={`${TIPOS_PERGUNTA[pergunta.tipo]} · ${pergunta.respostas} resposta(s)`}
      headerRight={<Tag>{TIPOS_PERGUNTA[pergunta.tipo]}</Tag>}
      className="mt-4"
    >
      {pergunta.respostas === 0 && (
        <p style={{ textAlign: 'center', padding: 12, color: 'var(--muted)' }}>
          Nenhuma resposta recebida nesta pergunta ainda.
        </p>
      )}

      {pergunta.tipo === 'escala' && pergunta.respostas > 0 && (
        <>
          <p className="flow-note" style={{ marginBottom: 12 }}>
            Média: <b>{formatarMedia(pergunta.media)}</b> na escala de {pergunta.escala_min} a{' '}
            {pergunta.escala_max}.
          </p>
          <div className="tr-bars">
            {(pergunta.distribuicao ?? []).map((d) => (
              <div className="tr-bar" key={d.valor}>
                <span className="lbl">Nota {d.valor}</span>
                <div className="track">
                  <div
                    className="fill"
                    style={{ width: `${pctBarra(d.quantidade, pergunta.respostas)}%` }}
                  />
                </div>
                <span className="val">{d.quantidade}</span>
              </div>
            ))}
          </div>
          {pergunta.enps != null && <DonutEnps enps={pergunta.enps} total={pergunta.respostas} />}
        </>
      )}

      {/* "Colaboradores" usa as mesmas barras: o servidor já devolve a contagem
          por pessoa escolhida, rotulada "Nome · Setor" e da mais votada para baixo. */}
      {(usaOpcoes(pergunta.tipo) || pergunta.tipo === 'colaborador') && pergunta.respostas > 0 && (
        <div className="tr-bars">
          {(pergunta.contagens ?? []).map((c) => (
            <div className="tr-bar" key={c.opcao}>
              <span className="lbl" title={c.opcao}>
                {c.opcao}
              </span>
              <div className="track">
                <div
                  className="fill"
                  style={{ width: `${pctBarra(c.quantidade, pergunta.respostas)}%` }}
                />
              </div>
              <span className="val">{c.quantidade}</span>
            </div>
          ))}
        </div>
      )}

      {pergunta.tipo === 'texto' && pergunta.respostas > 0 && (
        <Table>
          <thead>
            <tr>
              <th>Colaborador</th>
              <th>Resposta</th>
            </tr>
          </thead>
          <tbody>
            {(pergunta.textos ?? []).map((t, i) => (
              <tr key={i}>
                <td style={{ whiteSpace: 'nowrap' }}>{t.nome ?? '—'}</td>
                <td>{t.texto}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Block>
  )
}

/** Donut em CSS puro (conic-gradient) com o recorte eNPS da pergunta 0–10. */
function DonutEnps({
  enps,
  total,
}: {
  enps: NonNullable<ResultadoPergunta['enps']>
  total: number
}) {
  const pctPromotores = pctBarra(enps.promotores, total)
  const pctNeutros = pctBarra(enps.neutros, total)
  const legenda = [
    { rotulo: 'Promotores (9–10)', cor: COR_ENPS.promotores, valor: enps.promotores },
    { rotulo: 'Neutros (7–8)', cor: COR_ENPS.neutros, valor: enps.neutros },
    { rotulo: 'Detratores (0–6)', cor: COR_ENPS.detratores, valor: enps.detratores },
  ]
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 22, flexWrap: 'wrap', marginTop: 16 }}>
      <div
        role="img"
        aria-label={`eNPS ${enps.enps}`}
        style={{
          width: 128,
          height: 128,
          borderRadius: '50%',
          background: `conic-gradient(${COR_ENPS.promotores} 0 ${pctPromotores}%, ${COR_ENPS.neutros} ${pctPromotores}% ${pctPromotores + pctNeutros}%, ${COR_ENPS.detratores} ${pctPromotores + pctNeutros}% 100%)`,
          display: 'grid',
          placeItems: 'center',
          flex: 'none',
        }}
      >
        <div
          style={{
            width: 84,
            height: 84,
            borderRadius: '50%',
            background: 'var(--card, #fff)',
            display: 'grid',
            placeItems: 'center',
            textAlign: 'center',
          }}
        >
          <div>
            <b style={{ fontSize: 22, display: 'block', lineHeight: 1 }}>{enps.enps}</b>
            <span style={{ fontSize: 11, color: 'var(--muted)' }}>eNPS</span>
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {legenda.map((l) => (
          <span key={l.rotulo} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
            <span
              style={{ width: 10, height: 10, borderRadius: '50%', background: l.cor, flex: 'none' }}
            />
            {l.rotulo}: <b>{l.valor}</b>
          </span>
        ))}
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>
          eNPS = % promotores − % detratores (de −100 a +100).
        </span>
      </div>
    </div>
  )
}
