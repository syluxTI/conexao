import { nomeCurto } from '../../shared/lib/nomes'
import { CATEGORIAS } from '../../modules/destaques/lib'
import type { Categoria } from '../../modules/destaques/lib'

export interface LinhaDoDestaque {
  user_id: string
  nome: string | null
  cargo: string | null
  setor: string | null
  categoria: Categoria
  justificativa: string | null
  tem_foto: boolean
}

export interface PessoaDestacada {
  id: string
  nome: string
  cargo: string | null
  categoria: Categoria
  justificativa: string | null
  temFoto: boolean
}

function ordemDaCategoria(c: Categoria): number {
  const i = CATEGORIAS.indexOf(c)
  return i < 0 ? CATEGORIAS.length : i
}

export function organizarDestaques(linhas: LinhaDoDestaque[]): PessoaDestacada[] {
  return linhas
    .map((l) => ({
      id: l.user_id,
      nome: nomeCurto(l.nome) || '—',
      cargo: l.cargo,
      categoria: l.categoria,
      justificativa: (l.justificativa ?? '').trim() || null,
      temFoto: l.tem_foto,
    }))
    .sort(
      (a, b) =>
        ordemDaCategoria(a.categoria) - ordemDaCategoria(b.categoria) ||
        a.nome.localeCompare(b.nome, 'pt-BR'),
    )
}
