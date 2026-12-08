import { TESTS } from '../lib'
import type { MbtiLetra } from '../lib'

/** Barras bipolares das 4 dicotomias do MBTI (E/I, S/N, T/F, J/P). */
export function BipolarBars({ scores }: { scores: Record<MbtiLetra, number> }) {
  const { pairs, labels } = TESTS.mbti
  return (
    <div className="bip">
      {pairs.map(([a, b]) => {
        const pa = Math.round(((scores[a] ?? 0) / ((scores[a] ?? 0) + (scores[b] ?? 0) || 1)) * 100)
        return (
          <div className="bip-row" key={`${a}${b}`}>
            <span className={`bip-l ${pa >= 50 ? 'on' : ''}`.trim()}>
              {labels[a]} ({a})
            </span>
            <div className="bip-track">
              <div className="bip-fill" style={{ width: `${pa}%` }} />
              <span className="bip-mark" style={{ left: `${pa}%` }} />
            </div>
            <span className={`bip-l r ${pa < 50 ? 'on' : ''}`.trim()}>
              ({b}) {labels[b]}
            </span>
          </div>
        )
      })}
    </div>
  )
}
