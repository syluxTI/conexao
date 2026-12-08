/**
 * Kanban do RH (0116) — o quadro de controle de demandas. Tipos e regras puras
 * da tela; quem grava é o backend (`/api/kanban`, só o RH).
 */

export interface KanbanColuna {
  id: string
  nome: string
  /** '#RRGGBB' — o check da 0116 garante o formato. */
  cor: string
  posicao: number
  /** A coluna para onde o "concluir" manda o cartão. Uma só, sempre a última. */
  concluidos: boolean
}

export interface KanbanCartao {
  id: string
  coluna_id: string
  titulo: string
  descricao: string | null
  /** 'AAAA-MM-DD' ou null. */
  vencimento: string | null
  posicao: number
  concluido_em: string | null
}

export interface KanbanQuadro {
  colunas: KanbanColuna[]
  cartoes: KanbanCartao[]
}

/** As cores oferecidas a uma coluna — as cinco do protótipo e mais três. */
export const CORES_DE_COLUNA: { cor: string; nome: string }[] = [
  { cor: '#C0392B', nome: 'Vermelho' },
  { cor: '#E67E22', nome: 'Laranja' },
  { cor: '#C79A2E', nome: 'Amarelo' },
  { cor: '#2F8F57', nome: 'Verde' },
  { cor: '#16A085', nome: 'Verde-água' },
  { cor: '#2A4E8C', nome: 'Azul' },
  { cor: '#8E44AD', nome: 'Roxo' },
  { cor: '#5B6472', nome: 'Cinza' },
]

/** Os cartões de uma coluna, na ordem do quadro. */
export function cartoesDaColuna(quadro: KanbanQuadro, colunaId: string): KanbanCartao[] {
  return quadro.cartoes
    .filter((c) => c.coluna_id === colunaId)
    .sort((a, b) => a.posicao - b.posicao)
}

/**
 * O quadro com o cartão já na coluna e na posição de destino — o mesmo que o
 * backend faz em `posicionar`. A tela aplica isto ANTES da resposta, para o
 * cartão não voltar ao lugar antigo durante o arrastar; se o servidor recusar,
 * a tela recarrega o quadro e a verdade volta.
 */
export function moverNoQuadro(
  quadro: KanbanQuadro,
  cartaoId: string,
  colunaId: string,
  indice: number | null,
): KanbanQuadro {
  const cartao = quadro.cartoes.find((c) => c.id === cartaoId)
  const destino = quadro.colunas.find((c) => c.id === colunaId)
  if (cartao == null || destino == null) return quadro

  const outros = cartoesDaColuna(quadro, colunaId).filter((c) => c.id !== cartaoId)
  const alvo = indice == null ? outros.length : Math.min(Math.max(indice, 0), outros.length)
  const ordem = [...outros.slice(0, alvo), cartao, ...outros.slice(alvo)]
  const novaPosicao = new Map(ordem.map((c, i) => [c.id, i]))

  const concluidoEm = destino.concluidos
    ? cartao.coluna_id === colunaId && cartao.concluido_em != null
      ? cartao.concluido_em
      : new Date().toISOString()
    : null

  return {
    ...quadro,
    cartoes: quadro.cartoes.map((c) => {
      if (c.id === cartaoId) {
        return { ...c, coluna_id: colunaId, posicao: alvo, concluido_em: concluidoEm }
      }
      const p = novaPosicao.get(c.id)
      return p == null ? c : { ...c, posicao: p }
    }),
  }
}

/** 'AAAA-MM-DD' de hoje, no fuso do navegador — o dia de quem olha o quadro. */
export function hojeLocalIso(agora: Date = new Date()): string {
  const m = String(agora.getMonth() + 1).padStart(2, '0')
  const d = String(agora.getDate()).padStart(2, '0')
  return `${agora.getFullYear()}-${m}-${d}`
}

export type SituacaoDoVencimento = 'vencido' | 'hoje' | 'proximo' | 'futuro' | 'concluido'

/** Dias corridos de `de` até `ate` (datas ISO, sem fuso). */
function diasEntre(de: string, ate: string): number {
  const [y1, m1, d1] = de.split('-').map(Number)
  const [y2, m2, d2] = ate.split('-').map(Number)
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000)
}

/**
 * Como o vencimento deve chamar atenção. Cartão concluído não está atrasado,
 * seja qual for a data — o prazo já foi cumprido ou deixou de importar.
 * "Próximo" é até dois dias: o bastante para ainda dar tempo.
 */
export function situacaoDoVencimento(
  cartao: Pick<KanbanCartao, 'vencimento' | 'concluido_em'>,
  hoje: string,
): SituacaoDoVencimento | null {
  if (cartao.vencimento == null) return null
  if (cartao.concluido_em != null) return 'concluido'
  const dias = diasEntre(hoje, cartao.vencimento)
  if (dias < 0) return 'vencido'
  if (dias === 0) return 'hoje'
  if (dias <= 2) return 'proximo'
  return 'futuro'
}

/** O texto da etiqueta de vencimento: "Venceu 05/10", "Vence hoje", "Vence 12/10". */
export function rotuloDoVencimento(vencimento: string, situacao: SituacaoDoVencimento): string {
  const [, m, d] = vencimento.split('-')
  const data = `${d}/${m}`
  if (situacao === 'vencido') return `Venceu ${data}`
  if (situacao === 'hoje') return 'Vence hoje'
  return `Vence ${data}`
}
