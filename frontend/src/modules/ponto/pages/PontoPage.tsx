import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { rotuloDoColaborador } from '../../../shared/lib/pessoas'
import {
  CalendarDays,
  Clock,
  Download,
  MessageSquareText,
  Printer,
  Settings2,
  UserPlus,
  Users,
} from 'lucide-react'
import {
  Block,
  Button,
  EsqueletoDeCards,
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
  CONFIG_PADRAO,
  DIAS_SEMANA,
  PILULA_DO_STATUS,
  ROTULO_DO_STATUS,
  formatarDiaCurto,
  formatarMinutos,
  formatarSaldo,
  isoDia,
  jornadaDiaMin,
  linhasDoEspelho,
  resumoDoMes,
  rotuloMes,
} from '../lib'
import type { AjustePonto, CltResumo, DiaDoEspelho, Espelho, PontoConfig } from '../lib'
import { ModalDeAjuste } from '../components/ModalDeAjuste'
import { DescricaoDoPedido, PedidosParaDecidir } from '../components/PedidosDeAjuste'
import { SeletorDeMes } from '../components/SeletorDeMes'
import { TabelaDoEspelho } from '../components/TabelaDoEspelho'
import { exportarEspelhoExcel, imprimirEspelho } from '../exportarEspelho'

/** Recorte de `profiles` usado no select de promoção a CLT (o RLS libera ao RH). */
interface PerfilResumo {
  id: string
  nome: string | null
  cargo: string | null
  setor: string | null
}

/** 'AAAA-MM-DD' de hoje (fuso local do navegador). */
function hojeIsoLocal(): string {
  const hoje = new Date()
  return isoDia(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())
}

/** Módulo Ponto eletrônico: jornada dos CLT, gerida pelo RH (C-Level só leitura). */
export default function PontoPage() {
  useDocumentTitle('Ponto eletrônico')
  const { role, profile } = useAuth()
  const ehRh = role === 'rh'
  // Sobe quando um pedido é decidido, para o espelho aberto se atualizar.
  const [recarga, setRecarga] = useState(0)

  const [clts, setClts] = useState<CltResumo[]>([])
  const [perfis, setPerfis] = useState<PerfilResumo[]>([])
  /**
   * A primeira leitura ainda está em voo.
   *
   * Sem isto a tela abria com "Nenhum colaborador CLT cadastrado. Promova
   * alguém abaixo para começar." — um convite a cadastrar de novo quem já está
   * cadastrado.
   */
  const [carregandoClts, setCarregandoClts] = useState(true)
  const [selecionado, setSelecionado] = useState('')
  const [toastMsg, setToastMsg] = useState('')
  const toastTimer = useRef<number | undefined>(undefined)

  const avisar = useCallback((msg: string) => {
    setToastMsg(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3200)
  }, [])

  /** CLTs via backend (RH/C-Level); perfis via supabase (o RLS libera ao RH/C-Level). */
  const recarregarClts = useCallback(async () => {
    const [listaClts, { data: dataPerfis }] = await Promise.all([
      apiFetch<CltResumo[]>('/api/ponto/clts'),
      supabase.from('profiles').select('id, nome, cargo, setor').order('nome', { ascending: true }),
    ])
    setClts(listaClts)
    setPerfis((dataPerfis ?? []) as PerfilResumo[])
  }, [])

  useEffect(() => {
    void recarregarClts().finally(() => setCarregandoClts(false))
    return () => window.clearTimeout(toastTimer.current)
  }, [recarregarClts])

  // Seleção default: primeiro CLT; limpa se o selecionado deixar de ser CLT.
  useEffect(() => {
    if (clts.length === 0) {
      setSelecionado('')
      return
    }
    if (!clts.some((c) => c.user_id === selecionado)) {
      setSelecionado(clts[0].user_id)
    }
  }, [clts, selecionado])

  const cltSelecionado = clts.find((c) => c.user_id === selecionado) ?? null

  return (
    <div className="wrap">
      <PageHead
        title="Ponto eletrônico"
        subtitle="Jornada dos colaboradores CLT: pedidos de ajuste, espelho de ponto e jornada contratada. Cada CLT marca o próprio ponto em “Meu ponto”; prestadores PJ não batem ponto."
      />

      <BlocoPedidos ehRh={ehRh} avisar={avisar} aoMudar={() => setRecarga((n) => n + 1)} />

      <BlocoClts
        carregando={carregandoClts}
        clts={clts}
        perfis={perfis}
        ehRh={ehRh}
        recarregar={recarregarClts}
        avisar={avisar}
      />

      {cltSelecionado != null && (
        <BlocoEspelho
          key={cltSelecionado.user_id}
          clt={cltSelecionado}
          clts={clts}
          ehRh={ehRh}
          meuId={profile?.id ?? null}
          recarga={recarga}
          aoSelecionar={setSelecionado}
          avisar={avisar}
        />
      )}

      <Toast show={toastMsg !== ''}>{toastMsg}</Toast>
    </div>
  )
}

/* ─────────────────────────── Colaboradores CLT ─────────────────────────── */

function BlocoClts({
  carregando,
  clts,
  perfis,
  ehRh,
  recarregar,
  avisar,
}: {
  /** A primeira leitura da página ainda está em voo — desenha esqueleto. */
  carregando: boolean
  clts: CltResumo[]
  perfis: PerfilResumo[]
  ehRh: boolean
  recarregar: () => Promise<void>
  avisar: (msg: string) => void
}) {
  const [novoId, setNovoId] = useState('')
  const [erro, setErro] = useState('')
  const [agindo, setAgindo] = useState(false)

  const idsClt = new Set(clts.map((c) => c.user_id))
  const candidatos = perfis.filter((p) => !idsClt.has(p.id))

  async function definirTipo(userId: string, tipo: 'clt' | 'pj', sucesso: string) {
    setErro('')
    setAgindo(true)
    try {
      await apiFetch('/api/ponto/tipo-contrato', {
        method: 'PUT',
        body: JSON.stringify({ user_id: userId, tipo_contrato: tipo }),
      })
      setNovoId('')
      avisar(sucesso)
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível alterar o tipo de contrato.')
    } finally {
      setAgindo(false)
    }
  }

  return (
    <Block
      number={<Users size={15} />}
      title="Colaboradores CLT"
      subtitle="Quem bate ponto: contratos com tipo CLT na ficha"
      headerRight={<Tag>{ehRh ? 'Visão do RH' : 'Somente leitura'}</Tag>}
    >
      <div className="ponto-chips">
        {/* Os chips nascem em cinza, do tamanho de um nome: é a forma do que
            vem, e não um retângulo no lugar da lista. */}
        {carregando && (
          <EsqueletoDeCards quantidade={4} altura={30} minimo={150} rotulo="Carregando os CLT…" />
        )}
        {!carregando && clts.length === 0 && (
          <p style={{ color: 'var(--muted)' }}>
            Nenhum colaborador CLT cadastrado. Promova alguém abaixo para começar.
          </p>
        )}
        {clts.map((c) => (
          <span key={c.user_id} className="ponto-chip">
            {c.nome ?? '—'}
            {c.cargo != null && <small>· {c.cargo}</small>}
            {ehRh && (
              <button
                type="button"
                aria-label={`Remover ${c.nome ?? 'colaborador'} dos CLT`}
                disabled={agindo}
                onClick={() =>
                  void definirTipo(c.user_id, 'pj', 'Colaborador movido para contrato PJ.')
                }
              >
                ×
              </button>
            )}
          </span>
        ))}
      </div>

      {ehRh && (
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, marginTop: 16, flexWrap: 'wrap' }}>
          <Field label="Promover a CLT" hint="· o time vem do cadastro de perfis">
            <select value={novoId} onChange={(e) => setNovoId(e.target.value)}>
              <option value="">— Escolha o colaborador —</option>
              {candidatos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome ?? p.id}
                  {p.setor != null ? ` · ${p.setor}` : ''}
                </option>
              ))}
            </select>
          </Field>
          <div style={{ paddingBottom: 2 }}>
            <Button
              variant="pri"
              disabled={agindo || novoId === ''}
              onClick={() => void definirTipo(novoId, 'clt', 'Colaborador promovido a CLT.')}
            >
              <UserPlus size={16} /> Adicionar
            </Button>
          </div>
        </div>
      )}
      {erro && <p className="login-err">{erro}</p>}
      <p className="priv-note">
        Remover um colaborador daqui volta o contrato dele para PJ — o histórico de ponto é
        preservado.
      </p>
    </Block>
  )
}

/* ──────────────────────── Pedidos de ajuste ────────────────────────────── */

/**
 * Os pedidos pendentes de todos os CLT, no topo da página: é a fila de
 * trabalho do RH no ponto. O C-Level vê a fila, mas não decide.
 */
function BlocoPedidos({
  ehRh,
  avisar,
  aoMudar,
}: {
  ehRh: boolean
  avisar: (msg: string) => void
  aoMudar: () => void
}) {
  const [pendentes, setPendentes] = useState<AjustePonto[]>([])
  const [erro, setErro] = useState('')
  /** A primeira leitura: sem ela, a fila abria dizendo que está vazia. */
  const [carregando, setCarregando] = useState(true)

  const carregar = useCallback(async () => {
    try {
      setPendentes(await apiFetch<AjustePonto[]>('/api/ponto/ajustes?status=pendente'))
      setErro('')
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar os pedidos de ajuste.')
    }
  }, [])

  useEffect(() => {
    void carregar().finally(() => setCarregando(false))
  }, [carregar])

  return (
    <Block
      number={<MessageSquareText size={15} />}
      title="Pedidos de ajuste"
      subtitle="Correções pedidas pelos colaboradores, esperando decisão do RH"
      headerRight={<Tag>{pendentes.length === 1 ? '1 pendente' : `${pendentes.length} pendentes`}</Tag>}
      className="mt-4"
    >
      {erro !== '' && <p className="login-err">{erro}</p>}
      <PedidosParaDecidir
        carregando={carregando}
        ajustes={pendentes}
        podeDecidir={ehRh}
        avisar={avisar}
        aoMudar={() => {
          void carregar()
          aoMudar()
        }}
      />
    </Block>
  )
}

/* ────────────────────── Espelho de ponto do CLT ────────────────────────── */

function BlocoEspelho({
  clt,
  clts,
  ehRh,
  meuId,
  recarga,
  aoSelecionar,
  avisar,
}: {
  clt: CltResumo
  clts: CltResumo[]
  ehRh: boolean
  /** Quem está logado — no próprio ponto, o RH PEDE ajuste como qualquer CLT. */
  meuId: string | null
  /** Muda quando um pedido é decidido lá em cima, para o espelho refletir. */
  recarga: number
  aoSelecionar: (userId: string) => void
  avisar: (msg: string) => void
}) {
  const hoje = new Date()
  const [ano, setAno] = useState(hoje.getFullYear())
  const [mes, setMes] = useState(hoje.getMonth())
  const [espelho, setEspelho] = useState<Espelho | null>(null)
  const [config, setConfig] = useState<PontoConfig | null>(null)
  const [erro, setErro] = useState('')
  const [ajustando, setAjustando] = useState<DiaDoEspelho | null>(null)

  const cfg = useMemo(
    () => ({
      horas_semana: config?.horas_semana ?? CONFIG_PADRAO.horas_semana,
      dias_trabalho: config?.dias_trabalho ?? CONFIG_PADRAO.dias_trabalho,
      tolerancia_min: config?.tolerancia_min ?? CONFIG_PADRAO.tolerancia_min,
    }),
    [config],
  )

  /**
   * O espelho vem do backend, que junta batidas, ajustes e a folha antiga; a
   * jornada segue lida direto (o RLS libera `ponto_config` ao RH/C-Level),
   * porque o bloco de configuração edita a linha inteira.
   */
  const competencia = `${ano}-${String(mes + 1).padStart(2, '0')}`
  const recarregar = useCallback(async () => {
    try {
      const [doMes, { data: dataConfig }] = await Promise.all([
        apiFetch<Espelho>(`/api/ponto/espelho?mes=${competencia}&user_id=${clt.user_id}`),
        supabase.from('ponto_config').select('*').eq('user_id', clt.user_id).maybeSingle(),
      ])
      setEspelho(doMes)
      setConfig((dataConfig ?? null) as PontoConfig | null)
      setErro('')
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar o espelho de ponto.')
    }
  }, [clt.user_id, competencia])

  useEffect(() => {
    void recarregar()
  }, [recarregar, recarga])

  const hojeIso = espelho?.hoje ?? hojeIsoLocal()
  const linhas = useMemo(() => linhasDoEspelho(ano, mes, espelho), [ano, mes, espelho])
  const kpis = useMemo(() => resumoDoMes(linhas, cfg, hojeIso), [linhas, cfg, hojeIso])
  const ajustesDoMes = useMemo(
    () => linhas.flatMap((l) => l.registro.ajustes).sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [linhas],
  )
  const exportar = { nome: clt.nome, cargo: clt.cargo, ano, mes, linhas, cfg, hojeIso, resumo: kpis }
  const noProprio = clt.user_id === meuId

  return (
    <>
      <Block
        number={<Clock size={15} />}
        title="Espelho de ponto"
        subtitle="Selecione o colaborador e navegue pelo mês"
        headerRight={<Tag>{rotuloMes(ano, mes)}</Tag>}
        className="mt-4"
      >
        <div className="pt-controles">
          <Field label="Colaborador" required>
            <select value={clt.user_id} onChange={(e) => aoSelecionar(e.target.value)}>
              {clts.map((c) => (
                <option key={c.user_id} value={c.user_id}>
                  {rotuloDoColaborador(c)}
                </option>
              ))}
            </select>
          </Field>
          <SeletorDeMes
            ano={ano}
            mes={mes}
            aoMudar={(a, m) => {
              setAno(a)
              setMes(m)
            }}
          />
          <div className="pt-exportar">
            <Button
              variant="sec"
              onClick={() => {
                if (!imprimirEspelho(exportar)) {
                  setErro('Não foi possível abrir a janela de impressão. Libere pop-ups para este site.')
                }
              }}
            >
              <Printer size={16} /> Imprimir espelho
            </Button>
            <Button variant="sec" onClick={() => void exportarEspelhoExcel(exportar)}>
              <Download size={16} /> Exportar Excel
            </Button>
          </div>
        </div>

        {erro && (
          <p className="login-err" style={{ marginTop: 12 }}>
            {erro}
          </p>
        )}
      </Block>

      <BlocoConfig
        userId={clt.user_id}
        config={config}
        ehRh={ehRh}
        aoSalvar={(nova) => setConfig(nova)}
        avisar={avisar}
      />

      {/* Faixa compacta, e não cinco cartões com cabeçalho e ícone: o
          original mostra os números do mês numa tira só, e é ela que dá o
          "padrão" que o resto do portal usa em Folgas e Cultura. */}
      <div className="squad-kpis mt-4">
        <div className="squad-kpi">
          <span>Dias úteis no mês</span>
          <b>{kpis.diasUteis}</b>
        </div>
        <div className="squad-kpi">
          <span>Feriados</span>
          <b>{kpis.feriados}</b>
        </div>
        <div className="squad-kpi">
          <span>Dias trabalhados</span>
          <b>{kpis.diasTrabalhados}</b>
        </div>
        <div className="squad-kpi">
          <span>Faltas</span>
          <b className={kpis.faltas > 0 ? 'ponto-saldo-neg' : undefined}>{kpis.faltas}</b>
        </div>
        <div className="squad-kpi">
          <span>Dias sem saída</span>
          <b className={kpis.impares > 0 ? 'ponto-saldo-neg' : undefined}>{kpis.impares}</b>
        </div>
        <div className="squad-kpi">
          <span>Horas trabalhadas</span>
          <b>{formatarMinutos(kpis.horasTrabalhadas)}</b>
        </div>
        <div className="squad-kpi">
          <span>Saldo do mês</span>
          <b className={kpis.saldo < 0 ? 'ponto-saldo-neg' : 'ponto-saldo-pos'}>
            {formatarSaldo(kpis.saldo)}
          </b>
        </div>
      </div>

      <Block
        number={<CalendarDays size={15} />}
        title="Registros do mês"
        subtitle={
          ehRh
            ? 'Para corrigir um dia, use “Ajustar”: a batida original fica guardada e o ajuste, registrado com justificativa'
            : 'Somente leitura'
        }
        className="mt-4"
      >
        <TabelaDoEspelho
          linhas={linhas}
          cfg={cfg}
          hojeIso={hojeIso}
          acao={
            ehRh
              ? (l) =>
                  l.iso > hojeIso ? null : (
                    <SmallButton tone="neutral" onClick={() => setAjustando(l.registro)}>
                      Ajustar
                    </SmallButton>
                  )
              : undefined
          }
        />
        <p className="priv-note">
          As marcações se alternam entre entrada e saída; trabalhado = soma dos períodos. Marcação em
          destaque foi incluída por ajuste; riscada foi desconsiderada. Saldo = trabalhado − jornada
          diária nos dias úteis; faltas descontam a jornada inteira. Feriado não cobra jornada: não
          dá falta, e o que for trabalhado nele entra inteiro como saldo positivo. A tolerância de{' '}
          {cfg.tolerancia_min}min é informativa e não altera o saldo.
        </p>
      </Block>

      {ajustesDoMes.length > 0 && (
        <Block
          number={<MessageSquareText size={15} />}
          title="Ajustes do mês"
          subtitle="Tudo o que mudou neste espelho, quem pediu e quem decidiu"
          className="mt-4"
        >
          <Table>
            <thead>
              <tr>
                <th>Dia</th>
                <th>Ajuste</th>
                <th>Justificativa</th>
                <th>Pedido por</th>
                <th>Situação</th>
              </tr>
            </thead>
            <tbody>
              {ajustesDoMes.map((a) => (
                <tr key={a.id}>
                  <td className="num">{formatarDiaCurto(a.data)}</td>
                  <td>
                    <DescricaoDoPedido ajuste={a} />
                  </td>
                  <td>{a.justificativa}</td>
                  <td>{a.lancadoPeloRh ? `${a.solicitado_por_nome ?? 'RH'} (RH)` : (a.solicitado_por_nome ?? '—')}</td>
                  <td>
                    <Pill variant={PILULA_DO_STATUS[a.status]}>{ROTULO_DO_STATUS[a.status]}</Pill>
                    {a.decidido_por_nome != null && <small className="pt-quem">por {a.decidido_por_nome}</small>}
                    {a.resposta != null && <p className="pt-resposta">“{a.resposta}”</p>}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Block>
      )}

      {ajustando != null && (
        <ModalDeAjuste
          registro={ajustando}
          hojeIso={hojeIso}
          userId={noProprio ? undefined : clt.user_id}
          nome={clt.nome}
          aoFechar={() => setAjustando(null)}
          aoSalvar={() => {
            setAjustando(null)
            avisar(noProprio ? 'Pedido de ajuste enviado.' : 'Ajuste lançado no ponto.')
            void recarregar()
          }}
        />
      )}
    </>
  )
}

/* ─────────────────────────── Config de jornada ─────────────────────────── */

function BlocoConfig({
  userId,
  config,
  ehRh,
  aoSalvar,
  avisar,
}: {
  userId: string
  config: PontoConfig | null
  ehRh: boolean
  aoSalvar: (config: PontoConfig) => void
  avisar: (msg: string) => void
}) {
  const [horas, setHoras] = useState(String(CONFIG_PADRAO.horas_semana))
  const [dias, setDias] = useState<number[]>(CONFIG_PADRAO.dias_trabalho)
  const [tolerancia, setTolerancia] = useState(String(CONFIG_PADRAO.tolerancia_min))
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  // Sincroniza o formulário quando a config do colaborador carrega/troca.
  useEffect(() => {
    setHoras(String(config?.horas_semana ?? CONFIG_PADRAO.horas_semana))
    setDias(config?.dias_trabalho ?? CONFIG_PADRAO.dias_trabalho)
    setTolerancia(String(config?.tolerancia_min ?? CONFIG_PADRAO.tolerancia_min))
    setErro('')
  }, [config, userId])

  const horasNum = Number(horas)
  const toleranciaNum = Number(tolerancia)
  const jornada =
    Number.isFinite(horasNum) && dias.length > 0
      ? jornadaDiaMin({ horas_semana: horasNum, dias_trabalho: dias })
      : null

  function alternarDia(dia: number) {
    setDias((atual) =>
      atual.includes(dia) ? atual.filter((d) => d !== dia) : [...atual, dia].sort((a, b) => a - b),
    )
  }

  async function salvar() {
    setErro('')
    if (!Number.isInteger(horasNum) || horasNum < 1 || horasNum > 168) {
      setErro('Informe as horas semanais (inteiro entre 1 e 168).')
      return
    }
    if (dias.length === 0) {
      setErro('Escolha ao menos um dia de trabalho.')
      return
    }
    if (!Number.isInteger(toleranciaNum) || toleranciaNum < 0) {
      setErro('Informe a tolerância em minutos (inteiro maior ou igual a zero).')
      return
    }
    setSalvando(true)
    try {
      const { config: salva } = await apiFetch<{ config: PontoConfig }>('/api/ponto/config', {
        method: 'PUT',
        body: JSON.stringify({
          user_id: userId,
          horas_semana: horasNum,
          dias_trabalho: dias,
          tolerancia_min: toleranciaNum,
        }),
      })
      aoSalvar(salva)
      avisar('Jornada salva.')
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar a jornada.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <Block
      number={<Settings2 size={15} />}
      title="Jornada contratada"
      subtitle="Horas semanais, dias de trabalho e tolerância do colaborador"
      headerRight={
        <Tag>Jornada diária · {jornada != null ? formatarMinutos(jornada) : '—'}</Tag>
      }
      className="mt-4"
    >
      <div className="grid">
        <Field label="Horas semanais" required>
          <input
            type="number"
            min={1}
            max={168}
            value={horas}
            disabled={!ehRh}
            onChange={(e) => setHoras(e.target.value)}
          />
        </Field>
        <Field label="Tolerância (min)" hint="· informativa, não altera o saldo">
          <input
            type="number"
            min={0}
            value={tolerancia}
            disabled={!ehRh}
            onChange={(e) => setTolerancia(e.target.value)}
          />
        </Field>
      </div>

      <div className="f full" style={{ marginTop: 16 }}>
        <label>
          Dias de trabalho <span className="req">*</span>
        </label>
        <div className="seg">
          {DIAS_SEMANA.map((rotulo, dia) => (
            <label key={rotulo}>
              <input
                type="checkbox"
                checked={dias.includes(dia)}
                disabled={!ehRh}
                onChange={() => alternarDia(dia)}
              />
              <span>{rotulo}</span>
            </label>
          ))}
        </div>
      </div>

      {erro && <p className="login-err">{erro}</p>}

      {ehRh && (
        <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end' }}>
          <Button variant="pri" disabled={salvando} onClick={() => void salvar()}>
            {salvando ? 'Salvando…' : 'Salvar jornada'}
          </Button>
        </div>
      )}
    </Block>
  )
}
