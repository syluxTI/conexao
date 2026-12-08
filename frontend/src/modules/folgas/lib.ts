/** Tipos e helpers do módulo Folgas & recessos (espelham a tabela `ausencias`). */

import type { Funcao, Role } from '../../shared/lib/roles'
import type { FuncaoDecisao } from './decisao'

export type TipoAusencia = 'recesso' | 'folga' | 'liberacao' | 'falta'

/**
 * O que o COLABORADOR pode pedir para si.
 *
 * `falta` fica de fora: não se solicita uma falta — o RH a registra depois do
 * fato, e ela desconta em folha. O backend recusa `falta` fora do lançamento do
 * RH, então isto aqui é o desenho da tela, não a barreira.
 */
/**
 * A função que conta na decisão de AUSÊNCIA — a tradução da borda.
 *
 * `decisao.ts` só conhece as duas funções do financeiro, e é de propósito: o
 * CRO (`aprovador_cro`, 0099) é função de uma etapa só, a diária de evento, e
 * não decide folga. A regra é cópia tripla (tela, Express e Edge), e o que ela
 * não precisa saber fica fora dela — a mesma tradução do `folgas.service.ts`.
 */
export function funcaoNaFolga(funcao: Funcao | null | undefined): FuncaoDecisao | null {
  return funcao === 'financeiro' || funcao === 'aprovador_financeiro' ? funcao : null
}

export const TIPOS_SOLICITAVEIS: TipoAusencia[] = ['recesso', 'folga', 'liberacao']

/** O que o RH pode LANÇAR por outra pessoa — inclui a falta. */
export const TIPOS_DO_RH: TipoAusencia[] = ['recesso', 'folga', 'liberacao', 'falta']

/**
 * Tipos que aparecem no calendário do time — TODOS, a falta inclusive.
 *
 * A falta ficou de fora até novembro de 2026, por ser informação de natureza
 * diferente de uma folga combinada. O pedido do RH foi o contrário: o mapa é
 * onde se olha para saber quem está fora, e uma falta registrada é alguém fora.
 *
 * Quem a enxerga ali é quem já a enxergava na tabela do módulo: a própria
 * pessoa, o gestor, o RH e o financeiro. A barreira é a RLS de `ausencias`
 * (0078), não um filtro desta lista — o colaborador comum abre o mapa e vê a
 * falta dele, nunca a do colega.
 */
export const TIPOS_NO_CALENDARIO: TipoAusencia[] = ['recesso', 'folga', 'liberacao', 'falta']
export type StatusAusencia = 'pendente' | 'aguardando_rh' | 'aprovada' | 'recusada' | 'cancelada'
export type PeriodoAusencia = 'dia_todo' | 'meio_periodo' | 'manha' | 'tarde'

export interface Ausencia {
  id: string
  user_id: string
  tipo: TipoAusencia
  data_inicio: string
  data_fim: string
  periodo: PeriodoAusencia | null
  dias: number
  motivo: string | null
  status: StatusAusencia
  decidido_por: string | null
  justificativa: string | null
  decidido_em: string | null
  origem: 'colaborador' | 'rh_retroativo'
  created_at: string
}

/**
 * Aniversariante do mapa do time, como vem da função `aniversarios_visiveis()`
 * (migration 0034). Só dia e mês: o ano fica no banco para não expor a idade.
 */
export interface Aniversario {
  user_id: string
  nome: string
  dia: number
  mes: number
  /**
   * O RH tirou este aniversário do mapa (`agenda_aniversarios_ocultos`, 0126).
   *
   * Vem `true` SÓ PARA O RH — a função filtra o oculto para todo mundo mais,
   * porque o motivo de esconder pode ter sido um pedido da própria pessoa. Ele
   * chega ao RH para a tela poder desenhar o botão de restaurar; sem isso,
   * ocultar seria mão única.
   *
   * Opcional porque a função antiga (antes da 0126) não devolvia a coluna, e um
   * `undefined` aqui tem de significar "visível", não "quebrou".
   */
  oculto?: boolean
}

/** Uma linha do quadro "Recessos de 10 dias · vencimentos" (GET /api/folgas/recessos). */
export interface VencimentoRecesso {
  user_id: string
  nome: string
  data_contrato: string
  vencidos: number
  usados: number
  saldo: number
  /** Próximas 4 datas de vencimento, em ISO. */
  proximos: string[]
}

/** Resumo de perfil usado para exibir nomes, papel e cadeia de aprovação nas tabelas. */
export interface PerfilResumo {
  id: string
  nome: string | null
  setor: string | null
  papel: Role | null
  gestor_id: string | null
}

/**
 * Rótulo do RESPONSÁVEL natural pela ausência, conforme o papel do dono e se
 * ele tem gestor apontado.
 *
 * Dizia "Gestor decide" / "RH decide", e passou a dizer só quem é o
 * responsável. A palavra "decide" virou falsa quando líder, RH, C-Level e
 * financeiro passaram a poder agir em qualquer linha (ver `decisao.ts`):
 * afirmar "Gestor decide" ao lado de um botão Aprovar que o próprio leitor
 * pode apertar é o tipo de rótulo que faz alguém duvidar da tela inteira.
 *
 * A informação continua valendo a coluna: ela diz de quem o pedido é por
 * padrão, que é como um líder sabe que aquela linha é de outro setor.
 */
export function fluxoDaAusencia(papelDono: Role | null, temGestor: boolean): string {
  if (papelDono != null && papelDono !== 'colaborador') return 'RH'
  return temGestor ? 'Gestor' : 'Sem gestor · RH'
}

export const TIPO_LABEL: Record<TipoAusencia, string> = {
  recesso: 'Recesso',
  folga: 'Folga / day-off',
  liberacao: 'Liberação / saída',
  falta: 'Falta (desconta em folha)',
}

/** Meses por extenso — usados no cabeçalho do calendário e na agenda de eventos. */
export const MESES_LONGOS = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
]

/** Cores dos chips do calendário (mesma paleta do protótipo). */
export const TIPO_COR: Record<TipoAusencia, string> = {
  recesso: '#3A66C4',
  folga: '#8BBF4A',
  liberacao: '#EF8219',
  // Vermelho: a mesma tinta de `--erro-ink`, que o chip do calendário usa
  // via token (`.abs-chip.falta`). Aqui fica o hex para o pop-up do dia.
  falta: '#b23b30',
}

export const STATUS_LABEL: Record<StatusAusencia, string> = {
  pendente: 'Pendente',
  aguardando_rh: 'Aguardando RH',
  aprovada: 'Aprovada',
  recusada: 'Recusada',
  cancelada: 'Cancelada',
}

/** Mapeia o status para a variante visual do <Pill>. */
export const STATUS_PILL: Record<StatusAusencia, 'draft' | 'rev' | 'info' | 'ok' | 'bad'> = {
  pendente: 'draft',
  aguardando_rh: 'rev',
  aprovada: 'ok',
  recusada: 'bad',
  cancelada: 'draft',
}

export const PERIODO_LABEL: Record<PeriodoAusencia, string> = {
  dia_todo: 'Dia todo',
  meio_periodo: 'Meio período',
  manha: 'Manhã',
  tarde: 'Tarde',
}

/** '2026-07-24' → '24/07/2026' (sem passar por Date, evita fuso). */
export function formatarData(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

/** Período legível da ausência: data única, intervalo e/ou período da liberação. */
export function formatarPeriodo(a: Ausencia): string {
  const base =
    a.data_inicio === a.data_fim
      ? formatarData(a.data_inicio)
      : `${formatarData(a.data_inicio)} – ${formatarData(a.data_fim)}`
  if (a.tipo === 'liberacao' && a.periodo && a.periodo !== 'dia_todo') {
    return `${base} · ${PERIODO_LABEL[a.periodo]}`
  }
  return base
}

/** 0.5 → '0,5' · 10 → '10'. */
export function formatarDias(dias: number): string {
  return Number(dias).toLocaleString('pt-BR')
}

/** Primeiro nome para os chips do calendário. */
export function primeiroNome(nome: string | null | undefined): string {
  return (nome ?? '—').split(/[\s@]/)[0]
}

/* ─────────────────── Histórico de ausências (aba Aprovações) ─────────────── */

/**
 * Filtro do histórico. String vazia = "todos", como em `FiltroPrestadores`.
 *
 * `tipo` e `status` são os dois que o CABEÇALHO da tabela cicla a cada clique
 * (ver `tabelaDoHistorico.ts`); `pessoa` continua no select acima dela, porque
 * é uma lista aberta e não um ciclo de três ou quatro valores.
 */
export interface FiltroHistorico {
  /** `user_id` do dono da ausência. */
  pessoa: string
  tipo: '' | TipoAusencia
  status: '' | StatusAusencia
}

export const FILTRO_HISTORICO_VAZIO: FiltroHistorico = { pessoa: '', tipo: '', status: '' }

/**
 * O instante que ordena o histórico, em ms.
 *
 * Cancelar NÃO grava `decidido_em` (`folgas.service.ts`, função `cancelar`), então
 * a cancelada cai na data do pedido. Fica alguns dias fora de lugar, o que é
 * muito melhor que ir toda para o fim da lista com chave nula.
 *
 * `Date.parse` e não comparação de texto: os dois campos são `timestamptz` e
 * podem chegar com offsets diferentes — '12:00-03:00' é DEPOIS de '14:00+00:00',
 * mas vem antes na ordem alfabética.
 */
export function ordemDoHistorico(a: Ausencia): number {
  return Date.parse(a.decidido_em ?? a.created_at)
}

/**
 * As ausências que já saíram da fila, da mais recente para a mais antiga.
 *
 * Definido por EXCLUSÃO (`!== 'pendente'`), e não por lista de status: assim
 * fila + histórico = tudo o que a pessoa enxerga, e nenhuma linha some da tela.
 * `aguardando_rh` continua no check do banco de propósito (0044), e uma linha
 * legada nesse estado precisa aparecer em algum lugar.
 */
export function historicoDeAusencias(ausencias: Ausencia[]): Ausencia[] {
  return ausencias
    .filter((a) => a.status !== 'pendente')
    .sort((x, y) => ordemDoHistorico(y) - ordemDoHistorico(x))
}

/**
 * Dia em que a ausência foi resolvida, em dd/mm/aaaa. '—' quando não houve
 * decisão registrada.
 *
 * NÃO use `formatarData(a.decidido_em.slice(0, 10))`: `decidido_em` é
 * `timestamptz` normalizado em UTC, e uma decisão tomada às 22h de São Paulo
 * chega como o dia SEGUINTE. Cortar a string mostraria a data errada em toda
 * decisão feita à noite.
 */
export function formatarDataDecisao(a: Ausencia): string {
  if (a.decidido_em == null) return '—'
  return new Date(a.decidido_em).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })
}

/** Quem resolveu a ausência, sem inventar o que a RLS esconde. */
export function nomeDoDecisor(
  a: Ausencia,
  nomes: Record<string, string | null | undefined>,
): string {
  // Cancelar só é permitido ao dono (`folgas.service.ts`), então sabemos quem
  // foi mesmo sem `decidido_por` gravado.
  if (a.status === 'cancelada') return 'O solicitante'
  if (a.decidido_por == null) return '—'
  // Um líder não enxerga o perfil do RH de outro setor: nesse caso é travessão,
  // e não um "RH" chutado.
  return nomes[a.decidido_por] ?? '—'
}

/** Marca do lançamento manual do RH, ou null quando o fluxo foi o normal. */
export function origemDoRegistro(a: Ausencia): string | null {
  return a.origem === 'rh_retroativo' ? 'Lançamento do RH' : null
}

/** As pessoas presentes no histórico, para o select. Sem oferecer lista vazia. */
export function pessoasDoHistorico(
  historico: Ausencia[],
  perfis: Record<string, PerfilResumo>,
): { id: string; nome: string; setor: string | null }[] {
  const vistos = new Map<string, { nome: string; setor: string | null }>()
  for (const a of historico) {
    if (!vistos.has(a.user_id)) {
      // O setor vai junto: a lista do filtro mostra "Nome · Setor", como toda
      // lista de pessoas do portal.
      vistos.set(a.user_id, { nome: perfis[a.user_id]?.nome ?? '—', setor: perfis[a.user_id]?.setor ?? null })
    }
  }
  return [...vistos.entries()]
    .map(([id, p]) => ({ id, ...p }))
    .sort((x, y) => x.nome.localeCompare(y.nome, 'pt-BR'))
}

/** Aplica os três filtros; campo vazio não restringe nada. Preserva a ordem. */
export function filtrarHistorico(historico: Ausencia[], filtro: FiltroHistorico): Ausencia[] {
  return historico.filter(
    (a) =>
      (filtro.pessoa === '' || a.user_id === filtro.pessoa) &&
      (filtro.tipo === '' || a.tipo === filtro.tipo) &&
      (filtro.status === '' || a.status === filtro.status),
  )
}

/** Há algum recorte em vigor? É o que decide o "N de M" e o botão de limpar. */
export function histoFiltrando(filtro: FiltroHistorico): boolean {
  return filtro.pessoa !== '' || filtro.tipo !== '' || filtro.status !== ''
}
