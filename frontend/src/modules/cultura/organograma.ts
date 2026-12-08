/**
 * O organograma da BRL, no desenho do original.
 *
 * ELE NÃO É A ÁRVORE DE `gestor_id`. O original agrupa por SETOR: um cartão por
 * área, com o líder destacado, distribuídos em três colunas de C-level sob o
 * CEO. É outra pergunta — "como a empresa se organiza" em vez de "quem responde
 * a quem" — e é a que esta tela responde.
 *
 * O que vem do banco: nome, cargo e setor de cada pessoa. O resto (qual área
 * pertence a qual C-level, a cor de cada área, quem é líder) é conhecimento de
 * negócio que não está em coluna nenhuma — mora aqui, como morava no original.
 */

import { ehCargoDeCeo } from '../../shared/lib/cargos'

export interface PessoaOrganograma {
  id: string
  nome: string | null
  cargo: string | null
  setor: string | null
}

export interface AreaOrganograma {
  setor: string
  cor: string
  total: number
  lider: PessoaOrganograma | null
  membros: PessoaOrganograma[]
}

export type ChaveCLevel = 'cro' | 'cfo' | 'rh'

export interface ColunaCLevel {
  chave: ChaveCLevel
  rotulo: string
  nome: string
  areas: AreaOrganograma[]
}

export interface Organograma {
  ceo: PessoaOrganograma | null
  colunas: ColunaCLevel[]
  avulsas: AreaOrganograma[]
}

/**
 * Normaliza a grafia do setor.
 *
 * A importação de 2026 gravou "TI", "RH" e "Financeiro"; o original chamava as
 * mesmas áreas de "Tecnologia", "Recursos Humanos" e "Administrativo /
 * Financeiro". Sem unificar, a mesma área viraria dois cartões.
 */
export function normalizarSetor(setor: string | null | undefined): string {
  const l = (setor ?? '').trim().toLowerCase()
  if (l === '') return 'Outros'
  if (l.includes('level') || l.includes('diretor') || l.includes('presid')) return 'Liderança'
  if (l === 'mkt' || l.includes('market')) return 'Marketing'
  if (l.includes('comerc')) return 'Comercial'
  if (l === 'cs' || l.includes('sucesso') || l.includes('customer')) return 'Customer Success'
  if (l.includes('consultor')) return 'Consultoria'
  if (l === 'ti' || l.includes('tecnolog')) return 'Tecnologia'
  if (l.includes('evento')) return 'Eventos'
  if (l.includes('financ') || l.includes('administ')) return 'Administrativo / Financeiro'
  if (l.includes('operac') || l.includes('serviç') || l.includes('servic') || l.includes('geral')) {
    return 'Serviços Gerais'
  }
  if (l === 'rh' || l.includes('recursos')) return 'Recursos Humanos'
  return (setor ?? '').trim()
}

/** A cor do cabeçalho de cada área, como no original. */
export const SETOR_COR: Record<string, string> = {
  'Liderança': '#26356E',
  'Comercial': '#C0392B',
  'Marketing': '#E67E22',
  'Customer Success': '#4CA46A',
  'Consultoria': '#8E44AD',
  'Tecnologia': '#314898',
  'Eventos': '#16A085',
  'Administrativo / Financeiro': '#2B7A78',
  'Serviços Gerais': '#6B7280',
  'Recursos Humanos': '#D6336C',
}

/** Cinza para área que a lista acima não conhece — melhor que sumir. */
const COR_PADRAO = '#5B5F6B'

/** A ordem dos cartões. Fora desta lista, vai para o fim. */
const SETOR_ORDEM = [
  'Liderança',
  'Comercial',
  'Marketing',
  'Customer Success',
  'Consultoria',
  'Tecnologia',
  'Eventos',
  'Administrativo / Financeiro',
  'Serviços Gerais',
  'Recursos Humanos',
]

/** Qual C-level responde por cada área. */
const CLEVEL_DO_SETOR: Record<string, ChaveCLevel> = {
  'Comercial': 'cro',
  'Marketing': 'cro',
  'Customer Success': 'cro',
  'Consultoria': 'cro',
  'Eventos': 'cro',
  'Tecnologia': 'cfo',
  'Administrativo / Financeiro': 'cfo',
  'Serviços Gerais': 'cfo',
  'Recursos Humanos': 'rh',
}

const ROTULO_CLEVEL: Record<ChaveCLevel, string> = {
  cro: 'CRO · Receita e Produtos',
  cfo: 'CFO · Finanças e Operações',
  rh: 'Diretoria de RH',
}

export const ORDEM_CLEVEL = ['cro', 'cfo', 'rh'] as const

/** Cargo que lidera uma área. */
export function ehCargoDeLideranca(cargo: string | null | undefined): boolean {
  return /gerente|coordenad|diretor|head|gestor|l[íi]der|ceo|cfo|cro\b|propriet/i.test(cargo ?? '')
}

/** A qual coluna de C-level este cargo corresponde — null se não for C-level. */
function clevelDoCargo(cargo: string | null | undefined): ChaveCLevel | null {
  const c = (cargo ?? '').toLowerCase()
  if (/\bcro\b/.test(c)) return 'cro'
  if (/\bcfo\b/.test(c)) return 'cfo'
  if (/recursos humanos|\brh\b/.test(c)) return 'rh'
  return null
}

/** Família da área, para casar o cargo do líder com o setor dele. */
function familiaDoSetor(setor: string): string {
  const k = setor.toLowerCase()
  if (k.includes('market')) return 'mkt'
  if (k.includes('comerc')) return 'com'
  if (k.includes('customer') || k.includes('sucesso')) return 'cs'
  if (k.includes('consultor')) return 'cons'
  if (k.includes('tecnolog')) return 'ti'
  if (k.includes('financ') || k.includes('administ')) return 'fin'
  if (k.includes('recursos')) return 'rh'
  return k
}

/**
 * O líder é DAQUELA área, e não um líder qualquer que caiu nela.
 *
 * O Marketing tem dois coordenadores — de Arte Visual e de Marketing. Sem esta
 * checagem, o destaque do cartão sairia por ordem alfabética.
 */
export function ehChefeDoSetor(cargo: string | null | undefined, setor: string): boolean {
  if (!ehCargoDeLideranca(cargo)) return false
  const c = (cargo ?? '').toLowerCase()
  switch (familiaDoSetor(setor)) {
    case 'mkt':
      return /market|mkt/.test(c)
    case 'com':
      return /comerc/.test(c)
    case 'cs':
      return /customer|sucesso|\bcs\b/.test(c)
    case 'cons':
      return /consultor/.test(c)
    case 'ti':
      return /tecnolog|\bti\b/.test(c)
    case 'fin':
      return /financ|administ/.test(c)
    case 'rh':
      return /recursos humanos|\brh\b/.test(c)
    default:
      return false
  }
}

/** Chefe do setor, depois cargo de liderança, depois o resto — cada faixa por nome. */
function ordenarArea(pessoas: PessoaOrganograma[], setor: string): PessoaOrganograma[] {
  return [...pessoas].sort((a, b) => {
    const chefeA = ehChefeDoSetor(a.cargo, setor) ? 0 : 1
    const chefeB = ehChefeDoSetor(b.cargo, setor) ? 0 : 1
    const lidA = ehCargoDeLideranca(a.cargo) ? 0 : 1
    const lidB = ehCargoDeLideranca(b.cargo) ? 0 : 1
    return (
      chefeA - chefeB ||
      lidA - lidB ||
      (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR')
    )
  })
}

function montarArea(setor: string, pessoas: PessoaOrganograma[]): AreaOrganograma {
  const ordenadas = ordenarArea(pessoas, setor)
  const primeiro = ordenadas[0]
  const temLider = primeiro != null && ehChefeDoSetor(primeiro.cargo, setor)
  return {
    setor,
    cor: SETOR_COR[setor] ?? COR_PADRAO,
    total: ordenadas.length,
    lider: temLider ? primeiro : null,
    membros: temLider ? ordenadas.slice(1) : ordenadas,
  }
}

function ordemDoSetor(setor: string): number {
  const i = SETOR_ORDEM.indexOf(setor)
  return i < 0 ? SETOR_ORDEM.length : i
}

function escolherCeo(pessoas: PessoaOrganograma[]): PessoaOrganograma | null {
  const ceos = pessoas.filter((p) => ehCargoDeCeo(p.cargo))
  return ceos.find((p) => normalizarSetor(p.setor) === 'Liderança') ?? ceos[0] ?? null
}

export function montarOrganograma(pessoas: PessoaOrganograma[]): Organograma {
  const ceo = escolherCeo(pessoas)

  // A liderança não vira cartão de área: ela é o topo e as colunas.
  const doTopo = new Set<string>(ceo != null ? [ceo.id] : [])
  const colunas: ColunaCLevel[] = []
  for (const chave of ORDEM_CLEVEL) {
    const pessoa = pessoas.find(
      (p) =>
        !doTopo.has(p.id) &&
        normalizarSetor(p.setor) === 'Liderança' &&
        clevelDoCargo(p.cargo) === chave,
    )
    if (pessoa != null) doTopo.add(pessoa.id)
    colunas.push({ chave, rotulo: ROTULO_CLEVEL[chave], nome: pessoa?.nome ?? '—', areas: [] })
  }

  const porSetor = new Map<string, PessoaOrganograma[]>()
  for (const p of pessoas) {
    if (doTopo.has(p.id)) continue
    const setor = normalizarSetor(p.setor)
    porSetor.set(setor, [...(porSetor.get(setor) ?? []), p])
  }

  const areas = [...porSetor.entries()]
    .map(([setor, gente]) => montarArea(setor, gente))
    .sort(
      (a, b) =>
        ordemDoSetor(a.setor) - ordemDoSetor(b.setor) ||
        a.setor.localeCompare(b.setor, 'pt-BR'),
    )

  const avulsas: AreaOrganograma[] = []
  for (const area of areas) {
    const chave = CLEVEL_DO_SETOR[area.setor]
    const coluna = chave != null ? colunas.find((c) => c.chave === chave) : undefined
    if (coluna != null) coluna.areas.push(area)
    else avulsas.push(area)
  }

  return { ceo, colunas, avulsas }
}

export function totalDePessoas(org: Organograma): number {
  const emAreas = org.colunas
    .flatMap((c) => c.areas)
    .reduce((soma, a) => soma + a.total, 0)
  return (org.ceo != null ? 1 : 0) + org.colunas.filter((c) => c.nome !== '—').length + emAreas
}
