import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { rotuloDoColaborador } from '../../../shared/lib/pessoas'
import { Award, ClipboardList, EyeOff, Gift, Megaphone, Send, Trophy } from 'lucide-react'
import {
  Block,
  BuscaNaColuna,
  Button,
  CabecalhoOrdenavel,
  EsqueletoDeLista,
  EsqueletoDeTabela,
  Field,
  Modal,
  PainelDeAba,
  Pill,
  RestrictedBadge,
  SmallButton,
  StatusDoAdiantamento,
  Table,
  Tag,
  Toast,
} from '../../../shared/components'
import { useBuscaNaColuna } from '../../../shared/hooks/useBuscaNaColuna'
import { mesesDasLinhas } from '../../../shared/lib/buscaNaColuna'
import { supabase } from '../../../shared/services/supabaseClient'
import { apiFetch } from '../../../shared/services/api'
import { useAuth } from '../../auth/useAuth'
import { FUNCAO_LABEL, ROLE_LABEL, isFuncao } from '../../../shared/lib/roles'
import { visaoQueAlcanca } from '../../../shared/lib/modules'
import {
  CATEGORIAS,
  CATEGORIA_CLASSE,
  CATEGORIA_LABEL,
  competenciaLabel,
  pessoasElegiveis,
  primeiroDiaDoMes,
  textoDoPrazo,
  ultimoDiaUtil,
} from '../lib'
import type { AbaDestaques, Categoria, Destaque, PerfilResumo, PessoaElegivel } from '../lib'
import {
  PREMIOS,
  ehPrazoDeDecisao,
  nomeDoPremio,
  situacaoDoPrazo,
  textoDoPrazoDeDecisao,
} from '../../../shared/lib/premiacoes'
import type { Premiacao } from '../../../shared/lib/premiacoes'
import {
  beneficiarioDaPremiacao,
  colunasDasPremiacoes,
  dataDoPedido,
  maisRecentesPrimeiro,
  opcoesDeStatusDasPremiacoes,
  solicitanteDaPremiacao,
} from '../buscaNasPremiacoes'
import {
  ROTULOS_DA_PREMIACAO,
  exigeJustificativa,
  opcoesDeStatusDaPremiacao,
  rotuloDaEtapa,
  statusAlvoDaPremiacao,
  statusNoFluxo,
} from '../etapasDaPremiacao'
import { mandaEmQualquerStatus } from '../../../shared/lib/etapasDoAdiantamento'
import type { AcaoDeStatus, QuemDecide } from '../../../shared/lib/etapasDoAdiantamento'

/**
 * As duas abas de Destaques do mês — hoje em DUAS páginas: Destaques dentro de
 * Folgas & recessos, Premiações dentro do Financeiro.
 *
 * Era uma página própria (`/destaques`, item na lateral) até 11/10/2026, quando
 * o pedido foi fundir as abas em Folgas e tirar o módulo do menu. Em 28/10/2026
 * Premiações seguiu para o Financeiro: é pedido de dinheiro, passa pela mesa do
 * CFO e cai no Histórico daquela tela. O que mudou nas duas vezes foi só a
 * moldura: o `div.wrap`, o `PageHead` e os botões de aba são da página que
 * monta o painel, e o que mora aqui são os dois painéis e o estado deles.
 *
 * ELES CONTINUAM UM COMPONENTE SÓ, e não dois, porque é uma régua só: o
 * formulário de premiação escolhe entre as MESMAS pessoas que o de destaque
 * (`pessoasElegiveis`, a RPC da 0087), e a visão que decide quem indica, quem
 * lê o consolidado e o que o crachá diz é a mesma. Separá-los deixaria as duas
 * telas divergirem sobre quem pode ser reconhecido.
 *
 * Cada página monta este componente com a SUA aba e só quando ela está aberta:
 * a carga continua preguiçosa como manda o `PainelDeAba`, e o painel da outra
 * aba nunca nasce ali — `recarregar()` traz as quatro consultas de uma vez,
 * mas só na página em que a pessoa está.
 *
 * O GATE NÃO É AQUI. Folgas e Financeiro são `roles: ALL` e este assunto não:
 * quem decide se a aba aparece é `alcancaModulo('destaques', …)`, no registro
 * de módulos, com o mesmo `roles`/`funcoes` que guardava a rota antiga.
 */
export function PainelDestaques({ aba }: { aba: AbaDestaques }) {
  const { role, funcao, viewAsRole, session } = useAuth()
  const meuId = session?.user.id ?? ''
  /*
   * QUEM DECIDE A ETAPA DA PREMIAÇÃO (04/11/2026) — a mesma soma que o
   * Financeiro faz para a fila de adiantamentos: a função real, ou, na prévia
   * "ver como", o papel sendo visto quando ele é uma função. Sem a segunda
   * parte, "Ver como CFO" entregaria função nenhuma e o chip não abriria na
   * prévia — e a prévia existe para mostrar o que a outra pessoa vê.
   */
  const quemDecide: QuemDecide = {
    papel: role ?? '',
    funcao: (viewAsRole == null ? funcao : null) ?? (isFuncao(role) ? role : null),
  }

  /**
   * A VISÃO QUE DESENHA ESTE PAINEL — e ela NÃO é o `role` cru.
   *
   * Enquanto isto era a página `/destaques`, `role` bastava: o módulo só se
   * alcançava pela função, então `resolverVisao` devolvia a própria função como
   * visão. Dentro de Folgas não: lá o papel alcança a tela primeiro e a visão é
   * SEMPRE o papel — o CFO e o Financeiro entram como 'colaborador'. Lido em
   * `role`, o painel deles viria sem formulário, sem consolidado e com "Visão do
   * RH" no crachá.
   *
   * Quem resolve a ordem (papel antes de função) é `visaoQueAlcanca`, com o
   * MESMO `roles`/`funcoes` do registro — ver o comentário dela.
   */
  const visao = visaoQueAlcanca('destaques', role, funcao)

  // O Financeiro entra com o CFO: tem os mesmos acessos dele (0101).
  const ehRh =
    visao === 'rh' || visao === 'cfo' || visao === 'aprovador_financeiro' || visao === 'financeiro'
  const podeIndicar = visao === 'lider' || ehRh

  /**
   * O crachá diz QUEM está olhando, e `ehRh` não serve para isso.
   *
   * O ESCOPO do RH e do C-Level é o mesmo — os dois escolhem entre todo mundo,
   * e por isso `ehRh` continua sendo um booleano só. Mas escrever "Visão do RH"
   * para quem é C-Level seria falso, e rótulo falso na tela já custou caro aqui.
   * Então o escopo continua num booleano e o NOME sai do papel.
   */
  const visaoLabel =
    visao === 'lider'
      ? 'Visão do líder'
      : visao === 'cfo'
        ? `Visão do ${ROLE_LABEL.cfo}`
        : visao === 'aprovador_financeiro' || visao === 'financeiro'
          ? `Visão do ${FUNCAO_LABEL[visao]}`
          : 'Visão do RH'

  const [destaques, setDestaques] = useState<Destaque[]>([])
  const [premiacoes, setPremiacoes] = useState<Premiacao[]>([])
  /**
   * A PRIMEIRA leitura ainda está em voo — e é ela que alimenta as três listas.
   *
   * Sem isto, as duas abas abriam dizendo que não há nada: "Nenhum destaque
   * enviado ainda. Indique ao menos um antes do prazo." para quem já indicou os
   * três é um pedido para indicar de novo.
   */
  const [carregando, setCarregando] = useState(true)
  const [perfis, setPerfis] = useState<Record<string, PerfilResumo>>({})
  /**
   * Quem esta pessoa pode indicar/premiar, direto da RPC da 0087.
   *
   * `null` é "ainda não respondeu, ou respondeu com erro" — NÃO é lista vazia.
   * A distinção é o que `pessoasElegiveis` usa para decidir entre a lista do
   * banco e o filtro antigo sobre `perfis`; ver o comentário dela.
   */
  const [elenco, setElenco] = useState<PessoaElegivel[] | null>(null)
  const [toastMsg, setToastMsg] = useState('')
  const toastTimer = useRef<number | undefined>(undefined)

  const avisar = useCallback((msg: string) => {
    setToastMsg(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3200)
  }, [])

  /** Leituras via supabase (anon key): o RLS limita ao autor + RH/C-Level. */
  const recarregar = useCallback(async () => {
    const [
      { data: dataDestaques },
      { data: dataPerfis },
      { data: dataPremiacoes },
      { data: dataElenco, error: erroElenco },
    ] = await Promise.all([
      supabase.from('destaques').select('*').order('created_at', { ascending: false }),
      supabase.from('profiles').select('id, nome, setor, gestor_id'),
      supabase
        .from('solicitacoes_financeiras')
        .select('*')
        .eq('tipo', 'premiacao')
        .order('created_at', { ascending: false }),
      /*
       * A lista dos selects (0087). Vem por RPC, e não da tabela: a policy de
       * `profiles` entrega ao líder só quem tem `gestor_id` apontando para ele,
       * e onde esse campo está em branco os dois selects nasciam VAZIOS.
       */
      supabase.rpc('destaques_pessoas_elegiveis'),
    ])
    setDestaques((dataDestaques ?? []) as Destaque[])
    setPremiacoes((dataPremiacoes ?? []) as Premiacao[])
    setElenco(erroElenco ? null : ((dataElenco ?? []) as PessoaElegivel[]))

    const mapa: Record<string, PerfilResumo> = {}
    for (const p of (dataPerfis ?? []) as PerfilResumo[]) mapa[p.id] = p
    /*
     * O MAPA DE NOMES recebe também quem só a RPC conhece — o colega de setor
     * sem `gestor_id`, que a policy não devolve. Sem isto, o líder escolheria a
     * pessoa pelo nome no select e a veria virar "—" na relação de premiações
     * logo abaixo, que resolve nome por este mapa.
     *
     * Sem sobrescrever o que veio da tabela: lá o `gestor_id` é real, e aqui
     * ele não existe (a 0087 não expõe o organograma). Escrever null por cima
     * apagaria informação de quem já estava no mapa.
     */
    for (const p of (erroElenco ? [] : ((dataElenco ?? []) as PessoaElegivel[]))) {
      mapa[p.id] ??= { id: p.id, nome: p.nome, setor: p.setor, gestor_id: null }
    }
    setPerfis(mapa)
  }, [])

  useEffect(() => {
    void recarregar().finally(() => setCarregando(false))
    return () => window.clearTimeout(toastTimer.current)
  }, [recarregar])

  const hoje = new Date()
  const competenciaAtual = primeiroDiaDoMes(hoje)
  const prazo = ultimoDiaUtil(hoje.getFullYear(), hoje.getMonth())

  /** As MINHAS indicações da competência atual — uma por categoria. */
  const meusDestaques = useMemo(
    () => destaques.filter((d) => d.autor_id === meuId && d.competencia === competenciaAtual),
    [destaques, meuId, competenciaAtual],
  )

  /** Meu nome e meu setor, do meu próprio perfil. O setor é o único time que o
   *  líder pode premiar; o nome preenche o campo "Solicitante" do formulário. */
  const meuNome = perfis[meuId]?.nome ?? null
  const meuSetor = perfis[meuId]?.setor ?? null

  /**
   * As opções dos DOIS selects, calculadas uma vez só.
   *
   * Eram duas cópias do mesmo `useMemo`, uma dentro de cada formulário. Quem
   * pode ser destacado e quem pode ser premiado é a MESMA pergunta — o backend
   * responde a ela com a mesma régua nos dois casos —, e duas cópias divergem
   * no dia em que alguém mexe numa só.
   */
  const opcoes = useMemo(
    () => pessoasElegiveis(elenco, perfis, ehRh, meuId),
    [elenco, perfis, ehRh, meuId],
  )

  return (
    <>
      {/* Dois painéis, mas cada página monta este componente com UMA aba —
          Folgas com "destaques", Financeiro com "premiacoes" —, então só o
          painel dela chega a nascer (`PainelDeAba` é preguiçoso). */}
      <PainelDeAba ativa={aba} aba="destaques">
        {/* Faixa de prazo do original: é a primeira coisa da tela porque o que
            faz o módulo funcionar é a data, não o formulário. */}
        <div className="prazo">
          <div className="prazo-l">
            <span className="prazo-eyebrow">Destaques de {competenciaLabel(competenciaAtual)}</span>
            <div className="prazo-date">
              Prazo de envio: <b>{prazo.toLocaleDateString('pt-BR')}</b>
            </div>
            <div className="prazo-days">{textoDoPrazo(hoje, prazo)}</div>
          </div>
          <div className="prazo-r">
            <Pill variant={meusDestaques.length > 0 ? 'ok' : 'draft'}>
              {meusDestaques.length > 0 ? 'Enviado' : 'Pendente'}
            </Pill>
          </div>
        </div>

        {podeIndicar && (
          <FormIndicacao
            visaoLabel={visaoLabel}
            opcoes={opcoes}
            competencia={competenciaAtual}
            recarregar={recarregar}
            avisar={avisar}
          />
        )}

        {podeIndicar && (
          <DestaquesEnviados
            carregando={carregando}
            destaques={meusDestaques}
            perfis={perfis}
            recarregar={recarregar}
            avisar={avisar}
          />
        )}

        {ehRh && (
          <Consolidado
            carregando={carregando}
            destaques={destaques}
            perfis={perfis}
            competenciaAtual={competenciaAtual}
            podePublicar={visao === 'rh'}
            recarregar={recarregar}
            avisar={avisar}
          />
        )}
      </PainelDeAba>

      <PainelDeAba ativa={aba} aba="premiacoes">
        {podeIndicar && (
          <FormPremiacao
            ehRh={ehRh}
            visaoLabel={visaoLabel}
            meuNome={meuNome}
            meuSetor={meuSetor}
            opcoes={opcoes}
            perfis={perfis}
            recarregar={recarregar}
            avisar={avisar}
          />
        )}

        <PremiacoesSolicitadas
          carregando={carregando}
          premiacoes={premiacoes}
          perfis={perfis}
          quem={quemDecide}
          recarregar={recarregar}
          avisar={avisar}
        />
      </PainelDeAba>

      {/* Toast PRÓPRIO, e não o da página que monta o painel: os avisos daqui
          ("Destaque enviado: …") nascem do `avisar` deste componente, e
          levá-los para o estado da página pediria um callback atravessando duas
          camadas para dizer a mesma coisa. Só um aparece de cada vez — as abas
          da página e a deste painel não agem ao mesmo tempo. */}
      <Toast show={toastMsg !== ''}>{toastMsg}</Toast>
    </>
  )
}

/* ─────────────────────────── Form de indicação ─────────────────────────── */

interface FormIndicacaoProps {
  visaoLabel: string
  /** Quem este autor pode destacar. Quem monta a lista é a página; ver `pessoasElegiveis`. */
  opcoes: PessoaElegivel[]
  competencia: string
  recarregar: () => Promise<void>
  avisar: (msg: string) => void
}

function FormIndicacao({
  visaoLabel,
  opcoes,
  competencia,
  recarregar,
  avisar,
}: FormIndicacaoProps) {
  const [categoria, setCategoria] = useState<Categoria>('desempenho')
  const [alvoId, setAlvoId] = useState('')
  const [justificativa, setJustificativa] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  const alvo = opcoes.find((p) => p.id === alvoId)
  const setorAlvo = alvo?.setor ?? '—'

  async function enviar() {
    setErro('')
    if (!alvoId) {
      setErro('Escolha o colaborador destacado.')
      return
    }
    setEnviando(true)
    try {
      await apiFetch('/api/destaques', {
        method: 'POST',
        body: JSON.stringify({
          user_id: alvoId,
          categoria,
          justificativa: justificativa || null,
          competencia,
        }),
      })
      const nome = alvo?.nome ?? 'colaborador'
      setAlvoId('')
      setJustificativa('')
      avisar(`Destaque enviado: ${nome} · ${CATEGORIA_LABEL[categoria]}.`)
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível registrar a indicação.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Block
      number={<Award size={15} />}
      title="Indicar destaque"
      subtitle="O líder escolhe, por categoria"
      headerRight={<Tag>{visaoLabel}</Tag>}
      className="mt-4"
    >
      <div className="f full">
        <label>
          Categoria <span className="req">*</span>
        </label>
        <div className="seg">
          {CATEGORIAS.map((c) => (
            <label key={c}>
              <input
                type="radio"
                name="dcat"
                value={c}
                checked={categoria === c}
                onChange={() => setCategoria(c)}
              />
              <span>{CATEGORIA_LABEL[c]}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="grid" style={{ marginTop: 16 }}>
        {/* O `htmlFor`/`id` faltava só aqui: o rótulo não clicava no select e o
            leitor de tela anunciava o campo sem nome. O formulário de premiação
            já nomeia os dele, e é a mesma convenção de prefixo. */}
        <Field label="Colaborador destacado" required htmlFor="dest-alvo">
          <select id="dest-alvo" value={alvoId} onChange={(e) => setAlvoId(e.target.value)}>
            <option value="">Selecione…</option>
            {opcoes.map((p) => (
              <option key={p.id} value={p.id}>
                {rotuloDoColaborador(p)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Setor" hint="· do colaborador">
          <div className="ro val">
            <b>{setorAlvo}</b>
          </div>
        </Field>
      </div>

      <div className="f full" style={{ marginTop: 16 }}>
        <label>
          Justificativa <span className="hint">· puxe de um reconhecimento do mês</span>
        </label>
        <textarea
          placeholder="Por que essa pessoa é o destaque…"
          value={justificativa}
          onChange={(e) => setJustificativa(e.target.value)}
        />
      </div>

      {erro && <p className="login-err">{erro}</p>}

      <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end' }}>
        <Button variant="pri" onClick={() => void enviar()} disabled={enviando}>
          <Send size={16} /> {enviando ? 'Enviando…' : 'Adicionar destaque'}
        </Button>
      </div>
    </Block>
  )
}

/* ─────────────────────── Destaques enviados este mês ───────────────────── */

interface DestaquesEnviadosProps {
  /** A primeira leitura do painel ainda está em voo — desenha esqueleto. */
  carregando: boolean
  destaques: Destaque[]
  perfis: Record<string, PerfilResumo>
  recarregar: () => Promise<void>
  avisar: (msg: string) => void
}

/**
 * A lista do que o líder já indicou no mês. Antes era um card de item único
 * ("Meu destaque deste mês"), porque o banco só admitia uma indicação por mês.
 */
function DestaquesEnviados({
  carregando,
  destaques,
  perfis,
  recarregar,
  avisar,
}: DestaquesEnviadosProps) {
  const [aRemover, setARemover] = useState<Destaque | null>(null)
  const [erro, setErro] = useState('')
  const [agindo, setAgindo] = useState(false)

  const nomeDe = (d: Destaque) => perfis[d.user_id]?.nome ?? '—'

  function fecharModal() {
    setARemover(null)
    setErro('')
  }

  async function confirmarRemocao() {
    if (!aRemover) return
    setErro('')
    setAgindo(true)
    try {
      await apiFetch(`/api/destaques/${aRemover.id}`, { method: 'DELETE' })
      const nome = nomeDe(aRemover)
      fecharModal()
      avisar(`Destaque de ${nome} removido.`)
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível remover o destaque.')
    } finally {
      setAgindo(false)
    }
  }

  return (
    <>
      <Block
        number={<Trophy size={15} />}
        title="Destaques enviados este mês"
        subtitle="O que você já indicou"
        headerRight={
          <Tag>
            {destaques.length} enviado{destaques.length === 1 ? '' : 's'}
          </Tag>
        }
        className="mt-4"
      >
        {carregando ? (
          <EsqueletoDeLista quantidade={2} rotulo="Carregando os seus destaques…" />
        ) : destaques.length === 0 ? (
          <p className="priv-note">
            Nenhum destaque enviado ainda. Indique ao menos um antes do prazo.
          </p>
        ) : (
          <div className="dest-list">
            {destaques.map((d) => (
              <div key={d.id} className="dest-item">
                <span className={`tp ${CATEGORIA_CLASSE[d.categoria]}`}>
                  <i />
                  {CATEGORIA_LABEL[d.categoria]}
                </span>
                <div className="di-tx">
                  <b>
                    {nomeDe(d)} · {d.setor ?? '—'}
                  </b>
                  <p>{d.justificativa ?? `Destaque do mês na categoria ${CATEGORIA_LABEL[d.categoria]}.`}</p>
                </div>
                <SmallButton
                  tone="reject"
                  disabled={agindo}
                  style={{ marginLeft: 'auto' }}
                  onClick={() => setARemover(d)}
                >
                  Remover
                </SmallButton>
              </div>
            ))}
          </div>
        )}
      </Block>

      <Modal
        open={aRemover != null}
        title="Remover destaque"
        subtitle="A indicação sai do consolidado do RH e você pode indicar outra pessoa na mesma categoria."
        onClose={fecharModal}
      >
        <p>
          Remover o destaque de <b>{aRemover ? nomeDe(aRemover) : ''}</b> na categoria{' '}
          <b>{aRemover ? CATEGORIA_LABEL[aRemover.categoria] : ''}</b>?
        </p>
        {erro && (
          <p className="login-err" style={{ marginTop: 12 }}>
            {erro}
          </p>
        )}
        <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <Button variant="sec" onClick={fecharModal}>
            Cancelar
          </Button>
          <Button variant="pri" disabled={agindo} onClick={() => void confirmarRemocao()}>
            Remover destaque
          </Button>
        </div>
      </Modal>
    </>
  )
}

/* ────────────────────────── Solicitar premiação ────────────────────────── */

interface FormPremiacaoProps {
  ehRh: boolean
  visaoLabel: string
  /**
   * O nome de quem está logado, para o campo "Solicitante".
   *
   * Vem do mapa de perfis da página, e não da sessão: o `session.user` do
   * Supabase carrega e-mail e id, não o nome da ficha — e é o nome da ficha
   * que a coluna "Solicitante" da tabela logo abaixo mostra. Duas fontes
   * diferentes para o mesmo nome dariam ao autor a chance de ler uma coisa no
   * formulário e outra na linha que ele acabou de criar.
   */
  meuNome: string | null
  meuSetor: string | null
  /** Quem este solicitante pode premiar — a MESMA lista do formulário de destaque. */
  opcoes: PessoaElegivel[]
  /**
   * O mapa de perfis continua aqui só pelos SETORES oferecidos ao premiar um
   * time: é a lista de setores da empresa, não a de pessoas elegíveis.
   */
  perfis: Record<string, PerfilResumo>
  recarregar: () => Promise<void>
  avisar: (msg: string) => void
}

/**
 * O pedido de premiação (§1). Vai para a fila do CFO, que tem 48h para decidir.
 *
 * O beneficiário é uma PESSOA ou um TIME, nunca os dois — a mesma exclusão que
 * a constraint XOR da 0056 grava no banco. Time é texto livre porque não existe
 * entidade "equipe" no portal: o que existe são setores e squads, e nenhum dos
 * dois descreve "o time que virou o Focus".
 */
function FormPremiacao({
  ehRh,
  visaoLabel,
  meuNome,
  meuSetor,
  opcoes,
  perfis,
  recarregar,
  avisar,
}: FormPremiacaoProps) {
  const [alvo, setAlvo] = useState<'pessoa' | 'time'>('pessoa')
  const [beneficiarioId, setBeneficiarioId] = useState('')
  const [equipe, setEquipe] = useState('')
  const [setorTime, setSetorTime] = useState(meuSetor ?? '')
  const [premio, setPremio] = useState<string>(PREMIOS[0].chave)
  const [premioOutro, setPremioOutro] = useState('')
  const [observacao, setObservacao] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  /**
   * Os setores oferecidos ao premiar um time. O líder só vê o dele — é o que o
   * backend autoriza, e oferecer o que ele não pode escolher só produziria um
   * 403 depois de o formulário estar preenchido.
   */
  const setoresPossiveis = useMemo(() => {
    if (!ehRh) return meuSetor != null ? [meuSetor] : []
    const todos = new Set<string>()
    for (const p of Object.values(perfis)) if (p.setor) todos.add(p.setor)
    return [...todos].sort((a, b) => a.localeCompare(b))
  }, [ehRh, meuSetor, perfis])

  const beneficiario = opcoes.find((p) => p.id === beneficiarioId)
  const setorPessoa = beneficiario?.setor ?? '—'

  async function enviar() {
    setErro('')
    if (alvo === 'pessoa' && !beneficiarioId) {
      setErro('Escolha o colaborador premiado.')
      return
    }
    if (alvo === 'time' && equipe.trim() === '') {
      setErro('Informe o nome do time premiado.')
      return
    }
    if (alvo === 'time' && setorTime === '') {
      setErro('Escolha o setor do time premiado.')
      return
    }
    if (premio === 'outro' && premioOutro.trim() === '') {
      setErro('Descreva qual é o outro prêmio.')
      return
    }
    if (observacao.trim() === '') {
      setErro('Descreva o motivo da premiação na observação.')
      return
    }

    setEnviando(true)
    try {
      await apiFetch('/api/solicitacoes/premiacoes', {
        method: 'POST',
        body: JSON.stringify({
          // Um dos dois vai nulo — o backend recusa os dois preenchidos.
          beneficiario_id: alvo === 'pessoa' ? beneficiarioId : null,
          equipe: alvo === 'time' ? equipe.trim() : null,
          // Para pessoa o setor sai do perfil, no servidor: mandá-lo daqui
          // deixaria o navegador escolher em nome de quem o pedido conta.
          setor: alvo === 'time' ? setorTime : null,
          premio,
          premio_outro: premio === 'outro' ? premioOutro.trim() : null,
          observacao: observacao.trim(),
        }),
      })
      const quem = alvo === 'pessoa' ? (beneficiario?.nome ?? 'colaborador') : equipe.trim()
      setBeneficiarioId('')
      setEquipe('')
      setPremioOutro('')
      setObservacao('')
      avisar(`Premiação solicitada para ${quem}. O CFO tem 48h para decidir.`)
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível registrar a premiação.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Block
      number={<Gift size={15} />}
      title="Solicitar premiação"
      subtitle="Vai para a aprovação do CFO"
      headerRight={<Tag>{visaoLabel}</Tag>}
      className="mt-4"
    >
      {/* QUEM PEDE vem antes de QUEM RECEBE, e não é pergunta: o servidor
          grava `solicitante_id` a partir do token, então oferecer o campo
          editável convidaria a pedir em nome de outra pessoa — coisa que o
          backend recusaria depois do formulário inteiro preenchido. O selo
          "via login" é o mesmo da Identificação da requisição de vaga, e o
          campo é só leitura como o "Setor" logo abaixo. */}
      <div className="grid">
        <Field label="Solicitante" hint="· quem está pedindo">
          <div className="ro val">
            <b>{meuNome ?? '—'}</b>
            <span className="auto">via login</span>
          </div>
        </Field>
      </div>

      <div className="f full" style={{ marginTop: 16 }}>
        <label>
          Quem é premiado <span className="req">*</span>
        </label>
        {/* `name` prefixado por aba: o formulário de destaque usa "dcat" e os
            dois painéis coexistem no documento depois de visitados. Dois grupos
            de rádio com o mesmo name viram um grupo só. */}
        <div className="seg">
          <label>
            <input
              type="radio"
              name="prem-alvo"
              value="pessoa"
              checked={alvo === 'pessoa'}
              onChange={() => setAlvo('pessoa')}
            />
            <span>Uma pessoa</span>
          </label>
          <label>
            <input
              type="radio"
              name="prem-alvo"
              value="time"
              checked={alvo === 'time'}
              onChange={() => setAlvo('time')}
            />
            <span>Um time</span>
          </label>
        </div>
      </div>

      <div className="grid" style={{ marginTop: 16 }}>
        {/* `id`/`htmlFor` prefixados por aba, como manda o cabeçalho do
            PainelDeAba: os dois painéis coexistem no documento depois de
            visitados, e id repetido faz o label apontar para o campo errado. */}
        {alvo === 'pessoa' ? (
          <>
            <Field label="Colaborador premiado" required htmlFor="prem-pessoa">
              <select
                id="prem-pessoa"
                value={beneficiarioId}
                onChange={(e) => setBeneficiarioId(e.target.value)}
              >
                <option value="">Selecione…</option>
                {opcoes.map((p) => (
                  <option key={p.id} value={p.id}>
                    {rotuloDoColaborador(p)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Setor" hint="· do colaborador">
              <div className="ro val">
                <b>{setorPessoa}</b>
              </div>
            </Field>
          </>
        ) : (
          <>
            <Field label="Time premiado" required htmlFor="prem-equipe">
              <input
                id="prem-equipe"
                value={equipe}
                onChange={(e) => setEquipe(e.target.value)}
                placeholder="Ex.: Time do Focus"
              />
            </Field>
            <Field label="Setor" required hint="· do time" htmlFor="prem-setor">
              <select
                id="prem-setor"
                value={setorTime}
                onChange={(e) => setSetorTime(e.target.value)}
              >
                <option value="">Selecione…</option>
                {setoresPossiveis.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </Field>
          </>
        )}
      </div>

      <div className="grid" style={{ marginTop: 16 }}>
        <Field label="Prêmio" required htmlFor="prem-premio">
          <select id="prem-premio" value={premio} onChange={(e) => setPremio(e.target.value)}>
            {PREMIOS.map((p) => (
              <option key={p.chave} value={p.chave}>
                {p.label}
              </option>
            ))}
          </select>
        </Field>
        {premio === 'outro' && (
          <Field label="Qual prêmio?" required htmlFor="prem-premio-outro">
            <input
              id="prem-premio-outro"
              value={premioOutro}
              onChange={(e) => setPremioOutro(e.target.value)}
              placeholder="Descreva o prêmio"
            />
          </Field>
        )}
      </div>

      <div className="f full" style={{ marginTop: 16 }}>
        <label htmlFor="prem-obs">
          Observação <span className="req">*</span>{' '}
          <span className="hint">· o motivo da premiação</span>
        </label>
        <textarea
          id="prem-obs"
          placeholder="Por que essa pessoa (ou esse time) merece o prêmio…"
          value={observacao}
          onChange={(e) => setObservacao(e.target.value)}
        />
      </div>

      {erro && <p className="login-err">{erro}</p>}

      <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end' }}>
        <Button variant="pri" onClick={() => void enviar()} disabled={enviando}>
          <Send size={16} /> {enviando ? 'Enviando…' : 'Enviar para o CFO'}
        </Button>
      </div>
    </Block>
  )
}

/* ───────────────────── Premiações solicitadas (histórico) ───────────────── */

interface PremiacoesSolicitadasProps {
  carregando: boolean
  premiacoes: Premiacao[]
  perfis: Record<string, PerfilResumo>
  /** Quem está olhando — é o que decide o que o chip de status oferece. */
  quem: QuemDecide
  recarregar: () => Promise<void>
  avisar: (msg: string) => void
}

/**
 * A relação das premiações que esta pessoa alcança.
 *
 * Não há filtro por autor aqui de propósito: quem chega a cada linha já foi
 * decidido pela policy da 0056 (solicitante, beneficiário, líder do setor,
 * RH/C-Level). Refiltrar na tela só criaria uma segunda régua para divergir da
 * primeira — e seria a régua que não vale.
 */
function PremiacoesSolicitadas({
  carregando,
  premiacoes,
  perfis,
  quem,
  recarregar,
  avisar,
}: PremiacoesSolicitadasProps) {
  const agora = new Date()

  /*
   * A PÍLULA DE BUSCA COM DATA E STATUS (04/11/2026), como nas outras tabelas
   * do Financeiro. O catálogo mora em `buscaNasPremiacoes.ts` e alimenta os
   * três ao mesmo tempo: a busca por coluna, os dois filtros e o cabeçalho
   * ordenável — o `<th>` é desenhado a partir dele. O nome do beneficiário e do
   * solicitante saem do mesmo lugar que a célula lê (`beneficiarioDaPremiacao`,
   * `solicitanteDaPremiacao`), para a busca achar o que a tela mostra.
   *
   * A RELAÇÃO ABRE DO MAIS RECENTE PARA O MAIS ANTIGO, por `maisRecentesPrimeiro`
   * e não por confiar no `order` da consulta: é a ordem padrão da aba. Clicar
   * no cabeçalho reordena por cima dela.
   *
   * OS MESES DO FILTRO DE DATA SAEM DAS LINHAS: "hoje / últimos 7 dias / este
   * mês" não alcançam o pedido de dois meses atrás, e um mês sem pedido seria
   * filtro que zera a tabela sem explicar por quê. O status oferece o caminho
   * inteiro da premiação (ver `opcoesDeStatusDasPremiacoes`).
   */
  const ordenadas = useMemo(() => maisRecentesPrimeiro(premiacoes), [premiacoes])
  const colunasDaBusca = useMemo(() => colunasDasPremiacoes(perfis), [perfis])
  const mesesDaRelacao = useMemo(
    () => mesesDasLinhas(ordenadas, colunasDaBusca, 'solicitado'),
    [ordenadas, colunasDaBusca],
  )
  const statusDaRelacao = useMemo(() => opcoesDeStatusDasPremiacoes(), [])
  const b = useBuscaNaColuna(colunasDaBusca, {
    data: { coluna: 'solicitado', meses: mesesDaRelacao },
    status: { coluna: 'status', opcoes: statusDaRelacao },
  })
  const lista = b.aplicar(ordenadas)

  /*
   * O CHIP DE STATUS DECIDE A ETAPA (04/11/2026) — pedido do dono do sistema.
   *
   * Clicar no status abre as ações de quem está olhando, e só elas: o CFO
   * (função `aprovador_financeiro`) aprova ou reprova em "Aguardando CFO" e
   * depois só lê; o Financeiro assume em "Aguardando pagamento" — aprovar é
   * "Pago" — e, no fim, só ele mexe: a reprovada dele volta a pago quando
   * quiser. Quem calcula isso é `opcoesDeStatusDaPremiacao`, a MESMA máquina
   * da fila de adiantamentos e da aba Reembolsos; lista vazia é chip de
   * leitura, sem botão. Quem recusa de verdade é o servidor
   * (`alterarStatusEmEtapas`); aqui só se esconde o que levaria 403.
   *
   * UMA ROTA SÓ: `PATCH /api/solicitacoes/:id/status`, como a aba Reembolsos.
   * A reprovação de ETAPA pede justificativa (modal abaixo); a correção do fim
   * (pago → reprovado) é um clique — ver `exigeJustificativa`.
   */
  const [aReprovar, setAReprovar] = useState<Premiacao | null>(null)
  const [justificativaDaReprovacao, setJustificativaDaReprovacao] = useState('')
  const [erroDaReprovacao, setErroDaReprovacao] = useState('')
  const [decidindo, setDecidindo] = useState(false)

  function fecharReprovacao() {
    setAReprovar(null)
    setJustificativaDaReprovacao('')
    setErroDaReprovacao('')
  }

  async function gravarStatus(p: Premiacao, status: string, justificativa?: string) {
    await apiFetch(`/api/solicitacoes/${p.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify(justificativa != null ? { status, justificativa } : { status }),
    })
  }

  async function decidirEtapa(p: Premiacao, acao: AcaoDeStatus) {
    if (exigeJustificativa(acao)) {
      setAReprovar(p)
      return
    }
    const alvo = statusAlvoDaPremiacao(acao, p)
    setDecidindo(true)
    try {
      await gravarStatus(p, alvo)
      avisar(`Premiação: status alterado para ${rotuloDaEtapa(alvo).toLowerCase()}.`)
      await recarregar()
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível mudar o status.')
    } finally {
      setDecidindo(false)
    }
  }

  async function confirmarReprovacao() {
    if (aReprovar == null) return
    const texto = justificativaDaReprovacao.trim()
    if (texto === '') {
      setErroDaReprovacao('Explique o motivo da reprovação.')
      return
    }
    setDecidindo(true)
    setErroDaReprovacao('')
    try {
      await gravarStatus(aReprovar, 'reprovada', texto)
      fecharReprovacao()
      avisar('Premiação reprovada.')
      await recarregar()
    } catch (e) {
      setErroDaReprovacao(e instanceof Error ? e.message : 'Não foi possível reprovar.')
    } finally {
      setDecidindo(false)
    }
  }

  return (
    <>
    <Block
      number={<Trophy size={15} />}
      title="Premiações solicitadas"
      subtitle="Do pedido até a entrega"
      headerRight={
        /* "1 de 3" enquanto algum filtro está ligado — a contagem acompanha os
           recortes, e não só o texto digitado (`filtrando`, não `buscando`). */
        <Tag>
          {b.filtrando
            ? `${lista.length} de ${premiacoes.length}`
            : `${premiacoes.length} solicitad${premiacoes.length === 1 ? 'a' : 'as'}`}
        </Tag>
      }
      className="mt-4"
    >
      {/* SEM O SELETOR DE COLUNA (`colunaFixa`): a busca é sempre pelo nome do
          beneficiário, a primeira coluna do catálogo. Com uma pergunta só a
          responder, o dropdown ofereceria procurar texto em Setor, Motivo e
          Status — e quem o abrisse sairia com a busca presa numa coluna que não
          ajuda. O catálogo continua inteiro no `<thead>`, então ordenar por
          qualquer coluna segue valendo. Mesma escolha da fila de adiantamentos. */}
      <BuscaNaColuna {...b.props} colunaFixa />
      <Table>
        {/* SEM `extras`: as sete colunas são dado, e todas ordenam. */}
        <thead className="th-ordenavel">
          <CabecalhoOrdenavel {...b.cabecalho} />
        </thead>
        <tbody>
          {carregando && <EsqueletoDeTabela colunas={7} rotulo="Carregando as premiações…" />}
          {!carregando && lista.length === 0 && (
            <tr>
              <td colSpan={7} style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}>
                {b.buscando
                  ? `Nada encontrado em ${b.rotuloDaColuna} para “${b.busca.trim()}”.`
                  : b.filtrando
                    ? 'Nenhuma premiação com esses filtros.'
                    : 'Nenhuma premiação solicitada ainda.'}
              </td>
            </tr>
          )}
          {lista.map((p) => (
            <tr key={p.id}>
              <td>
                <b>{beneficiarioDaPremiacao(p, perfis)}</b>
                {p.equipe != null && <span className="hint"> · time</span>}
              </td>
              <td>{p.setor ?? '—'}</td>
              <td>{nomeDoPremio(p.motivo, p.motivo_outro)}</td>
              <td>{p.observacao ?? '—'}</td>
              <td>{solicitanteDaPremiacao(p, perfis)}</td>
              <td>{dataDoPedido(p)}</td>
              <td>
                {/* O status no vocabulário das etapas — "Aguardando CFO",
                    "Aguardando pagamento", "Pago", "Reprovado" —, e o menu de
                    quem decide. Ver o bloco de comentário em `decidirEtapa`. */}
                <StatusDoAdiantamento
                  status={statusNoFluxo(p.status)}
                  nome={beneficiarioDaPremiacao(p, perfis)}
                  opcoes={opcoesDeStatusDaPremiacao(p, quem)}
                  rotularPeloAlvo={mandaEmQualquerStatus(quem)}
                  rotulos={ROTULOS_DA_PREMIACAO}
                  disabled={decidindo}
                  aoEscolher={(acao) => void decidirEtapa(p, acao)}
                />
                {/* O relógio só aparece enquanto alguém ainda precisa agir. */}
                {ehPrazoDeDecisao(p.status) && (
                  <span
                    className={`hint prazo-${situacaoDoPrazo(p.prazo_em, agora)}`}
                    style={{ display: 'block' }}
                  >
                    {textoDoPrazoDeDecisao(p.prazo_em, agora)}
                  </span>
                )}
                {p.status === 'reprovada' && p.justificativa_decisao != null && (
                  <span className="hint" style={{ display: 'block' }}>
                    {p.justificativa_decisao}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
      <p className="priv-note">
        Cada pessoa vê apenas as próprias premiações; o líder, as de quem ele lidera; RH e
        Financeiro, todas. Quem chega a cada linha é decidido no banco, não aqui.
      </p>
      <p className="priv-note">
        Toda premiação passa pela aprovação do CFO, que tem 48 horas a partir da solicitação. Depois
        de aprovada, ela aguarda o pagamento: o Financeiro marca como paga quando o prêmio sai.
      </p>
    </Block>

    {aReprovar != null && (
      <Modal
        open
        title="Reprovar premiação"
        subtitle={beneficiarioDaPremiacao(aReprovar, perfis)}
        onClose={fecharReprovacao}
      >
        <Field
          label="Justificativa da reprovação"
          htmlFor="premiacao-reprovar-justificativa"
          required
        >
          <textarea
            id="premiacao-reprovar-justificativa"
            rows={4}
            placeholder="Explique o motivo da reprovação…"
            value={justificativaDaReprovacao}
            onChange={(e) => setJustificativaDaReprovacao(e.target.value)}
          />
        </Field>
        {erroDaReprovacao !== '' && (
          <p className="login-err" style={{ marginTop: 12 }}>
            {erroDaReprovacao}
          </p>
        )}
        <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <Button variant="sec" onClick={fecharReprovacao}>
            Cancelar
          </Button>
          <Button variant="pri" disabled={decidindo} onClick={() => void confirmarReprovacao()}>
            Confirmar reprovação
          </Button>
        </div>
      </Modal>
    )}
    </>
  )
}

/* ─────────────────────── Consolidado (só RH/C-Level) ───────────────────────── */

interface ConsolidadoProps {
  carregando: boolean
  destaques: Destaque[]
  perfis: Record<string, PerfilResumo>
  competenciaAtual: string
  podePublicar: boolean
  recarregar: () => Promise<void>
  avisar: (msg: string) => void
}

function Consolidado({
  carregando,
  destaques,
  perfis,
  competenciaAtual,
  podePublicar,
  recarregar,
  avisar,
}: ConsolidadoProps) {
  // input type="month" trabalha com 'AAAA-MM'; a competência no banco é 'AAAA-MM-01'.
  const [mesSel, setMesSel] = useState(competenciaAtual.slice(0, 7))
  const [publicando, setPublicando] = useState(false)
  const competenciaSel = `${mesSel}-01`

  const linhas = destaques
    .filter((d) => d.competencia === competenciaSel)
    .sort((a, b) => (a.setor ?? '').localeCompare(b.setor ?? ''))

  const publicados = linhas.filter((d) => d.publicado_em != null).length

  async function publicar(valor: boolean) {
    setPublicando(true)
    try {
      await apiFetch('/api/destaques/publicar', {
        method: 'POST',
        body: JSON.stringify({ competencia: competenciaSel, publicar: valor }),
      })
      await recarregar()
      avisar(
        valor
          ? `Destaques de ${competenciaLabel(competenciaSel)} publicados no Início.`
          : `Destaques de ${competenciaLabel(competenciaSel)} saíram do Início.`,
      )
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível publicar os destaques.')
    } finally {
      setPublicando(false)
    }
  }

  return (
    <Block
      number={<ClipboardList size={15} />}
      title="Consolidado do RH"
      subtitle="Todos os destaques recebidos, para o comunicado"
      /* OS QUATRO que `ehRh` reúne: RH, C-Level e os acessos do CFO e do
         Financeiro. Esta frase já mentiu duas vezes — dizia "só o RH" quando o
         C-Level entrou, e "RH e C-Level" quando o CFO entrou. Ela nomeia quem o
         bloco DEIXA ver, e a 0069 (com a 0101) é quem sustenta a promessa no
         banco: o líder lê só o que ele mesmo indicou; o consolidado é de quem
         lê tudo. Mexeu em `ehRh`, mexa aqui. */
      headerRight={
        <RestrictedBadge>Acesso restrito ao RH, C-Level, CFO e Financeiro</RestrictedBadge>
      }
      className="mt-4"
    >
      <div className="grid">
        <Field label="Competência" hint="· mês de referência">
          <input type="month" value={mesSel} onChange={(e) => e.target.value && setMesSel(e.target.value)} />
        </Field>
      </div>

      {podePublicar && linhas.length > 0 && (
        <div className="dq-publicar">
          <div className="dq-publicar-txt">
            <b>
              {publicados === 0
                ? 'Nada deste mês está no Início'
                : publicados === linhas.length
                  ? 'Todos os destaques deste mês estão no Início'
                  : `${publicados} de ${linhas.length} no Início`}
            </b>
            <span>
              Publicar leva nome, cargo, categoria e justificativa para o quadro de destaques da
              tela de Início, visível para a empresa inteira.
            </span>
          </div>
          <div className="dq-publicar-acoes">
            {publicados > 0 && (
              <SmallButton onClick={() => void publicar(false)} disabled={publicando}>
                <EyeOff size={13} /> Tirar do Início
              </SmallButton>
            )}
            {publicados < linhas.length && (
              <Button variant="pri" onClick={() => void publicar(true)} disabled={publicando}>
                <Megaphone size={16} /> {publicando ? 'Publicando…' : 'Publicar no Início'}
              </Button>
            )}
          </div>
        </div>
      )}

      <Table>
        <thead>
          <tr>
            <th>Setor</th>
            <th>Categoria</th>
            <th>Colaborador</th>
            <th>Líder</th>
            <th>Justificativa</th>
            <th>Início</th>
          </tr>
        </thead>
        <tbody>
          {carregando && <EsqueletoDeTabela colunas={6} rotulo="Carregando o consolidado…" />}
          {!carregando && linhas.length === 0 && (
            <tr>
              <td colSpan={6} style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}>
                Nenhum destaque indicado em {competenciaLabel(competenciaSel)}.
              </td>
            </tr>
          )}
          {linhas.map((d) => (
            <tr key={d.id}>
              <td>
                <b>{d.setor ?? '—'}</b>
              </td>
              <td>
                <span className={`tp ${CATEGORIA_CLASSE[d.categoria]}`}>
                  <i />
                  {CATEGORIA_LABEL[d.categoria]}
                </span>
              </td>
              <td>{perfis[d.user_id]?.nome ?? '—'}</td>
              <td>{perfis[d.autor_id]?.nome ?? '—'}</td>
              <td>{d.justificativa ?? '—'}</td>
              <td>
                <Pill variant={d.publicado_em != null ? 'ok' : 'draft'}>
                  {d.publicado_em != null ? 'Publicado' : 'Interno'}
                </Pill>
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
      <p className="priv-note">
        O RH consolida os destaques de todos os líderes e monta o comunicado do mês (mural,
        newsletter). O colaborador destacado não vê a própria indicação — a divulgação é decisão do
        RH.
      </p>
    </Block>
  )
}
