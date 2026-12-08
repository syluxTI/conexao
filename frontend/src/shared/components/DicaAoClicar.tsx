import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'

interface DicaAoClicarProps {
  /** O que o botão diz — "Ver item", "Ver motivo". */
  rotulo: ReactNode
  /** O conteúdo que a bolha mostra ao abrir. Vazio não desenha botão: só o travessão. */
  texto: string
  /** Para que lado a bolha abre. `baixo` é o padrão, como no `Tooltip`. */
  posicao?: 'cima' | 'baixo'
}

/**
 * UM BOTÃO QUE ABRE UMA BOLHA AO CLICAR (04/11/2026) — pedido para a coluna
 * "Item" das solicitações de compra: o texto do item sai da célula e passa a
 * aparecer numa bolha, sob demanda.
 *
 * NÃO É O `Tooltip`, e a diferença é o que está dentro. O `Tooltip` REPETE em
 * imagem o que o gatilho já diz em texto acessível, e por isso a bolha dele é
 * `aria-hidden` e só CSS. Aqui a bolha é a ÚNICA cópia do conteúdo — o botão
 * diz "Ver item", não o item —, então ela precisa existir para o leitor de
 * tela também: nasce só quando abre, com `role="tooltip"`, e o botão a aponta
 * por `aria-describedby` e anuncia o estado por `aria-expanded`.
 *
 * ABRE NO CLIQUE, e não no hover: o pedido foi esse, e faz sentido numa tabela
 * em que passar o mouse por cima de vinte linhas abriria vinte bolhas. Fecha
 * no segundo clique, no Esc e no clique fora. Reaproveita o desenho do
 * `Tooltip` (`.tt`, `.tt-bolha`) com a classe `.tt-aberta`, que força a bolha
 * visível e a deixa quebrar linha — um item de compra pode ter uma frase.
 */
export function DicaAoClicar({ rotulo, texto, posicao = 'baixo' }: DicaAoClicarProps) {
  const [aberta, setAberta] = useState(false)
  const embrulho = useRef<HTMLSpanElement>(null)
  const id = useId()

  useEffect(() => {
    if (!aberta) return
    function noDocumento(e: MouseEvent) {
      if (embrulho.current?.contains(e.target as Node) === true) return
      setAberta(false)
    }
    function naTecla(e: KeyboardEvent) {
      if (e.key === 'Escape') setAberta(false)
    }
    document.addEventListener('mousedown', noDocumento)
    document.addEventListener('keydown', naTecla)
    return () => {
      document.removeEventListener('mousedown', noDocumento)
      document.removeEventListener('keydown', naTecla)
    }
  }, [aberta])

  if (texto.trim() === '') return <>—</>

  return (
    <span ref={embrulho} className={`tt tt-${posicao} tt-clique${aberta ? ' tt-aberta' : ''}`}>
      <button
        type="button"
        /* As classes do `SmallButton` neutro — o mesmo botão pequeno das
           tabelas, sem passar pelo componente para poder apontar a bolha. */
        className="btn-sm btn-nt"
        aria-expanded={aberta}
        aria-describedby={aberta ? id : undefined}
        onClick={() => setAberta((v) => !v)}
      >
        {rotulo}
      </button>
      {aberta && (
        <span id={id} role="tooltip" className="tt-bolha">
          {texto}
        </span>
      )}
    </span>
  )
}
