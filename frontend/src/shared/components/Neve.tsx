import { useEffect, useMemo, useRef } from 'react'
import gsap from 'gsap'
import { avancarNeve, criarFlocos, sorteio, vento, type Floco } from '../lib/natal'

function pediuMenosMovimento(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

function quantidade(larg: number, alt: number, calmo: boolean, densidade: number): number {
  const cheia = Math.max(70, Math.min(240, Math.round((larg * alt) / 7200)))
  return Math.max(12, Math.round(cheia * densidade * (calmo ? 0.5 : 1)))
}

function flocoDesenhado(tamanho: number, nucleo: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = tamanho
  c.height = tamanho
  const ctx = c.getContext('2d')
  if (ctx == null) return c
  const meio = tamanho / 2
  const g = ctx.createRadialGradient(meio, meio, 0, meio, meio, meio)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(nucleo, 'rgba(255,255,255,0.92)')
  g.addColorStop(Math.min(1, nucleo + 0.25), 'rgba(236,243,255,0.35)')
  g.addColorStop(1, 'rgba(236,243,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, tamanho, tamanho)
  return c
}

function camadaDo(f: Floco): number {
  if (f.profundidade > 0.9) return 3
  return f.profundidade < 0.38 ? 0 : f.profundidade < 0.72 ? 1 : 2
}

interface Props {
  className: string
  densidade?: number
}

export function Neve({ className, densidade = 1 }: Props) {
  const ref = useRef<HTMLCanvasElement>(null)
  const calmo = useMemo(pediuMenosMovimento, [])
  const qtd = useMemo(
    () => quantidade(window.innerWidth, window.innerHeight, calmo, densidade),
    [calmo, densidade],
  )

  useEffect(() => {
    const canvas = ref.current
    if (canvas == null) return
    const ctx = canvas.getContext('2d')
    if (ctx == null) return

    let larg = canvas.clientWidth || window.innerWidth
    let alt = canvas.clientHeight || window.innerHeight
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const flocos = criarFlocos(qtd, larg, alt, sorteio(20261225))
    const desenhos = [
      flocoDesenhado(64, 0.12),
      flocoDesenhado(64, 0.22),
      flocoDesenhado(64, 0.34),
      flocoDesenhado(64, 0.08),
    ]
    const escala = [4.2, 3.4, 2.8, 3.4]

    const medir = () => {
      larg = canvas.clientWidth || window.innerWidth
      alt = canvas.clientHeight || window.innerHeight
      canvas.width = Math.round(larg * dpr)
      canvas.height = Math.round(alt * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    medir()

    const inicio = gsap.ticker.time
    const lento = calmo ? 0.55 : 1

    const quadro = () => {
      const t = gsap.ticker.time - inicio
      const dt = Math.min(gsap.ticker.deltaRatio(), 3) * lento
      avancarNeve(flocos, calmo ? 0 : vento(t), dt, larg, alt, t)
      ctx.clearRect(0, 0, larg, alt)
      for (const f of flocos) {
        const camada = camadaDo(f)
        const d = f.raio * escala[camada]
        ctx.globalAlpha = camada === 3 ? 0.55 : 0.28 + f.profundidade * 0.62
        ctx.drawImage(desenhos[camada], f.x - d / 2, f.y - d / 2, d, d)
      }
      ctx.globalAlpha = 1
    }

    gsap.ticker.add(quadro)
    window.addEventListener('resize', medir)
    return () => {
      gsap.ticker.remove(quadro)
      window.removeEventListener('resize', medir)
    }
  }, [qtd, calmo])

  return <canvas className={className} aria-hidden="true" ref={ref} data-flocos={qtd} />
}
