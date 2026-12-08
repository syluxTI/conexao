/**
 * Tipos e constantes do módulo Documentos (cofre institucional, RH/C-Level).
 * `Documento` espelha a tabela genérica `documentos` (todas as categorias
 * EXCETO 'cultura', que pertence ao módulo Cultura organizacional).
 */

export interface Documento {
  id: string
  titulo: string
  descricao: string | null
  categoria: string
  chave: string | null
  arquivo_path: string | null
  arquivo_nome: string | null
  ordem: number
  criado_por: string | null
  created_at: string
}

/** Categorias do cofre (select do formulário) — 'cultura' fica de fora. */
export const CATEGORIAS = ['Institucional', 'Formulários', 'Modelos', 'Contratos', 'Outros'] as const

/** '2026-07-24' (ou ISO com hora) → '24/07/2026' (sem passar por Date, evita fuso). */
export function formatarData(iso: string | null | undefined): string {
  if (!iso) return '—'
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}
