/**
 * Modelo do dashboard de início — 100% PURO e testável.
 *
 * Regra central: TODO número aqui sai de dado real. O protótipo original tinha os
 * valores fixos no código (era demonstração visual); num portal de decisão isso
 * seria informação falsa. Card sem fonte de dado NÃO entra na tela — e é por isso
 * que cada campo de `DashFontes` é opcional: ausente significa "a fonte falhou ou
 * não foi pedida para este papel", e os cards que dependem dela somem em vez de
 * mostrar travessão.
 *
 * As regras de negócio vêm dos módulos (`needsAceite`, `estaNoAlvo`, ...) em vez de
 * serem reimplementadas aqui: se o dashboard recalculasse por conta própria, a home
 * passaria a discordar da página do módulo e ninguém saberia qual está certa.
 */
import type { LucideIcon } from 'lucide-react'
import {
  Award,
  Brain,
  Briefcase,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CreditCard,
  HeartPulse,
  MessageSquare,
  ShieldCheck,
  Stethoscope,
  Target,
  Users,
} from 'lucide-react'
import { nomeCurto } from '../../shared/lib/nomes'
import type { Role } from '../../shared/lib/roles'
import { needsAceite } from '../../modules/compliance/lib'
import type { Aceite, Politica } from '../../modules/compliance/lib'
import { TIPO_LABEL, formatarPeriodo } from '../../modules/folgas/lib'
import {
  podeDecidirAusencia,
  vePainelDeAprovacoes,
  type FuncaoDecisao,
  type PapelDecisao,
} from '../../modules/folgas/decisao'
import type { Ausencia } from '../../modules/folgas/lib'
import { ultimoDiaUtil } from '../../modules/destaques/lib'
import { TESTE_IDS } from '../../modules/testes/lib'

export type CorDash = 'blue' | 'orange' | 'green' | 'yellow' | 'red'

/**
 * 'proprio'  — métrica do próprio usuário; honesta em qualquer papel.
 * 'agregado' — métrica de time/empresa; o RLS responde com o alcance do papel
 *              VERDADEIRO, então ela é impossível de prever numa prévia "ver como".
 */
export type EscopoDash = 'proprio' | 'agregado'

export interface CardDash {
  chave: string
  valor: string
  rotulo: string
  cor: CorDash
  icone: LucideIcon
  para: string
  escopo: EscopoDash
}

export interface TodoDash {
  chave: string
  titulo: string
  subtitulo: string
  cor: CorDash
  icone: LucideIcon
  para: string
  escopo: EscopoDash
}

export interface ItemSemana {
  chave: string
  nome: string
  descricao: string
  quando: string
}

export interface QaDash {
  chave: string
  rotulo: string
  icone: LucideIcon
  para: string
}

/** Linha de `profiles` que o dashboard precisa (papel do dono decide a fila). */
export interface PerfilDash {
  id: string
  nome: string | null
  papel: Role | null
  gestor_id: string | null
}

export interface MetaDash {
  /** Dona da meta; NULL na meta do SETOR (0105), que não é de ninguém que saiu. */
  user_id?: string | null
  status: string
  data_venc: string | null
}

/** Uma linha de `fichas` com o dono, para o custo mensal saber de quem é cada contrato. */
export interface ValorMensalDash {
  user_id: string
  valor_mensal: number | null
}

export interface SaldoDash {
  saldo: number
  /** Preenchido quando não há data de contrato — o card sai da tela. */
  aviso?: string
}

/** Cada campo ausente = fonte não pedida ou que falhou. Ver docstring do módulo. */
export interface DashFontes {
  ausencias?: Ausencia[]
  perfis?: PerfilDash[]
  /**
   * Ids de quem foi desligado (`desligados_ids`, 0049). Com ela, as ausências,
   * metas e contratos dessas pessoas saem do painel antes de qualquer conta —
   * ver `semDesligados`. Ausente (fonte falhou ou não foi pedida), nada é
   * escondido: melhor mostrar todo mundo do que sumir com gente da casa.
   */
  desligados?: string[]
  valoresMensais?: ValorMensalDash[]
  vagasAbertas?: number
  adiantamentosSolicitados?: number
  politicas?: Politica[]
  aceites?: Aceite[]
  testesFeitos?: string[]
  cicloNr1Aberto?: boolean
  nr1Respondido?: boolean
  destaqueDoMesEnviado?: boolean
  metas?: MetaDash[]
  saldoRecesso?: SaldoDash
  /** Solicitações financeiras ainda em aberto: aguardando decisão ou entrega. */
  solicitacoes?: SolicitacaoDash[]
  /**
   * Diárias de evento na etapa do CRO (0099). Só é buscada para quem tem a
   * função CRO — ausente, a pendência não existe.
   */
  diariasAguardandoCro?: number
}

/** O recorte de `solicitacoes_financeiras` que o painel precisa. */
export interface SolicitacaoDash {
  status: string
  /** Instante em que as 48h do CFO acabam (ISO). */
  prazo_em: string
}

export interface DashContexto {
  papel: Role | null
  /**
   * A função específica de quem está olhando, ou null.
   *
   * O Início continua sendo o painel do PAPEL — a função não troca o layout,
   * não muda o subtítulo e não abre módulo nenhum aqui. Ela entra por um motivo
   * só: `filaDeFolgas` chama a MESMA `podeDecidirAusencia` da tela de Folgas, e
   * essa regra passou a depender da função. Sem este campo, o painel diria
   * "nenhuma solicitação para você decidir" a quem tem uma fila cheia na outra
   * tela — divergência silenciosa entre duas telas do mesmo módulo.
   */
  funcao: FuncaoDecisao | null
  meuId: string
  /** 'AAAA-MM-DD' injetado — é o que torna prazo e janela da semana testáveis. */
  hoje: string
  /** Prévia "ver como" ativa: os cards de escopo agregado saem da tela. */
  previaAtiva: boolean
}

export interface DashModelo {
  subtitulo: string
  cards: CardDash[]
  pendenciasTitulo: string
  pendenciasSubtitulo: string
  pendencias: TodoDash[]
  semanaTitulo: string
  semanaSubtitulo: string
  semana: ItemSemana[]
  semanaVazio: string
  acoes: QaDash[]
  /** Verdadeiro quando algum card foi omitido por causa da prévia. */
  omitidoPorPrevia: boolean
}

/* ─────────────────────────── Datas (UTC, sem fuso) ─────────────────────────── */

const DIA_MS = 86_400_000

const ms = (iso: string): number => Date.parse(`${iso}T00:00:00Z`)
const isoDe = (t: number): string => new Date(t).toISOString().slice(0, 10)
const diasEntre = (de: string, ate: string): number => Math.round((ms(ate) - ms(de)) / DIA_MS)

/** Segunda e domingo da semana que contém `hoje`. */
function semanaDe(hoje: string): { inicio: string; fim: string } {
  const dow = new Date(ms(hoje)).getUTCDay() // 0=dom
  const recuo = (dow + 6) % 7 // dom→6, seg→0
  const inicio = ms(hoje) - recuo * DIA_MS
  return { inicio: isoDe(inicio), fim: isoDe(inicio + 6 * DIA_MS) }
}

const MESES_PT = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
]

/**
 * 'Semana de 6 a 12 de julho' — o rótulo do original.
 *
 * Quando a semana atravessa o mês, os dois são nomeados ('de 29 de junho a 5
 * de julho'): abreviar para "de 29 a 5 de julho" esconderia que a semana
 * começou no mês anterior.
 */
export function rotuloDaSemana(inicio: string, fim: string): string {
  const [, mi, di] = inicio.split('-').map(Number)
  const [, mf, df] = fim.split('-').map(Number)
  const nomeInicio = MESES_PT[mi - 1]
  const nomeFim = MESES_PT[mf - 1]
  return mi === mf
    ? `Semana de ${di} a ${df} de ${nomeFim}`
    : `Semana de ${di} de ${nomeInicio} a ${df} de ${nomeFim}`
}

/** ISO local de um Date — casa com o que `ultimoDiaUtil` devolve. */
const isoLocal = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/* ────────────────────────────── Regras de fila ─────────────────────────────── */

/**
 * Quantas solicitações ESTE papel pode decidir.
 *
 * A regra em si vive em `modules/folgas/decisao.ts`, compartilhada com a tela de
 * Folgas e espelhada nos dois backends. Aqui só montamos o contexto — antes esta
 * era a terceira cópia da condição escrita por extenso, e o comentário original
 * já avisava que era questão de tempo até divergirem.
 *
 * Dono cujo papel não está em `perfis` fica FORA: preferimos não mostrar um
 * pedido a mostrar um que o usuário não pode decidir.
 */
function filaDeFolgas(
  ausencias: Ausencia[],
  perfis: PerfilDash[],
  ctx: DashContexto,
): number {
  const porId = new Map(perfis.map((p) => [p.id, p]))

  return ausencias.filter((a) => {
    if (a.status !== 'pendente') return false
    const dono = porId.get(a.user_id)
    if (dono?.papel == null) return false

    const gestor = dono.gestor_id
    return podeDecidirAusencia({
      meuPapel: ctx.papel as PapelDecisao | null,
      minhaFuncao: ctx.funcao,
      papelDono: dono.papel as PapelDecisao,
      souGestorDoDono: gestor != null && gestor === ctx.meuId,
      donoTemGestor: gestor != null && gestor !== dono.id,
      ehMeuProprioPedido: a.user_id === ctx.meuId,
    })
  }).length
}

/**
 * `entregues / total`. Sem meta ⇒ null.
 *
 * `atrasada` conta como entrega, igual ao relatório de metas: a meta foi
 * entregue, só veio fora do prazo. O atraso tem bloco próprio na aba de Metas —
 * é lá que ele precisa aparecer, não escondido nesta taxa.
 */
function taxaDeMetas(metas: MetaDash[]): number | null {
  if (metas.length === 0) return null
  const entregues = metas.filter((m) => METAS_ENTREGUES.includes(m.status)).length
  return Math.round((entregues / metas.length) * 100)
}

/** Os status que significam "a entrega aconteceu" — ver `lib.ts` de feedback-pdi. */
const METAS_ENTREGUES: readonly string[] = ['cumprida', 'atrasada']

/** 'R$ 24 mil' / 'R$ 1,2 mi' — compacto, sem toLocaleString (evita o NBSP). */
function moedaCompacta(total: number): string {
  if (total >= 1_000_000) return `R$ ${(total / 1_000_000).toFixed(1).replace('.', ',')} mi`
  if (total >= 1000) return `R$ ${Math.round(total / 1000)} mil`
  return `R$ ${Math.round(total)}`
}

/* ───────────────────────────────── Montagem ────────────────────────────────── */

const SUBTITULOS: Record<Role, string> = {
  colaborador: 'Olá! Aqui estão os seus processos e o que você pode fazer hoje.',
  lider:
    'Bem-vindo de volta. Aqui está o resumo do time e o que precisa da sua atenção hoje.',
  rh: 'Painel do RH. Aprovações, autorizações e movimentações do time.',
  cfo: 'Painel do C-Level. Aprovação orçamentária de novas vagas e visão financeira.',
}

/**
 * Tira de cada fonte as linhas de quem já foi desligado.
 *
 * O RLS de `ausencias`, `metas` e `fichas` não esconde a linha de um desligado
 * — e nem deveria: o RH precisa dela no histórico. O que não faz sentido é a
 * ex-colaboradora seguir ocupando o Início: o recesso dela em "Ausências desta
 * semana", o pedido dela na fila de folgas, a meta dela na taxa, o contrato dela
 * no custo mensal. O corte é feito AQUI, uma vez, e não em cada card — assim o
 * card novo que vier a ler uma dessas fontes já nasce sem os desligados.
 *
 * `perfis` fica inteiro de propósito: é o mapa de nomes, e o card de ativos
 * já desconta os desligados por conta própria.
 */
function semDesligados(f: DashFontes): DashFontes {
  if (f.desligados == null || f.desligados.length === 0) return f
  const saiu = new Set(f.desligados)
  const daCasa = (id: string | null | undefined) => id == null || !saiu.has(id)
  return {
    ...f,
    ausencias: f.ausencias?.filter((a) => daCasa(a.user_id)),
    metas: f.metas?.filter((m) => daCasa(m.user_id)),
    valoresMensais: f.valoresMensais?.filter((v) => daCasa(v.user_id)),
  }
}

export function montarDashboard(fontes: DashFontes, ctx: DashContexto): DashModelo {
  if (ctx.papel == null) return telaMinima()
  const f = semDesligados(fontes)

  const cards: CardDash[] = []
  const pendencias: TodoDash[] = []
  const ehGestao = ctx.papel === 'lider' || ctx.papel === 'rh' || ctx.papel === 'cfo'

  /* ---- cards próprios (valem para qualquer papel) ---- */

  if (f.saldoRecesso != null && f.saldoRecesso.aviso == null) {
    cards.push({
      chave: 'saldo-recesso',
      valor: String(f.saldoRecesso.saldo),
      rotulo: 'Dias de recesso disponíveis',
      cor: 'blue',
      icone: CalendarCheck,
      para: '/folgas',
      escopo: 'proprio',
    })
  }

  if (f.ausencias != null && ctx.papel === 'colaborador') {
    // Filtra por meuId de propósito: não confiar no RLS para estreitar. Um RH
    // logado recebe a empresa toda, e sem isto o card contaria tudo.
    const minhas = f.ausencias.filter(
      (a) => a.user_id === ctx.meuId && (a.status === 'pendente' || a.status === 'aguardando_rh'),
    ).length
    cards.push({
      chave: 'minhas-solicitacoes',
      valor: String(minhas),
      rotulo: 'Solicitações em análise',
      cor: 'orange',
      icone: CalendarClock,
      para: '/folgas',
      escopo: 'proprio',
    })
  }

  if (f.politicas != null && f.aceites != null) {
    const meus = f.aceites.filter((a) => a.user_id === ctx.meuId)
    const pend = f.politicas.filter((p) => p.ativo && needsAceite(meus, p)).length
    cards.push({
      chave: 'politicas-pendentes',
      valor: String(pend),
      rotulo: 'Políticas para aceitar',
      cor: pend > 0 ? 'red' : 'green',
      icone: ShieldCheck,
      para: '/compliance',
      escopo: 'proprio',
    })
    if (pend > 0) {
      pendencias.push({
        chave: 'todo-politicas',
        titulo: `${pend} ${pend === 1 ? 'política aguardando' : 'políticas aguardando'} seu aceite`,
        subtitulo: 'tem valor jurídico; leia e assine',
        cor: 'red',
        icone: ShieldCheck,
        para: '/compliance',
        escopo: 'proprio',
      })
    }
  }

  if (f.testesFeitos != null) {
    const faltam = TESTE_IDS.filter((id) => !f.testesFeitos?.includes(id)).length
    cards.push({
      chave: 'testes-pendentes',
      valor: String(faltam),
      rotulo: faltam === 1 ? 'Teste pendente' : 'Testes pendentes',
      cor: 'yellow',
      icone: Brain,
      para: '/testes',
      escopo: 'proprio',
    })
  }

  if (f.cicloNr1Aberto === true && f.nr1Respondido === false) {
    cards.push({
      chave: 'nr1-pendente',
      valor: '1',
      rotulo: 'Avaliação NR-1 a responder',
      cor: 'blue',
      icone: HeartPulse,
      para: '/nr1',
      escopo: 'proprio',
    })
    pendencias.push({
      chave: 'todo-nr1',
      titulo: 'Avaliação NR-1 aberta',
      subtitulo: 'anônima, leva cerca de 5 minutos',
      cor: 'blue',
      icone: HeartPulse,
      para: '/nr1',
      escopo: 'proprio',
    })
  }

  /* ---- cards agregados (gestão) ---- */

  /*
   * O CARD SEGUE QUEM ALCANÇA A ABA, e não `ehGestao`.
   *
   * Ele excluía o C-Level porque, desde a 0044, C-Level não decidia folga
   * nenhuma: o card seria um zero permanente e um convite a procurar um botão
   * inexistente. Esse argumento caiu junto com a regra — agora ele decide, e o
   * mesmo raciocínio invertido manda mostrar. `vePainelDeAprovacoes` é o
   * predicado que a tela de Folgas usa para a aba, e usá-lo aqui é o que impede
   * o card e a aba de discordarem.
   *
   * Desde que a gestão decide qualquer pedido, a contagem do líder deixou de
   * ser "os meus liderados" e passou a ser a fila inteira — é a mesma
   * `podeDecidirAusencia` da tela, e ela é a única fonte disso.
   *
   * As duas funções do financeiro só chegam a este ponto quando `f.perfis` veio
   * — ver o coletor de `profiles` em `fontes.ts`.
   */
  if (vePainelDeAprovacoes(ctx.papel, ctx.funcao) && f.ausencias != null && f.perfis != null) {
    const fila = filaDeFolgas(f.ausencias, f.perfis, ctx)
    cards.push({
      chave: 'folgas-fila',
      valor: String(fila),
      // "Folgas sem líder p/ decidir" saiu junto com a regra que o justificava:
      // o RH decidia só o pedido órfão, e agora decide qualquer um. O rótulo
      // antigo faria o número na tela contradizer o que a fila realmente conta.
      rotulo: 'Folgas para aprovar',
      cor: 'orange',
      icone: CalendarDays,
      para: '/folgas',
      escopo: 'agregado',
    })
    if (fila > 0) {
      pendencias.push({
        chave: 'todo-folgas',
        titulo: `${fila} ${fila === 1 ? 'solicitação de folga' : 'solicitações de folga'}`,
        subtitulo: 'aguardando sua decisão',
        cor: 'orange',
        icone: CalendarDays,
        para: '/folgas',
        escopo: 'agregado',
      })
    }
  }

  if (ehGestao && f.vagasAbertas != null) {
    cards.push({
      chave: 'vagas-abertas',
      valor: String(f.vagasAbertas),
      // O RLS dá ao líder só `visibilidade='visivel'` (0010_vagas.sql:49); o rótulo
      // precisa dizer isso, senão mente por omissão.
      rotulo: ctx.papel === 'lider' ? 'Vagas abertas visíveis' : 'Vagas abertas',
      cor: 'blue',
      icone: Briefcase,
      para: '/vagas',
      escopo: 'agregado',
    })
  }

  if (ctx.papel === 'lider' && f.destaqueDoMesEnviado === false) {
    const [ano, mes] = ctx.hoje.split('-').map(Number)
    const prazo = isoLocal(ultimoDiaUtil(ano, mes - 1))
    const faltam = Math.max(0, diasEntre(ctx.hoje, prazo))
    cards.push({
      chave: 'destaque-prazo',
      valor: String(faltam),
      rotulo: 'Dias p/ enviar destaques',
      cor: 'yellow',
      icone: Award,
      para: '/cultura?aba=destaques',
      escopo: 'proprio',
    })
    pendencias.push({
      chave: 'todo-destaque',
      titulo: 'Destaque do mês',
      subtitulo: `enviar até ${prazo.split('-').reverse().join('/')}, ${faltam === 1 ? 'falta 1 dia' : `faltam ${faltam} dias`}`,
      cor: 'yellow',
      icone: Award,
      para: '/cultura?aba=destaques',
      escopo: 'proprio',
    })
  }

  /*
   * A ETAPA DO CRO (0099). A diária de evento passa pelo CRO antes da mesa do
   * CFO, e sem este aviso ela para na etapa dele sem ninguém saber. O link abre
   * o Financeiro no acesso da função, que já cai na aba Diárias.
   */
  if (f.diariasAguardandoCro != null && f.diariasAguardandoCro > 0) {
    const n = f.diariasAguardandoCro
    pendencias.push({
      chave: 'todo-diarias-cro',
      titulo:
        n === 1 ? '1 diária de evento aguardando o CRO' : `${n} diárias de evento aguardando o CRO`,
      subtitulo: 'aprove ou reprove na aba Diárias do Financeiro',
      cor: 'orange',
      icone: CalendarClock,
      para: '/financeiro?acesso=aprovador_cro',
      escopo: 'agregado',
    })
  }

  /*
   * Solicitações financeiras (§16). O alerta é do C-LEVEL e do RH, e não da
   * função CFO, porque o Início é sempre o painel do PAPEL — quem entra no
   * acesso do aprovador é `papel = 'cfo'` e cai aqui de qualquer jeito.
   *
   * O texto é deliberadamente descritivo ("aguardando o CFO") e não imperativo
   * ("assine"): nem todo C-Level assina, e mandar agir quem não pode agir é
   * pior do que não avisar.
   */
  if ((ctx.papel === 'rh' || ctx.papel === 'cfo') && f.solicitacoes != null) {
    const naFila = f.solicitacoes.filter((s) => s.status === 'aguardando_aprovacao')
    // `ctx.hoje` é uma data sem hora, e o prazo é um instante. Comparar em
    // milissegundos exigiria a hora atual, que o contexto não injeta de
    // propósito (é o que torna o painel testável). O fim do dia de hoje é a
    // aproximação honesta: só conta como expirado o que já venceu ANTES de
    // hoje começar a acabar.
    const expiradas = naFila.filter((s) => s.prazo_em < `${ctx.hoje}T00:00:00`)

    if (ctx.papel === 'cfo') {
      cards.push({
        chave: 'solicitacoes-fila',
        valor: String(naFila.length),
        rotulo: 'Solicitações p/ aprovar',
        cor: naFila.length > 0 ? 'orange' : 'green',
        icone: CreditCard,
        para: '/financeiro',
        escopo: 'agregado',
      })
    }

    if (naFila.length > 0) {
      pendencias.push({
        chave: 'todo-solicitacoes',
        titulo: 'Solicitações aguardando o CFO',
        subtitulo:
          expiradas.length > 0
            ? `${naFila.length} na fila · ${expiradas.length} com o prazo de 48h vencido`
            : `${naFila.length} na fila, dentro do prazo de 48h`,
        cor: expiradas.length > 0 ? 'orange' : 'yellow',
        icone: CreditCard,
        para: '/financeiro',
        escopo: 'agregado',
      })
    }

    /*
     * A PENDÊNCIA DE CONFIRMAR ENTREGA SAIU DAQUI, e não foi esquecimento.
     *
     * Marcar como recebida passou a ser do FINANCEIRO. Manter o lembrete para o
     * RH o mandaria a uma tela onde o botão não existe mais — cobrança por algo
     * que ele não pode fazer é pior que lembrete nenhum.
     *
     * E não dá para simplesmente mudá-la de dono: o Início é o painel do PAPEL
     * da pessoa, e `financeiro` é uma FUNÇÃO, que por decisão de projeto não
     * tem painel (ver `HomePage`). O lugar de cobrar a entrega é a própria aba
     * de Aprovações, onde o botão está e a linha fica visível enquanto o status
     * for "Aprovada".
     */
  }

  if ((ctx.papel === 'rh' || ctx.papel === 'cfo') && f.perfis != null && f.desligados != null) {
    const ativos = f.perfis.filter((p) => !f.desligados?.includes(p.id)).length
    cards.push({
      chave: 'ativos',
      valor: String(ativos),
      rotulo: 'Prestadores cadastrados',
      cor: 'yellow',
      icone: Users,
      para: '/cadastro',
      escopo: 'agregado',
    })
  }

  // Exclusivo do RH: a policy de `adiantamentos` (0007_financeiro.sql:56) usa
  // `current_papel() = 'rh'` e NÃO `in ('rh','cfo')` como todas as outras — para o
  // C-Level a tabela volta vazia sem erro. Correção pendente em migration própria.
  if (ctx.papel === 'rh' && f.adiantamentosSolicitados != null) {
    cards.push({
      chave: 'adiantamentos',
      valor: String(f.adiantamentosSolicitados),
      // "EM APROVAÇÃO", e não "p/ autorizar": desde a 0127 quem autoriza são o
      // CRO, o CFO e o Financeiro — o RH acompanha a fila. Um card que promete
      // uma ação que a tela não oferece é pior do que card nenhum.
      rotulo: 'Adiantamentos em aprovação',
      cor: 'green',
      icone: CreditCard,
      para: '/financeiro',
      escopo: 'agregado',
    })
  }

  if (ctx.papel === 'cfo' && f.valoresMensais != null) {
    const total = f.valoresMensais.reduce<number>((soma, v) => soma + (v.valor_mensal ?? 0), 0)
    cards.push({
      chave: 'custo-mensal',
      valor: moedaCompacta(total),
      rotulo: 'Custo mensal contratado',
      cor: 'green',
      icone: CreditCard,
      para: '/financeiro',
      escopo: 'agregado',
    })
  }

  if (ehGestao && f.metas != null) {
    const taxa = taxaDeMetas(f.metas)
    cards.push({
      chave: 'metas-taxa',
      valor: taxa != null ? `${taxa}%` : '—',
      rotulo: 'Taxa de cumprimento das metas',
      cor: 'green',
      icone: Target,
      para: '/feedback-pdi',
      escopo: 'agregado',
    })
    // Vencidas sem entrega. Mesma regra da aba de Metas: o status gravado
    // vence a data, então meta cumprida ou fechada como atrasada NÃO entra
    // aqui — entregar atrasado ainda é entregar. `inconclusa` entra: é o
    // desfecho de quem encerrou a meta sem entrega.
    //
    // Só para o RH, como no original: o líder recebe "Metas vencendo (7 dias)"
    // logo abaixo, que é o que ele ainda consegue evitar; o RH acompanha o
    // acumulado do que já passou.
    if (ctx.papel === 'rh') {
      const naoAlcancadas = f.metas.filter(
        (m) =>
          !METAS_ENTREGUES.includes(m.status) && m.data_venc != null && m.data_venc < ctx.hoje,
      ).length
      cards.push({
        chave: 'metas-nao-alcancadas',
        valor: String(naoAlcancadas),
        rotulo: 'Metas não alcançadas',
        cor: 'red',
        icone: Target,
        para: '/feedback-pdi',
        escopo: 'agregado',
      })
    }

    const vencendo = f.metas.filter(
      (m) =>
        m.status === 'andamento' &&
        m.data_venc != null &&
        m.data_venc >= ctx.hoje &&
        diasEntre(ctx.hoje, m.data_venc) <= 7,
    ).length
    if (ctx.papel === 'lider' && vencendo > 0) {
      cards.push({
        chave: 'metas-vencendo',
        valor: String(vencendo),
        rotulo: 'Metas vencendo (7 dias)',
        cor: 'orange',
        icone: Target,
        para: '/feedback-pdi',
        escopo: 'agregado',
      })
    }
  }

  /* ---- ações fixas por papel ---- */

  const acoes: QaDash[] = ACOES[ctx.papel]
  pendencias.push(...ACOES_TODO[ctx.papel])

  /* ---- semana ---- */

  const { inicio, fim } = semanaDe(ctx.hoje)
  const soMinhas = ctx.papel === 'colaborador'
  const janelaFim = soMinhas ? isoDe(ms(ctx.hoje) + 60 * DIA_MS) : fim
  const janelaInicio = soMinhas ? ctx.hoje : inicio
  const nomeDe = new Map((f.perfis ?? []).map((p) => [p.id, nomeCurto(p.nome) || '—']))

  const semana: ItemSemana[] = (f.ausencias ?? [])
    .filter(
      (a) =>
        a.status === 'aprovada' &&
        a.data_inicio <= janelaFim &&
        a.data_fim >= janelaInicio &&
        (!soMinhas || a.user_id === ctx.meuId),
    )
    .map((a) => ({
      chave: a.id,
      nome: soMinhas ? TIPO_LABEL[a.tipo] : (nomeDe.get(a.user_id) ?? '—'),
      descricao: soMinhas ? '' : TIPO_LABEL[a.tipo],
      quando: formatarPeriodo(a),
    }))

  /* ---- filtro da prévia: sem fonte honesta, não entra ---- */

  const cardsFinais = ctx.previaAtiva ? cards.filter((c) => c.escopo === 'proprio') : cards
  const pendFinais = ctx.previaAtiva ? pendencias.filter((p) => p.escopo === 'proprio') : pendencias

  return {
    subtitulo: SUBTITULOS[ctx.papel],
    cards: cardsFinais,
    pendenciasTitulo: ctx.papel === 'colaborador' ? 'Suas ações' : 'Suas pendências',
    pendenciasSubtitulo:
      ctx.papel === 'colaborador' ? 'O que você pode fazer' : 'O que precisa da sua ação',
    pendencias: pendFinais,
    semanaTitulo: soMinhas ? 'Suas próximas ausências' : 'Ausências desta semana',
    // O colaborador fica sem o rótulo de semana de propósito: a janela dele é
    // de 60 dias (ver DashWeek), e "Semana de 13 a 19" seria mentira.
    semanaSubtitulo: soMinhas
      ? 'Recessos, folgas e liberações aprovados'
      : rotuloDaSemana(inicio, fim),
    semana: ctx.previaAtiva && !soMinhas ? [] : semana,
    semanaVazio: soMinhas
      ? 'Nenhuma ausência aprovada para os próximos 60 dias.'
      : 'Nenhuma ausência do time registrada para esta semana.',
    acoes,
    // Derivado do LAYOUT do papel exibido, e não da diferença entre os cards
    // criados e os filtrados: durante a prévia as fontes agregadas nem são
    // buscadas, então não haveria card para filtrar e a tira desapareceria
    // exatamente onde é necessária — a tela de líder/C-Level ficaria vazia e sem
    // explicação. Só o layout do colaborador é inteiramente próprio.
    omitidoPorPrevia: ctx.previaAtiva && ctx.papel !== 'colaborador',
  }
}

/** Papel indefinido: a home é a única rota sem RoleRoute, então precisa deste caminho. */
function telaMinima(): DashModelo {
  return {
    subtitulo:
      'Seu papel de acesso ainda não foi definido. Fale com o RH para liberar os módulos.',
    cards: [],
    pendenciasTitulo: 'Enquanto isso',
    pendenciasSubtitulo: 'O que já está disponível para você',
    pendencias: [
      {
        chave: 'todo-min-compliance',
        titulo: 'Código de conduta e políticas',
        subtitulo: 'leitura liberada a todos',
        cor: 'blue',
        icone: ShieldCheck,
        para: '/compliance',
        escopo: 'proprio',
      },
      {
        chave: 'todo-min-denuncia',
        titulo: 'Canal de denúncia',
        subtitulo: 'com modo anônimo',
        cor: 'orange',
        icone: ShieldCheck,
        para: '/denuncia',
        escopo: 'proprio',
      },
    ],
    semanaTitulo: 'Suas próximas ausências',
    semanaSubtitulo: 'Recessos, folgas e liberações aprovados',
    semana: [],
    semanaVazio: 'Nada por aqui ainda.',
    acoes: [],
    omitidoPorPrevia: false,
  }
}

const ACOES: Record<Role, QaDash[]> = {
  colaborador: [
    { chave: 'qa-folga', rotulo: 'Solicitar folga', icone: CalendarDays, para: '/folgas' },
    { chave: 'qa-pdi', rotulo: 'Meu PDI', icone: MessageSquare, para: '/feedback-pdi' },
    { chave: 'qa-testes', rotulo: 'Fazer testes', icone: Brain, para: '/testes' },
    { chave: 'qa-saude', rotulo: 'Plano de saúde', icone: Stethoscope, para: '/plano-saude' },
  ],
  lider: [
    { chave: 'qa-folgas-time', rotulo: 'Folgas do time', icone: CalendarDays, para: '/folgas' },
    { chave: 'qa-destaque', rotulo: 'Indicar destaque', icone: Award, para: '/cultura?aba=destaques' },
    { chave: 'qa-feedback', rotulo: 'Feedback & PDI', icone: MessageSquare, para: '/feedback-pdi' },
    { chave: 'qa-vagas', rotulo: 'Ver vagas', icone: Briefcase, para: '/vagas' },
  ],
  rh: [
    { chave: 'qa-cadastro', rotulo: 'Novo cadastro', icone: Users, para: '/cadastro' },
    { chave: 'qa-vagas', rotulo: 'Ver vagas', icone: Briefcase, para: '/vagas' },
    { chave: 'qa-people', rotulo: 'People Analytics', icone: Target, para: '/people' },
    { chave: 'qa-financeiro', rotulo: 'Folha & adiantamentos', icone: CreditCard, para: '/financeiro' },
  ],
  cfo: [
    { chave: 'qa-people', rotulo: 'People Analytics', icone: Target, para: '/people' },
    { chave: 'qa-folha', rotulo: 'Folha de pagamento', icone: CreditCard, para: '/financeiro' },
    { chave: 'qa-vagas', rotulo: 'Ver vagas', icone: Briefcase, para: '/vagas' },
    { chave: 'qa-cadastro', rotulo: 'Cadastro', icone: Users, para: '/cadastro' },
  ],
}

/** Itens de `.todo` fixos (menu de autosserviço), depois das pendências reais. */
const ACOES_TODO: Record<Role, TodoDash[]> = {
  colaborador: [
    {
      chave: 'todo-folga',
      titulo: 'Solicitar folga ou ausência',
      subtitulo: 'autosserviço, aprovado pelo líder ou RH',
      cor: 'orange',
      icone: CalendarDays,
      para: '/folgas',
      escopo: 'proprio',
    },
    {
      chave: 'todo-pdi',
      titulo: 'Ver meu PDI e feedbacks',
      subtitulo: 'acompanhe seu desenvolvimento',
      cor: 'blue',
      icone: MessageSquare,
      para: '/feedback-pdi',
      escopo: 'proprio',
    },
    {
      chave: 'todo-testes',
      titulo: 'Fazer testes comportamentais',
      subtitulo: 'Perfil, DISC, 16 Tipos e IE',
      cor: 'yellow',
      icone: Brain,
      para: '/testes',
      escopo: 'proprio',
    },
  ],
  lider: [],
  rh: [
    {
      chave: 'todo-destaques-rh',
      titulo: 'Consolidar destaques do mês',
      subtitulo: 'montar o comunicado a partir das indicações',
      cor: 'yellow',
      icone: Award,
      para: '/cultura?aba=destaques',
      escopo: 'agregado',
    },
  ],
  cfo: [],
}

/* Reexports usados pelos componentes, para não importarem dos módulos direto. */
export { TIPO_LABEL, formatarPeriodo, ultimoDiaUtil, needsAceite, TESTE_IDS }
