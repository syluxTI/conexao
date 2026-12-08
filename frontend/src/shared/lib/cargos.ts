/**
 * O que um cargo significa na estrutura da empresa.
 *
 * Mora em `shared/` porque dois módulos fazem a mesma pergunta e precisam da
 * MESMA resposta: o organograma (para pôr o CEO no topo, sozinho) e o Cadastro
 * (para não oferecê-lo como gestor). Duas cópias divergiriam em silêncio — o
 * CEO apareceria no topo E na lista de gestores, ou em nenhum dos dois.
 */

/**
 * É o cargo de quem está no topo da estrutura.
 *
 * A regra é o CARGO, não o nome: vale para quem ocupar o posto amanhã. Aceita
 * "proprietário" porque é assim que o cargo aparece no organograma do original
 * — "CEO · PROPRIETÁRIO".
 */
export function ehCargoDeCeo(cargo: string | null | undefined): boolean {
  return /\bceo\b|propriet/i.test(cargo ?? '')
}
