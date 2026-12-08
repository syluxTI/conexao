import type { ReactNode } from 'react'

interface TooltipProps {
  /**
   * A dica. VAZIA não desenha nada: quem chama passa o estado atual sem
   * precisar de um `&&` antes do componente, e o `undefined` de um estado que
   * ainda não existe não vira bolha em branco.
   */
  texto: string
  /** O que a dica descreve — um botão, um selo, um número truncado. */
  children: ReactNode
  /**
   * Para que lado a bolha abre. `baixo` é o padrão porque o caso comum é
   * cabeçalho de tabela e topo de card, onde `cima` sairia do cartão.
   */
  posicao?: 'cima' | 'baixo'
}

/**
 * Dica flutuante em torno de um gatilho — aparece no hover e no foco.
 *
 * O QUE ELA NÃO É: um `title`. O `title` nativo demora ~1s, não abre no foco de
 * teclado, não estiliza e no celular não existe. Esta abre na hora e segue a
 * paleta do portal.
 *
 * A BOLHA É `aria-hidden` DE PROPÓSITO. Quem usa leitor de tela já ouve a mesma
 * informação pelo próprio gatilho (o `aria-sort` de um cabeçalho que ordena, o
 * rótulo de um botão), e um `aria-describedby` aqui faria a frase ser lida duas
 * vezes. Por isso a regra de uso: a dica REPETE em imagem o que o elemento já
 * diz em texto acessível — nunca acrescenta informação que só o mouse alcança.
 *
 * Só CSS, sem estado nem posicionamento em JS: a bolha vive no DOM o tempo todo
 * e o `:hover`/`:focus-within` do embrulho a revela. Isso a prende ao gatilho,
 * então perto da borda da janela ela pode ser cortada — para menu ou popover que
 * precise escapar do recorte, o caminho é outro componente, não este.
 */
export function Tooltip({ texto, children, posicao = 'baixo' }: TooltipProps) {
  if (texto === '') return <>{children}</>
  return (
    <span className={`tt tt-${posicao}`}>
      {children}
      <span className="tt-bolha" aria-hidden="true">
        {texto}
      </span>
    </span>
  )
}
