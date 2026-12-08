import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, Clock, Download, Fingerprint, MessageSquareText, Printer } from 'lucide-react'
import {
  Block,
  Button,
  EsqueletoDePilha,
  PageHead,
  SmallButton,
  Tag,
  Toast,
} from '../../../shared/components'
import { useDocumentTitle } from '../../../shared/hooks'
import { apiFetch } from '../../../shared/services/api'
import {
  CONFIG_PADRAO,
  diaPorExtenso,
  formatarMinutos,
  formatarSaldo,
  linhasDoEspelho,
  minutosDosPares,
  papelDaMarcacao,
  resumoDoMes,
  rotuloMes,
} from '../lib'
import type { AjustePonto, BatidaFeita, DiaDoEspelho, Espelho, MeuPonto } from '../lib'
import { ModalDeAjuste } from '../components/ModalDeAjuste'
import { MeusPedidos } from '../components/PedidosDeAjuste'
import { SeletorDeMes } from '../components/SeletorDeMes'
import { TabelaDoEspelho } from '../components/TabelaDoEspelho'
import { exportarEspelhoExcel, imprimirEspelho } from '../exportarEspelho'

/**
 * MEU PONTO (0115) — o colaborador CLT marca a própria jornada, lê o próprio
 * espelho e pede ajuste.
 *
 * MARCAR: um botão, quantas vezes precisar no dia. As marcações se alternam
 * entre entrada e saída, e o trabalhado é a soma dos pares. O horário é o do
 * SERVIDOR, no fuso de São Paulo: a tela mostra a hora, mas não a envia.
 *
 * AJUSTAR: a batida não se edita — o pedido desconsidera a errada e inclui a
 * certa, com justificativa, e o RH decide. A batida original fica guardada.
 */
export default function MeuPontoPage() {
  useDocumentTitle('Meu ponto')
  const [ponto, setPonto] = useState<MeuPonto | null>(null)
  const [erro, setErro] = useState('')
  const [batendo, setBatendo] = useState(false)
  const [toastMsg, setToastMsg] = useState('')
  const toastTimer = useRef<number | undefined>(undefined)

  const [ano, setAno] = useState(() => new Date().getFullYear())
  const [mes, setMes] = useState(() => new Date().getMonth())
  const [espelho, setEspelho] = useState<Espelho | null>(null)
  const [erroEspelho, setErroEspelho] = useState('')
  const [pedidos, setPedidos] = useState<AjustePonto[]>([])
  const [ajustando, setAjustando] = useState<DiaDoEspelho | null>(null)

  const avisar = useCallback((msg: string) => {
    setToastMsg(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3600)
  }, [])

  const carregarHoje = useCallback(async () => {
    try {
      setPonto(await apiFetch<MeuPonto>('/api/ponto/meu'))
      setErro('')
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar o seu ponto.')
    }
  }, [])

  const competencia = `${ano}-${String(mes + 1).padStart(2, '0')}`
  const carregarEspelho = useCallback(async () => {
    try {
      setEspelho(await apiFetch<Espelho>(`/api/ponto/espelho?mes=${competencia}`))
      setErroEspelho('')
    } catch (e) {
      setErroEspelho(e instanceof Error ? e.message : 'Não foi possível carregar o espelho.')
    }
  }, [competencia])

  const carregarPedidos = useCallback(async () => {
    try {
      setPedidos(await apiFetch<AjustePonto[]>('/api/ponto/ajustes'))
    } catch {
      // A lista de pedidos é complementar: sem ela, o espelho ainda mostra o pendente de cada dia.
    }
  }, [])

  useEffect(() => {
    void carregarHoje()
    void carregarPedidos()
    // A hora e a próxima marcação são do servidor: recarregar de minuto em
    // minuto mantém a tela certa para quem a deixa aberta o dia inteiro.
    const intervalo = window.setInterval(() => void carregarHoje(), 60_000)
    return () => {
      window.clearInterval(intervalo)
      window.clearTimeout(toastTimer.current)
    }
  }, [carregarHoje, carregarPedidos])

  useEffect(() => {
    void carregarEspelho()
  }, [carregarEspelho])

  async function bater() {
    setBatendo(true)
    setErro('')
    try {
      const feita = await apiFetch<BatidaFeita>('/api/ponto/bater', { method: 'POST' })
      avisar(`${feita.tipo === 'entrada' ? 'Entrada' : 'Saída'} registrada às ${feita.hora}.`)
      await Promise.all([carregarHoje(), carregarEspelho()])
    } catch (e) {
      // Recarrega ANTES de mostrar o erro: o `carregarHoje` limpa a mensagem
      // quando dá certo, e na ordem inversa a recusa sumiria sem ninguém ler.
      await carregarHoje()
      setErro(e instanceof Error ? e.message : 'Não foi possível registrar a marcação.')
    } finally {
      setBatendo(false)
    }
  }

  const config = ponto?.config ?? espelho?.config ?? CONFIG_PADRAO
  const hojeIso = espelho?.hoje ?? ponto?.hoje ?? ''
  const linhas = useMemo(() => linhasDoEspelho(ano, mes, espelho), [ano, mes, espelho])
  const resumo = useMemo(() => resumoDoMes(linhas, config, hojeIso), [linhas, config, hojeIso])
  const deHoje = ponto?.marcacoesDeHoje ?? []
  const trabalhadoHoje = minutosDosPares(deHoje.map((m) => m.hora))

  const exportar = {
    nome: espelho?.nome ?? null,
    cargo: espelho?.cargo ?? null,
    ano,
    mes,
    linhas,
    cfg: config,
    hojeIso,
    resumo,
  }

  return (
    <div className="wrap">
      <PageHead
        title="Meu ponto"
        subtitle="Registre as suas marcações, acompanhe o espelho do mês e peça ajuste quando algo estiver errado. O horário registrado é o do servidor, no fuso de São Paulo."
      />

      {erro !== '' && <p className="login-err">{erro}</p>}
      {ponto == null && erro === '' && (
        <EsqueletoDePilha quantidade={2} altura={180} rotulo="Carregando o seu ponto…" />
      )}

      {ponto != null && !ponto.clt && (
        <Block number={<Clock size={15} />} title="Ponto eletrônico" subtitle="Jornada dos colaboradores CLT">
          <p className="flow-note" style={{ margin: 0 }}>
            O ponto é só para quem tem contrato CLT, e o seu cadastro não está como CLT. Se o seu
            contrato mudou, fale com o RH para atualizar o cadastro.
          </p>
        </Block>
      )}

      {ponto != null && ponto.clt && (
        <>
          <Block number={<Fingerprint size={15} />} title="Hoje" subtitle={diaPorExtenso(ponto.hoje)}>
            <div className="mp-topo">
              <div className="mp-relogio" aria-label="Hora do servidor">
                {ponto.agora}
              </div>
              <Button variant="pri" className="mp-bater" disabled={batendo} onClick={() => void bater()}>
                <Fingerprint size={18} />{' '}
                {batendo ? 'Registrando…' : ponto.proxima === 'entrada' ? 'Registrar entrada' : 'Registrar saída'}
              </Button>
            </div>

            <ol className="mp-marcacoes">
              {deHoje.map((m, i) => (
                <li key={m.id ?? `${m.hora}-${i}`} className="feita">
                  <span className="mp-rotulo">
                    {papelDaMarcacao(i)}
                    {m.origem === 'ajuste' && ' · por ajuste'}
                  </span>
                  <span className="mp-hora">{m.hora}</span>
                </li>
              ))}
              <li className="proxima">
                <span className="mp-rotulo">{papelDaMarcacao(deHoje.length)}</span>
                <span className="mp-hora">próxima</span>
              </li>
            </ol>
            <p className="priv-note">
              Jornada contratada: {config.horas_semana}h por semana. Trabalhado hoje:{' '}
              {trabalhadoHoje == null ? 'nenhum período fechado ainda' : formatarMinutos(trabalhadoHoje)}
              {deHoje.length % 2 === 1 && trabalhadoHoje != null && ', mais o período em andamento'}.
            </p>
          </Block>

          <Block
            number={<CalendarDays size={15} />}
            title="Espelho de ponto"
            subtitle="As suas marcações do mês, com o saldo de cada dia"
            headerRight={<Tag>{rotuloMes(ano, mes)}</Tag>}
            className="mp-bloco"
          >
            <div className="pt-controles">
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
                      setErroEspelho('Não foi possível abrir a impressão. Libere pop-ups para este site.')
                    }
                  }}
                >
                  <Printer size={16} /> Imprimir
                </Button>
                <Button variant="sec" onClick={() => void exportarEspelhoExcel(exportar)}>
                  <Download size={16} /> Excel
                </Button>
              </div>
            </div>

            {erroEspelho !== '' && <p className="login-err">{erroEspelho}</p>}

            <div className="squad-kpis pt-kpis">
              <div className="squad-kpi">
                <span>Dias trabalhados</span>
                <b>{resumo.diasTrabalhados}</b>
              </div>
              <div className="squad-kpi">
                <span>Feriados</span>
                <b>{resumo.feriados}</b>
              </div>
              <div className="squad-kpi">
                <span>Horas trabalhadas</span>
                <b>{formatarMinutos(resumo.horasTrabalhadas)}</b>
              </div>
              <div className="squad-kpi">
                <span>Faltas</span>
                <b className={resumo.faltas > 0 ? 'ponto-saldo-neg' : undefined}>{resumo.faltas}</b>
              </div>
              <div className="squad-kpi">
                <span>Dias sem saída</span>
                <b className={resumo.impares > 0 ? 'ponto-saldo-neg' : undefined}>{resumo.impares}</b>
              </div>
              <div className="squad-kpi">
                <span>Saldo do mês</span>
                <b className={resumo.saldo < 0 ? 'ponto-saldo-neg' : 'ponto-saldo-pos'}>
                  {formatarSaldo(resumo.saldo)}
                </b>
              </div>
            </div>

            <TabelaDoEspelho
              linhas={linhas}
              cfg={config}
              hojeIso={hojeIso}
              acao={(l) => {
                if (hojeIso === '' || l.iso > hojeIso) return null
                if (l.registro.ajustes.some((a) => a.status === 'pendente')) {
                  return <span className="pt-vazio">pedido em análise</span>
                }
                return (
                  <SmallButton tone="neutral" onClick={() => setAjustando(l.registro)}>
                    Pedir ajuste
                  </SmallButton>
                )
              }}
            />
            <p className="priv-note">
              As marcações se alternam entre entrada e saída; o trabalhado é a soma dos períodos.
              Marcação em destaque foi incluída por ajuste; riscada foi desconsiderada. Saldo =
              trabalhado − jornada diária nos dias úteis; feriado não cobra jornada. A tolerância de{' '}
              {config.tolerancia_min}min é informativa.
            </p>
          </Block>

          <Block
            number={<MessageSquareText size={15} />}
            title="Meus pedidos de ajuste"
            subtitle="O que você pediu ao RH e a resposta de cada pedido"
            className="mp-bloco"
          >
            <MeusPedidos
              ajustes={pedidos}
              avisar={avisar}
              aoMudar={() => {
                void carregarPedidos()
                void carregarEspelho()
              }}
            />
          </Block>
        </>
      )}

      {ajustando != null && (
        <ModalDeAjuste
          registro={ajustando}
          hojeIso={hojeIso}
          agora={ponto?.agora}
          aoFechar={() => setAjustando(null)}
          aoSalvar={() => {
            setAjustando(null)
            avisar('Pedido enviado ao RH.')
            void carregarPedidos()
            void carregarEspelho()
          }}
        />
      )}

      <Toast show={toastMsg !== ''}>{toastMsg}</Toast>
    </div>
  )
}
