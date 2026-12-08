import { mesesCompletos } from '../../shared/lib/datas'
import { ANOS_DO_TOPO, MARCOS, NIVEL_ZERO } from './conteudo'

export const MESES_DO_TOPO = ANOS_DO_TOPO * 12

export interface PessoaDoCronograma {
  id: string
  nome: string | null
  cargo: string | null
  setor: string | null
  admissao: string | null
  fotoUrl: string | null
}

export interface LinhaDoRanking {
  id: string
  posicao: number
  nome: string
  cargo: string
  area: string
  admissao: string | null
  meses: number
  anos: number
  nivel: number
  nomeDoNivel: string
  percentual: number
  fotoUrl: string | null
  iniciais: string
}

export function iniciaisDe(nome: string | null): string {
  const partes = (nome ?? '').trim().split(/\s+/).filter(Boolean)
  if (partes.length === 0) return '?'
  const primeira = partes[0][0] ?? ''
  const ultima = partes.length > 1 ? (partes[partes.length - 1][0] ?? '') : ''
  return (primeira + ultima).toUpperCase()
}

export function nivelDeMeses(meses: number): number {
  return Math.min(Math.floor(meses / 12), ANOS_DO_TOPO)
}

export function nomeDoNivel(nivel: number): string {
  if (nivel <= 0) return NIVEL_ZERO
  return MARCOS[Math.min(nivel, ANOS_DO_TOPO) - 1].nome
}

export function percentualDoTopo(meses: number): number {
  if (meses <= 0) return 0
  return Math.min(100, Math.round((meses / MESES_DO_TOPO) * 1000) / 10)
}

export function tempoPorExtenso(meses: number): string {
  if (meses <= 0) return 'menos de um mês'
  const anos = Math.floor(meses / 12)
  const resto = meses % 12
  const parteAnos = anos === 1 ? '1 ano' : `${anos} anos`
  const parteMeses = resto === 1 ? '1 mês' : `${resto} meses`
  if (anos === 0) return parteMeses
  if (resto === 0) return parteAnos
  return `${parteAnos} e ${parteMeses}`
}

export function montarRanking(
  pessoas: PessoaDoCronograma[],
  hojeIso: string,
): LinhaDoRanking[] {
  const medidas = pessoas.map((p) => {
    const meses =
      p.admissao == null || p.admissao === '' || p.admissao > hojeIso
        ? 0
        : mesesCompletos(p.admissao, hojeIso)
    const nivel = nivelDeMeses(meses)
    return {
      id: p.id,
      nome: (p.nome ?? '').trim() === '' ? 'Sem nome' : (p.nome as string).trim(),
      cargo: (p.cargo ?? '').trim() === '' ? '—' : (p.cargo as string).trim(),
      area: (p.setor ?? '').trim() === '' ? '—' : (p.setor as string).trim(),
      admissao: p.admissao,
      meses,
      anos: Math.floor(meses / 12),
      nivel,
      nomeDoNivel: nomeDoNivel(nivel),
      percentual: percentualDoTopo(meses),
      fotoUrl: p.fotoUrl,
      iniciais: iniciaisDe(p.nome),
    }
  })

  const semData = medidas.filter((m) => m.admissao == null || m.admissao === '')
  const comData = medidas.filter((m) => m.admissao != null && m.admissao !== '')

  comData.sort((a, b) => b.meses - a.meses || a.nome.localeCompare(b.nome, 'pt-BR'))
  semData.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))

  return [...comData, ...semData].map((m, i) => ({ ...m, posicao: i + 1 }))
}

export function podioDoRanking(linhas: LinhaDoRanking[]): LinhaDoRanking[] {
  return linhas.filter((l) => l.meses > 0).slice(0, 3)
}

export function filtrarRanking(linhas: LinhaDoRanking[], busca: string): LinhaDoRanking[] {
  const termo = busca.trim().toLowerCase()
  if (termo === '') return linhas
  return linhas.filter((l) =>
    `${l.nome} ${l.cargo} ${l.area} ${l.nomeDoNivel}`.toLowerCase().includes(termo),
  )
}
