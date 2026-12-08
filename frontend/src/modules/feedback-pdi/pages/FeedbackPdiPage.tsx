import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { rotuloDoColaborador } from '../../../shared/lib/pessoas'
import {
  Building2,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  FileText,
  Paperclip,
  Flag,
  ListChecks,
  MessageSquare,
  Plus,
  Printer,
  Save,
  Send,
  Sparkles,
  Target,
  Upload,
  User,
  Users,
} from 'lucide-react'
import {
  Block,
  Button,
  Esqueleto,
  EsqueletoDePilha,
  Field,
  LINHAS_ANTES_DE_ROLAR,
  Modal,
  PageHead,
  PainelDeAba,
  Pill,
  Select,
  SmallButton,
  Table,
  Tag,
  Toast,
} from '../../../shared/components'
import { useDocumentTitle } from '../../../shared/hooks'
// Direto do arquivo, e não do índice: o índice é importado por toda página, e
// o hook traz o cliente do Supabase junto.
import { useMeuTime } from '../../../shared/hooks/useMeuTime'
import { supabase } from '../../../shared/services/supabaseClient'
import { apiFetch } from '../../../shared/services/api'
import { useAuth } from '../../auth/useAuth'
import { TestesAnexados } from '../../testes/components/TestesAnexados'
import {
  CATEGORIA_META_LABEL,
  ETAPAS_PDI,
  ETAPA_PDI_LABEL,
  MARCOS_CHECKIN,
  PERGUNTA_APOIO_DEFAULT,
  DESFECHOS_DA_META,
  EXTENSOES_ANEXO_META,
  STATUS_META_LABEL,
  STATUS_META_PDI_LABEL,
  STATUS_META_PDI_PILL,
  STATUS_META_PILL,
  STATUS_PDI_LABEL,
  STATUS_PDI_PILL,
  TIPO_FEEDBACK_LABEL,
  TIPO_FEEDBACK_PILL,
  TRILHA_LABEL,
  A360_AUTO,
  A360_AUTO_CURTO,
  A360_EMPRESA,
  A360_EQUIPE,
  A360_LEGENDA,
  A360_LIDER,
  A360_LIDER_CURTO,
  A360_MINIMO,
  A360_PAR,
  adesaoDa360,
  mediaGeral,
  metasGeradasDa360,
  textoDeDiasEmAberto,
  alvosPermitidos,
  podeAbrirRelatorioSolides,
  podeEditarComentarioDoPdi,
  podeImportarRelatorioSolides,
  alcanceDaAta,
  corDaNota,
  datasDosMarcos,
  etapaAlcancada,
  formatarData,
  formatarDataHora,
  lideresAvaliaveis,
  paginar,
  rotuloDoLider,
  statusDaMeta,
  validarLideres,
} from '../lib'
import type {
  Ata,
  AtaParticipante,
  Ciclo360,
  Consolidado360,
  CategoriaMetaPdi,
  EtapaPdi,
  Feedback,
  Meta,
  PdiCheckin,
  PdiMeta,
  PdiPlano,
  PerfilResumo,
  PessoaAvaliavel,
  SolidesCompetencia,
  SolidesPerfil,
  StatusMeta,
  StatusMetaDerivado,
  StatusMetaPdi,
  StatusPdi,
  TipoFeedback,
  Trilha,
} from '../lib'
import {
  construirRelatorioMetasHtml,
  montarModeloDeMetas,
  type AnaliseDeMetas,
} from '../relatorioMetas'
import type { ModeloRelatorioPdi } from '../relatorioPdi'
import { construirRelatorioPdiHtml, montarModeloDoPdi } from '../relatorioPdi'
import {
  filtrarPdisPorMes,
  mesesDoHistorico,
  mesInicialDoHistorico,
  rotuloDoMes,
} from '../mesDoHistorico'
import {
  STATUS_DO_FILTRO,
  chaveDoSetor,
  contarPorStatus,
  filtrarMetas,
  mesesDasMetas,
  setorDaMeta,
  setoresDasMetas,
} from '../filtroDeMetas'
import { isFuncao, type Visao } from '../../../shared/lib/roles'

/**
 * Abre o PDF original do Sólides numa aba nova.
 *
 * A signed URL é pedida FRESCA a cada clique: ela vale 300 s, e uma guardada
 * no estado do componente já teria expirado na segunda vez. Mesmo padrão do
 * `AnexosDaFicha` no módulo Cadastro.
 */
async function abrirRelatorioSolides(userId: string): Promise<void> {
  const { url } = await apiFetch<{ url: string }>(`/api/testes/solides/${userId}/arquivo`)
  window.open(url, '_blank', 'noopener')
}

const ABAS = ['pdi', 'feedback', 'metas', 'a360', 'atas'] as const
type Aba = (typeof ABAS)[number]

/**
 * `?aba=<aba>` ABRE A PÁGINA NAQUELA ABA. Lido uma vez, na montagem, de
 * `window.location.search` (o mesmo raciocínio de `/cadastro?ficha=`): quem
 * chega pelo link monta a página do zero. Valor desconhecido cai no PDI.
 */
function abaDoLink(): Aba {
  const pedida = new URLSearchParams(window.location.search).get('aba')
  return (ABAS as readonly string[]).includes(pedida ?? '') ? (pedida as Aba) : 'pdi'
}

/** Linha editável de meta do PDI (strings para casar com inputs controlados). */
interface LinhaMeta {
  categoria: CategoriaMetaPdi
  ponto_atencao: string
  descricao: string
  trilha: Trilha | ''
  status: StatusMetaPdi
}

/** Linha editável de check-in, indexada pelo marco. */
interface LinhaCheckin {
  data: string
  texto: string
}

const CHECKIN_VAZIO: LinhaCheckin = { data: '', texto: '' }

/** Módulo Feedback & PDI: PDI por ciclo, feedbacks SBI e metas objetivas. */
export default function FeedbackPdiPage() {
  useDocumentTitle('Feedback & PDI')
  const { role, realRole, session } = useAuth()
  const meuId = session?.user.id ?? ''
  const podeGerir = role === 'lider' || role === 'rh' || role === 'cfo'
  /**
   * O papel que DESENHA a tela — e a prévia "ver como" do RH entra aqui, que é
   * para isso que ela existe. Quando o `role` é uma função específica
   * (Financeiro, CFO) ele não diz nada sobre hierarquia, e quem responde é o
   * papel verdadeiro: a função é acesso A MAIS, não outro papel.
   */
  const papelDaTela = isFuncao(role) ? realRole : role
  /** Colaborador não lê o ciclo dos outros — nem o agregado do que é dele. */
  const ehColaborador = papelDaTela === 'colaborador'

  const [aba, setAba] = useState<Aba>(abaDoLink)
  const [perfis, setPerfis] = useState<Record<string, PerfilResumo>>({})
  const [desligados, setDesligados] = useState<Record<string, true>>({})
  const [toastMsg, setToastMsg] = useState('')
  const toastTimer = useRef<number | undefined>(undefined)

  const avisar = useCallback((msg: string) => {
    setToastMsg(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3200)
  }, [])

  /** Leitura via supabase (anon key): o RLS limita ao próprio + liderados + RH. */
  useEffect(() => {
    let ativo = true
    supabase
      .from('profiles')
      .select('id, nome, setor, papel, gestor_id')
      .order('nome')
      .then(({ data }) => {
        if (!ativo) return
        const mapa: Record<string, PerfilResumo> = {}
        for (const p of (data ?? []) as PerfilResumo[]) mapa[p.id] = p
        setPerfis(mapa)
      })
    /*
     * Quem saiu não pode ser alvo de meta, feedback ou PDI.
     *
     * Vem da RPC, e não da tabela: a policy de `desligamentos` (0004) libera só
     * RH/C-Level e o próprio dono, porque ali moram motivo e observação da
     * saída. O LÍDER lia zero linhas e continuava podendo registrar para um
     * liderado desligado. `desligados_ids` (0049) devolve só os ids.
     */
    supabase
      .rpc('desligados_ids')
      .then(({ data }) => {
        if (!ativo) return
        const mapa: Record<string, true> = {}
        for (const d of (data ?? []) as { user_id: string }[]) mapa[d.user_id] = true
        setDesligados(mapa)
      })
    return () => {
      ativo = false
      window.clearTimeout(toastTimer.current)
    }
  }, [])

  /**
   * Alvos possíveis de registro. Usa `realRole`, NÃO o `role` da prévia: a
   * prévia "Ver como" fica guardada na aba, e o RH que a esquecesse ligada
   * passava a enxergar só os liderados diretos. Ver `alvosPermitidos`.
   */
  const meuTime = useMeuTime()
  const alvos = useMemo(
    () => alvosPermitidos(perfis, realRole, meuId, desligados, meuTime),
    [perfis, realRole, meuId, desligados, meuTime],
  )

  return (
    <div className="wrap">
      <PageHead
        title="Feedback & PDI"
        subtitle="Feedbacks estruturados (SBI), Plano de Desenvolvimento Individual e metas objetivas. Cada colaborador vê apenas o próprio conteúdo."
      />

      <div className="ftabs">
        <button
          type="button"
          className={`gtab ${aba === 'pdi' ? 'active' : ''}`.trim()}
          onClick={() => setAba('pdi')}
        >
          PDI
        </button>
        <button
          type="button"
          className={`gtab ${aba === 'feedback' ? 'active' : ''}`.trim()}
          onClick={() => setAba('feedback')}
        >
          Feedback
        </button>
        <button
          type="button"
          className={`gtab ${aba === 'metas' ? 'active' : ''}`.trim()}
          onClick={() => setAba('metas')}
        >
          Metas
        </button>
        <button
          type="button"
          className={`gtab ${aba === 'a360' ? 'active' : ''}`.trim()}
          onClick={() => setAba('a360')}
        >
          Avaliação 360
        </button>
        <button
          type="button"
          className={`gtab ${aba === 'atas' ? 'active' : ''}`.trim()}
          onClick={() => setAba('atas')}
        >
          Atas de reuniões
        </button>
      </div>

      {/*
        Painéis na MESMA ordem dos botões acima. Agora que os visitados
        coexistem no documento, a ordem do DOM é a ordem de tabulação — e ela
        precisa bater com a barra para quem navega por teclado.
      */}
      <PainelDeAba ativa={aba} aba="pdi">
        <AbaPdi
          meuId={meuId}
          podeGerir={podeGerir}
          alvos={alvos}
          perfis={perfis}
          avisar={avisar}
        />
      </PainelDeAba>

      <PainelDeAba ativa={aba} aba="feedback">
        <AbaFeedback
          meuId={meuId}
          podeGerir={podeGerir}
          alvos={alvos}
          perfis={perfis}
          avisar={avisar}
        />
      </PainelDeAba>

      <PainelDeAba ativa={aba} aba="metas">
        <AbaMetas
          meuId={meuId}
          role={role}
          podeGerir={podeGerir}
          alvos={alvos}
          perfis={perfis}
          avisar={avisar}
        />
      </PainelDeAba>

      <PainelDeAba ativa={aba} aba="a360">
        <Aba360
          meuId={meuId}
          podeGerir={podeGerir}
          ehColaborador={ehColaborador}
          ehGestao={
            (realRole === 'rh' || realRole === 'cfo') &&
            (papelDaTela === 'rh' || papelDaTela === 'cfo')
          }
          perfis={perfis}
          avisar={avisar}
        />
      </PainelDeAba>

      <PainelDeAba ativa={aba} aba="atas">
        <AbaAtas meuId={meuId} podeGerir={podeGerir} perfis={perfis} avisar={avisar} />
      </PainelDeAba>

      <Toast show={toastMsg !== ''}>{toastMsg}</Toast>
    </div>
  )
}

/* ─────────────────────────────── Aba PDI ───────────────────────────────── */

interface AbaPdiProps {
  meuId: string
  podeGerir: boolean
  alvos: PerfilResumo[]
  /** Mapa de nomes — o relatório impresso precisa dizer de quem ele é. */
  perfis: Record<string, PerfilResumo>
  avisar: (msg: string) => void
}

function AbaPdi({ meuId, podeGerir, alvos, perfis, avisar }: AbaPdiProps) {
  const [alvoId, setAlvoId] = useState('')
  const donoId = podeGerir ? alvoId : meuId

  const [planoId, setPlanoId] = useState<string | null>(null)
  /**
   * TODOS os PDIs ao alcance de quem olha — alimenta o bloco "Histórico de PDIs".
   *
   * Não é a lista do colaborador escolhido, e essa é a diferença que interessa:
   * o card antes só existia depois de uma escolha no formulário acima, e quem
   * abria a aba encontrava a tela sem tabela nenhuma. Quem escopa é a RLS de
   * `pdi_planos` (o dono, o time do líder — 0098/0102 —, RH e C-Level), não
   * este componente.
   */
  const [todosPdis, setTodosPdis] = useState<PdiPlano[]>([])
  /**
   * `role` é a visão (a prévia "Ver como" incluída) e só decide o que se
   * desenha; `realRole` é quem a pessoa É, e decide os botões que o backend
   * aceita — ver os laudos do Sólides abaixo.
   */
  const { role, realRole } = useAuth()
  /**
   * Mês do seletor do histórico; '' = todos. O RH e o C-Level começam no
   * corrente; o líder, em todos — ver `mesInicialDoHistorico`.
   */
  const [mes, setMes] = useState(() => mesInicialDoHistorico(role))
  /** Ciclo aberto pelo histórico; nulo = o mais recente. */
  const [planoEscolhido, setPlanoEscolhido] = useState<string | null>(null)
  /**
   * Ciclo cujo RELATÓRIO está no modal. Separado de `planoEscolhido` de
   * propósito: aquele troca o plano carregado no formulário acima, este só
   * abre um documento para leitura. Confundir os dois faria "ver o relatório
   * do ciclo passado" descartar silenciosamente o que estivesse digitado.
   */
  const [planoDoRelatorio, setPlanoDoRelatorio] = useState<PdiPlano | null>(null)
  const [relatorio, setRelatorio] = useState<ModeloRelatorioPdi | null>(null)
  const [ciclo, setCiclo] = useState('')
  const [dataInicio, setDataInicio] = useState('')
  const [etapa, setEtapa] = useState<EtapaPdi | null>(null)
  const [cargo, setCargo] = useState('')
  const [perfil, setPerfil] = useState('')
  const [status, setStatus] = useState<StatusPdi>('ativo')
  const [metas, setMetas] = useState<LinhaMeta[]>([])
  const [checkins, setCheckins] = useState<Record<string, LinhaCheckin>>({})
  const [avalEntregas, setAvalEntregas] = useState('')
  const [avalDesenvolvimento, setAvalDesenvolvimento] = useState('')
  const [avalRecomendacao, setAvalRecomendacao] = useState('')
  const [comentario, setComentario] = useState('')

  const [solides, setSolides] = useState<SolidesPerfil | null>(null)
  const [competencias, setCompetencias] = useState<SolidesCompetencia[]>([])
  /**
   * Quem sobe e quem abre o laudo sai do papel VERDADEIRO, não do `podeGerir`
   * que desenha o resto da aba: a prévia "Ver como" não pode fazer aparecer um
   * botão que o backend recusa.
   */
  const podeImportarSolides = podeImportarRelatorioSolides(realRole)
  const podeComentar = podeEditarComentarioDoPdi(realRole, meuId, donoId)
  /**
   * O `gestor_id` do dono do laudo sai de `alvos`, que já o traz — e, para o
   * líder, `alvos` É o time dele (gestor direto ou squad, 0098). O líder abre o
   * PDF de quem ele lidera, e é o servidor que confere de novo, no banco,
   * porque esta lista veio do navegador.
   */
  const doAlvo = alvos.find((a) => a.id === donoId)
  const podeAbrirSolides = podeAbrirRelatorioSolides(
    realRole,
    meuId,
    donoId,
    doAlvo?.gestor_id ?? null,
    doAlvo != null,
  )
  const inputSolides = useRef<HTMLInputElement>(null)
  const [enviandoSolides, setEnviandoSolides] = useState(false)
  const [erroSolides, setErroSolides] = useState('')
  const forcas = useMemo(() => competencias.filter((c) => c.eh_forca === true), [competencias])
  const gaps = useMemo(() => competencias.filter((c) => c.eh_gap_critico === true), [competencias])

  const [carregando, setCarregando] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')

  /** Carrega o PDI mais recente do dono + diagnóstico Sólides (RLS escopa). */
  const carregar = useCallback(async () => {
    setErro('')
    setPlanoId(null)
    setCiclo('')
    setDataInicio('')
    setEtapa(null)
    setCargo('')
    setPerfil('')
    setStatus('ativo')
    setMetas([])
    setCheckins({})
    setAvalEntregas('')
    setAvalDesenvolvimento('')
    setAvalRecomendacao('')
    setComentario('')
    setSolides(null)
    setCompetencias([])
    if (!donoId) return

    setCarregando(true)
    try {
      // A consulta é a DESTA pessoa, e não a lista completa do histórico: o
      // formulário precisa do ciclo do dono escolhido, e amarrá-lo à lista da
      // tabela faria a ficha esperar por (e recarregar com) dado que não é dela.
      // São poucas linhas por pessoa.
      const [planosRes, solidesRes, compRes] = await Promise.all([
        supabase
          .from('pdi_planos')
          .select('*')
          .eq('user_id', donoId)
          .order('created_at', { ascending: false }),
        supabase.from('solides_perfil').select('*').eq('user_id', donoId).maybeSingle(),
        supabase.from('solides_competencias').select('*').eq('user_id', donoId).order('nome'),
      ])
      setSolides((solidesRes.data as SolidesPerfil | null) ?? null)
      setCompetencias((compRes.data ?? []) as SolidesCompetencia[])

      const planos = (planosRes.data ?? []) as PdiPlano[]

      // Se o ciclo escolhido não é desta pessoa — trocou-se de colaborador com
      // a seleção antiga ainda na memória —, cai no mais recente em vez de
      // abrir vazio.
      const plano = planos.find((x) => x.id === planoEscolhido) ?? planos[0] ?? null
      if (!plano) return

      setPlanoId(plano.id)
      setCiclo(plano.ciclo ?? '')
      setDataInicio(plano.data_inicio ?? '')
      setEtapa(plano.etapa ?? null)
      setCargo(plano.cargo ?? '')
      setPerfil(plano.perfil ?? '')
      setStatus(plano.status)
      setAvalEntregas(plano.aval_entregas ?? '')
      setAvalDesenvolvimento(plano.aval_desenvolvimento ?? '')
      setAvalRecomendacao(plano.aval_recomendacao ?? '')
      setComentario(plano.comentario_colaborador ?? '')

      const [{ data: dataMetas }, { data: dataCheckins }] = await Promise.all([
        supabase.from('pdi_metas').select('*').eq('pdi_id', plano.id).order('ordem'),
        supabase.from('pdi_checkins').select('*').eq('pdi_id', plano.id),
      ])
      setMetas(
        ((dataMetas ?? []) as PdiMeta[]).map((m) => ({
          categoria: m.categoria,
          ponto_atencao: m.ponto_atencao ?? '',
          descricao: m.descricao,
          trilha: m.trilha ?? '',
          status: m.status,
        })),
      )
      const mapa: Record<string, LinhaCheckin> = {}
      for (const c of (dataCheckins ?? []) as PdiCheckin[]) {
        mapa[c.marco] = { data: c.data ?? '', texto: c.texto ?? '' }
      }
      setCheckins(mapa)
    } finally {
      setCarregando(false)
    }
  }, [donoId, planoEscolhido])

  /**
   * A lista da tabela — todos os PDIs que a RLS deixa passar.
   *
   * Separada de `carregar` de propósito: aquela depende do colaborador
   * escolhido e roda de novo a cada troca; esta não depende de escolha nenhuma,
   * que é justamente o ponto de a tabela aparecer com a aba.
   */
  const carregarTodosPdis = useCallback(async () => {
    const { data } = await supabase
      .from('pdi_planos')
      .select('*')
      .order('created_at', { ascending: false })
    setTodosPdis((data ?? []) as PdiPlano[])
  }, [])

  useEffect(() => {
    void carregar()
  }, [carregar])

  useEffect(() => {
    void carregarTodosPdis()
  }, [carregarTodosPdis])

  /** Os meses que o seletor oferece e as linhas do mês escolhido. */
  const mesesOferecidos = useMemo(() => mesesDoHistorico(todosPdis, new Date()), [todosPdis])
  const pdisDoMes = useMemo(() => filtrarPdisPorMes(todosPdis, mes), [todosPdis, mes])

  /**
   * "Abrir" leva o FORMULÁRIO para o dono daquele ciclo.
   *
   * Só trocar `planoEscolhido` não bastaria desde que a tabela passou a listar
   * gente diferente: o plano pedido não estaria entre os do colaborador
   * carregado, `carregar` cairia no mais recente DELE e a tela abriria um ciclo
   * que ninguém pediu — em silêncio, que é o pior jeito de errar.
   */
  function abrirNoFormulario(plano: PdiPlano) {
    if (podeGerir) setAlvoId(plano.user_id)
    setPlanoEscolhido(plano.id)
  }

  /**
   * Abre o relatório de um ciclo do histórico.
   *
   * Busca metas e check-ins DAQUELE plano no banco, em vez de reaproveitar o
   * estado da tela, por dois motivos: o ciclo pedido quase nunca é o que está
   * carregado no formulário, e o que o formulário tem pode ser edição ainda não
   * salva. Relatório mostra o registro, não o rascunho.
   */
  async function abrirRelatorio(plano: PdiPlano) {
    setPlanoDoRelatorio(plano)
    setRelatorio(null)
    const [{ data: dataMetas }, { data: dataCheckins }] = await Promise.all([
      supabase.from('pdi_metas').select('*').eq('pdi_id', plano.id).order('ordem'),
      supabase.from('pdi_checkins').select('*').eq('pdi_id', plano.id),
    ])
    setRelatorio(
      montarModeloDoPdi({
        plano,
        metas: (dataMetas ?? []) as PdiMeta[],
        checkins: (dataCheckins ?? []) as PdiCheckin[],
        nome: perfis[plano.user_id]?.nome ?? '—',
      }),
    )
  }

  /**
   * Janela nova + `print`, a mesma via do relatório de metas e do People
   * Analytics. Bloqueador de pop-up devolve `null`, e aí o silêncio pareceria
   * um botão quebrado — por isso o aviso.
   */
  function imprimirRelatorio() {
    if (relatorio == null) return
    const janela = window.open('', '_blank')
    if (janela == null) {
      avisar('Libere as janelas pop-up deste site para imprimir o relatório.')
      return
    }
    janela.document.write(construirRelatorioPdiHtml(relatorio))
    janela.document.close()
    janela.focus()
    janela.print()
  }

  function editarMeta(indice: number, mudanca: Partial<LinhaMeta>) {
    setMetas((atual) => atual.map((m, i) => (i === indice ? { ...m, ...mudanca } : m)))
  }

  function adicionarMeta(categoria: CategoriaMetaPdi) {
    setMetas((atual) => [
      ...atual,
      { categoria, ponto_atencao: '', descricao: '', trilha: '', status: 'a_iniciar' },
    ])
  }

  function removerMeta(indice: number) {
    setMetas((atual) => atual.filter((_, i) => i !== indice))
  }

  function editarCheckin(marco: string, mudanca: Partial<LinhaCheckin>) {
    setCheckins((atual) => ({ ...atual, [marco]: { ...(atual[marco] ?? CHECKIN_VAZIO), ...mudanca } }))
  }

  /**
   * RH: sobe o Relatório Comportamental DESTA pessoa e aplica na hora.
   *
   * Não passa pela fila de conferência da aba Testes — ela existe para
   * descobrir o dono de uma leva de PDFs, e aqui o dono é quem está aberto na
   * tela. O aviso de sucesso repete o nome que veio DENTRO do PDF: se o arquivo
   * for de outra pessoa, o erro aparece no segundo seguinte, e não meses depois
   * (a importação substitui o diagnóstico anterior).
   */
  async function enviarRelatorioSolides(arquivos: FileList | null) {
    const arquivo = arquivos?.[0]
    if (arquivo == null || donoId === '') return
    setErroSolides('')
    setEnviandoSolides(true)
    try {
      const corpo = new FormData()
      corpo.append('arquivo', arquivo)
      const { resultado } = await apiFetch<{
        resultado: { nome_no_pdf: string | null; perfil: string | null; competencias: number }
      }>(`/api/testes/solides/${donoId}/arquivo`, { method: 'POST', body: corpo })
      await carregar()
      avisar(
        `Relatório de ${resultado.nome_no_pdf ?? 'nome não lido'} aplicado · ` +
          `${resultado.perfil ?? 'perfil não lido'} · ${resultado.competencias} competências.`,
      )
    } catch (e) {
      setErroSolides(e instanceof Error ? e.message : 'Não foi possível ler este relatório.')
    } finally {
      setEnviandoSolides(false)
      // Sem isto, escolher o MESMO arquivo de novo não dispara `change`.
      if (inputSolides.current) inputSolides.current.value = ''
    }
  }

  /** Gestor: cria (POST) ou substitui (PUT) o plano + metas + check-ins. */
  async function salvar() {
    setErro('')
    if (!donoId) {
      setErro('Escolha o colaborador do PDI.')
      return
    }
    if (metas.some((m) => m.descricao.trim() === '')) {
      setErro('Toda meta do PDI precisa de uma descrição (remova as linhas vazias).')
      return
    }
    setSalvando(true)
    try {
      const body = {
        user_id: donoId,
        ciclo: ciclo || null,
        data_inicio: dataInicio || null,
        etapa,
        cargo: cargo || null,
        perfil: perfil || null,
        status,
        aval_entregas: avalEntregas || null,
        aval_desenvolvimento: avalDesenvolvimento || null,
        aval_recomendacao: avalRecomendacao || null,
        // A chave só viaja se quem está salvando pode escrever nela: ausente,
        // o backend deixa a coluna como está, e o comentário que o colaborador
        // escreveu não é apagado por um salvamento de quem não podia tocá-lo.
        ...(podeComentar ? { comentario_colaborador: comentario || null } : {}),
        metas: metas.map((m) => ({
          categoria: m.categoria,
          ponto_atencao: m.ponto_atencao || null,
          descricao: m.descricao,
          trilha: m.trilha || null,
          status: m.status,
        })),
        checkins: MARCOS_CHECKIN.filter(
          (marco) => (checkins[marco]?.data ?? '') !== '' || (checkins[marco]?.texto ?? '') !== '',
        ).map((marco) => ({
          marco,
          data: checkins[marco]?.data || null,
          texto: checkins[marco]?.texto || null,
        })),
      }
      if (planoId) {
        await apiFetch(`/api/feedback-pdi/pdi/${planoId}`, {
          method: 'PUT',
          body: JSON.stringify(body),
        })
      } else {
        await apiFetch('/api/feedback-pdi/pdi', { method: 'POST', body: JSON.stringify(body) })
      }
      avisar('PDI salvo.')
      await Promise.all([carregar(), carregarTodosPdis()])
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar o PDI.')
    } finally {
      setSalvando(false)
    }
  }

  /** Colaborador: único campo editável é o próprio comentário. */
  async function salvarComentario() {
    if (!planoId) return
    setErro('')
    setSalvando(true)
    try {
      await apiFetch(`/api/feedback-pdi/pdi/${planoId}/comentario`, {
        method: 'PATCH',
        body: JSON.stringify({ comentario }),
      })
      avisar('Comentário salvo.')
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar o comentário.')
    } finally {
      setSalvando(false)
    }
  }

  const marcosSugeridos = useMemo(() => datasDosMarcos(dataInicio), [dataInicio])
  const readOnly = !podeGerir
  const temConteudo = donoId !== '' && (!readOnly || planoId != null)

  return (
    <>
      <Block
        number={<Target size={15} />}
        title="PDI do colaborador"
        subtitle="Diagnóstico Sólides e plano de desenvolvimento"
        headerRight={<Tag>{podeGerir ? 'Visão do líder' : 'Visão do colaborador'}</Tag>}
      >
        {podeGerir && (
          <div className="grid">
            <Field label="Colaborador" required>
              <select value={alvoId} onChange={(e) => setAlvoId(e.target.value)}>
                <option value="">— Escolha um colaborador —</option>
                {alvos.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome ?? p.id}
                    {p.setor ? ` · ${p.setor}` : ''}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Status do PDI">
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as StatusPdi)}
                disabled={!donoId}
              >
                {(Object.keys(STATUS_PDI_LABEL) as StatusPdi[]).map((s) => (
                  <option key={s} value={s}>
                    {STATUS_PDI_LABEL[s]}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        )}

        {carregando && (
          <>
            <Esqueleto altura={38} radius={10} style={{ marginBottom: 14 }} />
            <EsqueletoDePilha quantidade={3} altura={110} rotulo="Carregando o PDI…" />
          </>
        )}
        {!carregando && podeGerir && !donoId && (
          <p className="flow-note">Escolha um colaborador acima para carregar ou criar o PDI.</p>
        )}
        {!carregando && readOnly && planoId == null && (
          <p className="flow-note">Seu líder ainda não registrou um PDI para você.</p>
        )}

        {!carregando && temConteudo && (
          <div className="grid" style={{ marginTop: podeGerir ? 16 : 0 }}>
            <Field label="Ciclo" hint="· ex.: 2026.1">
              {readOnly ? (
                <div className="ro val">{ciclo || '—'}</div>
              ) : (
                <input value={ciclo} onChange={(e) => setCiclo(e.target.value)} placeholder="2026.1" />
              )}
            </Field>
            <Field label="Início do ciclo" hint="· define as datas dos marcos">
              {readOnly ? (
                <div className="ro val">{dataInicio ? formatarData(dataInicio) : '—'}</div>
              ) : (
                <input
                  type="date"
                  value={dataInicio}
                  onChange={(e) => setDataInicio(e.target.value)}
                />
              )}
            </Field>
            <Field label="Cargo no ciclo">
              {readOnly ? (
                <div className="ro val">{cargo || '—'}</div>
              ) : (
                <input value={cargo} onChange={(e) => setCargo(e.target.value)} />
              )}
            </Field>
            <Field label="Perfil">
              {readOnly ? (
                <div className="ro val">{perfil || '—'}</div>
              ) : (
                <input value={perfil} onChange={(e) => setPerfil(e.target.value)} />
              )}
            </Field>
            {readOnly && (
              <Field label="Status do PDI">
                <div className="ro val">{STATUS_PDI_LABEL[status]}</div>
              </Field>
            )}
          </div>
        )}

        {!carregando && temConteudo && (
          <>
            <h4 style={{ marginTop: 22 }}>Ciclo do PDI</h4>
            <ReguaDoCiclo
              atual={etapa}
              readOnly={readOnly}
              aoEscolher={(nova) => setEtapa(nova === etapa ? null : nova)}
            />
          </>
        )}
      </Block>

      {!carregando && temConteudo && (
        <>
          <Block
            number={<Sparkles size={15} />}
            title="Diagnóstico Sólides"
            subtitle="Perfil comportamental e competências importados do Sólides"
            className="mt-4"
          >
            {erroSolides !== '' && (
              <p className="login-err" style={{ marginBottom: 12 }}>
                {erroSolides}
              </p>
            )}
            {/* O input fica fora dos ramos: os dois botões abaixo — "importar" e
                "substituir" — clicam nele, e um input por ramo perderia a
                referência ao trocar de estado. */}
            {podeImportarSolides && (
              <input
                ref={inputSolides}
                type="file"
                accept="application/pdf"
                style={{ display: 'none' }}
                onChange={(e) => void enviarRelatorioSolides(e.target.files)}
              />
            )}
            {solides == null && competencias.length === 0 ? (
              podeImportarSolides ? (
                <div className="grid">
                  <Field
                    label="Relatório comportamental"
                    hint="· PDF do Sólides, modelo REGULAR"
                  >
                    <Button
                      type="button"
                      onClick={() => inputSolides.current?.click()}
                      disabled={enviandoSolides}
                    >
                      <Upload size={15} />{' '}
                      {enviandoSolides ? 'Lendo o relatório…' : 'Importar relatório do Sólides'}
                    </Button>
                  </Field>
                </div>
              ) : (
                <p className="flow-note">
                  Sem diagnóstico Sólides importado para este colaborador. Os dados aparecerão aqui
                  após a importação pelo RH.
                </p>
              )
            ) : (
              <>
                {solides != null && (
                  <div className="grid">
                    <Field label="Perfil">
                      <div className="ro val">{solides.perfil ?? '—'}</div>
                    </Field>
                    <Field label="Fatores (E / C / P / A)">
                      <div className="ro val">
                        {[
                          solides.fator_executor,
                          solides.fator_comunicador,
                          solides.fator_planejador,
                          solides.fator_analista,
                        ]
                          .map((f) => f ?? '—')
                          .join(' / ')}
                      </div>
                    </Field>
                    <Field label="Talento">
                      <div className="ro val">{solides.talento ?? '—'}</div>
                    </Field>
                    <Field label="Áreas aderentes">
                      <div className="ro val">{solides.aderentes ?? '—'}</div>
                    </Field>
                    {/* O líder NÃO abre o laudo: a rota devolve 403 para ele
                        (minimização — ele já lê o diagnóstico acima). Antes o
                        botão aparecia e o clique morria calado. */}
                    {(solides.arquivo_path != null && podeAbrirSolides) || podeImportarSolides ? (
                      <Field label="Relatório original">
                        <div className="sol-acoes">
                          {solides.arquivo_path != null && podeAbrirSolides && (
                            <SmallButton
                              type="button"
                              onClick={() => void abrirRelatorioSolides(donoId)}
                            >
                              Abrir PDF do Sólides
                            </SmallButton>
                          )}
                          {podeImportarSolides && (
                            <SmallButton
                              type="button"
                              onClick={() => inputSolides.current?.click()}
                              disabled={enviandoSolides}
                            >
                              {enviandoSolides ? 'Lendo…' : 'Substituir relatório'}
                            </SmallButton>
                          )}
                        </div>
                      </Field>
                    ) : null}
                  </div>
                )}
                {competencias.length > 0 && (
                  <>
                    {/* Forças e gaps eram uma coluna "Leitura" no meio da tabela;
                        no original são duas seções em chips, lado a lado — é o
                        que a conversa de PDI usa primeiro. */}
                    <div className="diag" style={{ marginTop: 20 }}>
                      <div>
                        <h4>Top forças naturais</h4>
                        <div className="chips" style={{ marginTop: 8 }}>
                          {forcas.length > 0 ? (
                            forcas.map((c) => (
                              <span key={c.id} className="chip-f">
                                {c.nome}
                              </span>
                            ))
                          ) : (
                            <span className="diag-vazio">Sem forças mapeadas</span>
                          )}
                        </div>
                      </div>
                      <div>
                        <h4>Pontos de atenção</h4>
                        <div className="chips" style={{ marginTop: 8 }}>
                          {gaps.length > 0 ? (
                            gaps.map((c) => (
                              <span key={c.id} className="chip-g">
                                {c.nome}
                              </span>
                            ))
                          ) : (
                            <span className="chip-f">Nenhum nível abaixo da faixa esperada</span>
                          )}
                        </div>
                      </div>
                    </div>

                    <h4 style={{ marginTop: 22 }}>Competências avaliadas</h4>
                    <div style={{ marginTop: 10 }}>
                      <Table>
                        <thead>
                          <tr>
                            <th>Competência</th>
                            <th>Nível</th>
                          </tr>
                        </thead>
                        <tbody>
                          {competencias.map((c) => (
                            <tr key={c.id}>
                              <td>{c.nome}</td>
                              <td>{c.nivel ?? '—'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </Table>
                    </div>
                  </>
                )}
              </>
            )}
          </Block>

          {/* Os testes feitos fora do portal, que o RH anexou sem digitar número
              (0110): é olhando para eles que se escrevem as metas comportamentais
              logo abaixo. Quem vê é o servidor que decide — dono, líder do time,
              RH/C-Level —, e são as mesmas pessoas que chegam a esta ficha. */}
          <Block
            number={<Paperclip size={15} />}
            title="Testes comportamentais anexados"
            subtitle="Relatórios de testes feitos fora do portal — base da análise comportamental"
            className="mt-4"
          >
            <TestesAnexados
              userId={donoId}
              vazio="Nenhum teste anexado para este colaborador. O RH anexa em Testes comportamentais › Anexar testes."
            />
          </Block>

          <TabelaMetasPdi
            categoria="comportamental"
            metas={metas}
            readOnly={readOnly}
            onEditar={editarMeta}
            onRemover={removerMeta}
            onAdicionar={adicionarMeta}
          />
          <TabelaMetasPdi
            categoria="tecnica"
            metas={metas}
            readOnly={readOnly}
            onEditar={editarMeta}
            onRemover={removerMeta}
            onAdicionar={adicionarMeta}
          />

          <Block
            number={<ClipboardCheck size={15} />}
            title="Check-ins do ciclo"
            subtitle="Marcos de acompanhamento: início, 30/60/90 dias, 6 meses e encerramento"
            className="mt-4"
          >
            <Table>
              <thead>
                <tr>
                  <th>Marco</th>
                  <th>Data</th>
                  <th>Registro da conversa</th>
                </tr>
              </thead>
              <tbody>
                {MARCOS_CHECKIN.map((marco) => {
                  const linha = checkins[marco] ?? CHECKIN_VAZIO
                  // Data sugerida a partir do início do ciclo. É sugestão, não
                  // imposição: o marco pode ter sido remarcado, e o que vale é o
                  // que o líder gravou.
                  const sugerida = marcosSugeridos[marco]
                  return (
                    <tr key={marco}>
                      <td>{marco}</td>
                      <td className="num">
                        {readOnly ? (
                          linha.data ? (
                            formatarData(linha.data)
                          ) : (
                            '—'
                          )
                        ) : (
                          <>
                            <input
                              type="date"
                              value={linha.data}
                              onChange={(e) => editarCheckin(marco, { data: e.target.value })}
                            />
                            {linha.data === '' && sugerida != null && (
                              <button
                                type="button"
                                className="ci-sugerida"
                                onClick={() => editarCheckin(marco, { data: sugerida })}
                              >
                                usar {formatarData(sugerida)}
                              </button>
                            )}
                          </>
                        )}
                      </td>
                      <td>
                        {readOnly ? (
                          linha.texto || '—'
                        ) : (
                          <input
                            value={linha.texto}
                            placeholder="Como foi a conversa…"
                            onChange={(e) => editarCheckin(marco, { texto: e.target.value })}
                          />
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </Table>
          </Block>

          <Block
            number={<ListChecks size={15} />}
            title="Avaliação final do ciclo"
            subtitle="Preenchida pelo líder no encerramento do PDI"
            className="mt-4"
          >
            <div className="f full">
              <label>Entregas do ciclo</label>
              <textarea
                value={avalEntregas}
                disabled={readOnly}
                placeholder="Como foram as entregas do período…"
                onChange={(e) => setAvalEntregas(e.target.value)}
              />
            </div>
            <div className="f full" style={{ marginTop: 12 }}>
              <label>Desenvolvimento observado</label>
              <textarea
                value={avalDesenvolvimento}
                disabled={readOnly}
                placeholder="Evolução nas metas comportamentais e técnicas…"
                onChange={(e) => setAvalDesenvolvimento(e.target.value)}
              />
            </div>
            <div className="f full" style={{ marginTop: 12 }}>
              <label>Recomendação</label>
              <textarea
                value={avalRecomendacao}
                disabled={readOnly}
                placeholder="Próximos passos recomendados…"
                onChange={(e) => setAvalRecomendacao(e.target.value)}
              />
            </div>

            <div className="f full" style={{ marginTop: 16 }}>
              <label>Comentários do colaborador</label>
              <textarea
                value={comentario}
                disabled={!podeComentar}
                placeholder="Percepções do colaborador sobre o ciclo e o plano…"
                onChange={(e) => setComentario(e.target.value)}
              />
            </div>

            {erro && <p className="login-err">{erro}</p>}

            <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end' }}>
              {podeGerir ? (
                <Button variant="pri" disabled={salvando} onClick={() => void salvar()}>
                  <Save size={16} /> {salvando ? 'Salvando…' : 'Salvar PDI'}
                </Button>
              ) : (
                <Button
                  variant="pri"
                  disabled={salvando || planoId == null}
                  onClick={() => void salvarComentario()}
                >
                  <Save size={16} /> {salvando ? 'Salvando…' : 'Salvar comentário'}
                </Button>
              )}
            </div>
          </Block>
        </>
      )}

      {/* FORA do `temConteudo`, e é a mudança que importa: a tabela deixou de
          ser "os ciclos de quem está selecionado" — que não existiam antes da
          primeira escolha — e passou a ser a lista dos PDIs ao alcance de quem
          olha. Quem abre a aba já vê dado, que era a queixa.

          Continua depois dos blocos do ciclo corrente: os cards de Sólides,
          check-ins e avaliação final descrevem o PDI ABERTO, e o histórico
          entre eles partiria o plano ao meio. */}
      <Block
        number={<ListChecks size={15} />}
        title="Histórico de PDIs"
        subtitle="Registros salvos, com o relatório completo do ciclo"
        className="mt-4"
        headerRight={<Tag>{pdisDoMes.length}</Tag>}
      >
        {/* O seletor some quando não há PDI nenhum: um filtro com uma opção só
            pede uma escolha que não existe. Mesma regra (e mesmas classes) do
            seletor de competência do histórico de Diárias. */}
        {mesesOferecidos.length > 0 && (
          <div className="busca-coluna">
            <div className="busca-linha">
              <select
                className="busca-mes"
                value={mes}
                onChange={(e) => setMes(e.target.value)}
                aria-label="Filtrar por mês"
              >
                <option value="">Todos os meses</option>
                {mesesOferecidos.map((m) => (
                  <option key={m} value={m}>
                    {rotuloDoMes(m)}
                  </option>
                ))}
              </select>
            </div>
            <p className="hint">O mês é o do registro do PDI, não o do início do ciclo.</p>
          </div>
        )}

        <Table rolar={pdisDoMes.length > LINHAS_ANTES_DE_ROLAR}>
          <thead>
            <tr>
              <th>Colaborador</th>
              <th>Ciclo</th>
              <th>Cargo</th>
              <th>Início</th>
              <th>Status</th>
              <th>Última atualização</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {pdisDoMes.length === 0 && (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: 16, color: 'var(--muted)' }}>
                  {/* Diz QUAL mês está vazio. "Nenhum PDI" seco, com um filtro
                      ligado logo acima, repetiria o mal-entendido que esta
                      tabela veio corrigir: parece falta de dado, é recorte. */}
                  {todosPdis.length === 0
                    ? 'Nenhum PDI salvo ainda.'
                    : `Nenhum PDI registrado em ${rotuloDoMes(mes)}.`}
                </td>
              </tr>
            )}
            {pdisDoMes.map((h) => {
              const aberto = h.id === planoId
              return (
                <tr key={h.id}>
                  <td>{perfis[h.user_id]?.nome ?? '—'}</td>
                  <td>
                    <b>{h.ciclo || '—'}</b>
                  </td>
                  <td>{h.cargo || '—'}</td>
                  <td className="num">{h.data_inicio ? formatarData(h.data_inicio) : '—'}</td>
                  <td>
                    <Pill variant={STATUS_PDI_PILL[h.status]}>{STATUS_PDI_LABEL[h.status]}</Pill>
                  </td>
                  <td className="num">{formatarData(h.updated_at ?? h.created_at)}</td>
                  <td className="act">
                    {/* Duas ações diferentes, e é a distinção que importa:
                        "Abrir" TROCA o plano do formulário acima (edição),
                        "Ver relatório" só LÊ o ciclo (documento). O ciclo em
                        exibição perde o "Abrir" — já está aberto —, mas
                        mantém o relatório: é o mais consultado dos dois.

                        O flex é do <div>, e não do <td>: `display:flex` na
                        própria célula a tira do layout de tabela e desalinha
                        a linha. O `gap` existe porque "em exibição" é texto
                        e encostava no botão verde. */}
                    <div
                      style={{
                        display: 'flex',
                        gap: 10,
                        alignItems: 'center',
                        justifyContent: 'flex-end',
                        flexWrap: 'wrap',
                      }}
                    >
                      {aberto ? (
                        <span className="hint">em exibição</span>
                      ) : (
                        <SmallButton onClick={() => abrirNoFormulario(h)}>Abrir</SmallButton>
                      )}
                      <SmallButton tone="approve" onClick={() => void abrirRelatorio(h)}>
                        Ver relatório
                      </SmallButton>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </Table>
      </Block>

      <Modal
        open={planoDoRelatorio != null}
        title="Relatório do PDI"
        subtitle={
          planoDoRelatorio
            ? `${perfis[planoDoRelatorio.user_id]?.nome ?? '—'} · Ciclo ${planoDoRelatorio.ciclo || '—'}`
            : undefined
        }
        onClose={() => {
          setPlanoDoRelatorio(null)
          setRelatorio(null)
        }}
      >
        {relatorio == null ? (
          <p className="flow-note">Montando o relatório…</p>
        ) : (
          <RelatorioDoPdi modelo={relatorio} aoImprimir={imprimirRelatorio} />
        )}
      </Modal>
    </>
  )
}

/* ────────────────────── Relatório de um ciclo de PDI ───────────────────── */

/**
 * O ciclo inteiro em documento, dentro do modal aberto pelo histórico.
 *
 * Só desenha — quem monta os dados é `montarModeloDoPdi`, e é de propósito: a
 * versão impressa (`construirRelatorioPdiHtml`) lê o MESMO modelo. Calcular
 * qualquer coisa aqui faria a tela e o papel divergirem com o tempo.
 */
function RelatorioDoPdi({
  modelo,
  aoImprimir,
}: {
  modelo: ModeloRelatorioPdi
  aoImprimir: () => void
}) {
  return (
    <>
      <div className="grid">
        <Field label="Ciclo">
          <div className="ro val">{modelo.ciclo}</div>
        </Field>
        <Field label="Cargo no ciclo">
          <div className="ro val">{modelo.cargo}</div>
        </Field>
        <Field label="Perfil">
          <div className="ro val">{modelo.perfil}</div>
        </Field>
        <Field label="Início do ciclo">
          <div className="ro val">{modelo.dataInicio}</div>
        </Field>
        <Field label="Etapa do ciclo">
          <div className="ro val">{modelo.etapa}</div>
        </Field>
        <Field label="Situação do plano">
          <div className="ro val">{modelo.status}</div>
        </Field>
      </div>

      <MetasDoRelatorio
        titulo="Metas comportamentais"
        linhas={modelo.comportamentais}
        vazio="Nenhuma meta comportamental registrada neste ciclo."
      />
      <MetasDoRelatorio
        titulo="Metas técnicas"
        linhas={modelo.tecnicas}
        vazio="Nenhuma meta técnica registrada neste ciclo."
      />

      <h4 style={{ marginTop: 22 }}>
        Check-ins do ciclo · {modelo.checkinsFeitos} de {modelo.checkins.length} registrados
      </h4>
      <Table>
        <thead>
          <tr>
            <th>Marco</th>
            <th>Data</th>
            <th>Registro da conversa</th>
          </tr>
        </thead>
        <tbody>
          {modelo.checkins.map((c) => (
            <tr key={c.marco}>
              <td>
                <b>{c.marco}</b>
              </td>
              <td className="num">{c.data}</td>
              {/* Marco sem registro fica VISÍVEL e nomeado. Escondê-lo daria ao
                  relatório cara de completo com metade do acompanhamento em
                  falta — que é justamente o que a conversa precisa enxergar. */}
              <td className={c.preenchido ? undefined : 'hint'}>
                {c.preenchido ? c.texto : 'Sem registro'}
              </td>
            </tr>
          ))}
        </tbody>
      </Table>

      <h4 style={{ marginTop: 22 }}>Avaliação final do ciclo</h4>
      <CampoRelatorio rotulo="Entregas do ciclo" valor={modelo.avaliacao.entregas} />
      <CampoRelatorio rotulo="Desenvolvimento observado" valor={modelo.avaliacao.desenvolvimento} />
      <CampoRelatorio rotulo="Recomendação" valor={modelo.avaliacao.recomendacao} />
      <CampoRelatorio rotulo="Comentários do colaborador" valor={modelo.avaliacao.comentario} />

      <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end' }}>
        <Button variant="pri" onClick={aoImprimir}>
          <Printer size={16} /> Imprimir
        </Button>
      </div>
    </>
  )
}

/** Uma família de metas dentro do relatório. */
function MetasDoRelatorio({
  titulo,
  linhas,
  vazio,
}: {
  titulo: string
  linhas: ModeloRelatorioPdi['comportamentais']
  vazio: string
}) {
  return (
    <>
      <h4 style={{ marginTop: 22 }}>{titulo}</h4>
      {linhas.length === 0 ? (
        <p className="flow-note">{vazio}</p>
      ) : (
        <Table>
          <thead>
            <tr>
              <th>Meta</th>
              <th>Ponto de atenção</th>
              <th>Horizonte</th>
              <th>Situação</th>
            </tr>
          </thead>
          <tbody>
            {linhas.map((l, i) => (
              <tr key={`${l.descricao}-${i}`}>
                <td>{l.descricao}</td>
                <td>{l.pontoAtencao}</td>
                <td>{l.trilha}</td>
                <td>
                  <Pill variant={STATUS_META_PDI_PILL[l.status]}>{l.statusLabel}</Pill>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </>
  )
}

/* ─────────────────────── Tabela de metas do PDI ────────────────────────── */

interface TabelaMetasPdiProps {
  categoria: CategoriaMetaPdi
  metas: LinhaMeta[]
  readOnly: boolean
  onEditar: (indice: number, mudanca: Partial<LinhaMeta>) => void
  onRemover: (indice: number) => void
  onAdicionar: (categoria: CategoriaMetaPdi) => void
}

function TabelaMetasPdi({
  categoria,
  metas,
  readOnly,
  onEditar,
  onRemover,
  onAdicionar,
}: TabelaMetasPdiProps) {
  const linhas = metas
    .map((meta, indice) => ({ meta, indice }))
    .filter(({ meta }) => meta.categoria === categoria)

  return (
    <Block
      number={<Flag size={15} />}
      title={`Metas ${categoria === 'comportamental' ? 'comportamentais' : 'técnicas'}`}
      subtitle={`Desenvolvimento ${CATEGORIA_META_LABEL[categoria].toLowerCase()} em horizontes de 30, 60 e 90 dias`}
      className="mt-4"
      headerRight={
        readOnly ? undefined : (
          <SmallButton tone="approve" onClick={() => onAdicionar(categoria)}>
            <Plus size={13} /> Adicionar meta
          </SmallButton>
        )
      }
    >
      <Table>
        <thead>
          <tr>
            <th>Ponto de atenção</th>
            <th>Meta / ação de desenvolvimento</th>
            <th>Horizonte</th>
            <th>Status</th>
            {!readOnly && <th>Ação</th>}
          </tr>
        </thead>
        <tbody>
          {linhas.length === 0 && (
            <tr>
              <td
                colSpan={readOnly ? 4 : 5}
                style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}
              >
                Nenhuma meta {categoria === 'comportamental' ? 'comportamental' : 'técnica'}{' '}
                registrada neste ciclo.
              </td>
            </tr>
          )}
          {linhas.map(({ meta, indice }) => (
            <tr key={indice}>
              <td>
                {readOnly ? (
                  meta.ponto_atencao || '—'
                ) : (
                  <input
                    value={meta.ponto_atencao}
                    placeholder="Gap observado…"
                    onChange={(e) => onEditar(indice, { ponto_atencao: e.target.value })}
                  />
                )}
              </td>
              <td>
                {readOnly ? (
                  meta.descricao
                ) : (
                  <input
                    value={meta.descricao}
                    placeholder="O que será desenvolvido…"
                    onChange={(e) => onEditar(indice, { descricao: e.target.value })}
                  />
                )}
              </td>
              <td>
                {readOnly ? (
                  meta.trilha ? (
                    TRILHA_LABEL[meta.trilha]
                  ) : (
                    '—'
                  )
                ) : (
                  <select
                    value={meta.trilha}
                    onChange={(e) => onEditar(indice, { trilha: e.target.value as Trilha | '' })}
                  >
                    <option value="">—</option>
                    {(Object.keys(TRILHA_LABEL) as Trilha[]).map((t) => (
                      <option key={t} value={t}>
                        {TRILHA_LABEL[t]}
                      </option>
                    ))}
                  </select>
                )}
              </td>
              <td>
                {readOnly ? (
                  <Pill variant={STATUS_META_PDI_PILL[meta.status]}>
                    {STATUS_META_PDI_LABEL[meta.status]}
                  </Pill>
                ) : (
                  <select
                    value={meta.status}
                    onChange={(e) => onEditar(indice, { status: e.target.value as StatusMetaPdi })}
                  >
                    {(Object.keys(STATUS_META_PDI_LABEL) as StatusMetaPdi[]).map((s) => (
                      <option key={s} value={s}>
                        {STATUS_META_PDI_LABEL[s]}
                      </option>
                    ))}
                  </select>
                )}
              </td>
              {!readOnly && (
                <td>
                  <SmallButton tone="reject" onClick={() => onRemover(indice)}>
                    Remover
                  </SmallButton>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </Table>
    </Block>
  )
}

/**
 * Régua das seis etapas do ciclo. Clicável para quem edita — clicar na etapa
 * atual a desmarca, para o líder poder voltar ao estado "sem etapa registrada".
 */
function ReguaDoCiclo({
  atual,
  readOnly,
  aoEscolher,
}: {
  atual: EtapaPdi | null
  readOnly: boolean
  aoEscolher: (etapa: EtapaPdi) => void
}) {
  return (
    <div className="cyc" style={{ marginTop: 12 }}>
      {ETAPAS_PDI.map((e, i) => {
        const situacao = etapaAlcancada(e, atual)
        const classe =
          `cs ${situacao === 'cumprida' ? 'done' : situacao === 'atual' ? 'cur' : ''}`.trim()
        const conteudo = (
          <>
            <span className="cd">{i + 1}</span>
            {ETAPA_PDI_LABEL[e]}
          </>
        )
        return readOnly ? (
          <div key={e} className={classe}>
            {conteudo}
          </div>
        ) : (
          <button
            key={e}
            type="button"
            className={classe}
            aria-pressed={situacao === 'atual'}
            onClick={() => aoEscolher(e)}
          >
            {conteudo}
          </button>
        )
      })}
    </div>
  )
}

/* ───────────────────────────── Aba Feedback ────────────────────────────── */

interface AbaFeedbackProps {
  meuId: string
  podeGerir: boolean
  alvos: PerfilResumo[]
  perfis: Record<string, PerfilResumo>
  avisar: (msg: string) => void
}

function AbaFeedback({ meuId, podeGerir, alvos, perfis, avisar }: AbaFeedbackProps) {
  const [feedbacks, setFeedbacks] = useState<Feedback[]>([])
  const [detalhe, setDetalhe] = useState<Feedback | null>(null)

  const [alvoId, setAlvoId] = useState('')
  const [tipo, setTipo] = useState<TipoFeedback | ''>('')
  const [situacao, setSituacao] = useState('')
  const [comportamento, setComportamento] = useState('')
  const [impacto, setImpacto] = useState('')
  const [pergunta, setPergunta] = useState(PERGUNTA_APOIO_DEFAULT)
  const [fortes, setFortes] = useState('')
  const [desenvolver, setDesenvolver] = useState('')
  const [plano, setPlano] = useState('')
  const [prazoRetorno, setPrazoRetorno] = useState('')
  const [proxConversa, setProxConversa] = useState('')
  const [percepcao, setPercepcao] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  /** Leitura via supabase: o RLS entrega os recebidos + dos liderados + tudo (RH). */
  const recarregar = useCallback(async () => {
    const { data } = await supabase
      .from('feedbacks')
      .select('*')
      .order('created_at', { ascending: false })
    setFeedbacks((data ?? []) as Feedback[])
  }, [])

  useEffect(() => {
    void recarregar()
  }, [recarregar])

  /** Colaborador vê os RECEBIDOS; gestor vê os que registrou e os dos liderados. */
  const historico = podeGerir ? feedbacks : feedbacks.filter((f) => f.user_id === meuId)

  async function enviar() {
    setErro('')
    if (!alvoId) {
      setErro('Escolha o colaborador que recebe o feedback.')
      return
    }
    if (!tipo) {
      setErro('Escolha o tipo de feedback.')
      return
    }
    if (!situacao.trim() && !comportamento.trim() && !impacto.trim()) {
      setErro('Preencha pelo menos um dos campos do SBI: situação, comportamento ou impacto.')
      return
    }
    setEnviando(true)
    try {
      await apiFetch('/api/feedback-pdi/feedbacks', {
        method: 'POST',
        body: JSON.stringify({
          user_id: alvoId,
          tipo,
          situacao: situacao || null,
          comportamento: comportamento || null,
          impacto: impacto || null,
          pergunta: pergunta || null,
          fortes: fortes || null,
          desenvolver: desenvolver || null,
          plano: plano || null,
          prazo_retorno: prazoRetorno || null,
          prox_conversa: proxConversa || null,
          percepcao: percepcao || null,
        }),
      })
      setAlvoId('')
      setTipo('')
      setSituacao('')
      setComportamento('')
      setImpacto('')
      setPergunta(PERGUNTA_APOIO_DEFAULT)
      setFortes('')
      setDesenvolver('')
      setPlano('')
      setPrazoRetorno('')
      setProxConversa('')
      setPercepcao('')
      avisar('Feedback registrado.')
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível registrar o feedback.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <>
      {podeGerir && (
        <Block
          number={<MessageSquare size={15} />}
          title="Registrar feedback"
          subtitle="Método SBI: Situação, Comportamento, Impacto"
          headerRight={<Tag>Método SBI</Tag>}
        >
          <div className="grid">
            <Field label="Colaborador" required>
              <select value={alvoId} onChange={(e) => setAlvoId(e.target.value)}>
                <option value="">— Escolha um colaborador —</option>
                {alvos.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nome ?? p.id}
                    {p.setor ? ` · ${p.setor}` : ''}
                  </option>
                ))}
              </select>
            </Field>
            <div className="f">
              <label>
                Tipo de feedback <span className="req">*</span>
              </label>
              <div className="seg">
                {(Object.keys(TIPO_FEEDBACK_LABEL) as TipoFeedback[]).map((t) => (
                  <label key={t}>
                    <input
                      type="radio"
                      name="fbtipo"
                      value={t}
                      checked={tipo === t}
                      onChange={() => setTipo(t)}
                    />
                    <span>{TIPO_FEEDBACK_LABEL[t]}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>

          {/* Cada letra do SBI num quadrado, como no original: o método só ajuda
              se as três partes forem visivelmente três partes. */}
          <div className="sbi" style={{ marginTop: 18 }}>
            <div className="sbi-row">
              <span className="sbi-b">S</span>
              <Field label="Situação" hint="· o contexto específico">
                <textarea
                  placeholder="Na reunião de segunda-feira…"
                  value={situacao}
                  onChange={(e) => setSituacao(e.target.value)}
                />
              </Field>
            </div>
            <div className="sbi-row">
              <span className="sbi-b">B</span>
              <Field label="Comportamento" hint="· o que foi observado, sem julgamento">
                <textarea
                  placeholder="…você apresentou os números com clareza…"
                  value={comportamento}
                  onChange={(e) => setComportamento(e.target.value)}
                />
              </Field>
            </div>
            <div className="sbi-row">
              <span className="sbi-b">I</span>
              <Field label="Impacto" hint="· o efeito daquele comportamento">
                <textarea
                  placeholder="…e o cliente fechou com mais segurança."
                  value={impacto}
                  onChange={(e) => setImpacto(e.target.value)}
                />
              </Field>
            </div>
          </div>

          <Field
            label="Pergunta de apoio"
            hint="· feche sempre com uma pergunta"
            className="full"
          >
            <input value={pergunta} onChange={(e) => setPergunta(e.target.value)} />
          </Field>

          <div className="grid" style={{ marginTop: 16 }}>
            <Field label="Pontos fortes a reforçar">
              <textarea
                placeholder="Forças que a pessoa deve manter e potencializar…"
                value={fortes}
                onChange={(e) => setFortes(e.target.value)}
              />
            </Field>
            <Field label="Pontos a desenvolver">
              <textarea
                placeholder="O que precisa evoluir…"
                value={desenvolver}
                onChange={(e) => setDesenvolver(e.target.value)}
              />
            </Field>
          </div>

          <h4 style={{ marginTop: 22 }}>Plano de ação e próximos passos</h4>
          <Field label="Combinados e próximos passos" className="full">
            <textarea
              placeholder="O que ficou combinado nesta conversa…"
              value={plano}
              onChange={(e) => setPlano(e.target.value)}
            />
          </Field>

          <div className="grid" style={{ marginTop: 16 }}>
            <Field label="Prazo para retorno / acompanhamento">
              <input
                type="date"
                value={prazoRetorno}
                onChange={(e) => setPrazoRetorno(e.target.value)}
              />
            </Field>
            <Field label="Data da próxima conversa">
              <input
                type="date"
                value={proxConversa}
                onChange={(e) => setProxConversa(e.target.value)}
              />
            </Field>
          </div>

          {/* A coluna `percepcao` existe na tabela e o backend sempre a aceitou,
              mas nenhuma tela a escrevia — só o relatório a lia, sempre vazia. */}
          <h4 style={{ marginTop: 22 }}>Percepção do colaborador</h4>
          <Field label="Comentários, concordâncias e considerações" className="full">
            <textarea
              placeholder="Espaço para a visão do próprio colaborador…"
              value={percepcao}
              onChange={(e) => setPercepcao(e.target.value)}
            />
          </Field>

          {erro && <p className="login-err">{erro}</p>}

          <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end' }}>
            <Button variant="pri" disabled={enviando} onClick={() => void enviar()}>
              <Send size={16} /> {enviando ? 'Registrando…' : 'Registrar feedback'}
            </Button>
          </div>
        </Block>
      )}

      <Block
        number={<ListChecks size={15} />}
        title="Histórico de feedbacks"
        subtitle="Meta: 1 feedback formal por pessoa/mês"
        className={podeGerir ? 'mt-4' : ''}
      >
        <Table>
          <thead>
            <tr>
              <th>Data</th>
              <th>Colaborador</th>
              <th>Tipo</th>
              <th>Registrado por</th>
              <th>Relatório</th>
            </tr>
          </thead>
          <tbody>
            {historico.length === 0 && (
              <tr>
                <td colSpan={5} style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}>
                  Nenhum feedback registrado até agora.
                </td>
              </tr>
            )}
            {historico.map((f) => (
              <tr key={f.id}>
                <td className="num">{formatarData(f.created_at.slice(0, 10))}</td>
                <td>{perfis[f.user_id]?.nome ?? '—'}</td>
                <td>
                  <Pill variant={TIPO_FEEDBACK_PILL[f.tipo]}>{TIPO_FEEDBACK_LABEL[f.tipo]}</Pill>
                </td>
                <td>{perfis[f.autor_id]?.nome ?? '—'}</td>
                <td>
                  <SmallButton tone="approve" onClick={() => setDetalhe(f)}>
                    Ver relatório
                  </SmallButton>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
        <p className="priv-note">
          Cada colaborador vê apenas os próprios feedbacks; o líder vê os do seu time e o RH vê
          todos.
        </p>
      </Block>

      <Modal
        open={detalhe != null}
        title="Relatório do feedback"
        subtitle={
          detalhe
            ? `${perfis[detalhe.user_id]?.nome ?? '—'} · ${TIPO_FEEDBACK_LABEL[detalhe.tipo]} · ${formatarData(detalhe.created_at.slice(0, 10))}`
            : undefined
        }
        onClose={() => setDetalhe(null)}
      >
        {detalhe && (
          <>
            <CampoRelatorio rotulo="Situação (S)" valor={detalhe.situacao} />
            <CampoRelatorio rotulo="Comportamento (B)" valor={detalhe.comportamento} />
            <CampoRelatorio rotulo="Impacto (I)" valor={detalhe.impacto} />
            <CampoRelatorio rotulo="Pergunta de apoio" valor={detalhe.pergunta} />
            <CampoRelatorio rotulo="Pontos fortes" valor={detalhe.fortes} />
            <CampoRelatorio rotulo="A desenvolver" valor={detalhe.desenvolver} />
            <CampoRelatorio rotulo="Plano combinado" valor={detalhe.plano} />
            <CampoRelatorio
              rotulo="Prazo de retorno"
              valor={detalhe.prazo_retorno ? formatarData(detalhe.prazo_retorno) : null}
            />
            <CampoRelatorio
              rotulo="Próxima conversa"
              valor={detalhe.prox_conversa ? formatarData(detalhe.prox_conversa) : null}
            />
            <CampoRelatorio rotulo="Percepção do colaborador" valor={detalhe.percepcao} />
            <CampoRelatorio rotulo="Registrado por" valor={perfis[detalhe.autor_id]?.nome ?? null} />
          </>
        )}
      </Modal>
    </>
  )
}

/** Par rótulo + valor do relatório SBI dentro do modal. */
function CampoRelatorio({ rotulo, valor }: { rotulo: string; valor: string | null }) {
  return (
    <div className="f full" style={{ marginTop: 10 }}>
      <label>{rotulo}</label>
      <div className="ro val">{valor ?? '—'}</div>
    </div>
  )
}

/** Uma avaliação de líder no formulário — a pessoa pode ter várias. */
interface AvaliacaoLider {
  /** Chave estável do item na lista; nada a ver com o líder escolhido. */
  chave: string
  lider_id: string
  notas: (number | null)[]
  manter: string
  melhorar: string
}

function liderVazio(): AvaliacaoLider {
  return {
    chave: crypto.randomUUID(),
    lider_id: '',
    notas: Array(A360_LIDER.length).fill(null),
    manter: '',
    melhorar: '',
  }
}

/* ────────────────────────── Aba Avaliação 360 ──────────────────────────── */

/** Uma pergunta com a escala de 1 a 5. */
function LinhaEscala({
  pergunta,
  valor,
  aoEscolher,
  nome,
}: {
  pergunta: string
  valor: number | null
  aoEscolher: (n: number) => void
  nome: string
}) {
  return (
    <div className="a3-linha">
      <span className="a3-pergunta">{pergunta}</span>
      <div className="a3-escala">
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className="a3-opcao">
            <input
              type="radio"
              name={nome}
              value={n}
              checked={valor === n}
              onChange={() => aoEscolher(n)}
            />
            <span>{n}</span>
          </label>
        ))}
      </div>
    </div>
  )
}

/** Barras do consolidado: pergunta + média, com a cor da faixa. */
function BarrasDoBloco({ perguntas, medias }: { perguntas: readonly string[]; medias: (number | null)[] }) {
  return (
    <div className="a3-barras">
      {perguntas.map((p, i) => {
        const nota = medias[i] ?? null
        return (
          <div key={p} className="a3-barra-linha">
            <span className="a3-barra-lbl">{p}</span>
            <span className="a3-barra-trilho">
              <span
                className="a3-barra-preenchida"
                style={{ width: `${((nota ?? 0) / 5) * 100}%`, background: corDaNota(nota) }}
              />
            </span>
            <b className="a3-barra-valor">{nota != null ? nota.toFixed(1).replace('.', ',') : '—'}</b>
          </div>
        )
      })}
    </div>
  )
}

interface Aba360Props {
  meuId: string
  podeGerir: boolean
  /**
   * Colaborador — pelo papel que desenha a tela, prévia do RH incluída. Esconde
   * "O que disseram de você": o agregado do ciclo é leitura de quem conduz o
   * desenvolvimento, não do avaliado.
   */
  ehColaborador: boolean
  /**
   * RH ou C-Level DE VERDADE **e** também na tela. Os três painéis do 360 batem
   * em rotas `requireRole('rh','cfo')`: com `podeGerir`, que inclui líder, o
   * líder via três blocos "Visão do RH" renderizando "—" e erro 403. O papel da
   * tela entra junto porque a prévia promete mostrar o que o outro papel vê —
   * com só o verdadeiro, o RH em "ver como colaborador" seguia vendo tudo.
   */
  ehGestao: boolean
  perfis: Record<string, PerfilResumo>
  avisar: (msg: string) => void
}

/**
 * Avaliação 360 — cada pessoa preenche a PRÓPRIA avaliação, em cinco blocos.
 *
 * O que ela vê de volta é agregado e vem do backend: quem é líder recebe as
 * médias do que o time disse, e só a partir de A360_MINIMO respostas. As notas
 * individuais nunca chegam aqui — nem pelo RLS, nem pela API.
 */
function Aba360({ meuId, podeGerir, ehColaborador, ehGestao, perfis, avisar }: Aba360Props) {
  const [ciclo, setCiclo] = useState<Ciclo360 | null>(null)
  const [consolidado, setConsolidado] = useState<Consolidado360 | null>(null)
  const [carregando, setCarregando] = useState(true)
  /**
   * Falha ao CARREGAR é diferente de não haver ciclo. Sem separar, um erro de
   * rede aparecia como "Nenhum ciclo aberto no momento" — e o RH iria abrir um
   * ciclo que talvez já exista, atrás de um problema que é outro.
   */
  const [falhouCarregar, setFalhouCarregar] = useState(false)
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  const [auto, setAuto] = useState<(number | null)[]>(Array(A360_AUTO.length).fill(null))
  const [fortes, setFortes] = useState('')
  const [desenvolver, setDesenvolver] = useState('')
  const [empresa, setEmpresa] = useState<(number | null)[]>(Array(A360_EMPRESA.length).fill(null))
  const [enps, setEnps] = useState<number | null>(null)
  const [comentario, setComentario] = useState('')
  const [equipe, setEquipe] = useState<(number | null)[]>(Array(A360_EQUIPE.length).fill(null))
  /**
   * Um item por líder avaliado. Começa com um em branco — a pessoa pode deixar
   * assim (sem escolher ninguém) e o bloco não é enviado.
   */
  const [avaliacoesLider, setAvaliacoesLider] = useState<AvaliacaoLider[]>([liderVazio()])
  const [pares, setPares] = useState<{ par_id: string; notas: (number | null)[] }[]>([])
  const [novoTitulo, setNovoTitulo] = useState('')

  const recarregar = useCallback(async () => {
    setCarregando(true)
    setFalhouCarregar(false)
    try {
      const { ciclo } = await apiFetch<{ ciclo: Ciclo360 | null }>('/api/feedback-pdi/a360/ciclo')
      setCiclo(ciclo)
      if (ciclo != null) {
        const { consolidado } = await apiFetch<{ consolidado: Consolidado360 }>(
          '/api/feedback-pdi/a360/consolidado',
        )
        setConsolidado(consolidado)
      } else {
        setConsolidado(null)
      }
    } catch (e) {
      setFalhouCarregar(true)
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar a avaliação.')
    } finally {
      setCarregando(false)
    }
  }, [])

  useEffect(() => {
    void recarregar()
  }, [recarregar])

  /**
   * Quem dá para avaliar. NÃO sai de `perfis`: a policy `profiles_select_own`
   * devolve uma linha só — a própria — para quem é colaborador, e os selects de
   * líder e de par chegavam vazios para o time inteiro. A função
   * `a360_pessoas_avaliaveis()` (migration 0042) devolve a lista com divulgação
   * mínima: id, nome, cargo, setor, papel e se a pessoa lidera alguém
   * (de quem, não sai — ver a 0059). Desde a 0083 a própria pessoa vem junto:
   * quem entra em cada select é decisão da tela, não do banco.
   */
  const [elenco, setElenco] = useState<PessoaAvaliavel[]>([])
  useEffect(() => {
    let ativo = true
    void supabase.rpc('a360_pessoas_avaliaveis').then(({ data }) => {
      if (ativo) setElenco((data ?? []) as PessoaAvaliavel[])
    })
    return () => {
      ativo = false
    }
  }, [])

  /**
   * Os COLEGAS — a lista do bloco de pares, SEM a própria pessoa. Ninguém é par
   * de si mesmo, e o backend recusa `par_id = user.id`.
   */
  const pessoas = useMemo(() => elenco.filter((p) => p.id !== meuId), [elenco, meuId])
  /**
   * Quem dá para avaliar COMO LÍDER. A regra vive em `lib.ts`, onde tem teste:
   * ela não é "papel = lider" (isso deixava o CEO, o CRO, a Diretora de RH e o
   * CFO fora da lista) nem "papel de gestão" (isso incluiria quem não lidera
   * ninguém). Ver `ehAvaliavelComoLider`.
   *
   * Sai de `elenco`, e NÃO de `pessoas`: o líder precisa do próprio nome aqui.
   * Ele também responde o ciclo, e a leitura que ele faz da própria liderança
   * era a única que o consolidado dele não tinha como receber. Quem não lidera
   * ninguém continua sem se ver — é o mesmo filtro que garante as duas coisas,
   * e o backend recusa `lider_id = user.id` de quem não lidera.
   */
  const lideres = useMemo(() => lideresAvaliaveis(elenco), [elenco])
  /** Nome de quem já foi avaliado — o `perfis` cobre só quem a RLS deixa ler. */
  const nomeDe = useCallback(
    (id: string) => elenco.find((p) => p.id === id)?.nome ?? perfis[id]?.nome ?? id,
    [elenco, perfis],
  )
  const paresDisponiveis = useMemo(
    () => pessoas.filter((p) => !pares.some((x) => x.par_id === p.id)),
    [pessoas, pares],
  )

  const trocar = (
    lista: (number | null)[],
    set: (v: (number | null)[]) => void,
    i: number,
    n: number,
  ) => set(lista.map((v, j) => (j === i ? n : v)))

  /**
   * Por que "Avaliar mais líderes" está travado, ou `null` se está liberado.
   * Nos dois casos o bloco novo nasceria inútil — sem líder para escolher.
   */
  const motivoSemMaisLideres = avaliacoesLider.some((l) => l.lider_id === '')
    ? 'Escolha o líder do bloco atual para poder avaliar outro.'
    : avaliacoesLider.length >= lideres.length
      ? 'Você já avaliou todos os líderes cadastrados.'
      : null

  /** Muda um campo de UM líder da lista, pela chave. */
  function editarLider(chave: string, mudanca: Partial<AvaliacaoLider>) {
    setAvaliacoesLider((lista) =>
      lista.map((l) => (l.chave === chave ? { ...l, ...mudanca } : l)),
    )
  }

  async function enviar() {
    if (auto.some((n) => n == null)) return setErro('Responda todas as perguntas da autoavaliação.')
    if (empresa.some((n) => n == null)) return setErro('Responda todas as perguntas sobre a empresa.')
    const checagem = validarLideres(avaliacoesLider)
    if (!checagem.ok) return setErro(checagem.erro)
    const paresValidos = pares.filter((p) => p.notas.every((n) => n != null))
    if (pares.length !== paresValidos.length) {
      return setErro('Responda todas as perguntas de cada colega avaliado.')
    }
    if (equipe.some((n) => n == null)) return setErro('Responda todas as perguntas sobre o seu time.')

    setErro('')
    setEnviando(true)
    try {
      const gravado = await apiFetch<{ ok: true; equipe?: true }>('/api/feedback-pdi/a360/respostas', {
        method: 'POST',
        body: JSON.stringify({
          auto,
          auto_fortes: fortes,
          auto_desenvolver: desenvolver,
          empresa,
          empresa_comentario: comentario,
          enps,
          lideres: checagem.lideres,
          pares: paresValidos,
          equipe,
        }),
      })
      /*
       * Sem `equipe: true`, quem respondeu foi a edge function ANTERIOR ao
       * tópico 5: a Netlify publica esta tela em paralelo ao Actions que sobe a
       * função. Ela grava o resto e ignora o time — e dizer "enviada" aqui é
       * perder as seis notas sem ninguém saber que precisa reenviar. O reenvio
       * substitui a resposta inteira, então tentar de novo resolve.
       */
      if (gravado?.equipe !== true) {
        return setErro(
          'O portal está sendo atualizado e as respostas sobre o seu time não foram gravadas. ' +
            'Envie de novo em alguns minutos.',
        )
      }
      avisar('Avaliação enviada. Obrigado!')
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível enviar a avaliação.')
    } finally {
      setEnviando(false)
    }
  }

  async function abrirCiclo() {
    if (novoTitulo.trim() === '') return setErro('Informe o título do ciclo.')
    setErro('')
    try {
      await apiFetch('/api/feedback-pdi/a360/ciclos', {
        method: 'POST',
        body: JSON.stringify({ titulo: novoTitulo.trim() }),
      })
      setNovoTitulo('')
      avisar('Ciclo aberto.')
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível abrir o ciclo.')
    }
  }

  if (carregando) {
    return <EsqueletoDePilha quantidade={2} altura={180} rotulo="Carregando a avaliação…" />
  }

  if (falhouCarregar) {
    return (
      <Block number={<Sparkles size={15} />} title="Avaliação 360" subtitle="Não foi possível carregar">
        <p className="login-err" style={{ marginBottom: 12 }}>{erro}</p>
        <p className="cult-empty">
          Isto é falha de comunicação com o servidor, e não ausência de ciclo. Tente de novo em
          instantes; se persistir, avise a TI.
        </p>
        <div style={{ marginTop: 14 }}>
          <Button variant="sec" onClick={() => void recarregar()}>
            Tentar de novo
          </Button>
        </div>
      </Block>
    )
  }

  if (ciclo == null) {
    return (
      <Block number={<Sparkles size={15} />} title="Avaliação 360" subtitle="Nenhum ciclo aberto no momento">
        {podeGerir ? (
          <>
            <p className="nr1-intro">
              Abra um ciclo para o time responder. Só um fica aberto por vez — dois ao mesmo tempo
              dividiriam as respostas e o consolidado não fecharia.
            </p>
            <div className="grid">
              <Field label="Título do ciclo" htmlFor="a3-ciclo">
                <input
                  id="a3-ciclo"
                  value={novoTitulo}
                  placeholder="Ex.: 2º semestre de 2026"
                  onChange={(e) => setNovoTitulo(e.target.value)}
                />
              </Field>
            </div>
            {erro !== '' && <p className="login-err">{erro}</p>}
            <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end' }}>
              <Button variant="pri" onClick={() => void abrirCiclo()}>
                Abrir ciclo
              </Button>
            </div>
          </>
        ) : (
          <p className="cult-empty">
            Não há avaliação aberta agora. O RH avisa quando o próximo ciclo começar.
          </p>
        )}
      </Block>
    )
  }

  return (
    <>
      {/* Texto do original, palavra por palavra — é ele que estabelece o
          contrato de confidencialidade com quem responde. A única mudança é o
          time, que entrou com o tópico 5: um bloco que o contrato não cita é um
          bloco que quem responde não sabe quem vai ler. O piso de
          {A360_MINIMO} respostas fica no bloco de resultado, onde é a regra que
          está de fato agindo. */}
      <p className="nr1-intro">
        <b>Avaliação 360 · {ciclo.titulo}.</b> <b>Cada pessoa preenche a sua própria avaliação</b>,
        incluindo líderes e o RH. Ninguém responde pelos colegas. Aqui você avalia a si mesmo, a sua
        liderança, a empresa e o seu time. As respostas sobre liderança, empresa e time são{' '}
        <b>confidenciais</b>: o líder vê apenas o consolidado da equipe, sem identificação
        individual. O objetivo é o seu desenvolvimento e a melhoria do ambiente, nunca punição.
      </p>

      <Block number={<Sparkles size={15} />} title="1. Autoavaliação" subtitle="Como você enxerga a sua própria atuação">
        <p className="a3-legenda">{A360_LEGENDA}</p>
        {A360_AUTO.map((p, i) => (
          <LinhaEscala
            key={p}
            pergunta={p}
            nome={`a3-auto-${i}`}
            valor={auto[i]}
            aoEscolher={(n) => trocar(auto, setAuto, i, n)}
          />
        ))}
        <Field label="Meus pontos fortes" className="full">
          <textarea value={fortes} onChange={(e) => setFortes(e.target.value)} />
        </Field>
        <Field label="O que eu quero desenvolver" className="full">
          <textarea value={desenvolver} onChange={(e) => setDesenvolver(e.target.value)} />
        </Field>
      </Block>

      {avaliacoesLider.map((av, k) => (
        <Block
          key={av.chave}
          number={<Target size={15} />}
          // Do segundo em diante o título muda, como no original: o primeiro
          // bloco é o obrigatório, os seguintes são os líderes adicionais.
          title={k === 0 ? '2. Avaliação da liderança' : 'Avaliação de outro líder'}
          // Qualquer pessoa avalia QUALQUER líder, de qualquer setor — a lista
          // nunca filtrou por setor, e era este subtítulo ("seu líder direto")
          // que fazia quem responde parar no líder do próprio setor.
          subtitle={
            k === 0
              ? 'Sua percepção sobre a liderança — qualquer líder da empresa, de qualquer setor'
              : 'Avalie outro líder, de qualquer setor'
          }
          className="mt-4"
          headerRight={
            k > 0 ? (
              <SmallButton
                tone="reject"
                onClick={() =>
                  setAvaliacoesLider(avaliacoesLider.filter((x) => x.chave !== av.chave))
                }
              >
                Remover
              </SmallButton>
            ) : undefined
          }
        >
          {/* As perguntas vêm ANTES do "quem é o seu líder?", como no original:
              o bloco é sobre a liderança, e a identificação é o fecho dele. */}
          <p className="a3-legenda">{A360_LEGENDA}</p>
          {A360_LIDER.map((p, i) => (
            <LinhaEscala
              key={p}
              pergunta={p}
              nome={`a3-lider-${av.chave}-${i}`}
              valor={av.notas[i]}
              aoEscolher={(n) =>
                editarLider(av.chave, {
                  notas: av.notas.map((v, j) => (j === i ? n : v)),
                })
              }
            />
          ))}
          <div className="grid">
            {/* O rótulo é o MESMO nos dois casos, de propósito: "Quem é o seu
                líder?" no primeiro bloco dizia que ali só cabia o líder de quem
                responde, e nunca foi assim — o select sempre ofereceu a lista
                inteira. */}
            <Field
              label="Qual líder você está avaliando?"
              hint="· qualquer líder da empresa · o líder avaliado não vê quem escreveu"
              htmlFor={`a3-lider-sel-${av.chave}`}
            >
              <select
                id={`a3-lider-sel-${av.chave}`}
                value={av.lider_id}
                onChange={(e) => editarLider(av.chave, { lider_id: e.target.value })}
              >
                {/* Sem saída de "não vou avaliar": avaliar a liderança é
                    obrigatório, e quem recusa o bloco inteiro esvazia o
                    consolidado do próprio líder. */}
                <option value="">Selecione o líder…</option>
                {lideres
                  // Um líder já escolhido em outro bloco some da lista: o banco
                  // recusaria a segunda linha, e é melhor não oferecer do que
                  // deixar escolher para errar depois.
                  .filter(
                    (l) =>
                      l.id === av.lider_id ||
                      !avaliacoesLider.some((x) => x.chave !== av.chave && x.lider_id === l.id),
                  )
                  .map((l) => (
                    // `Nome · Setor`: a lista é a da empresa inteira, e sem o
                    // setor não dá para saber de onde é cada líder — nem
                    // separar dois nomes parecidos de setores diferentes.
                    <option key={l.id} value={l.id}>
                      {rotuloDoLider(l)}
                    </option>
                  ))}
              </select>
            </Field>
          </div>
          {k === 0 && lideres.length === 0 && (
            <p className="a3-legenda" role="alert">
              Nenhum líder cadastrado ainda, e a avaliação da liderança é obrigatória. Fale com o RH
              antes de enviar.
            </p>
          )}
          <Field label="O que a liderança deve manter" className="full">
            <textarea
              value={av.manter}
              onChange={(e) => editarLider(av.chave, { manter: e.target.value })}
            />
          </Field>
          <Field label="O que a liderança pode melhorar" className="full">
            <textarea
              value={av.melhorar}
              onChange={(e) => editarLider(av.chave, { melhorar: e.target.value })}
            />
          </Field>
        </Block>
      ))}

      <div style={{ marginTop: 12 }}>
        <Button
          variant="sec"
          disabled={motivoSemMaisLideres != null}
          title={motivoSemMaisLideres ?? undefined}
          onClick={() => setAvaliacoesLider([...avaliacoesLider, liderVazio()])}
        >
          <Plus size={16} /> Avaliar mais líderes
        </Button>
      </div>

      <Block
        number={<ListChecks size={15} />}
        title="3. Avaliação da empresa"
        subtitle="Sua percepção sobre a BRL Educação"
        className="mt-4"
      >
        <p className="a3-legenda">{A360_LEGENDA}</p>
        {A360_EMPRESA.map((p, i) => (
          <LinhaEscala
            key={p}
            pergunta={p}
            nome={`a3-emp-${i}`}
            valor={empresa[i]}
            aoEscolher={(n) => trocar(empresa, setEmpresa, i, n)}
          />
        ))}
        <div className="a3-linha">
          <span className="a3-pergunta">
            De 0 a 10, o quanto você recomendaria a BRL como um bom lugar para trabalhar?
          </span>
          <div className="a3-escala">
            {Array.from({ length: 11 }, (_, n) => (
              <label key={n} className="a3-opcao">
                <input
                  type="radio"
                  name="a3-enps"
                  value={n}
                  checked={enps === n}
                  onChange={() => setEnps(n)}
                />
                <span>{n}</span>
              </label>
            ))}
          </div>
        </div>
        <Field label="Comentários e sugestões para a empresa" className="full">
          <textarea value={comentario} onChange={(e) => setComentario(e.target.value)} />
        </Field>
      </Block>

      <Block
        number={<Check size={15} />}
        title="4. Avaliação de pares"
        subtitle="Avalie colegas com quem você trabalha de perto. Opcional e confidencial."
        className="mt-4"
      >
        <div className="ata-add">
          <select
            value=""
            aria-label="Adicionar colega"
            onChange={(e) => {
              if (e.target.value !== '') {
                setPares((atual) => [
                  ...atual,
                  { par_id: e.target.value, notas: Array(A360_PAR.length).fill(null) },
                ])
              }
            }}
          >
            <option value="">Adicionar colega…</option>
            {paresDisponiveis.map((p) => (
              <option key={p.id} value={p.id}>
                {rotuloDoColaborador(p)}
              </option>
            ))}
          </select>
        </div>

        {pares.length === 0 && (
          <p className="ata-vazio" style={{ marginTop: 10 }}>
            Nenhum colega escolhido ainda.
          </p>
        )}

        {pares.map((par, idx) => (
          <div key={par.par_id} className="a3-par">
            <div className="a3-par-h">
              <b>{nomeDe(par.par_id)}</b>
              <button
                type="button"
                className="a3-par-x"
                onClick={() => setPares((atual) => atual.filter((_, j) => j !== idx))}
              >
                Remover
              </button>
            </div>
            {A360_PAR.map((p, i) => (
              <LinhaEscala
                key={p}
                pergunta={p}
                nome={`a3-par-${idx}-${i}`}
                valor={par.notas[i]}
                aoEscolher={(n) =>
                  setPares((atual) =>
                    atual.map((x, j) =>
                      j === idx ? { ...x, notas: x.notas.map((v, k) => (k === i ? n : v)) } : x,
                    ),
                  )
                }
              />
            ))}
          </div>
        ))}
      </Block>

      <Block
        number={<Users size={15} />}
        title="5. Avaliação do seu time"
        subtitle="Trabalho em equipe"
        className="mt-4"
      >
        <p className="a3-legenda">{A360_LEGENDA}</p>
        {A360_EQUIPE.map((p, i) => (
          <LinhaEscala
            key={p}
            pergunta={p}
            nome={`a3-equipe-${i}`}
            valor={equipe[i]}
            aoEscolher={(n) => trocar(equipe, setEquipe, i, n)}
          />
        ))}
      </Block>

      {erro !== '' && <p className="login-err">{erro}</p>}

      <div style={{ margin: '18px 0', display: 'flex', justifyContent: 'flex-end' }}>
        <Button variant="pri" disabled={enviando} onClick={() => void enviar()}>
          <Send size={16} /> {enviando ? 'Enviando…' : 'Enviar avaliação'}
        </Button>
      </div>

      {consolidado != null && (
        <>
          {!ehColaborador && (
            <Block
              number={<Sparkles size={15} />}
              title="O que disseram de você"
              subtitle={`Agregado e sem identificação — liberado a partir de ${A360_MINIMO} respostas`}
              className="mt-4"
            >
              <h4>Como líder</h4>
              {consolidado.minhaLideranca.liberado && consolidado.minhaLideranca.medias != null ? (
                <BarrasDoBloco perguntas={A360_LIDER} medias={consolidado.minhaLideranca.medias} />
              ) : (
                <p className="cult-empty">
                  {consolidado.minhaLideranca.respostas === 0
                    ? 'Ninguém avaliou você como líder neste ciclo.'
                    : `${consolidado.minhaLideranca.respostas} de ${A360_MINIMO} respostas. Aguardando mais para divulgar a média — com poucas, daria para deduzir quem respondeu.`}
                </p>
              )}

              <h4 style={{ marginTop: 22 }}>Como par</h4>
              {consolidado.meusPares.liberado && consolidado.meusPares.medias != null ? (
                <BarrasDoBloco perguntas={A360_PAR} medias={consolidado.meusPares.medias} />
              ) : (
                <p className="cult-empty">
                  {consolidado.meusPares.respostas === 0
                    ? 'Nenhum colega avaliou você neste ciclo.'
                    : `${consolidado.meusPares.respostas} de ${A360_MINIMO} respostas. Aguardando mais para divulgar a média.`}
                </p>
              )}
            </Block>
          )}

          {ehGestao && (
            <Block
              number={<ClipboardCheck size={15} />}
              title="Consolidado do ciclo"
              subtitle="Visão do RH — médias do time todo"
              headerRight={<Tag>{consolidado.respondentes} respostas</Tag>}
              className="mt-4"
            >
              <div className="squad-kpis">
                <div className="squad-kpi">
                  <span>Responderam</span>
                  <b>
                    {consolidado.respondentes}
                    {consolidado.pendentes != null && (
                      <small> / {consolidado.respondentes + consolidado.pendentes}</small>
                    )}
                  </b>
                </div>
                <div className="squad-kpi">
                  <span>Adesão</span>
                  <b>
                    {(() => {
                      const a = adesaoDa360(consolidado.respondentes, consolidado.pendentes)
                      return a != null ? `${a}%` : '—'
                    })()}
                  </b>
                </div>
                <div className="squad-kpi">
                  <span>Recomendação da BRL (0–10)</span>
                  <b>
                    {consolidado.enps != null
                      ? consolidado.enps.toFixed(1).replace('.', ',')
                      : '—'}
                  </b>
                </div>
                <div className="squad-kpi">
                  <span>Média geral da empresa</span>
                  <b>
                    {(() => {
                      const m = mediaGeral(consolidado.empresa)
                      return m != null ? m.toFixed(1).replace('.', ',') : '—'
                    })()}
                  </b>
                </div>
              </div>

              {consolidado.auto != null && (
                <>
                  <h4 style={{ marginTop: 18 }}>Autoavaliação do time</h4>
                  <BarrasDoBloco perguntas={A360_AUTO} medias={consolidado.auto} />
                  <AutoavaliacoesDoTime />
                </>
              )}
              {consolidado.empresa != null && (
                <>
                  <h4 style={{ marginTop: 22 }}>Percepção sobre a empresa</h4>
                  <BarrasDoBloco perguntas={A360_EMPRESA} medias={consolidado.empresa} />
                </>
              )}
              {/* `!= null` cobre também o `undefined` do servidor antigo — ver
                  `Consolidado360.equipe`. */}
              {consolidado.equipe != null && (
                <>
                  <h4 style={{ marginTop: 22 }}>Percepção sobre o trabalho em equipe</h4>
                  <BarrasDoBloco perguntas={A360_EQUIPE} medias={consolidado.equipe} />
                </>
              )}
            </Block>
          )}

          {ehGestao && <LiderancaPorLider />}
          {ehGestao && <ResultadosPorColaborador />}
        </>
      )}
    </>
  )
}

/* ─────────── Quem está por trás das médias (só RH e C-Level) ───────────── */

/**
 * As notas de UMA avaliação, em quadradinhos coloridos.
 *
 * Seis competências no espaço de uma palavra — é o que permite uma pessoa por
 * linha. O número fica escrito porque cor sozinha não é informação: quem não
 * distingue verde de laranja continua lendo a nota.
 */
function NotasEmQuadradinhos({
  notas,
  perguntas,
}: {
  notas: number[]
  perguntas: readonly string[]
}) {
  return (
    <span className="a3-op-notas">
      {notas.map((n, i) => (
        <i
          key={perguntas[i] ?? i}
          className="a3-op-nota"
          style={{ background: corDaNota(n) }}
          title={`${i + 1}. ${perguntas[i] ?? ''} — nota ${n}`}
        >
          {n}
        </i>
      ))}
    </span>
  )
}

/**
 * A legenda numerada que dá nome aos quadradinhos.
 *
 * Sem ela o bloco vira seis números sem assunto: a pergunta inteira não cabe no
 * quadradinho, e o `title` só existe para quem usa mouse.
 */
function LegendaDasNotas({ curtos }: { curtos: readonly string[] }) {
  return (
    <p className="a3-lid-legenda">
      {curtos.map((curto, i) => (
        <span key={curto}>
          <b>{i + 1}</b> {curto}
        </span>
      ))}
    </p>
  )
}

/** A autoavaliação de uma pessoa, como ela mesma respondeu. */
interface AutoavaliacaoDaPessoa {
  user_id: string
  nome: string
  notas: number[]
  media: number | null
  fortes: string | null
  desenvolver: string | null
}

/**
 * "Autoavaliação do time", pessoa a pessoa — logo abaixo das barras da média.
 *
 * As barras dizem que a competência está em 3,4; o PDI se faz com gente, e para
 * isso o RH precisa saber de quem veio a nota. Não é dado novo: a autoavaliação
 * identificada já sai em "Resultados por colaborador", um de cada vez — aqui
 * ela aparece na lista, sem abrir o relatório de quarenta pessoas para
 * descobrir quem puxou a média. O que os COLEGAS e o LÍDER disseram continua
 * fora daqui, agregado como sempre.
 *
 * As notas aparecem já na linha fechada, e só os textos ficam atrás do clique:
 * é o que se lê varrendo a lista contra o que se lê de uma pessoa por vez.
 */
function AutoavaliacoesDoTime() {
  const [pessoas, setPessoas] = useState<AutoavaliacaoDaPessoa[]>([])
  const [erro, setErro] = useState('')
  /** Quem está aberto — um por vez; dois empurram a lista para fora da tela. */
  const [aberta, setAberta] = useState('')

  useEffect(() => {
    let ativo = true
    apiFetch<{ autoavaliacoes: AutoavaliacaoDaPessoa[] }>('/api/feedback-pdi/a360/auto')
      .then((r) => {
        if (ativo) setPessoas(r.autoavaliacoes)
      })
      .catch((e: unknown) => {
        if (ativo) setErro(e instanceof Error ? e.message : 'Não foi possível carregar quem respondeu.')
      })
    return () => {
      ativo = false
    }
  }, [])

  if (erro !== '') return <p className="login-err">{erro}</p>
  if (pessoas.length === 0) return null

  return (
    <>
      <p className="a3-lid-titulo">
        Pessoa a pessoa <span className="hint">· clique para ler o que cada uma escreveu de si</span>
      </p>
      <LegendaDasNotas curtos={A360_AUTO_CURTO} />
      <div className="a3-lid">
        {pessoas.map((p) => {
          const estaAberta = aberta === p.user_id
          return (
            <div key={p.user_id} className={`a3-lid-item${estaAberta ? ' aberto' : ''}`}>
              <button
                type="button"
                className="a3-lid-linha"
                aria-expanded={estaAberta}
                onClick={() => setAberta(estaAberta ? '' : p.user_id)}
              >
                <ChevronRight size={13} className="a3-lid-seta" aria-hidden />
                <span className="a3-lid-nome a3-lid-nome-larga">{p.nome}</span>
                <NotasEmQuadradinhos notas={p.notas} perguntas={A360_AUTO} />
                <b className="a3-barra-valor">
                  {p.media != null ? p.media.toFixed(1).replace('.', ',') : '—'}
                </b>
              </button>

              {estaAberta && (
                <div className="a3-lid-det">
                  {p.fortes == null && p.desenvolver == null ? (
                    <p className="a3-op-vazio">Respondeu só as notas, sem escrever.</p>
                  ) : (
                    <dl className="a3-op-txt">
                      {p.fortes != null && (
                        <>
                          <dt>Pontos fortes</dt>
                          <dd>{p.fortes}</dd>
                        </>
                      )}
                      {p.desenvolver != null && (
                        <>
                          <dt>A desenvolver</dt>
                          <dd>{p.desenvolver}</dd>
                        </>
                      )}
                    </dl>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </>
  )
}

/* ───────────── Liderança por líder · Resultados por colaborador ────────── */

interface LiderAvaliado {
  lider_id: string
  nome: string
  respostas: number
  media: number | null
}

/** Uma avaliação identificada sobre um líder — o detalhe que só a gestão abre. */
interface OpiniaoSobreLider {
  respondente_id: string
  nome: string
  notas: number[]
  media: number | null
  manter: string | null
  melhorar: string | null
  comentario: string | null
}

/**
 * "Liderança por líder" — a média de cada líder e, ao clicar, quem opinou.
 *
 * A lista continua agregada; o detalhe identificado vem de uma segunda chamada,
 * só depois do clique, e só RH e C-Level recebem resposta dela (o service
 * revalida o papel). O LÍDER AVALIADO segue sem acesso a isto — o que chega a
 * ele é o consolidado, com piso de respostas. Ver `opinioesSobreLider`.
 *
 * O detalhe é buscado sob demanda e guardado por líder: trazer o texto de todo
 * mundo de uma vez encheria uma tela que, na maior parte das visitas, é aberta
 * só para olhar as médias.
 */
function LiderancaPorLider() {
  const [lideres, setLideres] = useState<LiderAvaliado[]>([])
  /** As opções do seletor. Vêm do ciclo inteiro, não do recorte — ver o service. */
  const [meses, setMeses] = useState<string[]>([])
  /**
   * Quantas PESSOAS avaliaram algum líder no recorte. `null` = a API ainda não
   * manda o número — ver os `??` do efeito que carrega a lista.
   */
  const [respondentes, setRespondentes] = useState<number | null>(null)
  /** O mês escolhido. `''` = o ciclo inteiro, que é como o bloco abre. */
  const [mes, setMes] = useState('')
  const [erro, setErro] = useState('')
  /** Qual líder está aberto — um por vez; dois empurram a lista para fora da tela. */
  const [aberto, setAberto] = useState('')
  const [detalhes, setDetalhes] = useState<Record<string, OpiniaoSobreLider[]>>({})
  const [buscando, setBuscando] = useState('')
  const [erroDetalhe, setErroDetalhe] = useState('')

  /*
   * `meses` e `respondentes` chegam opcionais DE PROPÓSITO.
   *
   * O frontend sobe pela Netlify e a edge function pelo Actions, em deploys
   * separados: existe uma janela em que esta tela já pede o filtro a uma API
   * que ainda não o conhece. Sem os `??`, `meses.length` quebraria o bloco
   * inteiro nessa janela — e o erro apareceria como card em branco.
   *
   * Na falta deles o bloco volta a ser o que era: lista do ciclo, sem seletor
   * e sem contador. Degradar calado aqui é certo porque não há nada de errado
   * com o dado — só com o relógio dos dois deploys.
   */
  useEffect(() => {
    let ativo = true
    const query = mes === '' ? '' : `?mes=${encodeURIComponent(mes)}`
    apiFetch<{ lideres: LiderAvaliado[]; meses?: string[]; respondentes?: number }>(
      `/api/feedback-pdi/a360/lideres${query}`,
    )
      .then((r) => {
        if (!ativo) return
        setLideres(r.lideres)
        setMeses(r.meses ?? [])
        setRespondentes(r.respondentes ?? null)
      })
      .catch((e: unknown) => {
        if (ativo) setErro(e instanceof Error ? e.message : 'Não foi possível carregar.')
      })
    return () => {
      ativo = false
    }
  }, [mes])

  /**
   * Trocar de mês JOGA FORA o detalhe já baixado.
   *
   * O cache é por líder, não por líder+mês: mantido, reabrir um líder depois de
   * filtrar mostraria as avaliações do recorte anterior ao lado de uma média
   * que é de outro — e nada na tela diria que são de meses diferentes.
   */
  function trocarMes(proximo: string) {
    setMes(proximo)
    setDetalhes({})
    setAberto('')
    setErroDetalhe('')
  }

  function alternar(liderId: string) {
    setErroDetalhe('')
    if (aberto === liderId) {
      setAberto('')
      return
    }
    setAberto(liderId)
    // Já baixado antes? Reabrir não refaz a chamada — o recorte não muda no
    // meio da leitura (trocar de mês limpa este cache), e recarregar só faria
    // a lista piscar.
    if (detalhes[liderId] != null) return
    setBuscando(liderId)
    // O MESMO `mes` da lista: aberto sob um recorte, o detalhe tem que mostrar
    // as avaliações daquele mês, e não as do ciclo inteiro.
    const query = mes === '' ? '' : `?mes=${encodeURIComponent(mes)}`
    apiFetch<{ avaliacoes: OpiniaoSobreLider[] }>(
      `/api/feedback-pdi/a360/lideres/${encodeURIComponent(liderId)}/respostas${query}`,
    )
      .then((r) => setDetalhes((d) => ({ ...d, [liderId]: r.avaliacoes })))
      .catch((e: unknown) => {
        setErroDetalhe(e instanceof Error ? e.message : 'Não foi possível abrir as avaliações.')
      })
      .finally(() => setBuscando(''))
  }

  const periodo = mes === '' ? 'neste ciclo' : `em ${rotuloDoMes(mes).toLowerCase()}`

  return (
    <Block
      number={<Users size={15} />}
      title="Liderança por líder"
      subtitle="Média de cada líder avaliado. Clique no nome para ver quem opinou e o que escreveu."
      className="mt-4"
      headerRight={
        <div className="a3-lid-head">
          {/* O seletor some quando não há nada para escolher: um filtro com uma
              opção só é um controle que promete recorte e não entrega. */}
          {meses.length > 1 && (
            <select
              className="a3-lid-mes"
              aria-label="Filtrar por mês"
              value={mes}
              onChange={(e) => trocarMes(e.target.value)}
            >
              <option value="">Todo o ciclo</option>
              {meses.map((m) => (
                <option key={m} value={m}>
                  {rotuloDoMes(m)}
                </option>
              ))}
            </select>
          )}
          {/* PESSOAS, e não avaliações: quem avaliou três líderes conta uma
              vez. É o service que garante isso — ver `respondentes`. */}
          {respondentes != null && (
            <Tag>
              {respondentes} {respondentes === 1 ? 'pessoa avaliou' : 'pessoas avaliaram'}
            </Tag>
          )}
        </div>
      }
    >
      {erro && <p className="login-err">{erro}</p>}
      {lideres.length === 0 && !erro && (
        <p className="cult-empty">
          {mes === ''
            ? 'Sem avaliações de liderança ainda.'
            : `Ninguém avaliou líder nenhum em ${rotuloDoMes(mes).toLowerCase()}.`}
        </p>
      )}
      <div className="a3-lid">
        {lideres.map((l) => {
          const estaAberto = aberto === l.lider_id
          const opinioes = detalhes[l.lider_id]
          return (
            <div key={l.lider_id} className={`a3-lid-item${estaAberto ? ' aberto' : ''}`}>
              <button
                type="button"
                className="a3-lid-linha"
                aria-expanded={estaAberto}
                onClick={() => alternar(l.lider_id)}
              >
                <ChevronRight size={13} className="a3-lid-seta" aria-hidden />
                <span className="a3-lid-nome">
                  {l.nome}
                  <span className="hint"> · {l.respostas} avaliaç{l.respostas > 1 ? 'ões' : 'ão'}</span>
                </span>
                <span className="a3-barra-trilho">
                  <span
                    className="a3-barra-preenchida"
                    style={{ width: `${((l.media ?? 0) / 5) * 100}%`, background: corDaNota(l.media) }}
                  />
                </span>
                <b className="a3-barra-valor">
                  {l.media != null ? l.media.toFixed(1).replace('.', ',') : '—'}
                </b>
              </button>

              {estaAberto && (
                <div className="a3-lid-det">
                  {buscando === l.lider_id && (
                    <EsqueletoDePilha quantidade={2} altura={72} rotulo="Carregando as avaliações…" />
                  )}
                  {erroDetalhe !== '' && <p className="login-err">{erroDetalhe}</p>}
                  {opinioes != null && opinioes.length === 0 && (
                    <p className="a3-op-vazio">Ninguém avaliou este líder {periodo}.</p>
                  )}
                  {opinioes != null && opinioes.length > 0 && (
                    <>
                      <LegendaDasNotas curtos={A360_LIDER_CURTO} />
                      <div className="a3-ops">
                        {opinioes.map((o) => (
                          <div key={o.respondente_id} className="a3-op">
                            <div className="a3-op-h">
                              <b className="a3-op-nome">{o.nome}</b>
                              <NotasEmQuadradinhos notas={o.notas} perguntas={A360_LIDER} />
                              <b className="a3-op-media" title="Média desta avaliação">
                                {o.media != null ? o.media.toFixed(1).replace('.', ',') : '—'}
                              </b>
                            </div>
                            {o.manter == null && o.melhorar == null && o.comentario == null ? (
                              <p className="a3-op-vazio">Avaliou só com notas, sem escrever.</p>
                            ) : (
                              <dl className="a3-op-txt">
                                {o.manter != null && (
                                  <>
                                    <dt>Manter</dt>
                                    <dd>{o.manter}</dd>
                                  </>
                                )}
                                {o.melhorar != null && (
                                  <>
                                    <dt>Melhorar</dt>
                                    <dd>{o.melhorar}</dd>
                                  </>
                                )}
                                {o.comentario != null && (
                                  <>
                                    <dt>Comentário</dt>
                                    <dd>{o.comentario}</dd>
                                  </>
                                )}
                              </dl>
                            )}
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </Block>
  )
}

interface RelatorioColaborador {
  user_id: string
  nome: string
  auto: number[]
  auto_media: number | null
  auto_fortes: string | null
  auto_desenvolver: string | null
  pares: {
    respostas: number
    medias: (number | null)[] | null
    media: number | null
    liberado: boolean
  }
}

/**
 * "Resultados por colaborador" — o relatório individual do RH.
 *
 * A autoavaliação sai nota a nota: é o que a própria pessoa disse de si. O que
 * os PARES disseram sai agregado e só a partir do mínimo, mesmo aqui — a regra
 * de sigilo não afrouxa por quem está lendo.
 */
function ResultadosPorColaborador() {
  const [pessoas, setPessoas] = useState<{ user_id: string; nome: string; setor?: string | null }[]>([])
  const [escolhido, setEscolhido] = useState('')
  const [relatorio, setRelatorio] = useState<RelatorioColaborador | null>(null)
  const [erro, setErro] = useState('')

  useEffect(() => {
    let ativo = true
    apiFetch<{ respondentes: { user_id: string; nome: string; setor?: string | null }[] }>(
      '/api/feedback-pdi/a360/respondentes',
    )
      .then((r) => {
        if (ativo) setPessoas(r.respondentes)
      })
      .catch(() => {
        /* o seletor fica vazio; o bloco abaixo já avisa */
      })
    return () => {
      ativo = false
    }
  }, [])

  useEffect(() => {
    let ativo = true
    if (!escolhido) {
      setRelatorio(null)
      setErro('')
      return
    }
    apiFetch<{ relatorio: RelatorioColaborador }>(
      `/api/feedback-pdi/a360/relatorio?userId=${encodeURIComponent(escolhido)}`,
    )
      .then((r) => {
        if (ativo) {
          setRelatorio(r.relatorio)
          setErro('')
        }
      })
      .catch((e: unknown) => {
        if (ativo) {
          setRelatorio(null)
          setErro(e instanceof Error ? e.message : 'Não foi possível carregar o relatório.')
        }
      })
    return () => {
      ativo = false
    }
  }, [escolhido])

  const metas = relatorio ? metasGeradasDa360(relatorio.auto) : []

  return (
    <Block
      number={<ClipboardCheck size={15} />}
      title="Resultados por colaborador"
      subtitle="Relatório individual, autoavaliação, percepção dos pares e metas geradas no PDI."
      className="mt-4"
    >
      <div className="f full">
        <label>Colaborador</label>
        <select value={escolhido} onChange={(e) => setEscolhido(e.target.value)}>
          <option value="">Selecione um colaborador…</option>
          {pessoas.map((p) => (
            <option key={p.user_id} value={p.user_id}>
              {rotuloDoColaborador(p)}
            </option>
          ))}
        </select>
      </div>

      {pessoas.length === 0 && (
        <p className="cult-empty">Ninguém respondeu a 360 neste ciclo ainda.</p>
      )}
      {erro && <p className="login-err">{erro}</p>}

      {relatorio && (
        <>
          <div className="squad-kpis" style={{ marginTop: 16 }}>
            <div className="squad-kpi">
              <span>Autoavaliação (média)</span>
              <b>
                {relatorio.auto_media != null
                  ? relatorio.auto_media.toFixed(1).replace('.', ',')
                  : '—'}
              </b>
            </div>
            <div className="squad-kpi">
              <span>Percepção dos pares (média)</span>
              <b>
                {relatorio.pares.liberado && relatorio.pares.media != null
                  ? relatorio.pares.media.toFixed(1).replace('.', ',')
                  : '—'}
              </b>
            </div>
            <div className="squad-kpi">
              <span>Colegas que avaliaram</span>
              <b>{relatorio.pares.respostas}</b>
            </div>
          </div>

          <h4 style={{ marginTop: 18 }}>Autoavaliação detalhada</h4>
          <BarrasDoBloco perguntas={A360_AUTO_CURTO} medias={relatorio.auto} />

          <h4 style={{ marginTop: 22 }}>Como os pares veem</h4>
          {relatorio.pares.liberado && relatorio.pares.medias != null ? (
            <BarrasDoBloco perguntas={A360_PAR} medias={relatorio.pares.medias} />
          ) : (
            <p className="cult-empty">
              {relatorio.pares.respostas === 0
                ? 'Nenhum colega avaliou esta pessoa neste ciclo.'
                : `${relatorio.pares.respostas} de ${A360_MINIMO} respostas. Aguardando mais para divulgar a média.`}
            </p>
          )}

          {(relatorio.auto_fortes || relatorio.auto_desenvolver) && (
            <p className="nr1-intro" style={{ marginTop: 18 }}>
              {relatorio.auto_fortes && (
                <>
                  <b>Pontos fortes que reconhece:</b> {relatorio.auto_fortes}
                  <br />
                </>
              )}
              {relatorio.auto_desenvolver && (
                <>
                  <b>O que quer desenvolver:</b> {relatorio.auto_desenvolver}
                </>
              )}
            </p>
          )}

          <h4 style={{ marginTop: 22 }}>Metas geradas para o PDI</h4>
          <p className="hint" style={{ textTransform: 'none', letterSpacing: 0 }}>
            A partir das competências mais baixas da autoavaliação (nota até 3)
          </p>
          {metas.length === 0 ? (
            <p className="cult-empty">
              Autoavaliação sem competências abaixo de 4, nenhuma meta automática gerada.
            </p>
          ) : (
            <ul className="jd-list">
              {metas.map((m) => (
                <li key={m.competencia}>
                  <b>{m.competencia}:</b> {m.descricao}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Block>
  )
}

/* ─────────────────────────── Aba Atas de reuniões ──────────────────────── */

interface AbaAtasProps {
  meuId: string
  podeGerir: boolean
  perfis: Record<string, PerfilResumo>
  avisar: (msg: string) => void
}

/**
 * Atas de reunião — a quarta aba, portada do original.
 *
 * Quem VÊ cada ata é decidido pelo setor dela, na policy da migration 0032:
 * RH/C-Level veem todas; reunião sem setor é da empresa toda; quem é do setor
 * vê; e quem participou vê mesmo sendo de outro setor. Aqui a leitura vai
 * direto ao Supabase e o RLS faz o recorte — a tela não filtra nada.
 */
function AbaAtas({ meuId, podeGerir, perfis, avisar }: AbaAtasProps) {
  const [atas, setAtas] = useState<Ata[] | null>(null)
  const [participantes, setParticipantes] = useState<AtaParticipante[]>([])
  const [erro, setErro] = useState('')

  const [tema, setTema] = useState('')
  const [data, setData] = useState('')
  const [setor, setSetor] = useState('')
  const [escolhidos, setEscolhidos] = useState<string[]>([])
  const [notas, setNotas] = useState('')
  const [decisoes, setDecisoes] = useState('')
  const [proxData, setProxData] = useState('')
  const [transcricao, setTranscricao] = useState<File | null>(null)
  const [salvando, setSalvando] = useState(false)
  const inputArquivo = useRef<HTMLInputElement>(null)

  const recarregar = useCallback(async () => {
    const [{ data: linhas }, { data: parts }] = await Promise.all([
      supabase.from('atas_reuniao').select('*').order('data', { ascending: false }),
      supabase.from('ata_participantes').select('ata_id, user_id'),
    ])
    setAtas((linhas ?? []) as Ata[])
    setParticipantes((parts ?? []) as AtaParticipante[])
  }, [])

  useEffect(() => {
    void recarregar()
  }, [recarregar])

  /** Setores existentes, para o seletor de alcance. */
  const setores = useMemo(() => {
    const vistos = new Set<string>()
    for (const p of Object.values(perfis)) {
      if (p.setor != null && p.setor.trim() !== '') vistos.add(p.setor.trim())
    }
    return [...vistos].sort((a, b) => a.localeCompare(b, 'pt-BR'))
  }, [perfis])

  const pessoas = useMemo(
    () => Object.values(perfis).sort((a, b) => (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR')),
    [perfis],
  )

  /** Só quem ainda não foi escolhido aparece no select. */
  const disponiveis = useMemo(
    () => pessoas.filter((p) => !escolhidos.includes(p.id)),
    [pessoas, escolhidos],
  )

  function adicionar(id: string) {
    setEscolhidos((atual) => (atual.includes(id) ? atual : [...atual, id]))
  }

  function removerParticipante(id: string) {
    setEscolhidos((atual) => atual.filter((x) => x !== id))
  }

  async function salvar() {
    if (tema.trim() === '') return setErro('Informe o tema da reunião.')
    if (data === '') return setErro('Informe a data da reunião.')

    setErro('')
    setSalvando(true)
    try {
      const corpo = new FormData()
      corpo.append('tema', tema.trim())
      corpo.append('data', data)
      corpo.append('setor', setor)
      corpo.append('notas', notas)
      corpo.append('decisoes', decisoes)
      corpo.append('prox_data', proxData)
      corpo.append('participantes', JSON.stringify(escolhidos))
      if (transcricao) corpo.append('transcricao', transcricao)

      await apiFetch('/api/feedback-pdi/atas', { method: 'POST', body: corpo })
      setTema('')
      setData('')
      setSetor('')
      setEscolhidos([])
      setNotas('')
      setDecisoes('')
      setProxData('')
      setTranscricao(null)
      if (inputArquivo.current) inputArquivo.current.value = ''
      avisar('Ata registrada.')
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar a ata.')
    } finally {
      setSalvando(false)
    }
  }

  /** Signed URL fresca — a de 300s pode ter expirado desde o carregamento. */
  async function abrirTranscricao(ata: Ata) {
    setErro('')
    try {
      const { url } = await apiFetch<{ url: string }>(
        `/api/feedback-pdi/atas/${ata.id}/transcricao`,
      )
      window.open(url, '_blank', 'noopener')
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível abrir a transcrição.')
    }
  }

  async function remover(ata: Ata) {
    if (!window.confirm(`Remover a ata "${ata.tema}"? A transcrição vai junto.`)) return
    setErro('')
    try {
      await apiFetch(`/api/feedback-pdi/atas/${ata.id}`, { method: 'DELETE' })
      avisar('Ata removida.')
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível remover a ata.')
    }
  }

  return (
    <>
      {podeGerir && (
        <Block
          number={<ClipboardCheck size={15} />}
          title="Nova ata de reunião"
          subtitle="Registre tema, participantes, anotações e decisões"
        >
          <div className="grid">
            <Field label="Tema central" required htmlFor="ata-tema">
              <input
                id="ata-tema"
                value={tema}
                placeholder="Ex.: Planejamento do 2º semestre"
                onChange={(e) => setTema(e.target.value)}
              />
            </Field>
            <Field label="Data da reunião" required htmlFor="ata-data">
              <input id="ata-data" type="date" value={data} onChange={(e) => setData(e.target.value)} />
            </Field>
            <Field
              label="Setor da reunião"
              hint="· define quem pode ver a ata"
              htmlFor="ata-setor"
            >
              <select id="ata-setor" value={setor} onChange={(e) => setSetor(e.target.value)}>
                <option value="">Geral · todos os setores</option>
                {setores.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Data da próxima reunião" hint="· opcional" htmlFor="ata-prox">
              <input
                id="ata-prox"
                type="date"
                value={proxData}
                onChange={(e) => setProxData(e.target.value)}
              />
            </Field>
          </div>

          <div className="f full" style={{ marginTop: 14 }}>
            <label htmlFor="ata-part">
              Participantes
              <span className="hint">· quem esteve na sala vê a ata, mesmo de outro setor</span>
            </label>
            {/* Select que ADICIONA, como no original: quem já foi escolhido sai
                da lista, e volta para ela se o chip for removido. Com dezenas de
                pessoas, uma parede de caixas de seleção não se percorre. */}
            <div className="ata-add">
              <select
                id="ata-part"
                value=""
                onChange={(e) => {
                  if (e.target.value !== '') adicionar(e.target.value)
                }}
              >
                <option value="">Adicionar participante…</option>
                {disponiveis.map((p) => (
                  <option key={p.id} value={p.id}>
                    {rotuloDoColaborador(p)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="ata-todos"
                onClick={() =>
                  setEscolhidos(
                    escolhidos.length === pessoas.length ? [] : pessoas.map((p) => p.id),
                  )
                }
              >
                {escolhidos.length === pessoas.length ? 'Limpar seleção' : '+ Todo o time'}
              </button>
            </div>
            <div className="ata-parts">
              {escolhidos.length === 0 ? (
                <span className="ata-vazio">Nenhum participante selecionado ainda.</span>
              ) : (
                escolhidos.map((id) => (
                  <span key={id} className="ata-chip">
                    {perfis[id]?.nome ?? id}
                    <button
                      type="button"
                      aria-label={`Remover ${perfis[id]?.nome ?? 'participante'}`}
                      onClick={() => removerParticipante(id)}
                    >
                      ×
                    </button>
                  </span>
                ))
              )}
            </div>
          </div>

          <Field label="Anotações da reunião" className="full">
            <textarea
              placeholder="O que foi discutido…"
              value={notas}
              onChange={(e) => setNotas(e.target.value)}
            />
          </Field>
          <Field label="Decisões / pauta para a próxima reunião" className="full">
            <textarea
              placeholder="O que ficou decidido e o que entra na próxima…"
              value={decisoes}
              onChange={(e) => setDecisoes(e.target.value)}
            />
          </Field>

          <div className="f full" style={{ marginTop: 12 }}>
            <label>
              Transcrição da reunião
              <span className="hint">· opcional · PDF, Word ou imagem</span>
            </label>
            <div className="ata-anexo">
              <input
                ref={inputArquivo}
                type="file"
                accept="application/pdf,.doc,.docx,image/*"
                style={{ display: 'none' }}
                aria-label="Anexar transcrição"
                onChange={(e) => setTranscricao(e.target.files?.[0] ?? null)}
              />
              <Button variant="sec" onClick={() => inputArquivo.current?.click()}>
                <Paperclip size={15} /> {transcricao ? 'Trocar arquivo' : 'Anexar transcrição'}
              </Button>
              <span className="ata-anexo-nome">{transcricao?.name ?? 'Nenhum arquivo'}</span>
            </div>
          </div>

          {erro !== '' && <p className="login-err">{erro}</p>}

          <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end' }}>
            <Button variant="pri" disabled={salvando} onClick={() => void salvar()}>
              <Save size={16} /> {salvando ? 'Salvando…' : 'Salvar ata'}
            </Button>
          </div>
        </Block>
      )}

      <Block
        number={<ListChecks size={15} />}
        title="Atas registradas"
        subtitle="Histórico de reuniões"
        headerRight={<Tag>{atas?.length ?? 0}</Tag>}
        className={podeGerir ? 'mt-4' : ''}
      >
        {erro !== '' && !podeGerir && <p className="login-err">{erro}</p>}
        {atas == null && (
          <EsqueletoDePilha quantidade={3} altura={96} rotulo="Carregando as atas…" />
        )}
        {atas != null && atas.length === 0 && (
          <p className="cult-empty">Nenhuma ata registrada até agora.</p>
        )}
        {atas?.map((ata) => {
          const daAta = participantes
            .filter((p) => p.ata_id === ata.id)
            .map((p) => perfis[p.user_id]?.nome ?? '—')
          const podeRemover = podeGerir && (ata.autor_id === meuId || podeGerir)
          return (
            <div key={ata.id} className="ata-card">
              <div className="ata-card-h">
                <div>
                  <b>{ata.tema}</b>
                  <div className="ata-card-meta">
                    {formatarData(ata.data)} · {alcanceDaAta(ata.setor)}
                    {daAta.length > 0 && ` · ${daAta.length} participante${daAta.length > 1 ? 's' : ''}`}
                  </div>
                </div>
                {ata.arquivo_nome != null && (
                  <button
                    type="button"
                    className="ata-transcricao"
                    onClick={() => void abrirTranscricao(ata)}
                  >
                    <Paperclip size={13} /> {ata.arquivo_nome}
                  </button>
                )}
              </div>

              {daAta.length > 0 && (
                <div className="ata-chips">
                  {daAta.map((nome, i) => (
                    <span key={`${ata.id}-${i}`} className="ata-participante">
                      {nome}
                    </span>
                  ))}
                </div>
              )}

              {ata.notas != null && ata.notas !== '' && (
                <p className="ata-texto">
                  <b>Anotações:</b> {ata.notas}
                </p>
              )}
              {ata.decisoes != null && ata.decisoes !== '' && (
                <p className="ata-texto">
                  <b>Decisões:</b> {ata.decisoes}
                </p>
              )}
              {ata.prox_data != null && (
                <p className="ata-prox">Próxima reunião: {formatarData(ata.prox_data)}</p>
              )}

              {podeRemover && (
                <div className="ata-acoes">
                  <SmallButton tone="reject" onClick={() => void remover(ata)}>
                    Remover
                  </SmallButton>
                </div>
              )}
            </div>
          )
        })}
      </Block>
    </>
  )
}

/* ─────────────────────────────── Aba Metas ─────────────────────────────── */

/**
 * De quem é a meta: de uma PESSOA ou de um SETOR (0105).
 *
 * É o eixo que substituiu a aba "Metas por setor" inteira. Ela tinha catálogo
 * próprio, fechamento mensal por competência e relatório próprio — duas tabelas
 * e dois services para responder o que `metas` já respondia. Aqui o tipo troca
 * só o DONO: o cartão, o desfecho, o anexo e o relatório são os mesmos.
 */
type TipoDeMeta = 'individual' | 'setor'

/**
 * Qual dos dois lados da listagem está na tela.
 *
 * Mesmos dois valores de `TipoDeMeta`, e de propósito — é o mesmo eixo, lido de
 * dois lugares: lá ele diz o que o formulário VAI CRIAR, aqui o que a lista
 * MOSTRA. Estados separados porque as duas perguntas se respondem em momentos
 * diferentes: criar uma meta de setor não deve arrastar a listagem para o lado
 * de grupo no meio da conferência de quem está devendo o quê.
 */
type EscopoDeMeta = 'individual' | 'setor'

/**
 * O subtítulo da tabela muda com o lado, porque a frase é diferente: a meta
 * individual é vinculada a uma PESSOA, a de grupo a um SETOR.
 */
const SUBTITULO_DA_TABELA: Record<EscopoDeMeta, string> = {
  individual: 'Vinculadas a cada colaborador, com data de vencimento',
  setor: 'Vinculadas a um setor, com data de vencimento',
}

/**
 * De quem é a meta, em uma linha, para o cabeçalho do cartão.
 *
 * A meta do setor diz o setor; a individual, o nome do dono. O prefixo "Setor ·"
 * existe para as duas não se confundirem na mesma lista: um "Comercial" solto,
 * ao lado de "Ana Alves", passaria por nome de pessoa.
 */
function donoDaMeta(meta: Meta, perfis: Record<string, PerfilResumo>): string {
  if (meta.setor != null) return `Setor · ${meta.setor}`
  return perfis[meta.user_id ?? '']?.nome ?? '—'
}

interface AbaMetasProps {
  meuId: string
  role: Visao | null
  podeGerir: boolean
  alvos: PerfilResumo[]
  perfis: Record<string, PerfilResumo>
  avisar: (msg: string) => void
}

function AbaMetas({ meuId, role, podeGerir, alvos, perfis, avisar }: AbaMetasProps) {
  const ehRh = role === 'rh' || role === 'cfo'
  const [metas, setMetas] = useState<Meta[]>([])
  /**
   * O tipo escolhido nos dois botões, e o dono — um id de pessoa ou um nome de
   * setor, no MESMO estado, porque o seletor é um só.
   *
   * Trocar de tipo LIMPA o dono: um id de pessoa num campo que o backend vai
   * ler como setor não daria erro nenhum, criaria uma meta de um setor chamado
   * `3869c845-…`.
   */
  const [tipo, setTipo] = useState<TipoDeMeta>('individual')
  /** Qual lado a LISTAGEM mostra — ver `EscopoDeMeta`. */
  const [escopo, setEscopo] = useState<EscopoDeMeta>('individual')
  /**
   * O recorte da listagem: a CHAVE do setor e o mês ('AAAA-MM'). Vazio é
   * "todos", e é assim que a aba abre — o filtro é escolha de quem olha, e
   * nascer recortado esconderia a meta recém-criada com vencimento em outro
   * mês logo depois do "Meta criada.". As regras estão em `filtroDeMetas.ts`.
   */
  const [filtroSetor, setFiltroSetor] = useState('')
  const [filtroMes, setFiltroMes] = useState('')
  /** O status DERIVADO (`statusDaMeta`) — a vencida sem desfecho é 'vencida'. */
  const [filtroStatus, setFiltroStatus] = useState<StatusMetaDerivado | ''>('')
  /**
   * UMA PÁGINA POR LADO — a "dupla paginação".
   *
   * Um número só, compartilhado, parece funcionar e não funciona: quem estava
   * na página 3 das individuais, atravessa para as de grupo (que têm uma
   * página) e volta, cairia na página 1. Pior quando os dois lados têm
   * tamanhos diferentes, que é o caso normal — as de grupo são sempre poucas.
   *
   * Mora aqui, e não na tabela, porque quem muda o recorte é a barra: trocar
   * um filtro volta os dois lados para a página 1. Ficar na página 4 de um
   * recorte que agora tem uma página só seria olhar para o vazio.
   */
  const [paginaPorEscopo, setPaginaPorEscopo] = useState<Record<EscopoDeMeta, number>>({
    individual: 1,
    setor: 1,
  })
  function filtrar<T>(trocar: (v: T) => void) {
    return (valor: T) => {
      trocar(valor)
      setPaginaPorEscopo({ individual: 1, setor: 1 })
    }
  }
  const [alvoId, setAlvoId] = useState('')
  const [titulo, setTitulo] = useState('')
  const [descricao, setDescricao] = useState('')
  const [dataVenc, setDataVenc] = useState('')
  const [anexo, setAnexo] = useState<File | null>(null)
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  /**
   * Os nomes de quem abriu e de quem deu baixa, por id.
   *
   * SEPARADO de `perfis`, e não uma consulta a mais na mesma tabela: a policy
   * `profiles_select_own` devolve ao colaborador uma linha, a dele. O líder e o
   * RH que abriram e fecharam a meta dele não estão em `perfis`, e os dois
   * nomes sairiam como "—" justamente para quem mais precisa saber quem decidiu
   * sobre a meta dele. Quem resolve isso é a RPC da 0086, com divulgação mínima
   * (id e nome, e só de quem assinou alguma linha de `metas`).
   */
  const [nomes, setNomes] = useState<Record<string, string>>({})

  /** Leitura via supabase: o RLS entrega as próprias + dos liderados + todas (RH/líder). */
  const recarregar = useCallback(async () => {
    const [{ data }, { data: citadas }] = await Promise.all([
      supabase.from('metas').select('*').order('created_at', { ascending: false }),
      supabase.rpc('metas_pessoas_citadas'),
    ])
    setMetas((data ?? []) as Meta[])
    const mapa: Record<string, string> = {}
    for (const p of (citadas ?? []) as { id: string; nome: string | null }[]) {
      if (p.nome != null) mapa[p.id] = p.nome
    }
    setNomes(mapa)
  }, [])

  useEffect(() => {
    void recarregar()
  }, [recarregar])

  /**
   * Os setores oferecidos no seletor: os de quem está ao alcance de quem olha,
   * mais o próprio.
   *
   * Sai dos DADOS, e não de uma constante: os nomes de setor são texto que o
   * Cadastro grava, e uma lista fixa aqui ficaria devendo o setor novo no dia em
   * que ele existisse. Para o RH isso é a empresa inteira; para o líder, o time
   * dele — a mesma régua que já decide de quem ele registra meta.
   *
   * O PRÓPRIO setor entra à parte porque `alvos` não inclui quem está olhando
   * (`alvosPermitidos` tira o próprio id): sem isso, o líder de uma área com
   * uma pessoa só — ele — não encontraria o setor dele na lista.
   *
   * 'comercial ' e 'Comercial' são UM item: a chave normaliza, e o que fica
   * exposto é a primeira grafia encontrada.
   */
  const setores = useMemo(() => {
    const porChave = new Map<string, string>()
    const juntar = (bruto: string | null | undefined) => {
      const nome = (bruto ?? '').trim()
      if (nome === '') return
      const chave = chaveDoSetor(nome)
      if (!porChave.has(chave)) porChave.set(chave, nome)
    }
    for (const p of alvos) juntar(p.setor)
    juntar(perfis[meuId]?.setor)
    return [...porChave.values()].sort((a, b) => a.localeCompare(b, 'pt-BR'))
  }, [alvos, perfis, meuId])

  /**
   * O que o seletor lista, conforme o tipo. Mesmo componente, duas listas.
   */
  const opcoesDeDono = useMemo(
    () =>
      tipo === 'setor'
        ? setores.map((nome) => ({ valor: nome, rotulo: nome, detalhe: null }))
        : alvos.map((p) => ({
            valor: p.id,
            rotulo: p.nome ?? p.id,
            detalhe: p.setor ?? null,
          })),
    [tipo, setores, alvos],
  )

  /*
   * A META DO SETOR APARECE PARA O COLABORADOR, e é de propósito: ela não é o
   * dado pessoal de ninguém, é o combinado da área dele. Quem limita o alcance
   * é o RLS da 0105 — ele só entrega a meta do setor de quem pergunta —, então
   * o que chegou aqui já é do setor da pessoa.
   */
  const visiveis = podeGerir
    ? metas
    : metas.filter((m) => m.user_id === meuId || m.setor != null)

  /**
   * O recorte de setor e mês, ainda SEM o status — é sobre ele que se conta
   * quantas metas há em cada desfecho (as opções do filtro de status).
   */
  const recorteSemStatus = useMemo(
    () => filtrarMetas(visiveis, perfis, { setor: filtroSetor, mes: filtroMes }),
    [visiveis, perfis, filtroSetor, filtroMes],
  )

  /**
   * As duas listas, separadas pelo dono — individuais de um lado, de grupo do
   * outro.
   *
   * O FILTRO VEM ANTES DA SEPARAÇÃO: a contagem de cada botão tem de responder
   * sobre o recorte que está na tela. "Metas de grupo 2" com o Comercial de
   * novembro escolhido precisa ser as duas do Comercial em novembro.
   */
  const porEscopo = useMemo(() => {
    const recorte = recorteSemStatus.filter(
      (m) => filtroStatus === '' || statusDaMeta(m) === filtroStatus,
    )
    return {
      individual: recorte.filter((m) => m.setor == null),
      setor: recorte.filter((m) => m.setor != null),
    }
  }, [recorteSemStatus, filtroStatus])

  /*
   * Quantas metas há em cada desfecho, NO LADO que está na tela. É o resumo
   * que os cinco blocos davam no cabeçalho, e que agora vai em cada opção do
   * filtro: "Alcançadas (51)". Separado por lado pela mesma razão de antes —
   * "três atrasadas" precisa dizer se são três pessoas devendo ou três áreas.
   */
  const opcoesDeStatus = useMemo(() => {
    const contagem = contarPorStatus(
      recorteSemStatus.filter((m) => (escopo === 'setor' ? m.setor != null : m.setor == null)),
    )
    return STATUS_DO_FILTRO.map((s) => ({
      valor: s.valor,
      label: `${s.rotulo} (${contagem[s.valor]})`,
    }))
  }, [recorteSemStatus, escopo])

  /*
   * As opções dos dois seletores saem de TODAS as metas visíveis, e não do
   * recorte: escolher novembro não pode tirar do seletor de setor a área que só
   * tem meta em dezembro — a pessoa ficaria sem caminho de volta a não ser
   * desfazer o mês primeiro.
   */
  const opcoesDeSetor = useMemo(() => setoresDasMetas(visiveis, perfis), [visiveis, perfis])
  const opcoesDeMes = useMemo(
    () => mesesDasMetas(visiveis).map((m) => ({ valor: m, label: rotuloDoMes(m) })),
    [visiveis],
  )
  // Cada seletor aparece quando há o que escolher — ou quando já está ligado,
  // para nunca prender um filtro sem o controle que o desliga.
  const mostrarFiltroDeSetor = opcoesDeSetor.length > 1 || filtroSetor !== ''
  const mostrarFiltroDeMes = opcoesDeMes.length > 1 || filtroMes !== ''
  const filtrando = filtroSetor !== '' || filtroMes !== '' || filtroStatus !== ''

  /**
   * Quem fecha a meta: LÍDER, RH ou C-Level — qualquer um deles, em qualquer
   * meta, independente de quem a criou. `podeGerir` já é exatamente esses três.
   *
   * Antes a régua era o gestor direto do dono (`gestor_id`), e ela não
   * funcionava: `gestor_id` é campo de ficha e está em branco em boa parte do
   * quadro, então o líder não via botão de desfecho nem nas metas do próprio
   * time. A leitura foi alargada junto, na policy da 0086 — autorizar a baixa
   * sem alargar a leitura não muda nada, porque não se fecha o que não aparece.
   *
   * Só `cumprida` tranca o cartão. Meta fechada como atrasada ou inconclusa
   * continua editável de propósito: desfecho escolhido errado no dropdown, ou
   * entrega que chegou depois, precisam de caminho de volta — e o único
   * caminho é o mesmo botão.
   */
  const podeConcluirMeta = useCallback(
    (meta: Meta) => podeGerir && meta.status !== 'cumprida',
    [podeGerir],
  )

  /**
   * Quem mexe no CONTEÚDO da meta — e o anexo é conteúdo, não desfecho.
   *
   * Continua sendo o LÍDER do dono — gestor direto ou líder da squad dele, que
   * é quem está em `alvos` (0098) —, ou o RH/C-Level, igual ao backend
   * (`autorizarAlvo`). Reescrever a meta de alguém é mexer no combinado dele, e
   * isso não virou assunto de qualquer líder só porque a baixa virou.
   */
  const podeAnexarNaMeta = useCallback(
    (meta: Meta) =>
      meta.setor != null
        ? // Meta do SETOR: o RH em qualquer um, o líder no PRÓPRIO — a mesma
          // régua de `autorizarSetorDaMeta`, no backend.
          ehRh || (podeGerir && chaveDoSetor(perfis[meuId]?.setor) === chaveDoSetor(meta.setor))
        : ehRh || alvos.some((a) => a.id === meta.user_id),
    [ehRh, alvos, podeGerir, perfis, meuId],
  )

  const comuns = {
    perfis,
    nomes,
    podeGerir,
    podeConcluir: podeConcluirMeta,
    podeAnexar: podeAnexarNaMeta,
    aoConcluir: concluir,
    aoAnexar: anexar,
    avisar,
  }

  const [gerando, setGerando] = useState(false)

  /**
   * Relatório de metas para a diretoria.
   *
   * A ANÁLISE vem do backend (escrita pela IA); a LISTA NOMINAL é montada aqui,
   * com os dados que a tela já tem. Nenhum nome vai para a API — ver o
   * comentário de `relatorioMetas.service.ts` no backend.
   *
   * Se a análise não vier, o relatório sai assim mesmo, com os números e um
   * aviso no lugar dela: quem pediu está prestes a apresentar.
   */
  async function gerarRelatorio() {
    setGerando(true)
    try {
      let analise: AnaliseDeMetas | null = null
      try {
        const r = await apiFetch<{ analise: AnaliseDeMetas | null }>(
          '/api/feedback-pdi/metas/relatorio',
          { method: 'POST' },
        )
        analise = r.analise
      } catch {
        avisar('A análise automática não veio; o relatório saiu só com os números.')
      }

      const html = construirRelatorioMetasHtml(
        montarModeloDeMetas({
          metas: visiveis,
          perfis,
          escopo: ehRh ? 'Toda a empresa' : 'Seus liderados',
          analise,
        }),
      )

      // Mesma via do People Analytics: janela nova + print. Bloqueador de pop-up
      // devolve null, e aí o silêncio pareceria um botão quebrado.
      const janela = window.open('', '_blank')
      if (janela == null) {
        avisar('Libere as janelas pop-up deste site para gerar o relatório.')
        return
      }
      janela.document.write(html)
      janela.document.close()
      janela.focus()
      janela.print()
    } finally {
      setGerando(false)
    }
  }

  async function criar() {
    setErro('')
    if (!alvoId) {
      setErro(
        tipo === 'setor' ? 'Escolha o setor dono da meta.' : 'Escolha o colaborador dono da meta.',
      )
      return
    }
    if (!descricao.trim()) {
      setErro('Informe a descrição da meta.')
      return
    }
    setEnviando(true)
    try {
      const { meta } = await apiFetch<{ meta: Meta }>('/api/feedback-pdi/metas', {
        method: 'POST',
        body: JSON.stringify({
          // Um dos dois, nunca os dois: é o `check` da 0105, e o backend recusa
          // em português quando chegam preenchidos juntos.
          user_id: tipo === 'individual' ? alvoId : null,
          setor: tipo === 'setor' ? alvoId : null,
          titulo: titulo.trim() || null,
          descricao: descricao.trim(),
          data_venc: dataVenc || null,
        }),
      })
      /*
       * O anexo vai numa segunda chamada, DEPOIS de a meta existir.
       *
       * Por isso o erro dele é avisado sem derrubar a criação: a meta já está
       * gravada, e dizer "não foi possível criar a meta" seria mentira. O
       * arquivo se anexa pelo cartão, que tem o mesmo controle.
       */
      if (anexo != null) {
        try {
          const form = new FormData()
          form.append('anexo', anexo)
          await apiFetch(`/api/feedback-pdi/metas/${meta.id}/anexo`, {
            method: 'POST',
            body: form,
          })
        } catch (e) {
          avisar(
            e instanceof Error
              ? `Meta criada, mas o anexo não subiu: ${e.message}`
              : 'Meta criada, mas o anexo não subiu.',
          )
        }
      }
      setAlvoId('')
      setTitulo('')
      setDescricao('')
      setDataVenc('')
      setAnexo(null)
      avisar('Meta criada.')
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível criar a meta.')
    } finally {
      setEnviando(false)
    }
  }

  /** Anexa (ou substitui) o arquivo de uma meta já criada, a partir do cartão. */
  async function anexar(id: string, arquivo: File) {
    const form = new FormData()
    form.append('anexo', arquivo)
    await apiFetch(`/api/feedback-pdi/metas/${id}/anexo`, { method: 'POST', body: form })
    avisar('Arquivo anexado.')
    await recarregar()
  }

  /**
   * Fecha a meta gravando a observação no mesmo PATCH. A coluna `observacao`
   * sempre existiu e o backend sempre a aceitou — nenhuma tela a escrevia.
   *
   * O desfecho vem do dropdown ao lado do botão: `cumprida`, `atrasada` ou
   * `inconclusa`.
   */
  async function concluir(id: string, observacao: string, status: StatusMeta) {
    setErro('')
    try {
      await apiFetch(`/api/feedback-pdi/metas/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, observacao: observacao.trim() || null }),
      })
      avisar(`Meta marcada como ${STATUS_META_LABEL[status].toLowerCase()}.`)
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível fechar a meta.')
    }
  }

  return (
    <>
      {podeGerir && (
        <Block
          number={<Plus size={15} />}
          title="Nova meta objetiva"
          subtitle="Meta pontual com data de vencimento, fora do ciclo de PDI"
          headerRight={
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <Tag>{ehRh ? 'Visão do RH' : 'Visão do líder'}</Tag>
              <Button
                variant="sec"
                disabled={gerando || visiveis.length === 0}
                title={
                  visiveis.length === 0
                    ? 'Não há meta para relatar.'
                    : 'Gera um PDF com as metas cumpridas e as não cumpridas.'
                }
                onClick={() => void gerarRelatorio()}
              >
                <FileText size={15} /> {gerando ? 'Gerando…' : 'Gerar relatório'}
              </Button>
            </div>
          }
        >
          {/* DE QUEM É A META. Fica acima dos campos porque decide o que o
              seletor abaixo oferece — escolher o tipo depois de escolher o dono
              seria desfazer o passo anterior. */}
          <div className="meta-tipo" role="group" aria-label="De quem é a meta">
            <button
              type="button"
              className={`meta-tipo-btn${tipo === 'individual' ? ' ativo' : ''}`}
              aria-pressed={tipo === 'individual'}
              onClick={() => {
                setTipo('individual')
                setAlvoId('')
              }}
            >
              <User size={15} /> Meta individual
            </button>
            <button
              type="button"
              className={`meta-tipo-btn${tipo === 'setor' ? ' ativo' : ''}`}
              aria-pressed={tipo === 'setor'}
              onClick={() => {
                setTipo('setor')
                setAlvoId('')
              }}
            >
              <Building2 size={15} /> Meta setor
            </button>
          </div>

          <div className="grid">
            {/* `htmlFor`/`id` em todos os campos: sem eles o rótulo não clica
                no controle e o leitor de tela anuncia o campo sem nome. */}
            <Field label="Nome da meta" hint="· o rótulo curto do cartão" htmlFor="meta-titulo">
              <input
                id="meta-titulo"
                value={titulo}
                placeholder="Ex.: Bater a meta de vendas do trimestre"
                onChange={(e) => setTitulo(e.target.value)}
              />
            </Field>
            <Field
              label={tipo === 'setor' ? 'Setor vinculado' : 'Funcionário vinculado'}
              required
              htmlFor="meta-alvo"
            >
              <SeletorDeDono
                id="meta-alvo"
                tipo={tipo}
                opcoes={opcoesDeDono}
                valor={alvoId}
                aoEscolher={setAlvoId}
              />
            </Field>
            <Field label="Data de vencimento" htmlFor="meta-venc">
              <input
                id="meta-venc"
                type="date"
                value={dataVenc}
                onChange={(e) => setDataVenc(e.target.value)}
              />
            </Field>
            <Field
              label="Anexo"
              hint="· opcional · PDF, DOCX ou imagem, até 10 MB"
              htmlFor="meta-anexo-novo"
            >
              <input
                id="meta-anexo-novo"
                type="file"
                accept={EXTENSOES_ANEXO_META}
                onChange={(e) => setAnexo(e.target.files?.[0] ?? null)}
              />
            </Field>
          </div>
          <div className="f full" style={{ marginTop: 16 }}>
            <label htmlFor="meta-descricao">
              Descrição da meta <span className="req">*</span>
            </label>
            <textarea
              id="meta-descricao"
              placeholder="O que precisa ser entregue…"
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
            />
          </div>

          {erro && <p className="login-err">{erro}</p>}

          <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end' }}>
            <Button variant="pri" disabled={enviando} onClick={() => void criar()}>
              <Send size={16} /> {enviando ? 'Criando…' : 'Criar meta'}
            </Button>
          </div>
        </Block>
      )}

      {/*
        A RELAÇÃO DE METAS: um card com a barra de filtros em cima e a tabela
        embaixo — o padrão das listas do portal (Cadastro, Equipamentos).

        Era uma pilha de cinco blocos sanfonados, um por desfecho. Virou UMA
        tabela com a coluna Status, e o recorte por desfecho passou para o
        filtro de status da barra, que leva a contagem de cada um na própria
        opção ("Alcançadas (51)") — o resumo que os cabeçalhos dos blocos davam.
      */}
      <Block
        number={<Target size={15} />}
        title="Relação de metas"
        subtitle={SUBTITULO_DA_TABELA[escopo]}
        headerRight={<Tag>{porEscopo[escopo].length}</Tag>}
        className="mt-4"
      >
        {/*
          A BARRA, no padrão das barras de filtro do portal (`.cad-filtros`): os
          controles numa linha só, cada um com o rótulo em cima. O tipo de meta e
          os filtros ficam LADO A LADO porque o filtro recorta os dois tipos de
          uma vez, e a contagem nos botões é o que mostra o efeito dele.

          O TIPO DE META É A DUPLA PAGINAÇÃO: dois lados, cada um com a sua página.
          Um filtro, e não uma sexta aba: a estrutura é a mesma dos dois lados, e
          trocar de aba levaria embora o lugar em que a pessoa estava na lista.

          Setor e mês somem quando não têm o que escolher — o colaborador vê só o
          próprio setor, e um filtro com uma opção só promete um recorte que não
          entrega. O status fica sempre: os cinco desfechos existem para qualquer
          lista, e a contagem em cada um é informação mesmo quando é zero.
        */}
        <div className="cad-filtros meta-filtros">
          <Field label="Tipo de meta" className="meta-filtro-tipo">
            <div className="meta-escopo" role="group" aria-label="Tipo de meta">
              <button
                type="button"
                className={`meta-tipo-btn${escopo === 'individual' ? ' ativo' : ''}`}
                aria-pressed={escopo === 'individual'}
                onClick={() => setEscopo('individual')}
              >
                <User size={15} /> Metas individuais
                <span className="meta-escopo-n">{porEscopo.individual.length}</span>
              </button>
              <button
                type="button"
                className={`meta-tipo-btn${escopo === 'setor' ? ' ativo' : ''}`}
                aria-pressed={escopo === 'setor'}
                onClick={() => setEscopo('setor')}
              >
                <Building2 size={15} /> Metas de grupo
                <span className="meta-escopo-n">{porEscopo.setor.length}</span>
              </button>
            </div>
          </Field>

          {mostrarFiltroDeSetor && (
            <Field label="Setor" htmlFor="meta-filtro-setor" className="meta-filtro-setor">
              <Select
                id="meta-filtro-setor"
                aria-label="Filtrar metas por setor"
                placeholder="Todos os setores"
                value={filtroSetor}
                onChange={filtrar(setFiltroSetor)}
                opcoes={opcoesDeSetor}
              />
            </Field>
          )}
          {mostrarFiltroDeMes && (
            // O mês é o do VENCIMENTO, e a dica diz isso no próprio rótulo — sem
            // ela, quem procura em outubro a meta aberta em outubro e vencida em
            // novembro conclui que ela sumiu.
            <Field
              label="Mês"
              hint="· do vencimento"
              htmlFor="meta-filtro-mes"
              className="meta-filtro-mes"
            >
              <Select
                id="meta-filtro-mes"
                aria-label="Filtrar metas por mês"
                placeholder="Todos os meses"
                value={filtroMes}
                onChange={filtrar(setFiltroMes)}
                opcoes={opcoesDeMes}
              />
            </Field>
          )}
          {/* O status é o da TELA (`statusDaMeta`): a meta em andamento com o
              prazo vencido aparece em "Não alcançadas", embora o banco a guarde
              como 'andamento'. Ver `STATUS_DO_FILTRO`. */}
          <Field label="Status" htmlFor="meta-filtro-status" className="meta-filtro-status">
            <Select
              id="meta-filtro-status"
              aria-label="Filtrar metas por status"
              placeholder="Todos os status"
              value={filtroStatus}
              onChange={filtrar((v: string) => setFiltroStatus(v as StatusMetaDerivado | ''))}
              opcoes={opcoesDeStatus}
            />
          </Field>
        </div>

        <TabelaDeMetas
          metas={porEscopo[escopo]}
          escopo={escopo}
          filtrando={filtrando}
          pagina={paginaPorEscopo[escopo]}
          aoMudarDePagina={(n) => setPaginaPorEscopo((atual) => ({ ...atual, [escopo]: n }))}
          {...comuns}
        />
      </Block>
    </>
  )
}

/** Quantas linhas cabem numa página da tabela de metas. */
const LINHAS_POR_PAGINA_DE_METAS = 10

interface TabelaDeMetasProps {
  /** As metas do lado que está na tela, já com todos os filtros aplicados. */
  metas: Meta[]
  /** Qual lado: decide as colunas — a de grupo não repete o setor. */
  escopo: EscopoDeMeta
  /** Se há filtro ligado: muda a frase da tabela vazia. */
  filtrando: boolean
  /** A página PEDIDA. Quem guarda é a aba — ver `paginaPorEscopo`. */
  pagina: number
  aoMudarDePagina: (n: number) => void
  perfis: Record<string, PerfilResumo>
  /** Nomes de quem abriu e de quem deu baixa, por id (RPC da 0086). */
  nomes: Record<string, string>
  podeGerir: boolean
  podeConcluir: (meta: Meta) => boolean
  podeAnexar: (meta: Meta) => boolean
  aoConcluir: (id: string, observacao: string, status: StatusMeta) => Promise<void>
  aoAnexar: (id: string, arquivo: File) => Promise<void>
  avisar: (msg: string) => void
}

/**
 * '24/07/2026' — o DIA em que a meta foi aberta, no fuso de quem olha.
 *
 * `created_at` é timestamptz em UTC: `formatarData` cortaria a string e jogaria
 * a meta aberta às 22h para o dia seguinte. Sai do `formatarDataHora`, que já
 * converte, sem a hora — a ficha da meta, no detalhe, mostra a hora inteira.
 */
function diaDeAbertura(iso: string): string {
  return formatarDataHora(iso).split(' às ')[0]
}

/**
 * A RELAÇÃO DE METAS de um lado, em tabela, paginada.
 *
 * As colunas são os campos que o cabeçalho e a ficha do antigo cartão
 * mostravam: o nome da meta, de quem ela é, o setor, quando abriu, quando
 * vence e o status. O resto da ficha — descrição, autoria, dias em aberto,
 * entrega, baixa, anexo, observação e o desfecho — mora no DETALHE que a linha
 * expande, porque é leitura de uma meta, não comparação entre várias.
 *
 * A linha aberta mora AQUI, e não em cada linha, por dois motivos: só uma fica
 * aberta de cada vez (abrir a próxima fecha a anterior, e a tabela não vira um
 * muro de textareas), e trocar de página fecha o que estava aberto, porque a
 * linha aberta saiu da tela.
 */
function TabelaDeMetas({
  metas,
  escopo,
  filtrando,
  pagina: paginaPedida,
  aoMudarDePagina,
  perfis,
  nomes,
  podeGerir,
  podeConcluir,
  podeAnexar,
  aoConcluir,
  aoAnexar,
  avisar,
}: TabelaDeMetasProps) {
  const [aberta, setAberta] = useState<string | null>(null)

  // `paginar` devolve a página REALMENTE exibida: a lista encolhe sozinha
  // quando um filtro muda ou uma meta muda de desfecho com o filtro de status
  // ligado, e sem esse ajuste quem estivesse na última página ficaria diante
  // do vazio.
  const pagina = paginar(metas, paginaPedida, LINHAS_POR_PAGINA_DE_METAS)
  const irParaPagina = (n: number) => {
    setAberta(null)
    aoMudarDePagina(n)
  }

  /*
   * AS COLUNAS MUDAM COM O LADO e com quem olha:
   *   · Responsável: a régua do antigo cartão — a meta de grupo mostra o setor
   *     dono para todo mundo (não é nome de pessoa, é a área), e a individual
   *     só mostra o nome a quem gere. O colaborador só vê as próprias.
   *   · Setor: só nas individuais. Na de grupo o responsável JÁ É o setor, e a
   *     coluna repetiria a mesma palavra em todas as linhas.
   */
  const mostrarResponsavel = podeGerir || escopo === 'setor'
  const mostrarSetor = escopo === 'individual'
  const colunas = 4 + (mostrarResponsavel ? 1 : 0) + (mostrarSetor ? 1 : 0)

  return (
    <>
      <Table>
        <thead>
          <tr>
            {/* Do mais largo para o mais fino: de que área, de quem, o quê —
                a ordem em que o RH varre a lista. A linha segue a mesma ordem
                (`LinhaDeMeta`). */}
            {mostrarSetor && <th>Setor</th>}
            {mostrarResponsavel && <th>Responsável</th>}
            <th>Meta</th>
            <th>Abertura</th>
            <th>Vencimento</th>
            <th>Status</th>
          </tr>
        </thead>
        <tbody>
          {metas.length === 0 && (
            <tr>
              <td colSpan={colunas} className="meta-tbl-vazia">
                {/* Diz que é RECORTE quando há filtro ligado: "nenhuma meta"
                    seco, com um filtro aceso logo acima, parece falta de dado. */}
                {filtrando
                  ? 'Nenhuma meta neste recorte.'
                  : escopo === 'setor'
                    ? 'Nenhuma meta de grupo ainda.'
                    : 'Nenhuma meta individual ainda.'}
              </td>
            </tr>
          )}
          {pagina.itens.map((m) => (
            <LinhaDeMeta
              key={m.id}
              meta={m}
              colunas={colunas}
              responsavel={mostrarResponsavel ? donoDaMeta(m, perfis) : null}
              setor={mostrarSetor ? (setorDaMeta(m, perfis) ?? '—') : null}
              nomes={nomes}
              podeConcluir={podeConcluir(m)}
              podeAnexar={podeAnexar(m)}
              aberta={aberta === m.id}
              aoAlternar={() => setAberta((atual) => (atual === m.id ? null : m.id))}
              aoConcluir={aoConcluir}
              aoAnexar={aoAnexar}
              avisar={avisar}
            />
          ))}
        </tbody>
      </Table>

      {pagina.totalPaginas > 1 && (
        <div className="meta-pag">
          <SmallButton
            aria-label="Página anterior"
            disabled={pagina.pagina === 1}
            onClick={() => irParaPagina(pagina.pagina - 1)}
          >
            <ChevronLeft size={14} />
          </SmallButton>
          <span className="meta-pag-txt">
            Página {pagina.pagina} de {pagina.totalPaginas}
          </span>
          <SmallButton
            aria-label="Próxima página"
            disabled={pagina.pagina === pagina.totalPaginas}
            onClick={() => irParaPagina(pagina.pagina + 1)}
          >
            <ChevronRight size={14} />
          </SmallButton>
        </div>
      )}
    </>
  )
}

/** Uma opção do seletor de dono: o valor que vai ao backend e como ela se lê. */
interface OpcaoDeDono {
  /** Id da pessoa, ou o NOME do setor — é o que o POST leva. */
  valor: string
  rotulo: string
  /** Linha secundária, quando há: o setor da pessoa. */
  detalhe: string | null
}

/**
 * O seletor de dono da meta: a pessoa, ou o setor.
 *
 * NÃO é um `<select>` nativo, por duas razões que se somam. A lista troca de
 * conteúdo com os botões acima, e o menu nativo não tem como mostrar a linha
 * secundária (o setor de cada pessoa) sem empurrar tudo para dentro de uma
 * string só. E o visual do menu do sistema operacional não é o dos outros menus
 * desta tela.
 *
 * É `listbox`, e não `menu` como o `DropdownDeDesfecho` ao lado: aqui o clique
 * ESCOLHE um valor que ainda vai ser enviado pelo botão "Criar meta"; lá o
 * clique JÁ grava. A diferença não é estética — é o que o leitor de tela
 * anuncia.
 */
function SeletorDeDono({
  id,
  tipo,
  opcoes,
  valor,
  aoEscolher,
}: {
  id: string
  tipo: TipoDeMeta
  opcoes: OpcaoDeDono[]
  valor: string
  aoEscolher: (valor: string) => void
}) {
  const [aberto, setAberto] = useState(false)
  const caixa = useRef<HTMLDivElement>(null)

  // Esc e clique fora fecham, como no dropdown de desfecho: desistir é metade
  // dos cliques num seletor que se abre por cima do resto do formulário.
  useEffect(() => {
    if (!aberto) return
    function noDocumento(e: MouseEvent) {
      if (caixa.current?.contains(e.target as Node)) return
      setAberto(false)
    }
    function naTecla(e: KeyboardEvent) {
      if (e.key === 'Escape') setAberto(false)
    }
    document.addEventListener('mousedown', noDocumento)
    document.addEventListener('keydown', naTecla)
    return () => {
      document.removeEventListener('mousedown', noDocumento)
      document.removeEventListener('keydown', naTecla)
    }
  }, [aberto])

  const vazio = tipo === 'setor' ? '— Escolha um setor —' : '— Escolha um colaborador —'
  const escolhida = opcoes.find((o) => o.valor === valor)
  const listaId = `${id}-lista`

  return (
    <div className="meta-dono" ref={caixa}>
      <button
        type="button"
        id={id}
        className={`meta-dono-gatilho${aberto ? ' aberto' : ''}${escolhida == null ? ' vazio' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={aberto}
        aria-controls={aberto ? listaId : undefined}
        onClick={() => setAberto((v) => !v)}
      >
        <span className="meta-dono-valor">{escolhida?.rotulo ?? vazio}</span>
        <ChevronDown size={16} className={`meta-dono-seta${aberto ? ' aberta' : ''}`} />
      </button>

      {aberto && (
        <div
          className="meta-dono-menu"
          id={listaId}
          role="listbox"
          aria-label={tipo === 'setor' ? 'Setores' : 'Colaboradores'}
        >
          {opcoes.length === 0 ? (
            <p className="meta-dono-vazio">
              {tipo === 'setor'
                ? 'Nenhum setor ao seu alcance.'
                : 'Nenhum colaborador ao seu alcance.'}
            </p>
          ) : (
            opcoes.map((o) => (
              <button
                key={o.valor}
                type="button"
                role="option"
                aria-selected={o.valor === valor}
                className={`meta-dono-opcao${o.valor === valor ? ' escolhida' : ''}`}
                onClick={() => {
                  aoEscolher(o.valor)
                  setAberto(false)
                }}
              >
                <span className="meta-dono-txt">
                  <b>{o.rotulo}</b>
                  {o.detalhe != null && o.detalhe !== '' && <small>{o.detalhe}</small>}
                </span>
                {o.valor === valor && <Check size={14} className="meta-dono-tique" />}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}

/**
 * O dropdown que FECHA a meta — não há botão de confirmar ao lado.
 *
 * Antes eram dois controles: um select com o desfecho e um botão "Marcar meta".
 * Escolher e confirmar, para uma decisão de três opções, é um passo a mais sem
 * nada acontecendo no meio — e o botão dizia "concluída" mesmo com "atrasada"
 * selecionado até alguém reler. Agora o clique na opção É a gravação.
 *
 * Por ser um menu de AÇÃO, e não de seleção, é `role="menu"` com botões, e não
 * um `<select>`: `<select>` promete um valor escolhido que se confirma depois,
 * que é exatamente o que deixou de existir aqui.
 */
function DropdownDeDesfecho({
  meta,
  salvando,
  aoEscolher,
}: {
  /** O nome da meta, para o menu se identificar a quem ouve a tela. */
  meta: string
  salvando: boolean
  aoEscolher: (status: StatusMeta) => void
}) {
  const [aberto, setAberto] = useState(false)
  const caixa = useRef<HTMLDivElement>(null)

  // Esc e clique fora fecham. Sem isso o menu fica aberto por cima do cartão
  // seguinte quando a pessoa desiste — e desistir é metade dos cliques aqui.
  useEffect(() => {
    if (!aberto) return
    function noDocumento(e: MouseEvent) {
      if (caixa.current?.contains(e.target as Node)) return
      setAberto(false)
    }
    function naTecla(e: KeyboardEvent) {
      if (e.key === 'Escape') setAberto(false)
    }
    document.addEventListener('mousedown', noDocumento)
    document.addEventListener('keydown', naTecla)
    return () => {
      document.removeEventListener('mousedown', noDocumento)
      document.removeEventListener('keydown', naTecla)
    }
  }, [aberto])

  return (
    <div className="meta-desf" ref={caixa}>
      <button
        type="button"
        className={`meta-desf-gatilho${aberto ? ' aberto' : ''}`}
        aria-haspopup="menu"
        aria-expanded={aberto}
        disabled={salvando}
        onClick={() => setAberto((v) => !v)}
      >
        <Check size={15} />
        {salvando ? 'Salvando…' : 'Registrar desfecho'}
        <ChevronDown size={15} className={`meta-desf-seta${aberto ? ' aberta' : ''}`} />
      </button>

      {aberto && (
        <div className="meta-desf-menu" role="menu" aria-label={`Desfecho da meta: ${meta}`}>
          {DESFECHOS_DA_META.map((d) => (
            <button
              key={d.valor}
              type="button"
              role="menuitem"
              className={`meta-desf-opcao ${d.valor}`}
              onClick={() => {
                setAberto(false)
                aoEscolher(d.valor)
              }}
            >
              <span className="meta-desf-ponto" aria-hidden="true" />
              <span className="meta-desf-txt">
                <b>{d.rotulo}</b>
                <small>{d.ajuda}</small>
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

/**
 * O anexo da meta: baixar o que está lá, e anexar/substituir quando se pode.
 *
 * O arquivo NUNCA é linkado direto do Storage. O bucket é privado e sem policy
 * nenhuma; o que existe é uma signed URL de 5 minutos que o backend emite
 * depois de conferir quem está pedindo. Um href fixo aqui seria um endereço
 * permanente para documento de desenvolvimento de outra pessoa.
 */
function AnexoDaMeta({
  meta,
  podeAnexar,
  aoAnexar,
  avisar,
}: {
  meta: Meta
  podeAnexar: boolean
  aoAnexar: (id: string, arquivo: File) => Promise<void>
  avisar: (msg: string) => void
}) {
  const [subindo, setSubindo] = useState(false)
  const campoId = `meta-anexo-${meta.id}`

  async function baixar() {
    try {
      const { url } = await apiFetch<{ url: string }>(
        `/api/feedback-pdi/metas/${meta.id}/anexo`,
      )
      window.open(url, '_blank', 'noopener,noreferrer')
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível abrir o anexo.')
    }
  }

  async function escolher(arquivo: File | undefined) {
    if (arquivo == null) return
    setSubindo(true)
    try {
      await aoAnexar(meta.id, arquivo)
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível anexar o arquivo.')
    } finally {
      setSubindo(false)
    }
  }

  if (meta.anexo_path == null && !podeAnexar) return null

  return (
    <div className="meta-anexo">
      {meta.anexo_path != null ? (
        <SmallButton onClick={() => void baixar()}>
          <Paperclip size={13} /> {meta.anexo_nome ?? 'Abrir anexo'}
        </SmallButton>
      ) : (
        <span className="meta-anexo-vazio">Sem arquivo anexado.</span>
      )}

      {podeAnexar && (
        <label className="meta-anexo-troca" htmlFor={campoId}>
          {subindo ? 'Enviando…' : meta.anexo_path != null ? 'Substituir arquivo' : 'Anexar arquivo'}
          <input
            id={campoId}
            type="file"
            accept={EXTENSOES_ANEXO_META}
            disabled={subindo}
            onChange={(e) => void escolher(e.target.files?.[0])}
          />
        </label>
      )}
    </div>
  )
}

interface LinhaDeMetaProps {
  meta: Meta
  /** Quantas colunas a tabela tem — o detalhe ocupa todas. */
  colunas: number
  /** O texto da coluna Responsável, ou `null` quando a coluna não existe. */
  responsavel: string | null
  /** O texto da coluna Setor, ou `null` quando a coluna não existe. */
  setor: string | null
  nomes: Record<string, string>
  podeConcluir: boolean
  podeAnexar: boolean
  aberta: boolean
  aoAlternar: () => void
  aoConcluir: (id: string, observacao: string, status: StatusMeta) => Promise<void>
  aoAnexar: (id: string, arquivo: File) => Promise<void>
  avisar: (msg: string) => void
}

/**
 * Uma meta na tabela: a linha com os campos, e — aberta — uma segunda linha,
 * da largura toda, com o detalhe.
 *
 * O NOME DA META é o botão que abre, e não a linha inteira: uma `<tr>` clicável
 * não é foco de teclado nem é anunciada como controle, e o leitor de tela não
 * saberia que ali se abre alguma coisa.
 */
function LinhaDeMeta({
  meta,
  colunas,
  responsavel,
  setor,
  nomes,
  podeConcluir,
  podeAnexar,
  aberta,
  aoAlternar,
  aoConcluir,
  aoAnexar,
  avisar,
}: LinhaDeMetaProps) {
  const derivado = statusDaMeta(meta)
  const detalheId = `meta-corpo-${meta.id}`
  // Meta anterior à migration 0027 não tem título; nesse caso a descrição sobe
  // para o nome, como era no cartão.
  const nome = meta.titulo ?? meta.descricao

  return (
    <>
      <tr className={aberta ? 'meta-tbl-aberta' : undefined}>
        {/* A ORDEM é a do cabeçalho em `TabelaDeMetas` — setor, responsável,
            meta. Mudou uma, mude a outra: o rótulo de cada célula no celular
            é carimbado pela POSIÇÃO do `<th>`. */}
        {setor != null && <td>{setor}</td>}
        {responsavel != null && <td>{responsavel}</td>}
        <td>
          <button
            type="button"
            className="meta-tbl-abrir"
            aria-expanded={aberta}
            aria-controls={detalheId}
            onClick={aoAlternar}
          >
            <ChevronDown size={15} className={`meta-seta${aberta ? ' aberta' : ''}`} />
            <span>{nome}</span>
            {/* O clipe avisa que há arquivo sem abrir a linha. Só enfeite para
                o leitor de tela: o anexo é anunciado no detalhe. */}
            {meta.anexo_path != null && <Paperclip size={13} className="meta-tbl-clipe" />}
          </button>
        </td>
        <td className="num">{diaDeAbertura(meta.created_at)}</td>
        <td className="num">{meta.data_venc ? formatarData(meta.data_venc) : 'sem data'}</td>
        <td>
          <Pill variant={STATUS_META_PILL[derivado]}>{STATUS_META_LABEL[derivado]}</Pill>
        </td>
      </tr>

      {aberta && (
        <tr className="meta-tbl-detalhe">
          <td colSpan={colunas}>
            <DetalheDaMeta
              id={detalheId}
              meta={meta}
              nome={nome}
              nomes={nomes}
              podeConcluir={podeConcluir}
              podeAnexar={podeAnexar}
              aoConcluir={aoConcluir}
              aoAnexar={aoAnexar}
              avisar={avisar}
            />
          </td>
        </tr>
      )}
    </>
  )
}

/**
 * O detalhe de uma meta: o que era o corpo do cartão, inteiro.
 *
 * Mora num componente próprio, montado só com a linha aberta, porque guarda o
 * rascunho da observação: fechar e reabrir recomeça do que está gravado, e não
 * de um texto meio escrito que a pessoa desistiu de mandar.
 */
function DetalheDaMeta({
  id,
  meta,
  nome,
  nomes,
  podeConcluir,
  podeAnexar,
  aoConcluir,
  aoAnexar,
  avisar,
}: {
  id: string
  meta: Meta
  /** O nome da meta, para o menu de desfecho se identificar. */
  nome: string
  nomes: Record<string, string>
  podeConcluir: boolean
  podeAnexar: boolean
  aoConcluir: (id: string, observacao: string, status: StatusMeta) => Promise<void>
  aoAnexar: (id: string, arquivo: File) => Promise<void>
  avisar: (msg: string) => void
}) {
  const [observacao, setObservacao] = useState(meta.observacao ?? '')
  const [salvando, setSalvando] = useState(false)

  return (
    <div className="meta-corpo" id={id}>
      {meta.titulo != null && <p className="meta-desc">{meta.descricao}</p>}

      {/* A FICHA DA META. Tudo aqui já existia no banco e nada disso
          aparecia na tela: abertura e autoria estão em `metas` desde a
          0005, e a autoria da baixa entrou na 0086. */}
      <div className="meta-meta">
        <span>Aberta em: {formatarDataHora(meta.created_at)}</span>
        <span>Aberta por: {nomes[meta.autor_id] ?? '—'}</span>
        <span>Vencimento: {meta.data_venc ? formatarData(meta.data_venc) : 'sem data'}</span>
        <span>{textoDeDiasEmAberto(meta)}</span>
        {meta.concluida_em != null && (
          <span>Entregue em: {formatarData(meta.concluida_em)}</span>
        )}
        {meta.baixa_em != null && (
          <span>
            Baixa por: {nomes[meta.baixa_por ?? ''] ?? '—'} · {formatarDataHora(meta.baixa_em)}
          </span>
        )}
      </div>

      <AnexoDaMeta
        meta={meta}
        podeAnexar={podeAnexar}
        aoAnexar={aoAnexar}
        avisar={avisar}
      />

      {/* Observação e data de conclusão convivem. Antes eram um ou-exclusivo:
          ao marcar a meta como cumprida, a observação sumia da tela.
          Só em leitura quando não há editor logo abaixo — senão o mesmo texto
          apareceria duas vezes no cartão. */}
      {!podeConcluir && meta.observacao != null && meta.observacao !== '' && (
        <div className="meta-obs-read">
          <b>Observações:</b> {meta.observacao}
        </div>
      )}

      {podeConcluir && (
        <>
          <div className="meta-obs">
            <Field label="Observações" htmlFor={`meta-obs-${meta.id}`}>
              <textarea
                id={`meta-obs-${meta.id}`}
                placeholder="Notas sobre a entrega da meta…"
                value={observacao}
                onChange={(e) => setObservacao(e.target.value)}
              />
            </Field>
          </div>
          <div className="meta-actions">
            <DropdownDeDesfecho
              meta={nome}
              salvando={salvando}
              aoEscolher={(status) => {
                setSalvando(true)
                void aoConcluir(meta.id, observacao, status).finally(() => setSalvando(false))
              }}
            />
          </div>
        </>
      )}
    </div>
  )
}
