interface RadarChartProps {
  /** Eixos do radar, na ordem (sentido horário a partir do topo). */
  dims: string[]
  /** Valor 0–100 por eixo. */
  vals: Record<string, number>
  /** Rótulos curtos opcionais por eixo (ex.: "Autoconsc."). */
  shorts?: Record<string, string>
}

const W = 360
const H = 300
const CX = 180
const CY = 150
const R = 104

/** Radar SVG simples (0–100 por eixo), portado do protótipo. */
/*
 * AS CORES VÊM EM `style`, e não nos atributos `stroke`/`fill`: `var()` só é
 * garantido em propriedade CSS, e atributo de apresentação não resolve variável
 * em todo navegador. O segundo valor do `var()` é a cor original — ela continua
 * valendo onde os tokens não existem (a janela do PDF, que tem folha própria).
 *
 * A teia e o rótulo PRECISAM virar com o tema: um cinza de linha pensado para
 * fundo branco desaparece no escuro, e o rótulo escuro fica ilegível.
 */
const TEIA = { stroke: 'var(--line, #DDE1EA)' }
const ROTULO = { fill: 'var(--biz, #5B5F6B)' }
const AREA = { fill: 'var(--area-radar, rgba(49,72,152,.16))', stroke: 'var(--blue, #314898)' }
const PONTO = { fill: 'var(--blue, #314898)' }

export function RadarChart({ dims, vals, shorts }: RadarChartProps) {
  const n = dims.length

  /** Coordenada polar do eixo i no raio dado (começa no topo). */
  function pol(i: number, rad: number): [number, number] {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n
    return [CX + rad * Math.cos(a), CY + rad * Math.sin(a)]
  }

  /** String de pontos do polígono para um raio por eixo. */
  function pontos(raio: (dim: string, i: number) => number): string {
    return dims
      .map((d, i) => {
        const [x, y] = pol(i, raio(d, i))
        return `${x.toFixed(1)},${y.toFixed(1)}`
      })
      .join(' ')
  }

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="radar" role="img" aria-label="Gráfico radar do resultado">
      {[25, 50, 75, 100].map((g) => (
        <polygon key={g} points={pontos(() => (R * g) / 100)} fill="none" style={TEIA} />
      ))}
      {dims.map((d, i) => {
        const fim = pol(i, R)
        const rot = pol(i, R + 20)
        return (
          <g key={d}>
            <line x1={CX} y1={CY} x2={fim[0].toFixed(1)} y2={fim[1].toFixed(1)} style={TEIA} />
            <text
              x={rot[0].toFixed(1)}
              y={rot[1].toFixed(1)}
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize={10}
              style={ROTULO}
              fontWeight={600}
            >
              {shorts?.[d] ?? d}
            </text>
          </g>
        )
      })}
      <polygon
        points={pontos((d) => (R * (vals[d] ?? 0)) / 100)}
        style={AREA}
        strokeWidth={2}
      />
      {dims.map((d, i) => {
        const [x, y] = pol(i, (R * (vals[d] ?? 0)) / 100)
        return <circle key={d} cx={x.toFixed(1)} cy={y.toFixed(1)} r={3.5} style={PONTO} />
      })}
    </svg>
  )
}
