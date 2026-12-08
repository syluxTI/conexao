import { agruparPorDept } from './lib'
import { pessoasPorArea, pessoasPorCargo } from './pessoasDoCargo'
import type { JobDescription } from './lib'
import type { PessoaDoCargo } from './pessoasDoCargo'

export type BlocoPdf =
  | { tipo: 'capa'; titulo: string; sub: string }
  | { tipo: 'secao'; texto: string }
  | { tipo: 'faixa'; dept: string; nomes: string[]; contagem: string }
  | { tipo: 'cargo'; texto: string }
  | { tipo: 'chips'; nomes: string[] }
  | { tipo: 'vazio'; texto: string }
  | { tipo: 'rotulo'; texto: string }
  | { tipo: 'paragrafo'; texto: string; italico?: boolean }
  | { tipo: 'lista'; itens: string[] }
  | { tipo: 'tabela'; cabecalho: string[]; linhas: string[][] }

export interface DadosDoCatalogo {
  catalogo: readonly JobDescription[]
  pessoas: readonly PessoaDoCargo[]
  hojeIso: string
}

function nomeDe(p: PessoaDoCargo): string {
  return (p.nome ?? '').trim() || 'Sem nome'
}

function contagem(n: number): string {
  return `${n} ${n === 1 ? 'colaborador' : 'colaboradores'}`
}

function limpos(itens: readonly string[]): string[] {
  return itens.map((i) => i.trim()).filter((i) => i !== '')
}

export function blocosDoCatalogo({ catalogo, pessoas, hojeIso }: DadosDoCatalogo): BlocoPdf[] {
  const porCargo = pessoasPorCargo(catalogo, pessoas)
  const areas = pessoasPorArea(catalogo, pessoas)
  const grupos = agruparPorDept([...catalogo])

  const blocos: BlocoPdf[] = [
    {
      tipo: 'capa',
      titulo: 'Job Description · BRL Educação',
      sub: `Catálogo completo de descrições de cargo — ${catalogo.length} cargos em ${grupos.length} áreas · ${hojeIso}`,
    },
    { tipo: 'secao', texto: 'Quem trabalha em cada área' },
  ]

  for (const area of areas) {
    blocos.push({
      tipo: 'faixa',
      dept: area.dept,
      nomes: area.pessoas.map(nomeDe),
      contagem: contagem(area.pessoas.length),
    })
  }

  for (const grupo of grupos) {
    blocos.push({ tipo: 'secao', texto: grupo.dept })
    const daArea = areas.find((a) => a.dept === grupo.dept)?.pessoas ?? []
    blocos.push({
      tipo: 'faixa',
      dept: grupo.dept,
      nomes: daArea.map(nomeDe),
      contagem: contagem(daArea.length),
    })

    for (const jd of grupo.itens) {
      blocos.push({ tipo: 'cargo', texto: jd.cargo })

      const ocupantes = porCargo[jd.id] ?? []
      blocos.push(
        ocupantes.length === 0
          ? { tipo: 'vazio', texto: 'Nenhum colaborador neste cargo hoje.' }
          : { tipo: 'chips', nomes: ocupantes.map(nomeDe) },
      )

      const missao = jd.missao?.trim()
      if (missao) blocos.push({ tipo: 'paragrafo', texto: missao, italico: true })

      const comp = jd.perfil_comp?.trim()
      if (comp) {
        blocos.push({ tipo: 'rotulo', texto: 'Perfil comportamental' })
        blocos.push({ tipo: 'paragrafo', texto: comp })
      }

      const tec = jd.perfil_tec?.trim()
      if (tec) {
        blocos.push({ tipo: 'rotulo', texto: 'Perfil técnico' })
        blocos.push({ tipo: 'paragrafo', texto: tec })
      }

      if (jd.metas.length > 0) {
        blocos.push({ tipo: 'rotulo', texto: 'Metas por nível' })
        blocos.push({
          tipo: 'tabela',
          cabecalho: ['Nível', 'Salário', 'Meta'],
          linhas: jd.metas.map((m) => [m.nivel, m.salario, m.meta]),
        })
      }

      if (jd.escolaridade.length > 0) {
        blocos.push({ tipo: 'rotulo', texto: 'Escolaridade' })
        blocos.push({
          tipo: 'lista',
          itens: jd.escolaridade.map((e) => `${e.item}: ${e.desc}`),
        })
      }

      const conhecimentos = limpos(jd.conhecimentos)
      if (conhecimentos.length > 0) {
        blocos.push({ tipo: 'rotulo', texto: 'Conhecimentos e competências' })
        blocos.push({ tipo: 'lista', itens: conhecimentos })
      }

      const diaADia = limpos(jd.dia_a_dia)
      if (diaADia.length > 0) {
        blocos.push({ tipo: 'rotulo', texto: 'No dia a dia' })
        blocos.push({ tipo: 'lista', itens: diaADia })
      }
    }
  }

  return blocos
}
