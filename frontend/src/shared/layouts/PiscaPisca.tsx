import { useEffect, useRef, useState } from 'react'

const CORES = ['#ff4040', '#ffd23b', '#38d16a', '#3d8bff', '#ff6fd8']
const ALTURA = 60
const CENTRO = 30
const RAIO = 33
const VOLTAS_MAX = 8
const LARGURA_MINIMA_POR_VOLTA = 140
const LAMPADAS_POR_VOLTA = 4

interface Props {
  largura?: number
}

interface Volta {
  inicio: number
  frente: number
}

function voltas(largura: number): Volta[] {
  const qtd = Math.max(1, Math.min(VOLTAS_MAX, Math.floor(largura / LARGURA_MINIMA_POR_VOLTA)))
  const passo = largura / qtd
  return Array.from({ length: qtd }, (_, i) => ({
    inicio: i * passo + passo * 0.12,
    frente: passo * 0.46,
  }))
}

function pontoDaVolta(v: Volta, t: number): [number, number] {
  const angulo = -Math.PI / 2 + t * Math.PI
  return [v.inicio + t * v.frente, CENTRO + RAIO * Math.sin(-angulo)]
}

function caminhoDaVolta(v: Volta): string {
  const pontos: string[] = []
  for (let i = 0; i <= 24; i++) {
    const [x, y] = pontoDaVolta(v, i / 24)
    pontos.push(`${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`)
  }
  return pontos.join('')
}

function lampadas(lista: Volta[]) {
  const saida = []
  let indice = 0
  for (const v of lista) {
    for (let j = 0; j < LAMPADAS_POR_VOLTA; j++) {
      const t = (j + 1) / (LAMPADAS_POR_VOLTA + 1)
      const [x, y] = pontoDaVolta(v, t)
      const [x2, y2] = pontoDaVolta(v, t + 0.02)
      const dx = x2 - x
      const dy = y2 - y
      const n = Math.hypot(dx, dy) || 1
      saida.push({
        x,
        y,
        bocalX: x + (dy / n) * 2.4,
        bocalY: y - (dx / n) * 2.4,
        par: indice % 2 === 0,
        cor: CORES[indice % CORES.length],
      })
      indice++
    }
  }
  return saida
}

export function PiscaPisca({ largura }: Props) {
  const ref = useRef<SVGSVGElement>(null)
  const [medida, setMedida] = useState(0)

  useEffect(() => {
    if (largura != null) return
    const el = ref.current
    if (el == null) return
    const alvo = el.parentElement ?? el
    const medir = () => setMedida(alvo.clientWidth || window.innerWidth)
    medir()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', medir)
      return () => window.removeEventListener('resize', medir)
    }
    const observador = new ResizeObserver(medir)
    observador.observe(alvo)
    return () => observador.disconnect()
  }, [largura])

  const w = Math.max(largura ?? medida, 1)
  const lista = voltas(w)

  return (
    <svg
      className="pp-fio"
      aria-hidden="true"
      focusable="false"
      ref={ref}
      viewBox={`0 0 ${w} ${ALTURA}`}
      width={w}
      height={ALTURA}
    >
      {lista.map((v) => (
        <path key={`s${v.inicio}`} className="pp-sombra" d={caminhoDaVolta(v)} />
      ))}
      {lista.map((v) => (
        <path key={v.inicio} className="pp-volta" d={caminhoDaVolta(v)} />
      ))}
      {lampadas(lista).map((l) => (
        <g key={l.x}>
          <circle className="pp-bocal" cx={l.bocalX} cy={l.bocalY} r={1.5} />
          <circle
            className={`pp-lampada ${l.par ? 'pp-par' : 'pp-impar'}`}
            cx={l.x}
            cy={l.y}
            r={2.4}
            fill={l.cor}
            style={{ color: l.cor }}
          />
        </g>
      ))}
    </svg>
  )
}
