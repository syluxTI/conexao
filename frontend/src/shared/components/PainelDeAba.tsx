import { useState } from 'react'
import type { ReactNode } from 'react'

interface PainelDeAbaProps<T extends string> {
  /** A aba ativa agora — normalmente o `aba` do `useState` da página. */
  ativa: T
  /**
   * A chave DESTE painel. `NoInfer` faz o TypeScript conferi-la contra o union
   * de abas: um `aba="feedbak"` vira erro de compilação, em vez de um painel
   * que nunca aparece e não reclama.
   */
  aba: NoInfer<T>
  children: ReactNode
}

/**
 * Conteúdo de uma aba, montado só quando visitado e nunca mais desmontado.
 *
 * POR QUE EXISTE
 *   O padrão `{aba === 'x' && <AbaX/>}` DESMONTA a aba a cada clique, e o React
 *   descarta todo o `useState` do que desmonta. Foi assim que se perdeu um
 *   feedback inteiro já escrito: a pessoa deu uma passada na aba "Metas" e, ao
 *   voltar, o formulário estava em branco — sem aviso e sem como recuperar.
 *
 * PREGUIÇOSO DE PROPÓSITO
 *   Montar todas as abas de uma vez resolveria o mesmo problema, mas cada aba
 *   costuma consultar no próprio mount: abrir a página passaria a fazer o
 *   trabalho de todas elas. Aqui a aba nasce na PRIMEIRA visita e, a partir daí,
 *   só se esconde.
 *
 *   Os filhos em JSX continuam sendo construídos a cada render do pai, mesmo
 *   quando este painel devolve `null`. Isso não anula a preguiça: é uma
 *   alocação de objeto, não uma montagem — nenhum efeito roda, nenhuma consulta
 *   sai.
 *
 * `hidden` E NÃO `style={{ display: 'none' }}`
 *   O atributo também tira o conteúdo da ordem de tabulação e da árvore de
 *   acessibilidade, então o leitor de tela não anuncia aba escondida e o Tab não
 *   cai dentro dela. Não acrescente `aria-hidden`: seria redundante, e viraria
 *   bug no dia em que divergisse do `hidden`.
 *
 * CUIDADO AO LEVAR PARA OUTRA TELA
 *   Com vários painéis vivos ao mesmo tempo, `id`/`htmlFor` e `name` de rádio
 *   passam a coexistir no documento. Prefixe-os por aba: dois grupos de rádio
 *   com o mesmo `name` viram um grupo só, e marcar num limpa o outro — sem erro
 *   e sem log.
 */
export function PainelDeAba<T extends string>({ ativa, aba, children }: PainelDeAbaProps<T>) {
  const ativo = aba === ativa

  // Ajuste de estado durante o render: o React reexecuta este componente antes
  // de pintar, sem efeito e sem quadro intermediário. Um `useRef` escrito no
  // render seria mais curto e menos correto sob StrictMode e modo concorrente.
  const [visitado, setVisitado] = useState(ativo)
  if (ativo && !visitado) setVisitado(true)

  // Não depende do `setVisitado` acima já ter surtido efeito.
  if (!ativo && !visitado) return null

  return (
    <div hidden={!ativo} data-aba={aba}>
      {children}
    </div>
  )
}
