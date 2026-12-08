/**
 * O FATIAMENTO DE UMA LISTA EM PÁGINAS.
 *
 * Vem para o shared pelo mesmo motivo que `ordenacaoDeTabela`: agora são dois
 * lugares — os blocos de metas do Feedback & PDI e o histórico de ausências de
 * Folgas — e o ajuste de página fora do intervalo é exatamente o tipo de regra
 * que, duplicada, diverge no primeiro conserto e vira "naquela tela funciona".
 *
 * O TAMANHO VEM DE FORA, sempre: cartão de meta e linha de tabela não cabem na
 * mesma quantidade, e um padrão aqui seria um número arbitrário valendo para
 * telas que nunca se compararam.
 */

export interface Pagina<T> {
  itens: T[]
  /** A página REALMENTE exibida: pedir a 9ª de uma lista de 2 devolve a 1ª. */
  pagina: number
  totalPaginas: number
}

/**
 * Fatia a lista para exibição paginada.
 *
 * O ajuste da página não é detalhe: a lista encolhe sozinha quando um filtro
 * muda ou quando um item migra de bloco. Sem trazer a página de volta para
 * dentro do intervalo, quem estivesse na última ficaria olhando para o vazio,
 * sem nada na tela explicando o sumiço.
 *
 * Lista vazia continua sendo UMA página, e não zero: "Página 1 de 0" é um
 * rodapé que não quer dizer nada.
 */
export function paginar<T>(itens: readonly T[], pagina: number, tamanho: number): Pagina<T> {
  const totalPaginas = Math.max(1, Math.ceil(itens.length / tamanho))
  const atual = Math.min(Math.max(1, pagina), totalPaginas)
  const inicio = (atual - 1) * tamanho
  return { itens: itens.slice(inicio, inicio + tamanho), pagina: atual, totalPaginas }
}
