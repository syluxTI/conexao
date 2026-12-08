import { BipolarBars } from './BipolarBars'
import { RadarChart } from './RadarChart'
import { MBTI_NICK, TESTS, headline, interpretar } from '../lib'
import type { Resultado, TesteId } from '../lib'

/**
 * O desenho de um resultado — o mesmo para o teste respondido, o lançado pelo
 * RH e a prévia de quem está lançando. Saiu de `TestesPage` quando a prévia do
 * lançamento passou a precisar dele.
 */

function ScoreList({ teste, res }: { teste: TesteId | 'profile'; res: Resultado }) {
  if (res.chart === 'bipolar') {
    return (
      <div className="score-list">
        {TESTS.mbti.pairs.map(([a, b]) => (
          <div className="sl" key={`${a}${b}`}>
            <span>
              {TESTS.mbti.labels[a]} / {TESTS.mbti.labels[b]}
            </span>
            <b>
              {res.scores[a]}% / {res.scores[b]}%
            </b>
          </div>
        ))}
      </div>
    )
  }
  return (
    <div className="score-list">
      {res.dims.map((d) => (
        <div className="sl" key={`${teste}-${d}`}>
          <span>{d}</span>
          <b>{res.vals[d] ?? 0}%</b>
        </div>
      ))}
    </div>
  )
}

/** Corpo do resultado: radar + placares (perfil/disc/ie) ou tipo + barras bipolares (mbti). */
export function ResultadoView({ teste, res }: { teste: TesteId | 'profile'; res: Resultado }) {
  if (res.chart === 'bipolar') {
    return (
      <div className="mbti-wrap">
        <div className="mbti-type">
          {res.type}
          {MBTI_NICK[res.type] != null && <span className="mbti-nick">{MBTI_NICK[res.type]}</span>}
        </div>
        <BipolarBars scores={res.scores} />
        <p className="interp">{interpretar(teste, res)}</p>
      </div>
    )
  }
  return (
    <div className="result">
      <div>
        <RadarChart dims={res.dims} vals={res.vals} shorts={res.shorts} />
      </div>
      <div className="res-sum">
        <p className="hl">
          <b>{headline(teste, res)}</b>
        </p>
        <ScoreList teste={teste} res={res} />
        <p className="interp">{interpretar(teste, res)}</p>
      </div>
    </div>
  )
}
