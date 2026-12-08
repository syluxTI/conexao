import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { rotuloDoColaborador } from '../../../shared/lib/pessoas'
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Eye,
  FileText,
  ListChecks,
  Plus,
  Send,
  ShieldCheck,
} from 'lucide-react'
import {
  Block,
  Button,
  EsqueletoDeTabela,
  Field,
  Modal,
  PageHead,
  Pill,
  SeletorDePeriodo,
  SmallButton,
  Table,
  Tag,
  ThCiclo,
  ThOrdenavel,
  Toast,
} from '../../../shared/components'
import { useDocumentTitle } from '../../../shared/hooks'
import { supabase } from '../../../shared/services/supabaseClient'
import { apiFetch } from '../../../shared/services/api'
import { useAuth } from '../../auth/useAuth'
import { MonthCalendar } from '../components/MonthCalendar'
import {
  comQuemEsta,
  nasceAprovada,
  podeCancelarAusencia,
  podeDecidirAusencia,
  vePainelDeAprovacoes,
  type FuncaoDecisao,
  type PapelDecisao,
} from '../decisao'
import { DiaDoCalendario } from '../components/DiaDoCalendario'
import {
  aniversariosDoDia,
  ausenciasDoDia,
  eventosDoDia,
  intervaloDoMes,
  type EventoAgenda,
} from '../agenda'
import {
  FILTRO_HISTORICO_VAZIO,
  PERIODO_LABEL,
  STATUS_LABEL,
  STATUS_PILL,
  TIPO_LABEL,
  TIPOS_DO_RH,
  TIPOS_NO_CALENDARIO,
  TIPOS_SOLICITAVEIS,
  filtrarHistorico,
  fluxoDaAusencia,
  formatarData,
  formatarDataDecisao,
  formatarDias,
  formatarPeriodo,
  histoFiltrando,
  historicoDeAusencias,
  nomeDoDecisor,
  origemDoRegistro,
  pessoasDoHistorico,
} from '../lib'
import { funcaoNaFolga } from '../lib'
import type {
  Aniversario,
  Ausencia,
  FiltroHistorico,
  PerfilResumo,
  PeriodoAusencia,
  TipoAusencia,
  VencimentoRecesso,
} from '../lib'
import {
  AUSENCIAS_POR_PAGINA,
  ROTULO_DA_COLUNA_DO_HISTORICO,
  ordenarHistorico,
  proximoStatus,
  proximoTipo,
  resumoDoMotivo,
} from '../tabelaDoHistorico'
import type {
  ColunaDoHistorico,
  ColunaOrdenavelDoHistorico,
  OrdemDoHistorico,
} from '../tabelaDoHistorico'
import { construirRelatorioHistoricoHtml } from '../relatorioHistorico'
import { proximaOrdem } from '../../../shared/lib/ordenacaoDeTabela'
import { diasDoPeriodo } from '../../../shared/lib/diarias'
import { paginar } from '../../../shared/lib/paginacao'
import { FUNCAO_LABEL, ROLE_LABEL, isFuncao } from '../../../shared/lib/roles'
import type { Visao } from '../../../shared/lib/roles'

interface Saldo {
  vested: number
  usados: number
  saldo: number
  aviso?: string
}

/**
 * As abas da tela, na ordem dos botões.
 *
 * A última veio de Destaques do mês (11/10/2026): o módulo saiu da barra
 * lateral e as abas dele foram fundidas aqui. Premiações, que veio junto,
 * seguiu para o Financeiro em 28/10/2026 — é pedido de dinheiro, e lá passa
 * pela mesa do CFO e cai no Histórico. O conteúdo continua morando no módulo
 * `destaques` — ver `PainelDestaques`.
 */
const ABAS = ['solicitar', 'aprov', 'mapa'] as const
type Aba = (typeof ABAS)[number]

/**
 * `?aba=<aba>` ABRE A TELA NAQUELA ABA — o mesmo padrão de `/feedback-pdi?aba=`.
 * Lido uma vez, na montagem: quem chega pelo link monta a página do zero.
 *
 * O gate entra no cálculo porque o link é PÚBLICO dentro do portal, e quem não
 * alcança o assunto cairia numa aba sem botão e sem conteúdo: a tela viria
 * vazia, sem erro e sem explicação. Pedido que não se pode atender volta para
 * 'solicitar', que todo mundo alcança. A aba Destaques, que também entrava
 * aqui, mudou-se para Cultura organizacional (10/11/2026).
 */
function abaDoLink(podeAprovar: boolean): Aba {
  const pedida = new URLSearchParams(window.location.search).get('aba')
  if (!(ABAS as readonly string[]).includes(pedida ?? '')) return 'solicitar'
  const aba = pedida as Aba
  if (aba === 'aprov' && !podeAprovar) return 'solicitar'
  return aba
}

/** 'AAAA-MM-DD' de um dia (comparação lexicográfica, sem fuso). */
function isoDia(year: number, month: number, day: number): string {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/**
 * Módulo Folgas & recessos: solicitar, aprovar, mapa do time — e, desde
 * 11/10/2026, a aba Destaques do mês, que o pedido fundiu aqui.
 */
export default function FolgasPage() {
  useDocumentTitle('Folgas & recessos')
  const { role, funcao, session } = useAuth()
  const meuId = session?.user.id ?? ''

  /**
   * A FUNÇÃO SAI DE `funcao`, E NÃO DE `role` — e aqui é diferente de Destaques.
   *
   * Lá o módulo é alcançado SÓ pela função (`funcoes: ['aprovador_financeiro', 'financeiro']`),
   * então `resolverVisao` devolve a própria função como visão e ler `role` basta.
   * Folgas tem `roles: ALL`: o papel alcança o módulo primeiro e a visão é
   * SEMPRE o papel — quem tem função entra aqui como 'colaborador', e a função
   * nunca apareceria em `role`. Ler só `role` deixaria o financeiro de fora
   * justamente da aba que este acesso existe para abrir.
   *
   * O `isFuncao(role)` continua no caminho por causa da prévia do RH, que troca
   * a visão pela função de propósito — é como ele confere o que concedeu.
   */
  const minhaFuncao = funcaoNaFolga(isFuncao(role) ? role : funcao)
  /*
   * Sob a visão de uma FUNÇÃO não há papel a comparar, e 'colaborador' é a
   * resposta honesta: é o papel que quem tem função de fato carrega, e é o que
   * a prévia do RH precisa mostrar para não mentir sobre o que a pessoa vê.
   *
   * Um `role as PapelDecisao` cru poria 'financeiro' num campo de papel —
   * inofensivo hoje, porque nenhuma comparação casaria, e uma armadilha no dia
   * em que alguém escrever `meuPapel === algo` esperando um papel de verdade.
   * `null` também não serve: ali significa "perfil ainda não carregado" e
   * barraria a decisão inteira.
   */
  const meuPapel: PapelDecisao | null = isFuncao(role) ? 'colaborador' : (role ?? null)

  /*
   * Quem alcança a aba Aprovações. A regra mora em `decisao.ts`, ao lado da de
   * quem decide cada linha — eram a mesma condição escrita duas vezes, e a
   * frouxa seria a que vale.
   *
   * O C-Level ficava de fora daqui de propósito até este pedido; agora ele e as
   * duas funções do financeiro entram, porque respondem pelo custo da ausência.
   */
  const podeAprovar = vePainelDeAprovacoes(meuPapel, minhaFuncao)

  /**
   * QUEM VÊ A ABA DESTAQUES. O gate é o do módulo `destaques` no registro
   * central — o MESMO `roles`/`funcoes` que guardava a rota `/destaques` antes
   * de as abas vierem para cá.
   *
   * Não dá para herdar o gate desta tela: Folgas é `roles: ALL`, e reconhecer
   * alguém é do líder, do RH e do C-Level. Sem este `if`, todo colaborador veria
   * o formulário de indicação — e o backend recusaria o pedido só depois de ele
   * estar inteiro preenchido.
   *
   * `role` é a VISÃO (a prévia do RH troca-a de propósito) e `funcao` é a função
   * real; `alcancaModulo` olha as duas porque aqui o papel alcança a tela
   * primeiro e quem tem função entra como 'colaborador' — a mesma armadilha
   * explicada em `minhaFuncao`, logo acima.
   */
  const [aba, setAba] = useState<Aba>(() => abaDoLink(podeAprovar))
  const [ausencias, setAusencias] = useState<Ausencia[]>([])
  const [perfis, setPerfis] = useState<Record<string, PerfilResumo>>({})
  /**
   * A PRIMEIRA leitura ainda está em voo.
   *
   * `ausencias` nasce `[]`, e as quatro tabelas da tela desenham isso como
   * "Você ainda não fez nenhuma solicitação" ou "Nenhuma solicitação de
   * ausência pendente" — a segunda é a pior: um líder que abre a fila e lê que
   * ela está vazia fecha a tela e vai embora.
   *
   * Só a primeira: as recargas depois de aprovar ou recusar acontecem com a
   * tabela na tela.
   */
  const [carregando, setCarregando] = useState(true)
  const [toastMsg, setToastMsg] = useState('')
  const toastTimer = useRef<number | undefined>(undefined)

  const nomes = useMemo(() => {
    const mapa: Record<string, string | null> = {}
    for (const p of Object.values(perfis)) mapa[p.id] = p.nome
    return mapa
  }, [perfis])

  const avisar = useCallback((msg: string) => {
    setToastMsg(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3200)
  }, [])

  /** Leituras via supabase (anon key): o RLS limita ao próprio + liderados + RH. */
  const recarregar = useCallback(async () => {
    const [{ data: dataAusencias }, { data: dataPerfis }] = await Promise.all([
      supabase.from('ausencias').select('*').order('created_at', { ascending: false }),
      supabase.from('profiles').select('id, nome, setor, papel, gestor_id'),
    ])
    setAusencias((dataAusencias ?? []) as Ausencia[])
    const mapa: Record<string, PerfilResumo> = {}
    for (const p of (dataPerfis ?? []) as PerfilResumo[]) mapa[p.id] = p
    setPerfis(mapa)
  }, [])

  useEffect(() => {
    void recarregar().finally(() => setCarregando(false))
    return () => window.clearTimeout(toastTimer.current)
  }, [recarregar])

  return (
    <div className="wrap">
      <PageHead
        title="Folgas & recessos"
        subtitle="Controle de todas as ausências do time: recessos, folgas e liberações."
      />

      <div className="ftabs">
        <button
          type="button"
          className={`gtab ${aba === 'solicitar' ? 'active' : ''}`.trim()}
          onClick={() => setAba('solicitar')}
        >
          Solicitar
        </button>
        {podeAprovar && (
          <button
            type="button"
            className={`gtab ${aba === 'aprov' ? 'active' : ''}`.trim()}
            onClick={() => setAba('aprov')}
          >
            Aprovações
          </button>
        )}
        <button
          type="button"
          className={`gtab ${aba === 'mapa' ? 'active' : ''}`.trim()}
          onClick={() => setAba('mapa')}
        >
          Mapa do time
        </button>
      </div>

      {aba === 'solicitar' && (
        <AbaSolicitar
          meuId={meuId}
          role={role}
          meuPapel={meuPapel}
          carregando={carregando}
          ausencias={ausencias}
          perfis={perfis}
          recarregar={recarregar}
          avisar={avisar}
        />
      )}
      {aba === 'aprov' && podeAprovar && (
        <AbaAprovacoes
          meuId={meuId}
          role={role}
          minhaFuncao={minhaFuncao}
          carregando={carregando}
          ausencias={ausencias}
          perfis={perfis}
          nomes={nomes}
          recarregar={recarregar}
          avisar={avisar}
        />
      )}
      {aba === 'mapa' && <AbaMapa nomes={nomes} perfis={perfis} />}

      <Toast show={toastMsg !== ''}>{toastMsg}</Toast>
    </div>
  )
}

/* ───────────────────────────── Aba Solicitar ───────────────────────────── */

interface AbaSolicitarProps {
  meuId: string
  /** A primeira leitura da página ainda está em voo — desenha esqueleto. */
  carregando: boolean
  role: Visao | null
  /** O papel já normalizado da página — é ele que diz se o pedido nasce aprovado. */
  meuPapel: PapelDecisao | null
  ausencias: Ausencia[]
  /** Só o RH usa, no lançamento retroativo — é dele que sai a lista de gente. */
  perfis: Record<string, PerfilResumo>
  recarregar: () => Promise<void>
  avisar: (msg: string) => void
}

function AbaSolicitar({
  meuId,
  role,
  meuPapel,
  carregando,
  ausencias,
  perfis,
  recarregar,
  avisar,
}: AbaSolicitarProps) {
  const [aberto, setAberto] = useState(false)
  const [registrar, setRegistrar] = useState(false)
  const [tipo, setTipo] = useState<TipoAusencia | ''>('')
  const [inicio, setInicio] = useState('')
  const [fim, setFim] = useState('')
  const [periodo, setPeriodo] = useState<PeriodoAusencia>('dia_todo')
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [saldo, setSaldo] = useState<Saldo | null>(null)

  const carregarSaldo = useCallback(async () => {
    try {
      setSaldo(await apiFetch<Saldo>('/api/folgas/saldo'))
    } catch {
      setSaldo(null)
    }
  }, [])

  useEffect(() => {
    void carregarSaldo()
  }, [carregarSaldo])

  const diasEscolhidos = diasDoPeriodo(inicio, fim).length
  const minhas = ausencias.filter((a) => a.user_id === meuId)

  async function enviar() {
    setErro('')
    if (!tipo) {
      setErro('Escolha o tipo de ausência.')
      return
    }
    if (!inicio) {
      setErro('Informe a data no calendário — um dia, ou o período inteiro.')
      return
    }
    if (tipo !== 'recesso' && diasEscolhidos > 1) {
      setErro('Folga e liberação são de um dia só — escolha uma data só no calendário.')
      return
    }
    setEnviando(true)
    try {
      const { ausencia: criada } = await apiFetch<{ ausencia: Ausencia }>('/api/folgas', {
        method: 'POST',
        body: JSON.stringify({
          tipo,
          data_inicio: inicio,
          data_fim: tipo === 'recesso' ? fim : inicio,
          periodo: tipo === 'liberacao' ? periodo : null,
          motivo: motivo || null,
        }),
      })
      setTipo('')
      setInicio('')
      setFim('')
      setPeriodo('dia_todo')
      setMotivo('')
      avisar(
        criada?.status === 'aprovada'
          ? 'Solicitação registrada e já aprovada.'
          : role === 'colaborador' || role == null
            ? 'Solicitação enviada para o seu gestor.'
            : 'Solicitação enviada para o RH.',
      )
      await Promise.all([recarregar(), carregarSaldo()])
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível enviar a solicitação.')
    } finally {
      setEnviando(false)
    }
  }

  async function cancelar(id: string) {
    try {
      await apiFetch(`/api/folgas/${id}/cancelar`, { method: 'POST' })
      avisar('Solicitação cancelada.')
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível cancelar a solicitação.')
    }
  }

  const aprovadoNaHora = nasceAprovada(meuPapel)
  const fluxo = aprovadoNaHora
    ? 'Como você é do RH, o seu pedido já nasce aprovado — e ainda pode ser cancelado em “Minhas solicitações”.'
    : role === 'colaborador' || role == null
      ? 'Recesso, folga e liberação: o líder do seu setor decide, em uma etapa só.'
      : 'O seu pedido é decidido pelo RH.'

  const subtitulo = registrar
    ? 'O RH lança recessos, folgas e liberações já ocorridos, para registro e cálculo do saldo'
    : aprovadoNaHora
      ? 'A solicitação é registrada já aprovada'
      : 'A solicitação segue para o seu líder direto'

  return (
    <>
      <Block
        number={<Plus size={15} />}
        title={registrar ? 'Registrar ausências' : 'Solicitar ausência'}
        subtitle={subtitulo}
        headerRight={<Tag>{registrar ? 'Visão do RH' : 'Visão do colaborador'}</Tag>}
        recolhivel
        aberto={aberto}
        aoAlternar={() => setAberto((a) => !a)}
      >
        {role === 'rh' && (
          <div className="modo-ausencia">
            <button
              type="button"
              role="switch"
              aria-checked={registrar}
              aria-label="Registrar ausências"
              className="chave-modo"
              onClick={() => {
                setErro('')
                setRegistrar((r) => !r)
              }}
            >
              <span className="chave-modo-trilho" aria-hidden="true">
                <span className="chave-modo-bolha" />
                <span className={`chave-modo-lado${registrar ? '' : ' ativo'}`}>Solicitar</span>
                <span className={`chave-modo-lado${registrar ? ' ativo' : ''}`}>
                  Registrar ausência
                </span>
              </span>
            </button>
            <span className="chave-modo-dica">
              {registrar
                ? 'Lançando ausências já ocorridas, por outra pessoa'
                : 'Desligada: você pede uma ausência para si'}
            </span>
          </div>
        )}

        {registrar ? (
          <FormularioRetroativo perfis={perfis} recarregar={recarregar} avisar={avisar} />
        ) : (
          <>
            <div className="grid">
              <Field label="Saldo de recesso" hint="· 10 dias / 6 meses de casa">
                <div className="ro val">
                  <b>{saldo ? `${formatarDias(saldo.saldo)} dias` : '—'}</b>
                  <span className="auto">disponível</span>
                </div>
              </Field>
              <Field
                label="Data da ausência"
                required
                htmlFor="ausencia-data"
                hint={tipo === 'recesso' ? '· do primeiro ao último dia' : '· um dia só'}
              >
                <SeletorDePeriodo
                  id="ausencia-data"
                  rotulo="Calendário da ausência"
                  inicio={inicio}
                  fim={fim}
                  onChange={(de, ate) => {
                    setInicio(de)
                    setFim(ate)
                  }}
                />
              </Field>
            </div>
            {saldo?.aviso && (
              <p className="flow-note" style={{ marginTop: 10 }}>
                {saldo.aviso}
              </p>
            )}

            <div className="f full" style={{ marginTop: 16 }}>
              <label>
                Tipo de ausência <span className="req">*</span>
              </label>
              <div className="seg">
                {TIPOS_SOLICITAVEIS.map((t) => (
                  <label key={t}>
                    <input
                      type="radio"
                      name="ftipo"
                      value={t}
                      checked={tipo === t}
                      onChange={() => setTipo(t)}
                    />
                    <span>
                      {TIPO_LABEL[t]}
                      {t === 'recesso' && <small>10 dias</small>}
                    </span>
                  </label>
                ))}
              </div>
            </div>

            {tipo === 'liberacao' && (
              <div className="grid" style={{ marginTop: 16 }}>
                <Field label="Período da liberação" required>
                  <select value={periodo} onChange={(e) => setPeriodo(e.target.value as PeriodoAusencia)}>
                    {(Object.keys(PERIODO_LABEL) as PeriodoAusencia[]).map((p) => (
                      <option key={p} value={p}>
                        {PERIODO_LABEL[p]}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            )}

            <div className="f full" style={{ marginTop: 16 }}>
              <label>Observação / motivo</label>
              <textarea
                placeholder="Contexto da ausência…"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
              />
            </div>

            <p className="flow-note">{fluxo}</p>
            {erro && <p className="login-err">{erro}</p>}

            <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end' }}>
              <Button variant="pri" onClick={() => void enviar()} disabled={enviando}>
                <Send size={16} /> {enviando ? 'Enviando…' : 'Enviar solicitação'}
              </Button>
            </div>
          </>
        )}
      </Block>

      <Block
        number={<ListChecks size={15} />}
        title="Minhas solicitações"
        subtitle="Acompanhe o status e a resposta do líder"
        className="mt-4"
      >
        <Table>
          <thead>
            <tr>
              <th>Tipo</th>
              <th>Período</th>
              <th>Dias</th>
              <th>Status</th>
              <th>Resposta do líder</th>
            </tr>
          </thead>
          <tbody>
            {carregando && (
              <EsqueletoDeTabela colunas={5} linhas={3} rotulo="Carregando as suas ausências…" />
            )}
            {!carregando && minhas.length === 0 && (
              <tr>
                <td colSpan={5} style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}>
                  Você ainda não fez nenhuma solicitação de ausência.
                </td>
              </tr>
            )}
            {minhas.map((a) => (
              <tr key={a.id}>
                <td>
                  <span className={`tp ${a.tipo}`}>
                    <i />
                    {TIPO_LABEL[a.tipo]}
                  </span>
                </td>
                <td className="num">{formatarPeriodo(a)}</td>
                <td className="num">{formatarDias(a.dias)}</td>
                <td>
                  <Pill variant={STATUS_PILL[a.status]}>{STATUS_LABEL[a.status]}</Pill>
                </td>
                <td>
                  {podeCancelarAusencia(a, meuId) ? (
                    <SmallButton tone="reject" onClick={() => void cancelar(a.id)}>
                      Cancelar
                    </SmallButton>
                  ) : (
                    (a.justificativa ?? '—')
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
        <p className="priv-note">
          Quando o líder recusar uma solicitação, o motivo aparece na coluna “Resposta do líder”.
        </p>
      </Block>

      {role === 'rh' && (
        <AusenciasRegistradas
          carregando={carregando}
          ausencias={ausencias}
          perfis={perfis}
          recarregar={recarregar}
          avisar={avisar}
        />
      )}
    </>
  )
}

/* ──────────────────────────── Aba Aprovações ───────────────────────────── */

interface AbaAprovacoesProps {
  meuId: string
  role: Visao | null
  /** A função específica de quem está olhando — ver o comentário em `FolgasPage`. */
  minhaFuncao: FuncaoDecisao | null
  /** A primeira leitura da página ainda está em voo — desenha esqueleto. */
  carregando: boolean
  ausencias: Ausencia[]
  perfis: Record<string, PerfilResumo>
  /** Mapa id → nome, o mesmo que o mapa do time usa. */
  nomes: Record<string, string | null>
  recarregar: () => Promise<void>
  avisar: (msg: string) => void
}

function AbaAprovacoes({
  meuId,
  role,
  minhaFuncao,
  carregando,
  ausencias,
  perfis,
  nomes,
  recarregar,
  avisar,
}: AbaAprovacoesProps) {
  /**
   * O crachá diz de qual ACESSO é esta visão — o mesmo cuidado da tela de
   * Destaques: escrever "Visão do RH" para quem é C-Level é rótulo falso, e
   * rótulo falso na tela já custou caro neste repositório.
   *
   * A FUNÇÃO VEM PRIMEIRO porque quem tem uma está nesta aba POR CAUSA DELA — o
   * papel dessa pessoa é 'colaborador', e "Visão do colaborador" no topo de uma
   * tabela de aprovações seria a mais confusa das duas mentiras possíveis.
   */
  const visaoLabel =
    minhaFuncao != null
      ? `Visão do ${FUNCAO_LABEL[minhaFuncao]}`
      : role === 'lider'
        ? 'Visão do líder'
        : role === 'cfo'
          ? `Visão do ${ROLE_LABEL.cfo}`
          : 'Visão do RH'
  const [recusaId, setRecusaId] = useState<string | null>(null)
  const [justificativa, setJustificativa] = useState('')
  const [erro, setErro] = useState('')
  const [agindo, setAgindo] = useState(false)

  /** Fila de decisão: pedidos de terceiros ainda em aberto (RLS já escopa a leitura). */
  // Só `pendente`: a etapa `aguardando_rh` deixou de existir.
  const fila = ausencias.filter((a) => a.user_id !== meuId && a.status === 'pendente')

  async function agir(caminho: string, sucesso: string) {
    setErro('')
    setAgindo(true)
    try {
      await apiFetch(caminho, { method: 'POST' })
      avisar(sucesso)
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível concluir a ação.')
    } finally {
      setAgindo(false)
    }
  }

  function fecharModal() {
    setRecusaId(null)
    setJustificativa('')
    setErro('')
  }

  async function confirmarRecusa() {
    if (!recusaId) return
    if (!justificativa.trim()) {
      setErro('Informe a justificativa da recusa.')
      return
    }
    setErro('')
    setAgindo(true)
    try {
      await apiFetch(`/api/folgas/${recusaId}/recusar`, {
        method: 'POST',
        body: JSON.stringify({ justificativa: justificativa.trim() }),
      })
      fecharModal()
      avisar('Solicitação recusada.')
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível recusar a solicitação.')
    } finally {
      setAgindo(false)
    }
  }

  return (
    <>
      <Block
        number={<ClipboardCheck size={15} />}
        title="Solicitações de ausência"
        subtitle="Aprove ou recuse os pedidos do time"
        headerRight={<Tag>{visaoLabel}</Tag>}
      >
        {erro && recusaId == null && (
          <p className="login-err" style={{ marginBottom: 12 }}>
            {erro}
          </p>
        )}
        <Table>
          <thead>
            <tr>
              <th>Colaborador</th>
              <th>Tipo</th>
              <th>Período</th>
              <th>Dias</th>
              <th>Motivo</th>
              <th>Responsável</th>
              <th>Status</th>
              <th>Ação</th>
            </tr>
          </thead>
          <tbody>
            {carregando && <EsqueletoDeTabela colunas={8} rotulo="Carregando a fila…" />}
            {!carregando && fila.length === 0 && (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}>
                  Nenhuma solicitação de ausência pendente.
                </td>
              </tr>
            )}
            {fila.map((a) => {
              const dono = perfis[a.user_id]
              // Sem papel carregado, tratamos como colaborador; o backend revalida.
              const papelDono = (dono?.papel ?? 'colaborador') as PapelDecisao
              // O gestor do dono é a entrada da regra; vem do mesmo `perfis`
              // que a tabela já carregou.
              const gestorDono = dono?.gestor_id ?? null
              const contexto = {
                papelDono,
                souGestorDoDono: gestorDono != null && gestorDono === meuId,
                donoTemGestor: gestorDono != null && gestorDono !== a.user_id,
              }
              const podeAprovarLinha = podeDecidirAusencia({
                ...contexto,
                meuPapel: (role ?? null) as PapelDecisao | null,
                minhaFuncao,
                ehMeuProprioPedido: a.user_id === meuId,
              })
              return (
                <tr key={a.id}>
                  <td>{dono?.nome ?? '—'}</td>
                  <td>
                    <span className={`tp ${a.tipo}`}>
                      <i />
                      {TIPO_LABEL[a.tipo]}
                    </span>
                  </td>
                  <td className="num">{formatarPeriodo(a)}</td>
                  <td className="num">{formatarDias(a.dias)}</td>
                  <td>{a.motivo ?? '—'}</td>
                  <td className="ftag">{fluxoDaAusencia(papelDono, contexto.donoTemGestor)}</td>
                  <td>
                    <Pill variant={STATUS_PILL[a.status]}>{STATUS_LABEL[a.status]}</Pill>
                  </td>
                  <td>
                    {a.status === 'pendente' &&
                      (podeAprovarLinha ? (
                        <div className="act">
                          <SmallButton
                            tone="approve"
                            disabled={agindo}
                            onClick={() =>
                              void agir(`/api/folgas/${a.id}/aprovar`, 'Solicitação aprovada.')
                            }
                          >
                            Aprovar
                          </SmallButton>
                          <SmallButton tone="reject" disabled={agindo} onClick={() => setRecusaId(a.id)}>
                            Recusar
                          </SmallButton>
                        </div>
                      ) : (
                        <span className="ftag">{comQuemEsta(contexto)}</span>
                      ))}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </Table>
        <p className="priv-note">
          Líder, RH, C-Level, CFO e financeiro decidem qualquer pedido desta tabela — recesso,
          folga e liberação, em uma etapa só. A coluna “Responsável” diz de quem o pedido é por
          padrão: o gestor de quem pediu, ou o RH quando não há gestor apontado e nos pedidos de
          liderança. É informação, não trava. Ninguém decide o próprio pedido.
        </p>
      </Block>

      <BlocoHistorico carregando={carregando} ausencias={ausencias} perfis={perfis} nomes={nomes} />

      <BlocoVencimentos recarregarChave={ausencias.length} />

      <Modal
        open={recusaId != null}
        title="Recusar solicitação"
        subtitle="A justificativa aparece para o colaborador na coluna “Resposta do líder”."
        onClose={fecharModal}
      >
        <Field label="Justificativa da recusa" required>
          <textarea
            rows={4}
            placeholder="Explique ao colaborador o motivo da recusa…"
            value={justificativa}
            onChange={(e) => setJustificativa(e.target.value)}
          />
        </Field>
        {erro && recusaId != null && (
          <p className="login-err" style={{ marginTop: 12 }}>
            {erro}
          </p>
        )}
        <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <Button variant="sec" onClick={fecharModal}>
            Cancelar
          </Button>
          <Button variant="pri" disabled={agindo} onClick={() => void confirmarRecusa()}>
            Confirmar recusa
          </Button>
        </div>
      </Modal>
    </>
  )
}

/* ────────────── Histórico de ausências já resolvidas (aba Aprovações) ─────── */

/**
 * O que já foi decidido. Existe porque a fila acima mostra só o que está
 * pendente: no instante em que alguém aprova ou recusa, a linha sumia da tela e
 * não sobrava registro em lugar nenhum do portal.
 *
 * Não faz leitura nova. `FolgasPage` já traz `select('*')` de `ausencias`, com
 * `decidido_por`, `decidido_em`, `justificativa` e `origem` — este bloco apenas
 * para de descartar as linhas que a fila joga fora. O escopo continua sendo o da
 * RLS (0044): o líder vê o setor dele, o RH vê tudo.
 */
function BlocoHistorico({
  carregando,
  ausencias,
  perfis,
  nomes,
}: {
  carregando: boolean
  ausencias: Ausencia[]
  perfis: Record<string, PerfilResumo>
  nomes: Record<string, string | null>
}) {
  const [filtro, setFiltro] = useState<FiltroHistorico>(FILTRO_HISTORICO_VAZIO)
  const [ordem, setOrdem] = useState<OrdemDoHistorico | null>(null)
  const [paginaPedida, setPaginaPedida] = useState(1)
  /** A linha cujo motivo está aberto no modal. `null` = modal fechado. */
  const [detalhe, setDetalhe] = useState<Ausencia | null>(null)
  /** Pop-up bloqueado é o único jeito de o relatório falhar, e ele falha calado. */
  const [avisoDoPdf, setAvisoDoPdf] = useState('')

  // Os memos existem porque a lista é refiltrada e reordenada a cada clique:
  // sem eles, abrir o modal de um motivo reordenaria o histórico inteiro.
  const historico = useMemo(() => historicoDeAusencias(ausencias), [ausencias])
  const pessoas = useMemo(() => pessoasDoHistorico(historico, perfis), [historico, perfis])
  const filtrada = useMemo(() => filtrarHistorico(historico, filtro), [historico, filtro])
  const lista = useMemo(
    () => ordenarHistorico(filtrada, ordem, { perfis, nomes }),
    [filtrada, ordem, perfis, nomes],
  )

  const filtrando = histoFiltrando(filtro)
  // `paginar` devolve a página REALMENTE exibida: a lista encolhe sozinha a
  // cada clique de filtro, e sem esse ajuste quem estivesse na última página
  // ficaria diante do vazio, sem nada na tela explicando o sumiço.
  const pagina = paginar(lista, paginaPedida, AUSENCIAS_POR_PAGINA)

  /**
   * Todo recorte volta para a PRIMEIRA página.
   *
   * Não é cosmético: filtrar estando na página 4 deixaria a tela em branco
   * sempre que o recorte coubesse em três páginas — e `paginar` traria de volta
   * para a última, que não é onde está a linha que a pessoa foi procurar.
   */
  const recortar = useCallback((proximo: FiltroHistorico) => {
    setFiltro(proximo)
    setPaginaPedida(1)
  }, [])

  const ordenarPor = useCallback((coluna: ColunaOrdenavelDoHistorico) => {
    setOrdem((atual) => proximaOrdem(atual, coluna))
    setPaginaPedida(1)
  }, [])

  /**
   * Os atributos que destacam a coluna escolhida — os mesmos do `<th>`.
   *
   * A classe pinta, o `data-acento` diz DE QUE COR: cabeçalho e células lêem a
   * mesma variável, e a coluna inteira muda de tom junto com o título. Acende
   * tanto a coluna ORDENADA quanto a que está FILTRANDO: nas duas o cabeçalho
   * aceso tem que ter a coluna correspondente embaixo, senão a cor não diz a
   * que título se refere.
   */
  function celula(coluna: ColunaDoHistorico, extra = '') {
    const ativa =
      coluna === 'tipo'
        ? filtro.tipo !== ''
        : coluna === 'status'
          ? filtro.status !== ''
          : ordem?.coluna === coluna
    const classes = `${extra}${ativa ? ' col-ordenada' : ''}`.trim()
    return {
      className: classes === '' ? undefined : classes,
      'data-acento': ativa ? coluna : undefined,
    }
  }

  /**
   * Abre o relatório numa janela e dispara a impressão — o diálogo é onde vive
   * o "Salvar como PDF". O HTML é montado na lib, que é testável.
   *
   * Leva `lista`, e não `pagina.itens`: página é limite de leitura na tela, não
   * de relatório, e um PDF com as 20 primeiras linhas de 73 seria um recorte
   * que ninguém pediu. O filtro e a ordem, esses vão — o relatório é foto da
   * tela, e o cabeçalho dele escreve o recorte que está valendo.
   */
  function gerarPdf() {
    const janela = window.open('', '_blank')
    if (janela == null) {
      setAvisoDoPdf('O navegador bloqueou a janela do relatório. Permita pop-ups para este site.')
      return
    }
    setAvisoDoPdf('')
    janela.document.write(
      construirRelatorioHistoricoHtml({
        linhas: lista,
        perfis,
        nomes,
        total: historico.length,
        filtro,
        ordem,
        hoje: new Date().toISOString().slice(0, 10),
      }),
    )
    janela.document.close()
    janela.focus()
    janela.print()
  }

  /** O `<th>` de uma coluna que ordena — o rótulo sai sempre do mesmo mapa. */
  function thOrd(coluna: ColunaOrdenavelDoHistorico) {
    return (
      <ThOrdenavel
        key={coluna}
        coluna={coluna}
        rotulo={ROTULO_DA_COLUNA_DO_HISTORICO[coluna]}
        ordem={ordem}
        aoOrdenar={ordenarPor}
      />
    )
  }

  return (
    <Block
      number={<ListChecks size={15} />}
      title="Histórico de ausências"
      subtitle="O que já foi aprovado, recusado ou cancelado"
      headerRight={
        <Tag>
          {filtrando
            ? `${lista.length} de ${historico.length}`
            : `${historico.length} ${historico.length === 1 ? 'registro' : 'registros'}`}
        </Tag>
      }
    >
      <div className="cad-filtros">
        <Field label="Pessoa" htmlFor="hist-pessoa">
          <select
            id="hist-pessoa"
            value={filtro.pessoa}
            onChange={(e) => recortar({ ...filtro, pessoa: e.target.value })}
          >
            <option value="">Todas as pessoas</option>
            {pessoas.map((p) => (
              <option key={p.id} value={p.id}>
                {rotuloDoColaborador(p)}
              </option>
            ))}
          </select>
        </Field>
        {/* `ghost` e não SmallButton: as tonalidades dele são aprovar/recusar,
            e limpar filtro não é nem uma coisa nem outra. */}
        {filtrando && (
          <Button variant="ghost" onClick={() => recortar(FILTRO_HISTORICO_VAZIO)}>
            Limpar filtro
          </Button>
        )}
        {/* O relatório é de quem vê a tabela: mesmo escopo da RLS, mesmo
            recorte da tela. Desabilitado com a lista vazia — um PDF de zero
            linhas não é documento, é confusão. */}
        <div style={{ marginLeft: 'auto', paddingBottom: 4 }}>
          <Button variant="sec" disabled={lista.length === 0} onClick={gerarPdf}>
            <FileText size={16} /> Baixar em PDF
          </Button>
        </div>
      </div>

      {avisoDoPdf !== '' && <p className="login-err">{avisoDoPdf}</p>}

      {/* Tipo e Status saíram dos selects e viraram cabeçalho: ver `ThCiclo`.
          Deixá-los nos dois lugares seria o mesmo filtro com dois controles
          que podem discordar na tela. */}
      <p className="priv-note hist-dica">
        Clique no título de uma coluna para ordenar por ela. Em <strong>Tipo</strong> e{' '}
        <strong>Status</strong> o clique troca o filtro, e a última volta limpa.
      </p>

      <Table>
        <thead className="th-ordenavel">
          <tr>
            {thOrd('resolvido')}
            {thOrd('colaborador')}
            <ThCiclo
              coluna="tipo"
              rotulo={ROTULO_DA_COLUNA_DO_HISTORICO.tipo}
              valor={filtro.tipo}
              rotuloDoValor={(t) => TIPO_LABEL[t]}
              aoCiclar={() => recortar({ ...filtro, tipo: proximoTipo(filtro.tipo) })}
            />
            {thOrd('periodo')}
            <ThCiclo
              coluna="status"
              rotulo={ROTULO_DA_COLUNA_DO_HISTORICO.status}
              valor={filtro.status}
              rotuloDoValor={(s) => STATUS_LABEL[s]}
              aoCiclar={() => recortar({ ...filtro, status: proximoStatus(filtro.status) })}
            />
            {thOrd('decisor')}
            {thOrd('motivo')}
            {thOrd('resposta')}
          </tr>
        </thead>
        <tbody>
          {carregando && <EsqueletoDeTabela colunas={8} rotulo="Carregando o histórico…" />}
          {!carregando && pagina.itens.length === 0 && (
            <tr>
              <td colSpan={8} style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}>
                {filtrando
                  ? 'Nenhuma ausência com esses filtros.'
                  : 'Nenhuma ausência resolvida ainda.'}
              </td>
            </tr>
          )}
          {pagina.itens.map((a) => {
            const origem = origemDoRegistro(a)
            const decisor = nomeDoDecisor(a, nomes)
            return (
              <tr key={a.id}>
                <td {...celula('resolvido', 'num')}>{formatarDataDecisao(a)}</td>
                <td {...celula('colaborador')}>{perfis[a.user_id]?.nome ?? '—'}</td>
                <td {...celula('tipo')}>
                  <span className={`tp ${a.tipo}`}>
                    <i />
                    {TIPO_LABEL[a.tipo]}
                  </span>
                </td>
                <td {...celula('periodo', 'num')}>{formatarPeriodo(a)}</td>
                <td {...celula('status')}>
                  <Pill variant={STATUS_PILL[a.status]}>{STATUS_LABEL[a.status]}</Pill>
                </td>
                <td {...celula('decisor')}>
                  {/* O travessão some quando já há a marca do RH: "—" acima de
                      "Lançamento do RH" não acrescenta nada, e o líder cai nesse
                      caso sempre que a RLS esconde o perfil de quem lançou. */}
                  {!(origem != null && decisor === '—') && decisor}
                  {/* Sem esta marca, o lançamento manual do RH se passa por
                      decisão de líder — mentira sobre governança, não detalhe. */}
                  {origem != null && <span className="ftag hist-origem">{origem}</span>}
                </td>
                <td {...celula('motivo')}>
                  {/* O motivo vira BOTÃO, e não texto solto: um motivo de três
                      frases esticava a coluna e empurrava "Resposta" para fora
                      da tela. A célula mostra o começo; o modal, o texto todo
                      com o contexto da linha em volta. */}
                  {a.motivo == null || a.motivo.trim() === '' ? (
                    '—'
                  ) : (
                    <button type="button" className="hist-motivo" onClick={() => setDetalhe(a)}>
                      <span>{resumoDoMotivo(a.motivo)}</span>
                      <Eye size={13} aria-hidden="true" />
                    </button>
                  )}
                </td>
                <td {...celula('resposta')}>{a.justificativa ?? '—'}</td>
              </tr>
            )
          })}
        </tbody>
      </Table>

      {pagina.totalPaginas > 1 && (
        <div className="meta-pag">
          <SmallButton
            tone="neutral"
            aria-label="Página anterior"
            disabled={pagina.pagina === 1}
            onClick={() => setPaginaPedida(pagina.pagina - 1)}
          >
            <ChevronLeft size={14} />
          </SmallButton>
          <span className="meta-pag-txt">
            Página {pagina.pagina} de {pagina.totalPaginas}
          </span>
          <SmallButton
            tone="neutral"
            aria-label="Próxima página"
            disabled={pagina.pagina === pagina.totalPaginas}
            onClick={() => setPaginaPedida(pagina.pagina + 1)}
          >
            <ChevronRight size={14} />
          </SmallButton>
        </div>
      )}

      <p className="priv-note">
        "Motivo" é o que o solicitante escreveu ao pedir; "Resposta", o que quem recusou escreveu de
        volta. O gestor vê aqui os liderados dele; o RH, a empresa inteira.
      </p>

      <ModalDoMotivo
        ausencia={detalhe}
        perfis={perfis}
        nomes={nomes}
        onClose={() => setDetalhe(null)}
      />
    </Block>
  )
}

/* ──────────── O motivo de uma ausência, por extenso (modal) ────────────── */

/**
 * O texto que não cabia na célula, com a linha inteira em volta dele.
 *
 * O contexto não é enfeite: um motivo lido sozinho ("estava resolvendo
 * pendência") não diz de quem é nem de quando, e quem abre o modal estava
 * olhando para uma tabela de oito colunas. Sem repetir período, status e quem
 * decidiu, é preciso fechar o modal para responder "mas isso foi aprovado?".
 *
 * A "Resposta do líder" entra aqui junto, embora tenha coluna própria: é o
 * outro lado da mesma conversa, e lê-los separados é o que fazia o histórico
 * parecer desorganizado.
 */
function ModalDoMotivo({
  ausencia,
  perfis,
  nomes,
  onClose,
}: {
  ausencia: Ausencia | null
  perfis: Record<string, PerfilResumo>
  nomes: Record<string, string | null>
  onClose: () => void
}) {
  /*
   * O último conteúdo fica guardado até a próxima abertura.
   *
   * Sem isso o modal esvazia ANTES de terminar de fechar — o `open` vira false,
   * o `ausencia` vira null e a animação de saída roda sobre um card em branco.
   */
  const ultima = useRef<Ausencia | null>(null)
  if (ausencia != null) ultima.current = ausencia
  const a = ausencia ?? ultima.current

  return (
    <Modal
      open={ausencia != null}
      title="Motivo da ausência"
      subtitle={a == null ? undefined : `${TIPO_LABEL[a.tipo]} · ${formatarPeriodo(a)}`}
      onClose={onClose}
      rolagemInterna
    >
      {a != null && (
        <>
          <dl className="hist-det">
            <div>
              <dt>Colaborador</dt>
              <dd>{perfis[a.user_id]?.nome ?? '—'}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>
                <Pill variant={STATUS_PILL[a.status]}>{STATUS_LABEL[a.status]}</Pill>
              </dd>
            </div>
            <div>
              <dt>Resolvido em</dt>
              <dd>{formatarDataDecisao(a)}</dd>
            </div>
            <div>
              <dt>Decidido por</dt>
              <dd>
                {nomeDoDecisor(a, nomes)}
                {origemDoRegistro(a) != null && (
                  <span className="ftag hist-origem">{origemDoRegistro(a)}</span>
                )}
              </dd>
            </div>
          </dl>

          <div className="hist-texto">
            <h4>Motivo informado pelo solicitante</h4>
            <p>{a.motivo ?? '—'}</p>
          </div>

          {/* Só quando existe: um "Resposta do líder: —" num pedido aprovado
              sugere que faltou alguém responder, quando aprovar não pede
              resposta nenhuma. */}
          {a.justificativa != null && a.justificativa.trim() !== '' && (
            <div className="hist-texto">
              <h4>Resposta de quem decidiu</h4>
              <p>{a.justificativa}</p>
            </div>
          )}

          <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end' }}>
            <Button variant="sec" onClick={onClose}>
              Fechar
            </Button>
          </div>
        </>
      )}
    </Modal>
  )
}

/* ─────────────────── Registrar ausências (só RH) ────────────────────── */

interface FormularioRetroativoProps {
  perfis: Record<string, PerfilResumo>
  recarregar: () => Promise<void>
  avisar: (mensagem: string) => void
}

const TODOS = '__todos__'

/**
 * O RH lança ausências já ocorridas — recesso tirado antes de o portal existir,
 * folga combinada por WhatsApp. Entram direto como aprovadas (`rh_retroativo`):
 * não há o que decidir sobre um dia que já passou, e sem elas o saldo de recesso
 * do quadro abaixo fica alto demais.
 */
function FormularioRetroativo({ perfis, recarregar, avisar }: FormularioRetroativoProps) {
  const [quem, setQuem] = useState('')
  const [tipo, setTipo] = useState<TipoAusencia>('recesso')
  const [inicio, setInicio] = useState('')
  const [fim, setFim] = useState('')
  const [obs, setObs] = useState('')
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  const pessoas = useMemo(
    () =>
      Object.values(perfis)
        .filter((p) => p.nome)
        .sort((a, b) => (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR')),
    [perfis],
  )

  async function registrar() {
    setErro('')
    if (!quem) {
      setErro('Escolha o colaborador da ausência.')
      return
    }
    if (!inicio) {
      setErro('Informe a data no calendário — um dia, ou o período inteiro.')
      return
    }
    const ate = fim || inicio

    const alvos = quem === TODOS ? pessoas.map((p) => p.id) : [quem]
    setSalvando(true)
    try {
      await apiFetch('/api/folgas/retroativo', {
        method: 'POST',
        body: JSON.stringify({
          user_ids: alvos,
          tipo,
          data_inicio: inicio,
          data_fim: ate,
          motivo: obs.trim() || null,
        }),
      })
      setInicio('')
      setFim('')
      setObs('')
      avisar(
        quem === TODOS
          ? `Ausência registrada para todos os ${alvos.length} colaboradores.`
          : 'Ausência registrada.',
      )
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível registrar a ausência.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <>
      <div className="grid">
        <Field label="Colaborador" required htmlFor="retroativo-quem">
          <select id="retroativo-quem" value={quem} onChange={(e) => setQuem(e.target.value)}>
            <option value="">Selecione…</option>
            <option value={TODOS}>Todos os colaboradores</option>
            {pessoas.map((p) => (
              <option key={p.id} value={p.id}>
                {rotuloDoColaborador(p)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Tipo de ausência" required htmlFor="retroativo-tipo">
          <select id="retroativo-tipo" value={tipo} onChange={(e) => setTipo(e.target.value as TipoAusencia)}>
            {TIPOS_DO_RH.map((t) => (
              <option key={t} value={t}>
                {TIPO_LABEL[t]}
              </option>
            ))}
          </select>
        </Field>
        <Field
          label="Data da ausência"
          required
          htmlFor="retroativo-data"
          hint="· um dia, ou o período inteiro"
        >
          <SeletorDePeriodo
            id="retroativo-data"
            rotulo="Calendário da ausência"
            inicio={inicio}
            fim={fim}
            onChange={(de, ate) => {
              setInicio(de)
              setFim(ate)
            }}
          />
        </Field>
      </div>

      <div className="f full" style={{ marginTop: 14 }}>
        <label>Observação</label>
        <input
          type="text"
          placeholder="Detalhe, se necessário"
          value={obs}
          onChange={(e) => setObs(e.target.value)}
        />
      </div>

      {erro && <p className="login-err">{erro}</p>}

      <div style={{ marginTop: 16 }}>
        <Button variant="pri" onClick={() => void registrar()} disabled={salvando}>
          <Plus size={16} /> {salvando ? 'Registrando…' : 'Registrar ausência'}
        </Button>
      </div>

    </>
  )
}

interface AusenciasRegistradasProps {
  carregando: boolean
  ausencias: Ausencia[]
  perfis: Record<string, PerfilResumo>
  recarregar: () => Promise<void>
  avisar: (mensagem: string) => void
}

function AusenciasRegistradas({
  carregando,
  ausencias,
  perfis,
  recarregar,
  avisar,
}: AusenciasRegistradasProps) {
  const [erro, setErro] = useState('')

  const lancadas = ausencias
    .filter((a) => a.origem === 'rh_retroativo')
    .sort((a, b) => b.data_inicio.localeCompare(a.data_inicio))

  async function remover(id: string) {
    setErro('')
    try {
      await apiFetch(`/api/folgas/retroativo/${id}`, { method: 'DELETE' })
      avisar('Lançamento removido.')
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível remover o lançamento.')
    }
  }

  return (
    <Block
      number={<CalendarDays size={15} />}
      title="Ausências registradas"
      subtitle="O que o RH lançou já ocorrido, para registro e cálculo do saldo"
      headerRight={<Tag>Visão do RH</Tag>}
      className="mt-4"
    >
      {erro && <p className="login-err">{erro}</p>}
      <Table>
        <thead>
          <tr>
            <th>Colaborador</th>
            <th>Tipo</th>
            <th>Período</th>
            <th>Dias</th>
            <th>Observação</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {carregando && (
            <EsqueletoDeTabela colunas={6} linhas={3} rotulo="Carregando os lançamentos…" />
          )}
          {!carregando && lancadas.length === 0 && (
            <tr>
              <td colSpan={6} style={{ textAlign: 'center', padding: 16, color: 'var(--muted)' }}>
                Nenhuma ausência registrada ainda.
              </td>
            </tr>
          )}
          {lancadas.map((a) => (
            <tr key={a.id}>
              <td>
                <b>{perfis[a.user_id]?.nome ?? '—'}</b>
              </td>
              <td>
                <span className={`tp ${a.tipo}`}>
                  <i />
                  {TIPO_LABEL[a.tipo]}
                </span>
              </td>
              <td className="num">{formatarPeriodo(a)}</td>
              <td className="num">{formatarDias(a.dias)}</td>
              <td>{a.motivo ?? '—'}</td>
              <td className="act">
                <SmallButton tone="reject" onClick={() => void remover(a.id)}>
                  Remover
                </SmallButton>
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
    </Block>
  )
}

/* ─────────────── Recessos de 10 dias · vencimentos (quadro) ────────────── */

/**
 * Quem tem quanto de recesso, na regra dos 10 dias a cada 6 meses de casa.
 *
 * A conta vem do servidor, e não daqui: ela decide saldo de benefício, e o
 * frontend lê `ausencias` já filtrado pelo RLS — o que basta para desenhar o
 * calendário, mas não para somar dias com confiança.
 */
function BlocoVencimentos({ recarregarChave }: { recarregarChave: number }) {
  const [linhas, setLinhas] = useState<VencimentoRecesso[]>([])
  const [erro, setErro] = useState('')
  const [carregando, setCarregando] = useState(true)

  useEffect(() => {
    let ativo = true
    setCarregando(true)
    apiFetch<{ recessos: VencimentoRecesso[] }>('/api/folgas/recessos')
      .then((r) => {
        if (ativo) {
          // `?? []` não é paranoia: `linhas` é lido direto no render
          // (`linhas.length`), então uma resposta sem o campo derruba a página
          // INTEIRA de Folgas, não só esta tabela.
          setLinhas(r.recessos ?? [])
          setErro('')
        }
      })
      .catch((e: unknown) => {
        if (ativo) setErro(e instanceof Error ? e.message : 'Não foi possível carregar os recessos.')
      })
      .finally(() => {
        if (ativo) setCarregando(false)
      })
    return () => {
      ativo = false
    }
  }, [recarregarChave])

  return (
    <Block
      number={<ShieldCheck size={15} />}
      title="Recessos de 10 dias · vencimentos"
      subtitle="10 dias a cada 6 meses de casa, a partir da data de contratação da ficha. Já abatido o que foi usufruído."
    >
      {erro && <p className="login-err">{erro}</p>}
      <Table>
        <thead>
          <tr>
            <th>Colaborador</th>
            <th>Contratação</th>
            <th>Recessos vencidos</th>
            <th>Dias usados</th>
            <th>Saldo disponível</th>
            <th>Próximos vencimentos (10 dias cada)</th>
          </tr>
        </thead>
        <tbody>
          {carregando && <EsqueletoDeTabela colunas={6} rotulo="Carregando os vencimentos…" />}
          {!carregando && linhas.length === 0 && (
            <tr>
              <td colSpan={6} style={{ textAlign: 'center', padding: 16, color: 'var(--muted)' }}>
                Sem colaboradores com data de contratação preenchida na ficha.
              </td>
            </tr>
          )}
          {linhas.map((r) => (
            <tr key={r.user_id}>
              <td>
                <b>{r.nome}</b>
              </td>
              <td>{formatarData(r.data_contrato)}</td>
              <td className="num">{r.vencidos} dias</td>
              <td className="num">{r.usados} dias</td>
              <td className="num" style={corDoSaldo(r.saldo)}>
                {r.saldo} dias
              </td>
              <td>{r.proximos.map(formatarData).join(' · ')}</td>
            </tr>
          ))}
        </tbody>
      </Table>
    </Block>
  )
}

/** Verde com saldo, vermelho no negativo — o realce do original. */
function corDoSaldo(saldo: number): { color: string; fontWeight?: number } {
  if (saldo > 0) return { color: 'var(--ok-ink, #2f7a4d)', fontWeight: 700 }
  if (saldo < 0) return { color: 'var(--erro-ink, #c0392b)', fontWeight: 700 }
  return { color: 'var(--muted)' }
}

/* ─────────────────────────── Aba Mapa do time ──────────────────────────── */

function AbaMapa({
  nomes,
  perfis,
}: {
  nomes: Record<string, string | null>
  perfis: Record<string, PerfilResumo>
}) {
  const hoje = new Date()
  const { role } = useAuth()
  const [ano, setAno] = useState(hoje.getFullYear())
  const [mes, setMes] = useState(hoje.getMonth())
  const [aprovadas, setAprovadas] = useState<Ausencia[]>([])
  const [aniversarios, setAniversarios] = useState<Aniversario[]>([])
  /**
   * Ids de quem foi desligado; `null` enquanto a lista não chegou.
   *
   * O RLS de `ausencias` não esconde a ausência de um desligado — e nem
   * deveria: o RH precisa dela no histórico, para conferir o que concedeu
   * antes da saída. O que não faz sentido é o recesso de uma ex-colaboradora
   * seguir pintado no mapa que a empresa inteira abre para ver quem está fora.
   */
  const [desligados, setDesligados] = useState<Set<string> | null>(null)
  const [eventos, setEventos] = useState<EventoAgenda[]>([])
  /** Dia aberto no pop-up ('AAAA-MM-DD'), ou null. */
  const [diaAberto, setDiaAberto] = useState<string | null>(null)

  /*
   * Só o RH edita. É o papel EFETIVO, e não o verdadeiro: assim a prévia
   * "ver como" mostra ao RH o calendário como o colaborador o vê, que é para o
   * que ela serve. Esconder os botões não protege nada por si — quem barra é o
   * `requireRole('rh')` das rotas, e `agenda_eventos` não tem policy de escrita.
   */
  const podeEditar = role === 'rh'

  /*
   * AS TRÊS BUSCAS SÃO FUNÇÕES, e não corpo de `useEffect`.
   *
   * O pop-up do dia mexe nos três tipos de chip da célula, então "recarregar
   * depois de gravar" deixou de ser só a agenda: tirar uma ausência do
   * calendário ou ocultar um aniversário precisa redesenhar a grade também.
   * Cada busca DEVOLVE a lista em vez de chamar `setState`, para que
   * `recarregarTudo` possa esperar as três juntas — assim a grade se redesenha
   * de uma vez, e não em três piscadas.
   */

  const buscarEventos = useCallback(async () => {
    const { inicio, fim } = intervaloDoMes(ano, mes)
    // Leitura direta pelo Supabase (anon key): a policy de select libera todo
    // autenticado. Só a escrita passa pelo backend.
    const { data } = await supabase
      .from('agenda_eventos')
      .select('id, data, tipo, titulo, cor, emoji')
      .gte('data', inicio)
      .lte('data', fim)
      .order('data')
    return (data ?? []) as EventoAgenda[]
  }, [ano, mes])

  const buscarAusencias = useCallback(async () => {
    const inicioMes = isoDia(ano, mes, 1)
    const fimMes = isoDia(ano, mes, new Date(ano, mes + 1, 0).getDate())
    // Ausências aprovadas que tocam o mês exibido (RLS escopa: próprio/liderados/RH).
    const { data } = await supabase
      .from('ausencias')
      .select('*')
      .eq('status', 'aprovada')
      // Todos os tipos, a falta inclusive. Quem decide quem vê o quê é a
      // policy de RLS (próprio, gestor, RH, financeiro) — o mapa mostra a cada
      // um o mesmo conjunto que a tabela do módulo já lhe mostra.
      .in('tipo', TIPOS_NO_CALENDARIO)
      .lte('data_inicio', fimMes)
      .gte('data_fim', inicioMes)
    return (data ?? []) as Ausencia[]
  }, [ano, mes])

  /**
   * Sem dependência de mês: dia e mês do aniversário não mudam ao navegar o
   * calendário, e recarregar a cada clique em ‹ › seria ida ao servidor à toa.
   *
   * Vem com os OCULTOS (0126) dentro quando quem pergunta é o RH — a própria
   * função do banco decide isso. A grade os descarta; o pop-up os mostra
   * apagados, com o botão de devolvê-los ao mapa.
   */
  const buscarAniversarios = useCallback(async () => {
    const { data } = await supabase.rpc('aniversarios_visiveis')
    return (data ?? []) as Aniversario[]
  }, [])

  useEffect(() => {
    let ativo = true
    void buscarEventos().then((l) => {
      if (ativo) setEventos(l)
    })
    return () => {
      ativo = false
    }
  }, [buscarEventos])

  useEffect(() => {
    let ativo = true
    void buscarAusencias().then((l) => {
      if (ativo) setAprovadas(l)
    })
    return () => {
      ativo = false
    }
  }, [buscarAusencias])

  useEffect(() => {
    let ativo = true
    // Falha aqui não derruba o mapa — o calendário segue com as ausências.
    void buscarAniversarios().then((l) => {
      if (ativo) setAniversarios(l)
    })
    return () => {
      ativo = false
    }
  }, [buscarAniversarios])

  useEffect(() => {
    let ativo = true
    // Fora do efeito do mês: quem saiu da empresa não volta ao navegar
    // o calendário. `desligados_ids` (0049) entrega só os ids — o motivo, a
    // data e a observação da saída continuam atrás da policy de `desligamentos`.
    supabase.rpc('desligados_ids').then(({ data }) => {
      // Erro aqui devolve `data` nulo e o Set sai vazio: o mapa volta a
      // mostrar todo mundo em vez de esconder ausência de quem está na casa.
      const ids = ((data ?? []) as { user_id: string }[]).map((d) => d.user_id)
      if (ativo) setDesligados(new Set(ids))
    })
    return () => {
      ativo = false
    }
  }, [])

  /** O que o pop-up chama depois de gravar, editar ou remover qualquer coisa. */
  const recarregarTudo = useCallback(async () => {
    const [ev, aus, bd] = await Promise.all([
      buscarEventos(),
      buscarAusencias(),
      buscarAniversarios(),
    ])
    setEventos(ev)
    setAprovadas(aus)
    setAniversarios(bd)
  }, [buscarEventos, buscarAusencias, buscarAniversarios])

  /**
   * O que o calendário pinta. Espera a lista de desligados em vez de filtrar
   * depois: renderizar primeiro e corrigir na sequência faria o chip da
   * ex-colaboradora aparecer e sumir na cara de quem abre a aba.
   */
  const noCalendario = useMemo(
    () => (desligados == null ? [] : aprovadas.filter((a) => !desligados.has(a.user_id))),
    [aprovadas, desligados],
  )

  /** Quem pode receber uma ausência lançada do pop-up, em ordem alfabética. */
  const pessoas = useMemo(
    () =>
      Object.values(perfis)
        .filter((p) => p.nome)
        .sort((a, b) => (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR')),
    [perfis],
  )

  function navegar(delta: number) {
    const d = new Date(ano, mes + delta, 1)
    setAno(d.getFullYear())
    setMes(d.getMonth())
    // Fecha o pop-up: o dia aberto é de outro mês depois de navegar, e a lista
    // dentro dele ficaria mostrando eventos que já não pertencem àquela data.
    setDiaAberto(null)
  }

  return (
    <>
      <Block
        number={<CalendarDays size={15} />}
        title="Mapa de ausências do time"
        subtitle={
          podeEditar
            ? 'Ausências, aniversários e eventos. Clique num dia para adicionar, editar ou remover.'
            : 'Ausências do time, eventos e aniversários. Clique num dia para ver os detalhes.'
        }
        headerRight={<Tag>Calendário</Tag>}
      >
        <MonthCalendar
          year={ano}
          month={mes}
          ausencias={noCalendario}
          nomes={nomes}
          aniversarios={aniversarios}
          eventos={eventos}
          onPrev={() => navegar(-1)}
          onNext={() => navegar(1)}
          onAbrirDia={setDiaAberto}
        />
      </Block>

      {/* Os três recortes do dia saem dos MESMOS arrays que a grade usa, pelos
          seletores de `agenda.ts`. Consultar o banco de novo com o dia como
          filtro deixaria pop-up e célula podendo discordar — e discordar aqui é
          exatamente o bug que este pop-up veio consertar. */}
      <DiaDoCalendario
        dia={diaAberto}
        eventos={diaAberto == null ? [] : eventosDoDia(eventos, diaAberto)}
        ausencias={diaAberto == null ? [] : ausenciasDoDia(noCalendario, diaAberto)}
        aniversarios={diaAberto == null ? [] : aniversariosDoDia(aniversarios, diaAberto)}
        nomes={nomes}
        pessoas={pessoas}
        podeEditar={podeEditar}
        onFechar={() => setDiaAberto(null)}
        aoMudar={recarregarTudo}
      />
    </>
  )
}
