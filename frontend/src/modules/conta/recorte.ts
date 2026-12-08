/**
 * A matemática do recorte da foto de perfil.
 *
 * O modelo é um só: a imagem é desenhada com `escala` a partir do ponto
 * `deslocamento` (x, y), medido em pixels de TELA, com a origem no canto do
 * quadrado de recorte. Como o deslocamento é sempre ≤ 0, ele diz "quanto da
 * imagem ficou para fora, à esquerda e acima".
 *
 * Fica fora do componente porque é o que decide se sobra buraco branco na foto
 * de alguém — e isso se verifica com teste, não arrastando o mouse.
 */

export interface Deslocamento {
  x: number
  y: number
}

/**
 * A menor escala que ainda COBRE o quadrado — o `object-fit: cover` na mão.
 *
 * É o piso do zoom: abaixo dela a imagem não alcança uma das bordas e o recorte
 * sairia com faixa vazia. Imagem menor que o quadrado é ampliada, pelo mesmo
 * motivo; melhor uma foto pixelada do que uma foto com buraco.
 */
export function escalaMinima(largura: number, altura: number, lado: number): number {
  if (largura <= 0 || altura <= 0) return 1
  return Math.max(lado / largura, lado / altura)
}

/**
 * Prende o arrasto ao que a imagem cobre.
 *
 * O curso de cada eixo é `tamanho na tela − lado do quadrado`. Quando o eixo não
 * tem folga (o caso comum: na escala mínima um dos lados casa exatamente), o
 * curso é zero e o eixo trava — daí o `Math.min(0, …)`, sem o qual um curso
 * negativo inverteria os limites e deixaria a imagem escapar.
 */
export function limitarDeslocamento(
  d: Deslocamento,
  largura: number,
  altura: number,
  escala: number,
  lado: number,
): Deslocamento {
  const minX = Math.min(0, lado - largura * escala)
  const minY = Math.min(0, lado - altura * escala)
  return {
    x: Math.min(0, Math.max(minX, d.x)),
    y: Math.min(0, Math.max(minY, d.y)),
  }
}

/** O quadrado da imagem ORIGINAL que aparece dentro do recorte. */
export function areaFonte(
  d: Deslocamento,
  escala: number,
  lado: number,
): { sx: number; sy: number; tamanho: number } {
  // O `+ 0` normaliza o -0 que sai de `-0 / escala`. Para o canvas dá no mesmo,
  // mas -0 vazando de um helper de matemática é ruído que confunde na leitura.
  return { sx: -d.x / escala + 0, sy: -d.y / escala + 0, tamanho: lado / escala }
}
