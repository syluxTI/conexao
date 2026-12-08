import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { ReactNode } from 'react'

export interface OpcaoDoBalao {
  chave: string
  label: string
  descricao?: string
  icone?: ReactNode
}

interface BalaoDeAcoesProps {
  children: ReactNode
  nome: string
  opcoes: readonly OpcaoDoBalao[]
  aoEscolher: (chave: string) => void
  titulo?: string
  disabled?: boolean
  title?: string
  className?: string
}

const LARGURA = 236
const ALTURA_ESTIMADA = 120
const MARGEM = 8
const AFASTAMENTO = 10

interface Pouso {
  lado: 'baixo' | 'cima'
  left: number
  top?: number
  bottom?: number
  setaX: number
}

function pousoPara(r: DOMRect): Pouso {
  const centro = r.left + r.width / 2
  const left = Math.min(Math.max(centro - LARGURA / 2, MARGEM), window.innerWidth - LARGURA - MARGEM)
  const setaX = centro - left
  const cabeEmbaixo = r.bottom + AFASTAMENTO + ALTURA_ESTIMADA <= window.innerHeight
  return cabeEmbaixo
    ? { lado: 'baixo', left, top: r.bottom + AFASTAMENTO, setaX }
    : { lado: 'cima', left, bottom: window.innerHeight - r.top + AFASTAMENTO, setaX }
}

export function BalaoDeAcoes({
  children,
  nome,
  opcoes,
  aoEscolher,
  titulo,
  disabled = false,
  title,
  className = 'btn-sm btn-ap',
}: BalaoDeAcoesProps) {
  const [aberto, setAberto] = useState(false)
  const [pouso, setPouso] = useState<Pouso | null>(null)
  const gatilho = useRef<HTMLButtonElement>(null)
  const balao = useRef<HTMLDivElement>(null)
  const idDoTitulo = useId()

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
    function aoRolar() {
      setAberto(false)
    }
    document.addEventListener('mousedown', noDocumento)
    document.addEventListener('keydown', naTecla)
    window.addEventListener('scroll', aoRolar, true)
    window.addEventListener('resize', aoRolar)
    return () => {
      document.removeEventListener('mousedown', noDocumento)
      document.removeEventListener('keydown', naTecla)
      window.removeEventListener('scroll', aoRolar, true)
      window.removeEventListener('resize', aoRolar)
    }
  }, [aberto])

  function abrir() {
    const r = gatilho.current?.getBoundingClientRect()
    if (r != null) setPouso(pousoPara(r))
    setAberto(true)
  }

  function escolher(chave: string) {
    setAberto(false)
    aoEscolher(chave)
  }

  return (
    <>
      <button
        ref={gatilho}
        type="button"
        className={className}
        disabled={disabled}
        title={title}
        aria-haspopup="menu"
        aria-expanded={aberto}
        aria-label={nome}
        onClick={() => (aberto ? setAberto(false) : abrir())}
      >
        {children}
      </button>

      {aberto &&
        pouso != null &&
        createPortal(
          <div
            ref={balao}
            className={`balao-acoes ${pouso.lado}`}
            role="menu"
            aria-label={nome}
            style={{
              left: pouso.left,
              top: pouso.top,
              bottom: pouso.bottom,
              ['--seta-x' as string]: `${pouso.setaX}px`,
            }}
          >
            {titulo != null && (
              <div id={idDoTitulo} className="balao-acoes-titulo">
                {titulo}
              </div>
            )}
            {opcoes.map((o) => (
              <button
                key={o.chave}
                type="button"
                role="menuitem"
                className="balao-acoes-opcao"
                onClick={() => escolher(o.chave)}
              >
                {o.icone}
                <span>
                  {o.label}
                  {o.descricao != null && <small>{o.descricao}</small>}
                </span>
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  )
}
