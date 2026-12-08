import { useEffect, useMemo, useRef } from 'react'
import gsap from 'gsap'
import { avancarPendulo, penduloEmRepouso, sorteio, vento } from '../../../shared/lib/natal'

type Ponto = readonly [number, number]
type Cubica = readonly [Ponto, Ponto, Ponto, Ponto]

function pontoDa(c: Cubica, t: number): Ponto {
  const u = 1 - t
  const a = u * u * u
  const b = 3 * u * u * t
  const d = 3 * u * t * t
  const e = t * t * t
  return [
    a * c[0][0] + b * c[1][0] + d * c[2][0] + e * c[3][0],
    a * c[0][1] + b * c[1][1] + d * c[2][1] + e * c[3][1],
  ]
}

function tangenteDa(c: Cubica, t: number): Ponto {
  const u = 1 - t
  const x =
    3 * u * u * (c[1][0] - c[0][0]) +
    6 * u * t * (c[2][0] - c[1][0]) +
    3 * t * t * (c[3][0] - c[2][0])
  const y =
    3 * u * u * (c[1][1] - c[0][1]) +
    6 * u * t * (c[2][1] - c[1][1]) +
    3 * t * t * (c[3][1] - c[2][1])
  const n = Math.hypot(x, y) || 1
  return [x / n, y / n]
}

function comprimentoDa(c: Cubica): number {
  let total = 0
  let [px, py] = c[0]
  for (let i = 1; i <= 16; i++) {
    const [x, y] = pontoDa(c, i / 16)
    total += Math.hypot(x - px, y - py)
    px = x
    py = y
  }
  return total
}

function caminho(segs: readonly Cubica[]): string {
  const [x0, y0] = segs[0][0]
  return (
    `M${x0} ${y0}` +
    segs.map((c) => `C${c[1][0]} ${c[1][1]} ${c[2][0]} ${c[2][1]} ${c[3][0]} ${c[3][1]}`).join('')
  )
}

function circulo(cx: number, cy: number, r: number): Cubica[] {
  const k = 0.5523 * r
  return [
    [[cx + r, cy], [cx + r, cy + k], [cx + k, cy + r], [cx, cy + r]],
    [[cx, cy + r], [cx - k, cy + r], [cx - r, cy + k], [cx - r, cy]],
    [[cx - r, cy], [cx - r, cy - k], [cx - k, cy - r], [cx, cy - r]],
    [[cx, cy - r], [cx + k, cy - r], [cx + r, cy - k], [cx + r, cy]],
  ]
}

interface Pelagem {
  cores: readonly string[]
  larguras: readonly number[]
  comprimento: readonly [number, number]
  densidade: number
  abertura: number
  recuo: number
  luz: Ponto
}

function pelos(segs: readonly Cubica[], cfg: Pelagem, r: () => number): string[] {
  const faixas = cfg.cores.map(() => [] as string[])
  const ultima = cfg.cores.length - 1
  for (const c of segs) {
    const n = Math.round(comprimentoDa(c) * cfg.densidade)
    for (let i = 0; i < n; i++) {
      const t = r()
      const [px, py] = pontoDa(c, t)
      const [tx, ty] = tangenteDa(c, t)
      const lado = r() < 0.5 ? 1 : -1
      const nx = -ty * lado
      const ny = tx * lado
      const giro = (r() - 0.5) * 2 * cfg.abertura
      const cos = Math.cos(giro)
      const sin = Math.sin(giro)
      const dx = nx * cos - ny * sin
      const dy = nx * sin + ny * cos
      const desvio = (r() - 0.5) * 2 * cfg.recuo
      const sx = px + nx * desvio
      const sy = py + ny * desvio
      const comp = cfg.comprimento[0] + r() * (cfg.comprimento[1] - cfg.comprimento[0])
      const luz = (dx * cfg.luz[0] + dy * cfg.luz[1] + 1) / 2
      const faixa = Math.max(0, Math.min(ultima, Math.round((luz + (r() - 0.5) * 0.5) * ultima)))
      faixas[faixa].push(
        `M${sx.toFixed(1)} ${sy.toFixed(1)}L${(sx + dx * comp).toFixed(1)} ${(sy + dy * comp).toFixed(1)}`,
      )
    }
  }
  return faixas.map((f) => f.join(''))
}

const AGULHA: Pelagem = {
  cores: ['#082a12', '#0f4522', '#186134', '#258247', '#45a35c', '#86cf86'],
  larguras: [2.1, 1.9, 1.7, 1.5, 1.3, 1.1],
  comprimento: [7, 16],
  densidade: 3.2,
  abertura: 1.15,
  recuo: 6,
  luz: [-0.45, -0.89],
}

const PELO: Pelagem = {
  cores: ['#b7bfcd', '#d3d9e3', '#eaeef4', '#ffffff'],
  larguras: [1.5, 1.3, 1.15, 1],
  comprimento: [3, 9],
  densidade: 4,
  abertura: 1.25,
  recuo: 12,
  luz: [-0.45, -0.89],
}

const FESTAO_FIXO: Cubica[] = [
  [[262, 58], [210, 44], [150, 46], [96, 60]],
  [[96, 60], [80, 64], [70, 70], [67, 84]],
]
const FESTAO_SOLTO: Cubica[] = [[[67, 84], [63, 112], [65, 142], [72, 168]]]

const ABA: Cubica[] = [
  [[100, 108], [140, 90], [196, 102], [212, 146]],
  [[212, 146], [220, 164], [214, 180], [206, 190]],
]
const CORPO =
  'M100 108C108 64 148 30 190 26C214 24 232 36 240 56C236 90 224 120 212 146C196 102 140 90 100 108Z'
const PONTA =
  'M224 38C246 40 256 62 254 86C253 104 251 118 249 130C246 118 243 104 240 90C236 72 232 58 224 50Z'

const BRILHOS: Ponto[] = [
  [238, 50], [205, 46], [172, 44], [138, 50], [108, 58], [84, 66], [68, 96], [65, 124], [69, 152],
  [222, 60], [156, 56], [120, 62], [74, 80], [66, 138], [190, 52],
]

function pediuMenosMovimento(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

function montarPelagens() {
  const r = sorteio(20261224)
  return {
    agulhasFixas: pelos(FESTAO_FIXO, AGULHA, r),
    agulhasSoltas: pelos(FESTAO_SOLTO, AGULHA, r),
    pelosDaAba: pelos(ABA, PELO, r),
    pelosDoPompom: pelos(circulo(251, 147, 13), { ...PELO, recuo: 9, densidade: 4.5 }, r),
  }
}

function Fios({ fios, cfg }: { fios: string[]; cfg: Pelagem }) {
  return (
    <>
      {fios.map((d, i) =>
        d === '' ? null : (
          <path key={i} d={d} stroke={cfg.cores[i]} strokeWidth={cfg.larguras[i]} />
        ),
      )}
    </>
  )
}

export function EnfeitesDeNatal() {
  const raiz = useRef<HTMLDivElement>(null)
  const cauda = useRef<SVGGElement>(null)
  const bola = useRef<SVGGElement>(null)
  const ponta = useRef<SVGGElement>(null)
  const pompom = useRef<SVGGElement>(null)
  const aba = useRef<SVGGElement>(null)
  const pelagens = useMemo(montarPelagens, [])

  useEffect(() => {
    const el = raiz.current
    if (el == null) return
    const calmo = pediuMenosMovimento()
    const lento = calmo ? 1.8 : 1
    const sopro = calmo ? 0.3 : 1
    let desligar: (() => void) | null = null

    const ctx = gsap.context(() => {
      const partes = [
        {
          el: cauda.current,
          origem: '67 84',
          p: penduloEmRepouso({ rigidez: 0.003, amortecimento: 0.03, sensibilidade: 0.003 * 0.045 }),
          atraso: 0,
        },
        {
          el: bola.current,
          origem: '72 168',
          p: penduloEmRepouso({ rigidez: 0.0045, amortecimento: 0.014, sensibilidade: 0.0045 * 0.12 }),
          atraso: 0.4,
        },
        {
          el: ponta.current,
          origem: '234 52',
          p: penduloEmRepouso({ rigidez: 0.0025, amortecimento: 0.03, sensibilidade: 0.0025 * 0.06 }),
          atraso: 0.9,
        },
        {
          el: pompom.current,
          origem: '249 130',
          p: penduloEmRepouso({ rigidez: 0.0065, amortecimento: 0.012, sensibilidade: 0.0065 * 0.13 }),
          atraso: 1.2,
        },
      ].filter((x): x is typeof x & { el: SVGGElement } => x.el != null)

      const escreve = partes.map((x) => {
        gsap.set(x.el, { svgOrigin: x.origem })
        return gsap.quickSetter(x.el, 'rotation', 'deg')
      })

      if (aba.current != null) {
        gsap.set(aba.current, { svgOrigin: '160 140' })
        gsap.to(aba.current, {
          scale: 'random(1.004, 1.014)',
          duration: () => gsap.utils.random(2.6, 4.6) * lento,
          ease: 'sine.inOut',
          repeat: -1,
          yoyo: true,
          repeatRefresh: true,
        })
      }

      gsap.utils.toArray<SVGElement>('.lgn-brilho', el).forEach((b, i) => {
        gsap
          .to(b, {
            opacity: 'random(0.1, 0.95)',
            duration: () => gsap.utils.random(0.9, 2.4) * lento,
            ease: 'sine.inOut',
            repeat: -1,
            yoyo: true,
            repeatRefresh: true,
          })
          .progress((i * 0.37) % 1)
      })

      const inicio = gsap.ticker.time
      const quadro = () => {
        const t = gsap.ticker.time - inicio
        const dt = Math.min(gsap.ticker.deltaRatio(), 3)
        for (let i = 0; i < partes.length; i++) {
          const x = partes[i]
          const angulo = avancarPendulo(x.p, vento((t - x.atraso) / lento) * sopro, dt)
          escreve[i]((-angulo * 180) / Math.PI)
        }
      }
      gsap.ticker.add(quadro)

      desligar = () => {
        gsap.ticker.remove(quadro)
        gsap.set(
          partes.map((x) => x.el),
          { clearProps: 'transform' },
        )
      }
    }, el)

    return () => {
      desligar?.()
      ctx.revert()
    }
  }, [])

  return (
    <div className="lgn-enfeites" aria-hidden="true" ref={raiz}>
      <svg className="lgn-festao" viewBox="0 0 300 250" focusable="false">
        <defs>
          <filter id="lgn-felpo" x="-20%" y="-20%" width="140%" height="140%">
            <feTurbulence type="turbulence" baseFrequency="0.85" numOctaves={2} seed={7} result="t" />
            <feDisplacementMap in="SourceGraphic" in2="t" scale={10} xChannelSelector="R" yChannelSelector="G" />
          </filter>
          <filter id="lgn-felpo-fino" x="-20%" y="-20%" width="140%" height="140%">
            <feTurbulence type="turbulence" baseFrequency="1.1" numOctaves={2} seed={3} result="t" />
            <feDisplacementMap in="SourceGraphic" in2="t" scale={6} xChannelSelector="R" yChannelSelector="G" />
          </filter>
          <filter id="lgn-desfoque-3" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation={3} />
          </filter>
          <filter id="lgn-desfoque-5" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation={5} />
          </filter>
          <filter id="lgn-sombra" x="-20%" y="-20%" width="150%" height="160%">
            <feDropShadow dx={3} dy={7} stdDeviation={5} floodColor="#02040f" floodOpacity={0.45} />
          </filter>
          <radialGradient id="lgn-bola-grad" cx="38%" cy="32%" r="68%">
            <stop offset="0" stopColor="#ffd3d3" />
            <stop offset="0.12" stopColor="#ff6b74" />
            <stop offset="0.38" stopColor="#e51b2b" />
            <stop offset="0.7" stopColor="#a80e1a" />
            <stop offset="1" stopColor="#4a050b" />
          </radialGradient>
          <linearGradient id="lgn-ouro" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#fff3b0" />
            <stop offset="0.35" stopColor="#d9b24a" />
            <stop offset="0.7" stopColor="#8c6a14" />
            <stop offset="1" stopColor="#e9cd6f" />
          </linearGradient>
        </defs>
        <g filter="url(#lgn-sombra)">
          <g className="lgn-festao-fixo">
            <path d={caminho(FESTAO_FIXO)} stroke="#0a3418" strokeWidth={21} fill="none" strokeLinecap="round" filter="url(#lgn-felpo)" />
            <path d={caminho(FESTAO_FIXO)} stroke="#195a2f" strokeWidth={12} fill="none" strokeLinecap="round" opacity={0.9} filter="url(#lgn-felpo-fino)" />
            <g className="lgn-agulhas" fill="none" strokeLinecap="round">
              <Fios fios={pelagens.agulhasFixas} cfg={AGULHA} />
            </g>
          </g>
          <g className="lgn-cauda" ref={cauda}>
            <path d={caminho(FESTAO_SOLTO)} stroke="#0a3418" strokeWidth={21} fill="none" strokeLinecap="round" filter="url(#lgn-felpo)" />
            <path d={caminho(FESTAO_SOLTO)} stroke="#195a2f" strokeWidth={12} fill="none" strokeLinecap="round" opacity={0.9} filter="url(#lgn-felpo-fino)" />
            <g className="lgn-agulhas" fill="none" strokeLinecap="round">
              <Fios fios={pelagens.agulhasSoltas} cfg={AGULHA} />
            </g>
            <g className="lgn-bola" ref={bola}>
              <ellipse cx={80} cy={223} rx={15} ry={17} fill="#000" opacity={0.28} filter="url(#lgn-desfoque-5)" />
              <line x1={72} y1={168} x2={72} y2={191} stroke="#e8cf7c" strokeWidth={0.9} />
              <circle cx={72} cy={190} r={2.2} fill="none" stroke="#d9b24a" strokeWidth={1} />
              <rect x={67.5} y={191} width={9} height={7} rx={1.6} fill="url(#lgn-ouro)" />
              <circle cx={72} cy={213} r={17} fill="url(#lgn-bola-grad)" />
              <ellipse cx={79} cy={222} rx={6} ry={9} fill="#6f8dff" opacity={0.22} filter="url(#lgn-desfoque-3)" transform="rotate(-35 79 222)" />
              <ellipse cx={65} cy={204} rx={6} ry={8} fill="#fff" opacity={0.22} filter="url(#lgn-desfoque-3)" transform="rotate(-30 65 204)" />
              <ellipse cx={65.5} cy={204.5} rx={2.6} ry={3.8} fill="#fff" opacity={0.92} transform="rotate(-30 65.5 204.5)" />
              <path d="M60 220Q72 229 84 220" stroke="#fff" strokeWidth={1} opacity={0.18} fill="none" />
            </g>
          </g>
          {BRILHOS.map(([x, y], i) => (
            <circle key={i} className="lgn-brilho" cx={x} cy={y} r={i % 3 === 0 ? 1.3 : 0.9} fill="#eaffea" opacity={0.5} />
          ))}
        </g>
      </svg>

      <svg className="lgn-gorro" viewBox="0 0 260 290" focusable="false">
        <defs>
          <filter id="lgn-la" x="-20%" y="-20%" width="140%" height="140%">
            <feTurbulence type="turbulence" baseFrequency="0.7" numOctaves={3} seed={11} result="t" />
            <feDisplacementMap in="SourceGraphic" in2="t" scale={12} xChannelSelector="R" yChannelSelector="G" result="d" />
            <feGaussianBlur in="d" stdDeviation={0.4} />
          </filter>
          <filter id="lgn-veludo" x="0" y="0" width="1" height="1">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={3} seed={5} result="ruido" />
            <feColorMatrix in="ruido" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0.22 0.22 0.22 0 0" result="grao" />
            <feComposite in="grao" in2="SourceGraphic" operator="in" result="recorte" />
            <feBlend in="recorte" in2="SourceGraphic" mode="multiply" />
          </filter>
          <linearGradient id="lgn-vermelho" gradientUnits="userSpaceOnUse" x1={110} y1={40} x2={245} y2={140}>
            <stop offset="0" stopColor="#ff5f66" />
            <stop offset="0.22" stopColor="#dc1f2c" />
            <stop offset="0.55" stopColor="#b3121e" />
            <stop offset="1" stopColor="#64070f" />
          </linearGradient>
          <linearGradient id="lgn-la-grad" gradientUnits="userSpaceOnUse" x1={100} y1={90} x2={222} y2={192}>
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.45" stopColor="#f2f5f9" />
            <stop offset="1" stopColor="#c9d0dc" />
          </linearGradient>
          <radialGradient id="lgn-pompom-grad" cx="38%" cy="35%" r="70%">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="0.45" stopColor="#eff2f7" />
            <stop offset="1" stopColor="#b6bfcd" />
          </radialGradient>
        </defs>
        <g filter="url(#lgn-sombra)">
          <g className="lgn-ponta" ref={ponta}>
            <path d={PONTA} fill="url(#lgn-vermelho)" filter="url(#lgn-veludo)" />
            <path d="M236 50C250 60 254 84 250 122" stroke="#ff8a8e" strokeWidth={3} opacity={0.22} fill="none" filter="url(#lgn-desfoque-3)" />
            <path d="M243 72C248 92 247 108 246 126" stroke="#4d050b" strokeWidth={3} opacity={0.32} fill="none" filter="url(#lgn-desfoque-3)" />
            <g className="lgn-pompom" ref={pompom}>
              <circle cx={251} cy={147} r={14} fill="url(#lgn-pompom-grad)" filter="url(#lgn-la)" />
              <g className="lgn-pelo" fill="none" strokeLinecap="round">
                <Fios fios={pelagens.pelosDoPompom} cfg={PELO} />
              </g>
            </g>
          </g>
          <path d={CORPO} fill="url(#lgn-vermelho)" filter="url(#lgn-veludo)" />
          <path d="M128 86C150 58 180 44 214 50" stroke="#5e060e" strokeWidth={5} opacity={0.26} fill="none" filter="url(#lgn-desfoque-3)" />
          <path d="M150 112C166 90 190 76 220 80" stroke="#5e060e" strokeWidth={4} opacity={0.2} fill="none" filter="url(#lgn-desfoque-3)" />
          <path d="M196 34C214 40 228 52 236 72" stroke="#4a0409" strokeWidth={7} opacity={0.3} fill="none" filter="url(#lgn-desfoque-5)" />
          <path d="M226 70C222 96 216 120 210 140" stroke="#3d0308" strokeWidth={9} opacity={0.3} fill="none" filter="url(#lgn-desfoque-5)" />
          <path d="M108 112C150 96 190 104 208 136" stroke="#3d0308" strokeWidth={10} opacity={0.35} fill="none" filter="url(#lgn-desfoque-5)" />
          <path d="M112 86C126 56 156 36 190 32" stroke="#ff8086" strokeWidth={6} opacity={0.3} fill="none" filter="url(#lgn-desfoque-5)" />
          <ellipse cx={150} cy={64} rx={34} ry={20} fill="#fff" opacity={0.1} filter="url(#lgn-desfoque-5)" transform="rotate(-24 150 64)" />
          <path d="M132 60C140 46 156 38 170 38" stroke="#fff" strokeWidth={3} opacity={0.22} fill="none" strokeLinecap="round" filter="url(#lgn-desfoque-3)" />
          <g className="lgn-aba" ref={aba}>
            <path d={caminho(ABA)} stroke="#000" strokeWidth={30} strokeLinecap="round" fill="none" opacity={0.22} filter="url(#lgn-desfoque-3)" transform="translate(2 5)" />
            <path d={caminho(ABA)} stroke="url(#lgn-la-grad)" strokeWidth={30} strokeLinecap="round" fill="none" filter="url(#lgn-la)" />
            <path d={caminho(ABA)} stroke="#fff" strokeWidth={10} strokeLinecap="round" fill="none" opacity={0.35} filter="url(#lgn-desfoque-3)" transform="translate(-2 -4)" />
            <g className="lgn-pelo" fill="none" strokeLinecap="round">
              <Fios fios={pelagens.pelosDaAba} cfg={PELO} />
            </g>
          </g>
        </g>
      </svg>
    </div>
  )
}
