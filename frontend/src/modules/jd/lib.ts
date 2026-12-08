/** Tipos e helpers do módulo Job Description (catálogo de descrições de cargo). */

/** Meta por nível de maturidade do cargo (linha do jsonb `metas`). */
export interface Meta {
  nivel: string
  salario: string
  meta: string
}

/** Requisito de escolaridade (linha do jsonb `escolaridade`). */
export interface Escol {
  item: string
  desc: string
}

/** Linha da tabela `job_descriptions` (leitura via Supabase, RLS RH/C-Level). */
export interface JobDescription {
  id: string
  dept: string | null
  cargo: string
  missao: string | null
  perfil_comp: string | null
  perfil_tec: string | null
  metas: Meta[]
  escolaridade: Escol[]
  conhecimentos: string[]
  dia_a_dia: string[]
  anuncio: string | null
  ordem: number
  criado_por: string | null
  created_at: string
  updated_at: string
}

/** Grupo da lista lateral: um departamento e suas descrições. */
export interface GrupoDept {
  dept: string
  itens: JobDescription[]
}

/**
 * Agrupa as descrições por departamento, preservando a ordem de chegada
 * (a query já ordena por dept e cargo). Sem dept vira "Sem departamento".
 */
export function agruparPorDept(lista: JobDescription[]): GrupoDept[] {
  const grupos: GrupoDept[] = []
  const porDept = new Map<string, GrupoDept>()
  for (const jd of lista) {
    const dept = jd.dept?.trim() || 'Sem departamento'
    let grupo = porDept.get(dept)
    if (!grupo) {
      grupo = { dept, itens: [] }
      porDept.set(dept, grupo)
      grupos.push(grupo)
    }
    grupo.itens.push(jd)
  }
  return grupos
}

/**
 * Monta o texto do anúncio de vaga a partir da descrição de cargo
 * (título/missão + requisitos de escolaridade + dia a dia + conhecimentos),
 * pronto para colar em portais de vaga e redes.
 */
export function gerarAnuncio(jd: JobDescription): string {
  const blocos: string[] = []

  blocos.push(`Vaga: ${jd.cargo}${jd.dept ? ` — ${jd.dept}` : ''}`)
  if (jd.missao) blocos.push(jd.missao)

  if (jd.escolaridade.length > 0) {
    blocos.push(
      ['Requisitos', ...jd.escolaridade.map((e) => `• ${e.item}: ${e.desc}`)].join('\n'),
    )
  }
  if (jd.dia_a_dia.length > 0) {
    blocos.push(['No dia a dia', ...jd.dia_a_dia.map((item) => `• ${item}`)].join('\n'))
  }
  if (jd.conhecimentos.length > 0) {
    blocos.push(
      ['Conhecimentos e competências', ...jd.conhecimentos.map((item) => `• ${item}`)].join('\n'),
    )
  }

  return blocos.join('\n\n')
}
