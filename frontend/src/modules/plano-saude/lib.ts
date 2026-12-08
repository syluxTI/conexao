/** Tipos e helpers do módulo Plano de saúde (espelham `plano_saude_adesao` e `plano_saude_dependente`). */

export type Vinculo = 'clt' | 'pj' | 'outro'

export type ProdutoPlano = 'bronze_regional' | 'prata_nacional_qc' | 's750_nacional_apto' | 'outro'

export type StatusAdesao = 'solicitado' | 'em_cotacao' | 'ativo' | 'recusado' | 'cancelado'

export interface Adesao {
  id: string
  user_id: string
  email: string | null
  nascimento: string | null
  celular: string | null
  vinculo: Vinculo | null
  vinculo_outro: string | null
  abertura_cnpj: string | null
  cnpj: string | null
  estado_civil: string | null
  produto: ProdutoPlano | null
  produto_outro: string | null
  confirmado: boolean
  status: StatusAdesao
  status_obs: string | null
  decidido_por: string | null
  created_at: string
  updated_at: string
}

export interface Dependente {
  id: string
  adesao_id: string
  nome: string
  parentesco: string | null
  data_nascimento: string | null
  cpf: string | null
  created_at: string
}

/** Resumo de perfil usado para exibir nome/área na visão do RH. */
export interface PerfilResumo {
  id: string
  nome: string | null
  setor: string | null
}

export const VINCULO_LABEL: Record<Vinculo, string> = {
  clt: 'CLT',
  pj: 'PJ',
  outro: 'Outro',
}

export const PRODUTO_LABEL: Record<ProdutoPlano, string> = {
  bronze_regional: 'Bronze Regional',
  prata_nacional_qc: 'Prata Nacional QC',
  s750_nacional_apto: 'S750 Nacional Apto',
  outro: 'Outro',
}

export const STATUS_LABEL: Record<StatusAdesao, string> = {
  solicitado: 'Solicitado',
  em_cotacao: 'Em cotação',
  ativo: 'Ativo',
  recusado: 'Recusado',
  cancelado: 'Cancelado',
}

/** Mapeia o status para a variante visual do <Pill>. */
export const STATUS_PILL: Record<StatusAdesao, 'draft' | 'rev' | 'info' | 'ok' | 'bad'> = {
  solicitado: 'info',
  em_cotacao: 'rev',
  ativo: 'ok',
  recusado: 'bad',
  cancelado: 'draft',
}

/** Opções de estado civil (a coluna é texto livre; o select padroniza). */
export const ESTADOS_CIVIS = [
  'Solteiro(a)',
  'Casado(a)',
  'União estável',
  'Divorciado(a)',
  'Viúvo(a)',
  'Outro',
] as const

/** Rótulo do vínculo, com a descrição livre quando "Outro". */
export function rotuloVinculo(a: Pick<Adesao, 'vinculo' | 'vinculo_outro'>): string {
  if (a.vinculo == null) return '—'
  if (a.vinculo === 'outro') return a.vinculo_outro ?? 'Outro'
  return VINCULO_LABEL[a.vinculo]
}

/** Rótulo do produto, com a descrição livre quando "Outro". */
export function rotuloProduto(a: Pick<Adesao, 'produto' | 'produto_outro'>): string {
  if (a.produto == null) return '—'
  if (a.produto === 'outro') return a.produto_outro ?? 'Outro'
  return PRODUTO_LABEL[a.produto]
}

/** '2026-07-24' → '24/07/2026' (sem passar por Date, evita fuso). null → '—'. */
export function formatarData(iso: string | null | undefined): string {
  if (!iso) return '—'
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

/** Escapa um valor de célula do CSV (separador `;`): aspas quando necessário. */
function celulaCsv(valor: string): string {
  if (/[";\r\n]/.test(valor)) return `"${valor.replace(/"/g, '""')}"`
  return valor
}

/**
 * Baixa um CSV (UTF-8 com BOM — abre certo no Excel; separador `;`).
 * `linhas` inclui o cabeçalho como primeira linha.
 */
export function baixarCsv(nomeArquivo: string, linhas: string[][]): void {
  const csv = '\ufeff' + linhas.map((l) => l.map(celulaCsv).join(';')).join('\r\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = nomeArquivo
  link.click()
  URL.revokeObjectURL(url)
}
