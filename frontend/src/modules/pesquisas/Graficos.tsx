import { arcosDaRosca, formatarMedia, PALETA } from './lib'
import type { SegmentoRosca } from './lib'

/**
 * A rosca do portal anterior. É um `<circle>` com `stroke-dasharray`, e não uma
 * sequência de `<path>` com arcos: o traço grosso com raio fixo resolve o
 * mesmo desenho com uma conta só, e era assim que o original fazia.
 *
 * `aria-hidden` porque o gráfico não carrega informação que a legenda ao lado já
 * não diga em texto — anunciá-lo duplicaria a leitura no leitor de tela.
 */
export function Rosca({
  segmentos,
  centro,
  legendaCentro = 'respostas',
}: {
  segmentos: SegmentoRosca[]
  centro: string
  legendaCentro?: string
}) {
  return (
    <svg viewBox="0 0 160 160" className="pq-donut" aria-hidden="true" focusable="false">
      {arcosDaRosca(segmentos).map((arco, i) => (
        <circle
          key={i}
          cx="80"
          cy="80"
          r="60"
          fill="none"
          stroke={arco.cor}
          strokeWidth="20"
          strokeDasharray={arco.dash}
          strokeDashoffset={arco.offset}
          transform="rotate(-90 80 80)"
        />
      ))}
      {/* O miolo, que transforma o círculo em rosca. */}
      <circle cx="80" cy="80" r="48" fill="var(--card)" />
      <text x="80" y="76" className="pq-donut-c">
        {centro}
      </text>
      <text x="80" y="96" className="pq-donut-s">
        {legendaCentro}
      </text>
    </svg>
  )
}

/** Legenda da rosca: quadradinho de cor, rótulo e o valor à direita. */
export function LegendaRosca({ segmentos }: { segmentos: SegmentoRosca[] }) {
  return (
    <div className="pq-leg">
      {segmentos.map((s, i) => (
        <div className="pq-leg-i" key={s.rotulo}>
          <span style={{ background: s.cor ?? PALETA[i % PALETA.length] }} />
          {s.rotulo}
          <b>{s.valor}</b>
        </div>
      ))}
    </div>
  )
}

/**
 * Barras horizontais rotuladas.
 *
 * `maximo` existe para as médias: numa escala 0–10, a barra tem que ser lida
 * contra o 10, não contra a maior média da lista. Sem isso, um conjunto de
 * notas 6,5 / 6,9 / 7,0 desenharia a última encostando na direita e sugeriria
 * nota máxima. Para contagens, o padrão (maior valor da lista) é o certo.
 */
export function Barras({
  itens,
  maximo,
  casasDecimais = 0,
}: {
  itens: { rotulo: string; valor: number }[]
  maximo?: number
  casasDecimais?: number
}) {
  const teto = maximo ?? Math.max(1, ...itens.map((i) => i.valor))
  return (
    <div>
      {itens.map((i) => (
        <div className="bc-row" key={i.rotulo}>
          <span className="bc-lbl">{i.rotulo}</span>
          <div className="bc-track">
            <i style={{ width: `${Math.round((i.valor / teto) * 100)}%` }} />
          </div>
          <b className="bc-val">
            {casasDecimais > 0 ? formatarMedia(i.valor) : i.valor}
          </b>
        </div>
      ))}
    </div>
  )
}

/** Os quadradinhos de destaque acima das barras (eNPS, médias, motivo nº1). */
export function Chips({
  itens,
}: {
  itens: { rotulo: string; valor: string; cor?: string }[]
}) {
  return (
    <div className="pq-chips">
      {itens.map((c) => (
        <div className="pq-chip" key={c.rotulo}>
          <span>{c.rotulo}</span>
          <b style={c.cor ? { color: c.cor } : undefined}>{c.valor}</b>
        </div>
      ))}
    </div>
  )
}

/** O arranjo do painel: gráfico à esquerda, números e barras à direita. */
export function PainelGrafico({
  visual,
  lado,
}: {
  visual: React.ReactNode
  lado: React.ReactNode
}) {
  return (
    <div className="pq-dash">
      <div className="pq-viz">{visual}</div>
      <div>{lado}</div>
    </div>
  )
}
