/** Tipos e helpers do módulo Canal de denúncia (espelham a tabela `denuncias`). */

export type TemaDenuncia =
  | 'assedio_moral'
  | 'assedio_sexual'
  | 'discriminacao'
  | 'fraude_corrupcao'
  | 'conflito_interesses'
  | 'violacao_codigo'
  | 'saude_seguranca'
  | 'vazamento_dados'
  | 'outros'

export type StatusDenuncia = 'recebida' | 'em_apuracao' | 'concluida'

/**
 * Denúncia 100% anônima: a tabela NÃO tem coluna de identidade (sem user_id,
 * e-mail ou IP) e `created_at` é só a DATA — não há como saber quem enviou.
 */
export interface Denuncia {
  id: string
  protocolo: string
  tema: TemaDenuncia
  area: string | null
  ocorrencia_texto: string | null
  descricao: string
  status: StatusDenuncia
  resposta: string | null
  resposta_data: string | null
  created_at: string
}

/** Retorno de GET /api/denuncia/acompanhar — campos limitados (sem descrição). */
export interface DenunciaAcompanhamento {
  protocolo: string
  tema: TemaDenuncia
  status: StatusDenuncia
  created_at: string
  resposta: string | null
  resposta_data: string | null
}

/** Recibo de POST /api/denuncia — o protocolo só aparece na tela, uma única vez. */
export interface DenunciaRecibo {
  protocolo: string
  status: StatusDenuncia
  created_at: string
}

/**
 * Rótulos na redação do original. São só RÓTULO: o banco guarda a chave
 * ('assedio_moral', …), então mexer no texto não afeta denúncia já registrada
 * nem exige migration.
 *
 * A redação importa num canal de denúncia: "Discriminação" e "Discriminação ou
 * preconceito" não delimitam a mesma coisa para quem está decidindo se o que
 * viveu cabe ali, e a dúvida vira relato não enviado.
 */
export const TEMAS: Record<TemaDenuncia, string> = {
  assedio_moral: 'Assédio moral',
  assedio_sexual: 'Assédio sexual',
  discriminacao: 'Discriminação ou preconceito',
  fraude_corrupcao: 'Fraude, corrupção ou desvio de recursos',
  conflito_interesses: 'Conflito de interesses',
  violacao_codigo: 'Violação do Código de Ética ou de conduta',
  saude_seguranca: 'Segurança e saúde no trabalho',
  vazamento_dados: 'Vazamento ou uso indevido de dados',
  outros: 'Outros',
}

export const STATUS_LABEL: Record<StatusDenuncia, string> = {
  recebida: 'Recebida',
  em_apuracao: 'Em apuração',
  concluida: 'Concluída',
}

/** Mapeia o status para a variante visual do <Pill>. */
export const STATUS_PILL: Record<StatusDenuncia, 'draft' | 'rev' | 'info' | 'ok' | 'bad'> = {
  recebida: 'info',
  em_apuracao: 'rev',
  concluida: 'ok',
}

/** '2026-07-24' → '24/07/2026' (sem passar por Date, evita fuso). */
export function formatarData(iso: string | null | undefined): string {
  if (!iso) return '—'
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}
