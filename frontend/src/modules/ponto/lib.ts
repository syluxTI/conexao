/**
 * Tipos e helpers do módulo Ponto eletrônico. A jornada vem de `ponto_config`;
 * as marcações, do espelho (`ponto_batidas` + ajustes, 0115) — a folha de quatro
 * colunas (`ponto_registros`) só vale para os dias anteriores a ele.
 */

/** Jornada contratada do CLT (tabela `ponto_config`). */
export interface PontoConfig {
  user_id: string
  horas_semana: number
  /** Dias de trabalho: 0=Dom .. 6=Sáb. */
  dias_trabalho: number[]
  tolerancia_min: number
  created_at?: string
}

/** Item de GET /api/ponto/clts. */
export interface CltResumo {
  user_id: string
  nome: string | null
  cargo: string | null
  /** Para a lista mostrar "Nome · Setor". Opcional: função de antes não o manda. */
  setor?: string | null
}

/** Defaults da jornada (mesmos da tabela) para CLT ainda sem config salva. */
export const CONFIG_PADRAO: Omit<PontoConfig, 'user_id'> = {
  horas_semana: 44,
  dias_trabalho: [1, 2, 3, 4, 5],
  tolerancia_min: 10,
}

export const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

export const MESES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

/** 'AAAA-MM-DD' do dia informado (comparação lexicográfica segura, sem fuso). */
export function isoDia(ano: number, mesIndice: number, dia: number): string {
  return `${ano}-${String(mesIndice + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
}

/** Dias do mês (mesIndice 0–11): [{ dia, iso, diaSemana 0=Dom..6=Sáb }]. */
export function diasDoMes(
  ano: number,
  mesIndice: number,
): { dia: number; iso: string; diaSemana: number }[] {
  const total = new Date(ano, mesIndice + 1, 0).getDate()
  return Array.from({ length: total }, (_, i) => ({
    dia: i + 1,
    iso: isoDia(ano, mesIndice, i + 1),
    diaSemana: new Date(ano, mesIndice, i + 1).getDay(),
  }))
}

/** O dia (AAAA-MM-DD) é dia útil da jornada? (dias_trabalho: 0=Dom..6=Sáb). */
export function ehDiaUtil(iso: string, diasTrabalho: number[], feriado?: string | null): boolean {
  if (feriado != null) return false
  const [y, m, d] = iso.split('-').map(Number)
  return diasTrabalho.includes(new Date(y, m - 1, d).getDay())
}

/** 'HH:MM' (ou 'HH:MM:SS' do Postgres) → minutos desde 00:00. null → null. */
export function horaParaMin(hora: string | null | undefined): number | null {
  if (hora == null || hora === '') return null
  const [h, m] = hora.split(':').map(Number)
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null
  return h * 60 + m
}

/** Jornada diária em minutos: horas_semana × 60 ÷ qtd. de dias de trabalho. */
export function jornadaDiaMin(cfg: Pick<PontoConfig, 'horas_semana' | 'dias_trabalho'>): number {
  const dias = cfg.dias_trabalho.length
  if (dias === 0) return 0
  return Math.round((cfg.horas_semana * 60) / dias)
}

/** 492 → '8h 12min' · 0 → '0h 00min'. null → '—'. */
export function formatarMinutos(min: number | null | undefined): string {
  if (min == null) return '—'
  const abs = Math.abs(min)
  return `${Math.floor(abs / 60)}h ${String(abs % 60).padStart(2, '0')}min`
}

/** Saldo com sinal: 12 → '+0h 12min' · −65 → '−1h 05min'. null → '—'. */
export function formatarSaldo(min: number | null | undefined): string {
  if (min == null) return '—'
  return `${min < 0 ? '−' : '+'}${formatarMinutos(min)}`
}

/** 492 → '08:12' (formato do CSV). null → ''. */
export function minutosParaHHMM(min: number | null | undefined): string {
  if (min == null) return ''
  const abs = Math.abs(min)
  const hhmm = `${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`
  return min < 0 ? `-${hhmm}` : hhmm
}

/** (2026, 6) → 'Julho de 2026' (rótulo da navegação de mês). */
export function rotuloMes(ano: number, mesIndice: number): string {
  return `${MESES[mesIndice]} de ${ano}`
}

/** '2026-07-24' → '24/07' (coluna Dia da tabela do mês, sem passar por Date). */
export function formatarDiaCurto(iso: string): string {
  const [, m, d] = iso.split('-')
  return `${d}/${m}`
}

/* ──────────────── O ponto do próprio colaborador CLT (0115) ──────────────── */

/** 'registro' = o colaborador bateu; 'ajuste' = pedido aprovado; 'legado' = folha antiga (0016). */
export type OrigemMarcacao = 'registro' | 'ajuste' | 'legado'

/** Uma marcação que conta no dia (espelha `MarcacaoDoDia` do backend). */
export interface MarcacaoDoDia {
  /** `ponto_batidas.id`; null na folha antiga, que não tem batida. */
  id: string | null
  /** 'HH:MM', no fuso de São Paulo. */
  hora: string
  origem: OrigemMarcacao
}

export type StatusAjuste = 'pendente' | 'aprovado' | 'recusado' | 'cancelado'

/** Um pedido de ajuste (GET /api/ponto/ajustes, e dentro de cada dia do espelho). */
export interface AjustePonto {
  id: string
  user_id: string
  nome: string | null
  data: string
  incluir: string[]
  desconsiderar: { id: string; hora: string | null }[]
  justificativa: string
  status: StatusAjuste
  /** O RH lançou direto no ponto da pessoa, em vez de ela pedir. */
  lancadoPeloRh: boolean
  solicitado_por_nome: string | null
  resposta: string | null
  decidido_por_nome: string | null
  decidido_em: string | null
  created_at: string
  /** Como o dia está agora — só nos pendentes. */
  marcacoesAtuais?: string[]
}

export interface DiaDoEspelho {
  data: string
  /** As que contam, na ordem: entrada, saída, entrada, saída… */
  marcacoes: MarcacaoDoDia[]
  /** Desconsideradas por ajuste aprovado: não somem, só param de contar. */
  desconsideradas: MarcacaoDoDia[]
  ajustes: AjustePonto[]
}

export interface Feriado {
  data: string
  nome: string
}

type Jornada = Pick<PontoConfig, 'horas_semana' | 'dias_trabalho' | 'tolerancia_min'>

/** Resposta de GET /api/ponto/espelho. */
export interface Espelho {
  user_id: string
  nome: string | null
  cargo: string | null
  clt: boolean
  mes: string
  /** Hoje no SERVIDOR — o que separa falta de dia que ainda não chegou. */
  hoje: string
  config: Jornada | null
  /** Só os dias que têm alguma coisa. */
  dias: DiaDoEspelho[]
  feriados: Feriado[]
}

/** Resposta de GET /api/ponto/meu. */
export interface MeuPonto {
  /** Tem contrato CLT? Sem ele, o resto vem vazio. */
  clt: boolean
  /** O dia ('AAAA-MM-DD') e a hora ('HH:MM') do SERVIDOR, no fuso de São Paulo. */
  hoje: string
  agora: string
  config: Jornada | null
  marcacoesDeHoje: MarcacaoDoDia[]
  proxima: 'entrada' | 'saida'
}

/** Resposta de POST /api/ponto/bater. */
export interface BatidaFeita {
  tipo: 'entrada' | 'saida'
  hora: string
  marcacoes: MarcacaoDoDia[]
}

/** Entrada, saída, entrada, saída… — o papel de uma marcação é a posição dela no dia. */
export function papelDaMarcacao(indice: number): 'Entrada' | 'Saída' {
  return indice % 2 === 0 ? 'Entrada' : 'Saída'
}

/**
 * Minutos trabalhados: a soma dos pares (entrada → saída), quantos forem.
 * Uma entrada ainda sem saída no fim do dia não conta. Menos de um par ⇒ null.
 *
 * Para a folha antiga de quatro colunas dá a conta de sempre:
 * (saída_intervalo − entrada) + (saída − retorno) = (saída − entrada) − intervalo.
 */
export function minutosDosPares(horas: string[]): number | null {
  if (horas.length < 2) return null
  let total = 0
  for (let i = 0; i + 1 < horas.length; i += 2) {
    const inicio = horaParaMin(horas[i])
    const fim = horaParaMin(horas[i + 1])
    if (inicio == null || fim == null) return null
    total += fim - inicio
  }
  return total
}

/** Dia útil já passado, sem marcação nenhuma. */
export function faltaNoDia(
  horas: string[],
  diasTrabalho: number[],
  iso: string,
  hojeIso: string,
  feriado?: string | null,
): boolean {
  return horas.length === 0 && ehDiaUtil(iso, diasTrabalho, feriado) && iso < hojeIso
}

/** Dia já passado com uma entrada sem saída — pede ajuste. */
export function marcacaoImpar(horas: string[], iso: string, hojeIso: string): boolean {
  return horas.length % 2 === 1 && iso < hojeIso
}

/**
 * Saldo do dia em minutos (a tolerância é informativa e NÃO é abatida):
 * - com pares apurados ⇒ trabalhado − (jornada, se dia útil);
 * - dia útil passado sem par fechado ⇒ −jornada;
 * - demais dias ⇒ null (não entram no saldo).
 */
export function saldoDasMarcacoes(
  horas: string[],
  cfg: Pick<PontoConfig, 'horas_semana' | 'dias_trabalho'>,
  iso: string,
  hojeIso: string,
  feriado?: string | null,
): number | null {
  const util = ehDiaUtil(iso, cfg.dias_trabalho, feriado)
  const trabalhado = minutosDosPares(horas)
  if (trabalhado != null) return trabalhado - (util ? jornadaDiaMin(cfg) : 0)
  if (util && iso < hojeIso) return -jornadaDiaMin(cfg)
  return null
}

/** Um dia do mês, com o que o espelho tem dele (vazio quando não há nada). */
export interface LinhaDoEspelho {
  dia: number
  iso: string
  diaSemana: number
  registro: DiaDoEspelho
  horas: string[]
  feriado: string | null
}

/** Todos os dias do mês, cada um com o seu dia do espelho. */
export function linhasDoEspelho(ano: number, mesIndice: number, espelho: Espelho | null): LinhaDoEspelho[] {
  const porData = new Map((espelho?.dias ?? []).map((d) => [d.data, d]))
  const feriadoPorData = new Map((espelho?.feriados ?? []).map((f) => [f.data, f.nome]))
  return diasDoMes(ano, mesIndice).map((d) => {
    const registro = porData.get(d.iso) ?? { data: d.iso, marcacoes: [], desconsideradas: [], ajustes: [] }
    return {
      ...d,
      registro,
      horas: registro.marcacoes.map((m) => m.hora),
      feriado: feriadoPorData.get(d.iso) ?? null,
    }
  })
}

export interface ResumoDoMes {
  diasUteis: number
  feriados: number
  diasTrabalhados: number
  faltas: number
  horasTrabalhadas: number
  saldo: number
  /** Dias passados com entrada sem saída. */
  impares: number
  /** Pedidos de ajuste ainda sem decisão. */
  pendentes: number
}

export function resumoDoMes(
  linhas: LinhaDoEspelho[],
  cfg: Pick<PontoConfig, 'horas_semana' | 'dias_trabalho'>,
  hojeIso: string,
): ResumoDoMes {
  const r: ResumoDoMes = { diasUteis: 0, feriados: 0, diasTrabalhados: 0, faltas: 0, horasTrabalhadas: 0, saldo: 0, impares: 0, pendentes: 0 }
  for (const l of linhas) {
    if (ehDiaUtil(l.iso, cfg.dias_trabalho, l.feriado)) r.diasUteis++
    else if (l.feriado != null && ehDiaUtil(l.iso, cfg.dias_trabalho)) r.feriados++
    const trabalhado = minutosDosPares(l.horas)
    if (trabalhado != null) {
      r.diasTrabalhados++
      r.horasTrabalhadas += trabalhado
    }
    if (faltaNoDia(l.horas, cfg.dias_trabalho, l.iso, hojeIso, l.feriado)) r.faltas++
    if (marcacaoImpar(l.horas, l.iso, hojeIso)) r.impares++
    r.pendentes += l.registro.ajustes.filter((a) => a.status === 'pendente').length
    r.saldo += saldoDasMarcacoes(l.horas, cfg, l.iso, hojeIso, l.feriado) ?? 0
  }
  return r
}

export const ROTULO_DO_STATUS: Record<StatusAjuste, string> = {
  pendente: 'Pendente',
  aprovado: 'Aprovado',
  recusado: 'Recusado',
  cancelado: 'Cancelado',
}

export const PILULA_DO_STATUS: Record<StatusAjuste, 'rev' | 'ok' | 'bad' | 'draft'> = {
  pendente: 'rev',
  aprovado: 'ok',
  recusado: 'bad',
  cancelado: 'draft',
}

/** '2026-10-08' → 'quinta-feira, 08/10/2026' (sem passar pelo fuso do aparelho). */
export function diaPorExtenso(iso: string): string {
  const semana = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado']
  const [a, m, d] = iso.split('-').map(Number)
  return `${semana[new Date(Date.UTC(a, m - 1, d)).getUTCDay()]}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${a}`
}
