/**
 * Agenda do mapa do time: os eventos que o RH mantém clicando no calendário.
 *
 * OS EVENTOS VÊM DO BANCO (`agenda_eventos`, migration 0043). Aqui ficam a
 * paleta e a lista de emojis oferecidas no formulário, e as consultas sobre a
 * lista já carregada.
 *
 * Antes a agenda inteira era constante neste arquivo. Mudar um evento pedia PR
 * e deploy, e havia um prazo de validade embutido: as consultas devolviam vazio
 * fora de 2026, então o calendário esvaziaria sozinho na virada do ano.
 */

export const TIPOS_AGENDA = ['marca', 'contexto', 'rh_day'] as const
export type TipoAgenda = (typeof TIPOS_AGENDA)[number]

export const TIPO_AGENDA_LABEL: Record<TipoAgenda, string> = {
  marca: 'Evento de submarca',
  contexto: 'Data de contexto',
  rh_day: 'RH Day',
}

/**
 * Paleta oferecida ao RH — as cores das submarcas do Branding Kit 2026, mais os
 * dois tons que o calendário já usava para contexto e RH Day.
 *
 * É sugestão, não trava: a cor é gravada em hex, então uma cor nova entra sem
 * migration. A lista existe para o calendário continuar parecendo a BRL sem
 * exigir que alguém decore código hexadecimal.
 */
export const PALETA: { cor: string; nome: string }[] = [
  { cor: '#C0392B', nome: 'Iron' },
  { cor: '#2f8f57', nome: 'Salus' },
  { cor: '#E67E22', nome: 'Turbo' },
  { cor: '#314898', nome: 'Focus' },
  { cor: '#8E44AD', nome: 'Match' },
  { cor: '#C79A2E', nome: 'BRL Show' },
  { cor: '#16A085', nome: 'Experience' },
  { cor: '#D6336C', nome: 'BRL Ladies' },
  { cor: '#2E86DE', nome: 'BRL Kids' },
  { cor: '#E6B800', nome: 'RH Day' },
  { cor: '#5B5F6B', nome: 'Contexto' },
  { cor: '#26356E', nome: 'BRL Educação' },
]

export const COR_PADRAO = '#26356E'

/**
 * Emojis oferecidos, todos tirados do original (`template.html`): a lista de
 * benefícios do anúncio de vaga, as reações do blog e os marcadores do
 * calendário. Não inventamos vocabulário novo — quem usa o portal já viu estes.
 */
export const EMOJIS: string[] = [
  '✦', '🎉', '🎂', '🎄', '🏖️', '🚀', '📚', '🏥', '📈', '🧠',
  '💡', '👏', '🍽️', '💅', '📍', '🏢', '📱', '📩', '💰', '🔒',
]

export const EMOJI_PADRAO = '✦'

/** Uma linha de `agenda_eventos`. */
export interface EventoAgenda {
  id: string
  /** 'AAAA-MM-DD'. */
  data: string
  tipo: TipoAgenda
  titulo: string
  cor: string
  emoji: string
}

/** Primeiro e último dia do mês, em ISO — o intervalo que a consulta usa. */
export function intervaloDoMes(ano: number, mes: number): { inicio: string; fim: string } {
  const mm = String(mes + 1).padStart(2, '0')
  const ultimo = new Date(ano, mes + 1, 0).getDate()
  return { inicio: `${ano}-${mm}-01`, fim: `${ano}-${mm}-${String(ultimo).padStart(2, '0')}` }
}

/** O dia do mês de uma data ISO, sem passar por `Date` (que aplicaria fuso). */
export function diaDaData(iso: string): number {
  return Number(iso.slice(8, 10))
}

/** '2026-08-14' → '14 de agosto de 2026', para o título do pop-up. */
export function dataPorExtenso(iso: string, meses: readonly string[]): string {
  const [ano, mes, dia] = iso.split('-')
  return `${Number(dia)} de ${(meses[Number(mes) - 1] ?? '').toLowerCase()} de ${ano}`
}

/** O mês de uma data ISO em 1–12, sem passar por `Date` (que aplicaria fuso). */
export function mesDaData(iso: string): number {
  return Number(iso.slice(5, 7))
}

/** Eventos de um dia específico, na ordem em que devem aparecer na célula. */
export function eventosDoDia(eventos: EventoAgenda[], iso: string): EventoAgenda[] {
  return eventos.filter((e) => e.data === iso)
}

/**
 * As ausências que COBREM o dia, e não as que começam nele.
 *
 * Um recesso de 10 dias é uma linha só, com início e fim: filtrar por
 * `data_inicio === iso` mostraria a ausência no primeiro dia e deixaria os
 * outros nove com o pop-up vazio, enquanto o chip segue pintado na célula.
 * É a mesma comparação lexicográfica que o calendário usa — ISO ordena como
 * texto, então não há `Date` nem fuso no caminho.
 */
export function ausenciasDoDia<T extends { data_inicio: string; data_fim: string }>(
  ausencias: T[],
  iso: string,
): T[] {
  return ausencias.filter((a) => a.data_inicio <= iso && iso <= a.data_fim)
}

/**
 * Os aniversários que caem no dia. Compara DIA e MÊS, nunca o ano: a função do
 * banco não devolve o ano, de propósito (ver `Aniversario`).
 */
export function aniversariosDoDia<T extends { dia: number; mes: number }>(
  aniversarios: T[],
  iso: string,
): T[] {
  const dia = diaDaData(iso)
  const mes = mesDaData(iso)
  return aniversarios.filter((b) => b.dia === dia && b.mes === mes)
}

/**
 * Texto escuro ou claro em cima da cor escolhida?
 *
 * Luminância percebida (ITU-R BT.601): o olho pesa verde muito mais que azul, e
 * uma média simples dos três canais erraria justamente no amarelo do RH Day —
 * que é claro e ficaria com texto branco, ilegível.
 */
export function textoSobre(cor: string): '#fff' | '#1c2333' {
  const hex = cor.replace('#', '')
  if (hex.length !== 6) return '#fff'
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16))
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? '#1c2333' : '#fff'
}

/** Primeiro problema do formulário de evento, ou null. O backend revalida. */
export function problemaNoEvento(e: {
  data: string
  tipo: string
  titulo: string
  cor: string
}): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.data)) return 'Informe a data do evento.'
  if (!(TIPOS_AGENDA as readonly string[]).includes(e.tipo)) return 'Escolha o tipo do evento.'
  if (e.titulo.trim() === '') return 'Informe o nome do evento.'
  if (!/^#[0-9a-fA-F]{6}$/.test(e.cor)) return 'Escolha uma cor para o evento.'
  return null
}
