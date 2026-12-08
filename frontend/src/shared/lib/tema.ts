/**
 * O TEMA DO PORTAL — claro (o de sempre) e escuro.
 *
 * O tema mora num ATRIBUTO do `<html>` (`data-tema`), e não numa classe num
 * componente React: metade da pintura do portal está em tokens CSS do `:root`
 * (`--canvas`, `--card`, `--ink`…), e é redefinindo esses tokens que a tela
 * inteira muda de cor de uma vez. Quem está fora do `AppLayout` — login,
 * denúncia, candidatura pública — herda a escolha pelo mesmo caminho, sem
 * precisar conhecer este módulo.
 *
 * O estado vive AQUI, num store de módulo, e não num `useState` dentro da
 * chave: a preferência é uma só para a página toda, e dois componentes lendo
 * `localStorage` cada um por si sairiam de sincronia no primeiro clique.
 */

export type Tema = 'claro' | 'escuro'

/**
 * A chave do `localStorage`, no mesmo prefixo da lateral encolhida.
 *
 * `localStorage`, e não `sessionStorage`: tema é preferência de quem passa o
 * dia no portal, e voltar ao claro a cada F5 é o jeito mais rápido de a pessoa
 * desistir da chave. O mesmo motivo de `brl:lateralEncolhida`.
 */
export const CHAVE_TEMA = 'brl:tema'

/** O tema do primeiro acesso. Claro, de propósito: o portal é o que já era. */
export const TEMA_PADRAO: Tema = 'claro'

/** Lê a preferência gravada. Modo privado e armazenamento bloqueado não são erro. */
export function leuTema(): Tema {
  try {
    return localStorage.getItem(CHAVE_TEMA) === 'escuro' ? 'escuro' : TEMA_PADRAO
  } catch {
    return TEMA_PADRAO
  }
}

/**
 * Pinta o documento. Escreve o atributo SEMPRE, nos dois temas, para o CSS
 * poder perguntar pelos dois (`[data-tema='claro']` existe de verdade) em vez
 * de depender da ausência do atributo.
 */
export function aplicarTema(tema: Tema): void {
  document.documentElement.dataset.tema = tema
  /*
   * `color-scheme` é o que pinta o que NÃO é nosso: barra de rolagem, caixa de
   * seleção nativa do `<select>`, calendário do `<input type=date>`. Sem ele, o
   * tema escuro fica com uma barra de rolagem branca do lado e um date picker
   * claro saindo de um campo escuro.
   */
  document.documentElement.style.colorScheme = tema === 'escuro' ? 'dark' : 'light'
}

export function salvarTema(tema: Tema): void {
  try {
    localStorage.setItem(CHAVE_TEMA, tema)
  } catch {
    // Degradação aceitável: vale a sessão e não volta no F5. Travar a tela por
    // causa de uma preferência de cor não é.
  }
}

let atual: Tema = leuTema()
const ouvintes = new Set<() => void>()

/** O tema de agora — a leitura do store. */
export function temaAtual(): Tema {
  return atual
}

/** Troca, pinta, grava e avisa quem estiver ouvindo. */
export function trocarTema(tema: Tema): void {
  atual = tema
  aplicarTema(tema)
  salvarTema(tema)
  for (const avisar of ouvintes) avisar()
}

/** Assinatura do `useSyncExternalStore`. */
export function ouvirTema(avisar: () => void): () => void {
  ouvintes.add(avisar)
  return () => ouvintes.delete(avisar)
}

/**
 * Pinta o documento com o que estiver gravado — chamado uma vez, na subida do
 * app (ver `main.tsx`).
 *
 * O `index.html` já faz isso num script inline, antes do React, para a página
 * não nascer branca e piscar para o escuro. Aqui é a rede de segurança para
 * quem monta o app fora daquele HTML: teste, Storybook, embed.
 */
export function iniciarTema(): void {
  aplicarTema(atual)
}
