import { nomeCurto } from '../../shared/lib/nomes'

export interface LinhaDoRanking {
  pesquisa_id: string
  pesquisa_nome: string
  pergunta_id: string
  pergunta_texto: string
  ordem: number
  user_id: string
  nome: string | null
  setor: string | null
  votos: number
  tem_foto: boolean
}

export interface VotadoNoPodio {
  id: string
  nome: string
  setor: string | null
  votos: number
  temFoto: boolean
  lugar: 1 | 2 | 3
}

export interface PerguntaDoRanking {
  perguntaId: string
  texto: string
  pesquisa: string
  totalDeVotos: number
  podio: VotadoNoPodio[]
}

const LUGARES = [1, 2, 3] as const

export const METAL: Record<1 | 2 | 3, string> = {
  1: 'ouro',
  2: 'prata',
  3: 'bronze',
}

export function organizarRanking(linhas: readonly LinhaDoRanking[]): PerguntaDoRanking[] {
  const porPergunta = new Map<string, LinhaDoRanking[]>()
  const ordem: string[] = []

  for (const l of linhas) {
    if (!porPergunta.has(l.pergunta_id)) {
      porPergunta.set(l.pergunta_id, [])
      ordem.push(l.pergunta_id)
    }
    porPergunta.get(l.pergunta_id)?.push(l)
  }

  return ordem
    .map((perguntaId) => {
      const todas = porPergunta.get(perguntaId) ?? []
      const ordenadas = [...todas].sort(
        (a, b) => b.votos - a.votos || (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR'),
      )
      return {
        perguntaId,
        texto: todas[0]?.pergunta_texto ?? '',
        pesquisa: todas[0]?.pesquisa_nome ?? '',
        totalDeVotos: todas.reduce((soma, l) => soma + l.votos, 0),
        podio: ordenadas.slice(0, 3).map((l, i) => ({
          id: l.user_id,
          nome: nomeCurto(l.nome) || '—',
          setor: l.setor,
          votos: l.votos,
          temFoto: l.tem_foto,
          lugar: LUGARES[i],
        })),
      }
    })
    .filter((p) => p.podio.length > 0)
}

export function ordemDoPodio(podio: readonly VotadoNoPodio[]): VotadoNoPodio[] {
  const por = (lugar: number) => podio.find((p) => p.lugar === lugar)
  return [por(2), por(1), por(3)].filter((p): p is VotadoNoPodio => p != null)
}

export function rotuloDeVotos(votos: number): string {
  return `${votos} ${votos === 1 ? 'voto' : 'votos'}`
}
