/**
 * O CICLO DE CLIQUES no cabeçalho de uma tabela ordenável.
 *
 * Sai de dentro de um módulo e vem para cá porque agora são DUAS tabelas — o
 * histórico de Diárias e a folha de pagamentos — e o ciclo tem que ser o mesmo
 * nas duas. Duplicado, ele divergiria no primeiro ajuste: uma tabela ganharia
 * um terceiro estado, ou deixaria de zerar ao trocar de coluna, e quem usa as
 * duas levaria a diferença como defeito.
 *
 * Genérico na COLUNA de propósito: cada tabela tem o seu vocabulário de
 * colunas, e é o `<C extends string>` que impede uma coluna da folha de ser
 * aceita onde se espera uma do histórico.
 */

export type Direcao = 'asc' | 'desc'

export interface OrdemDe<C extends string> {
  coluna: C
  direcao: Direcao
}

/**
 * A ordem depois de mais um clique no cabeçalho.
 *
 * Ciclo de DOIS estados: crescente, decrescente, crescente… Um terceiro estado
 * "sem ordem" existiria só para ser encontrado por acidente — quem clica duas
 * vezes quer inverter, não desligar. Clicar em outra coluna zera tudo e começa
 * de novo em crescente: a ordem é uma só na tabela inteira.
 */
export function proximaOrdem<C extends string>(
  atual: OrdemDe<C> | null,
  coluna: C,
): OrdemDe<C> {
  if (atual != null && atual.coluna === coluna && atual.direcao === 'asc') {
    return { coluna, direcao: 'desc' }
  }
  return { coluna, direcao: 'asc' }
}

/**
 * Sem acento, sem caixa e com um espaço só entre as palavras — o texto como a
 * busca o compara, dos dois lados.
 *
 * O espaço importa mais do que parece: `formatarBRL` usa
 * `toLocaleString('pt-BR')`, que separa o "R$" do número com ESPAÇO
 * NÃO-QUEBRÁVEL. Quem busca "R$ 125" digita o espaço comum do teclado, e sem
 * esta normalização não acharia nada — o mesmo tropeço que os testes de
 * `formatarBRL` já documentam.
 */
export function canon(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * As linhas em que a coluna escolhida contém o texto buscado.
 *
 * Busca vazia (ou só espaço) devolve tudo: campo em branco não é filtro. A
 * comparação é por PEDAÇO, e não por começo — "almox" tem que achar
 * "Almoxarifado", e ninguém digita o nome inteiro de um setor.
 *
 * Genérica na LINHA e na COLUNA: quem chama entrega a função que diz o que
 * aquela célula mostra, e é só nisso que as duas tabelas diferem.
 */
export function filtrarPorTexto<L, C>(
  linhas: readonly L[],
  coluna: C,
  busca: string,
  textoVisivel: (linha: L, coluna: C) => string,
): L[] {
  const procurado = canon(busca)
  if (procurado === '') return [...linhas]
  return linhas.filter((l) => canon(textoVisivel(l, coluna)).includes(procurado))
}

/**
 * O rótulo da direção que está valendo — o texto da bolha do cabeçalho.
 *
 * Vazio quando a coluna não ordena nada, e o `Tooltip` trata vazio como "não
 * desenha bolha": prometer "crescente" onde ainda não há ordem seria descrever
 * o PRÓXIMO clique, não o estado atual.
 */
export function rotuloDaDirecao<C extends string>(
  ordem: OrdemDe<C> | null,
  coluna: C,
): string {
  if (ordem == null || ordem.coluna !== coluna) return ''
  return ordem.direcao === 'asc' ? 'Crescente' : 'Decrescente'
}
