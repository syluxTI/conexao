/** Tipos e helpers do módulo Treinamentos (espelham a tabela `treinamentos`). */

export type FormatoTreinamento = 'presencial' | 'virtual'
export type ValidadeTreinamento = '6_meses' | '12_meses'

export interface Treinamento {
  id: string
  nome: string
  carga: string | null
  formato: FormatoTreinamento | null
  validade: ValidadeTreinamento | null
  lider_responsavel: string | null
  setor: string | null
  data: string | null
  participantes_label: string | null
  n_participantes: number | null
  objetivo: string | null
  conteudo: string | null
  criado_por: string | null
  created_at: string
}

export const FORMATO_LABEL: Record<FormatoTreinamento, string> = {
  presencial: 'Presencial',
  virtual: 'Virtual',
}

export const VALIDADE_LABEL: Record<ValidadeTreinamento, string> = {
  '6_meses': 'Validade 6 meses',
  '12_meses': 'Validade 12 meses',
}

const MESES = [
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

const MESES_CURTOS = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
]

/** '2026-07-24' → '24/07/2026' (sem passar por Date, evita fuso). */
export function formatarData(iso: string | null | undefined): string {
  if (!iso) return '—'
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

/** '2026-07-24' → '2026-07' (chave ano-mês para agrupar); null quando sem data. */
export function chaveMes(iso: string | null): string | null {
  if (!iso) return null
  return iso.slice(0, 7)
}

/** '2026-07' → 'Julho de 2026' (cabeçalho do mês no plano). */
export function rotuloMes(chave: string): string {
  const [ano, mes] = chave.split('-')
  return `${MESES[Number(mes) - 1]} de ${ano}`
}

/** '2026-07' → 'jul/26' (rótulo curto das barras por mês). */
export function rotuloMesCurto(chave: string): string {
  const [ano, mes] = chave.split('-')
  return `${MESES_CURTOS[Number(mes) - 1]}/${ano.slice(2)}`
}

/** Grupo de treinamentos de um mês (plano de 6 meses). */
export interface GrupoMes {
  chave: string
  rotulo: string
  itens: Treinamento[]
}

/**
 * Ordena por `data` e agrupa por mês (chave ano-mês). Treinamentos sem data
 * entram por último no grupo "Sem data definida".
 */
export function agruparPorMes(treinamentos: Treinamento[]): GrupoMes[] {
  const ordenados = [...treinamentos].sort((a, b) =>
    (a.data ?? '9999-99-99').localeCompare(b.data ?? '9999-99-99'),
  )
  const grupos: GrupoMes[] = []
  for (const t of ordenados) {
    const chave = chaveMes(t.data) ?? 'sem-data'
    const atual = grupos[grupos.length - 1]
    if (atual?.chave === chave) {
      atual.itens.push(t)
    } else {
      grupos.push({
        chave,
        rotulo: chave === 'sem-data' ? 'Sem data definida' : rotuloMes(chave),
        itens: [t],
      })
    }
  }
  return grupos
}

/** Heurística "realizado pelo RH": líder responsável OU setor contém "RH". */
const RH_RE = /\bRH\b/i

export function realizadoPeloRh(t: Treinamento): boolean {
  return RH_RE.test(t.lider_responsavel ?? '') || RH_RE.test(t.setor ?? '')
}

/** KPIs do painel. `media` já vem formatada (pt-BR, 1 casa) ou '—'. */
export interface Kpis {
  total: number
  participantes: number
  media: string
  doRh: number
}

export function calcularKpis(treinamentos: Treinamento[]): Kpis {
  const total = treinamentos.length
  const participantes = treinamentos.reduce((soma, t) => soma + (t.n_participantes ?? 0), 0)
  const media =
    total === 0
      ? '—'
      : (participantes / total).toLocaleString('pt-BR', { maximumFractionDigits: 1 })
  const doRh = treinamentos.filter(realizadoPeloRh).length
  return { total, participantes, media, doRh }
}

/** Uma barra do gráfico horizontal em CSS: rótulo, contagem e largura em %. */
export interface BarraDado {
  rotulo: string
  valor: number
  pct: number
}

/** Contagens → barras com largura % relativa ao maior valor. */
function paraBarras(contagens: [string, number][]): BarraDado[] {
  const maior = Math.max(1, ...contagens.map(([, valor]) => valor))
  return contagens.map(([rotulo, valor]) => ({
    rotulo,
    valor,
    pct: Math.round((valor / maior) * 100),
  }))
}

/** Conta por uma chave derivada do treinamento, preservando a ordem de inserção. */
function contarPor(
  treinamentos: Treinamento[],
  chaveDe: (t: Treinamento) => string,
): [string, number][] {
  const mapa = new Map<string, number>()
  for (const t of treinamentos) {
    const chave = chaveDe(t)
    mapa.set(chave, (mapa.get(chave) ?? 0) + 1)
  }
  return [...mapa.entries()]
}

/** Barras "Treinamentos por mês" (ordem cronológica, rótulo 'jul/26'). */
export function barrasPorMes(treinamentos: Treinamento[]): BarraDado[] {
  const comData = treinamentos.filter((t) => t.data != null)
  const contagens = contarPor(comData, (t) => chaveMes(t.data) as string).sort(([a], [b]) =>
    a.localeCompare(b),
  )
  return paraBarras(contagens.map(([chave, valor]) => [rotuloMesCurto(chave), valor]))
}

/** Barras "Treinamentos por setor" (maiores primeiro). */
export function barrasPorSetor(treinamentos: Treinamento[]): BarraDado[] {
  const contagens = contarPor(treinamentos, (t) => t.setor ?? 'Sem setor')
  return paraBarras(contagens.sort(([, a], [, b]) => b - a))
}

/** Barras "Treinamentos por líder responsável" (maiores primeiro). */
export function barrasPorLider(treinamentos: Treinamento[]): BarraDado[] {
  const contagens = contarPor(treinamentos, (t) => t.lider_responsavel ?? 'Sem líder')
  return paraBarras(contagens.sort(([, a], [, b]) => b - a))
}
