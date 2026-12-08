import { Suspense, lazy } from 'react'
import { Esqueleto, GrupoDeEsqueleto } from '../../shared/components'
import type { DocBlog } from './conteudo'

/**
 * O editor rico, carregado SOB DEMANDA.
 *
 * O `lazy` aqui é a primeira vez que o repositório usa divisão de código, e é
 * por um motivo concreto: a assimetria do módulo. Quem LÊ o feed é a empresa
 * inteira; quem ESCREVE é só o RH, na aba "Nova postagem". O ProseMirror pesa
 * mais de 100 kB comprimido, e sem esta fronteira todo colaborador baixaria um
 * editor que nunca vai abrir.
 *
 * A renderização do post (`ConteudoRender`) fica FORA deste limite de propósito
 * — ela é um walker de ~200 linhas sem dependência, e é o que o leitor precisa.
 */
const Interno = lazy(() => import('./EditorRicoInterno'))

export interface EditorRicoProps {
  /** Documento atual. `null` começa em branco. */
  valor: DocBlog | null
  aoMudar: (doc: DocBlog) => void
  /** path → URL assinada, para as imagens já gravadas aparecerem na edição. */
  urls: Record<string, string>
  aoAvisar: (msg: string) => void
}

/**
 * A BARRA DE FERRAMENTAS E A FOLHA, enquanto o editor não chega.
 *
 * Aqui não é o banco que demora: é o `lazy()` buscando o pedaço do TipTap, que
 * fica fora do bundle de propósito. A frase no lugar dele fazia o formulário de
 * nova postagem nascer com uma linha e crescer meia tela quando o chunk caía —
 * o mesmo salto de layout que o esqueleto existe para evitar.
 */
function EsqueletoDoEditor() {
  return (
    <GrupoDeEsqueleto rotulo="Carregando o editor…" className="skel-pilha">
      <Esqueleto altura={38} radius={10} />
      <Esqueleto altura={220} radius={10} />
    </GrupoDeEsqueleto>
  )
}

export function EditorRico(props: EditorRicoProps) {
  return (
    <Suspense fallback={<EsqueletoDoEditor />}>
      <Interno {...props} />
    </Suspense>
  )
}
