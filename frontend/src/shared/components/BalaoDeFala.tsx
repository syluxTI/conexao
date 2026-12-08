import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { ReactNode } from 'react'

interface BalaoDeFalaProps {
  children: ReactNode
  nome: string
  conteudo: ReactNode
  className?: string
}

const MARGEM = 8
const AFASTAMENTO = 12

interface Pouso {
  lado: 'cima' | 'baixo'
  left: number
  top: number
  setaX: number
}

export function BalaoDeFala({ children, nome, conteudo, className = 'nome-clicavel' }: BalaoDeFalaProps) {
  const [aberto, setAberto] = useState(false)
  const [pouso, setPouso] = useState<Pouso | null>(null)
  const gatilho = useRef<HTMLButtonElement>(null)
  const balao = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (!aberto) return
    const r = gatilho.current?.getBoundingClientRect()
    const caixa = balao.current
    if (r == null || caixa == null) return
    const largura = caixa.offsetWidth
    const altura = caixa.offsetHeight
    const centro = r.left + r.width / 2
    const left = Math.min(Math.max(centro - largura / 2, MARGEM), Math.max(MARGEM, window.innerWidth - largura - MARGEM))
    const cabeEmCima = r.top - AFASTAMENTO - altura >= MARGEM
    setPouso({
      lado: cabeEmCima ? 'cima' : 'baixo',
      left,
      top: cabeEmCima ? r.top - AFASTAMENTO - altura : r.bottom + AFASTAMENTO,
      setaX: centro - left,
    })
    caixa.focus({ preventScroll: true })
  }, [aberto])

  useEffect(() => {
    if (!aberto) return
    function noDocumento(e: MouseEvent) {
      const alvo = e.target as Node
      if (gatilho.current?.contains(alvo) === true) return
      if (balao.current?.contains(alvo) === true) return
      setAberto(false)
    }
    function naTecla(e: KeyboardEvent) {
      if (e.key === 'Escape') setAberto(false)
    }
    function fechar() {
      setAberto(false)
    }
    document.addEventListener('mousedown', noDocumento)
    document.addEventListener('keydown', naTecla)
    window.addEventListener('scroll', fechar, true)
    window.addEventListener('resize', fechar)
    return () => {
      document.removeEventListener('mousedown', noDocumento)
      document.removeEventListener('keydown', naTecla)
      window.removeEventListener('scroll', fechar, true)
      window.removeEventListener('resize', fechar)
    }
  }, [aberto])

  return (
    <>
      <button
        ref={gatilho}
        type="button"
        className={className}
        aria-haspopup="dialog"
        aria-expanded={aberto}
        onClick={() => setAberto((a) => !a)}
      >
        {children}
      </button>

      {aberto &&
        createPortal(
          <div
            ref={balao}
            className={`balao-fala ${pouso?.lado ?? 'cima'}`}
            role="dialog"
            aria-label={nome}
            tabIndex={-1}
            style={{
              left: pouso?.left ?? 0,
              top: pouso?.top ?? 0,
              visibility: pouso == null ? 'hidden' : undefined,
              ['--seta-x' as string]: `${pouso?.setaX ?? 0}px`,
            }}
          >
            <button
              type="button"
              className="balao-fala-fechar"
              aria-label="Fechar"
              onClick={() => setAberto(false)}
            >
              ×
            </button>
            {conteudo}
          </div>,
          document.body,
        )}
    </>
  )
}
