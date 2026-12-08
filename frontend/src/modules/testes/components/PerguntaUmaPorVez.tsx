import { useEffect, useRef, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { LIKERT_LABELS, TESTS } from '../lib'
import type { Respostas, TesteId } from '../lib'

export const DURACAO_TRANSICAO = 280

type Fase = 'parada' | 'saindo' | 'entrando'
type Direcao = 'avanca' | 'volta'

interface Props {
  teste: TesteId
  respostas: Respostas
  aoResponder: (indice: number, valor: number) => void
  aoConcluir: () => void
  travado?: boolean
}

export function PerguntaUmaPorVez({ teste, respostas, aoResponder, aoConcluir, travado = false }: Props) {
  const t = TESTS[teste]
  const total = t.q.length
  const [indice, setIndice] = useState(0)
  const [fase, setFase] = useState<Fase>('parada')
  const [direcao, setDirecao] = useState<Direcao>('avanca')
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  function transicionar(para: number, sentido: Direcao) {
    window.clearTimeout(timer.current)
    setDirecao(sentido)
    setFase('saindo')
    timer.current = window.setTimeout(() => {
      setIndice(para)
      setFase('entrando')
      timer.current = window.setTimeout(() => setFase('parada'), DURACAO_TRANSICAO)
    }, DURACAO_TRANSICAO)
  }

  function responder(valor: number) {
    if (fase !== 'parada' || travado) return
    aoResponder(indice, valor)
    if (indice + 1 >= total) {
      aoConcluir()
      return
    }
    transicionar(indice + 1, 'avanca')
  }

  function voltar() {
    if (fase !== 'parada' || travado || indice === 0) return
    transicionar(indice - 1, 'volta')
  }

  const classeDaFase =
    fase === 'saindo'
      ? direcao === 'avanca'
        ? 'tp-sai-cima'
        : 'tp-sai-baixo'
      : fase === 'entrando'
        ? direcao === 'avanca'
          ? 'tp-entra-baixo'
          : 'tp-entra-cima'
        : ''

  const atual = respostas[indice] ?? null
  const progresso = Math.round(((indice + (atual != null ? 1 : 0)) / total) * 100)

  return (
    <div className="tp-questionario">
      <div className="tp-progresso" aria-hidden>
        <span style={{ width: `${progresso}%` }} />
      </div>
      <p className="tp-contador">
        {indice + 1} de {total}
      </p>

      <div className={`tp-pergunta ${classeDaFase}`.trim()} key={indice}>
        {t.fmt === 'forced' ? (
          <fieldset className="quiz-q tp-cartao">
            <legend className="qt">{t.q[indice].enunciado}</legend>
            <p className="tp-dica">Escolha a opção que MAIS combina com você.</p>
            {t.q[indice].opcoes.map(([texto], oi) => (
              <label className={`opt ${atual === oi ? 'sel' : ''}`.trim()} key={oi}>
                <input
                  type="radio"
                  name={`tp-q${indice}`}
                  checked={atual === oi}
                  onChange={() => responder(oi)}
                  disabled={travado}
                />
                <span>{texto}</span>
              </label>
            ))}
          </fieldset>
        ) : (
          <fieldset className="quiz-q tp-cartao">
            <legend className="qt">{t.q[indice][0]}</legend>
            <p className="tp-dica">Marque o quanto você concorda com a afirmação.</p>
            <div className="likert">
              {LIKERT_LABELS.map((rotulo, li) => (
                <label key={rotulo}>
                  <input
                    type="radio"
                    name={`tp-q${indice}`}
                    checked={atual === li + 1}
                    onChange={() => responder(li + 1)}
                    disabled={travado}
                  />
                  <span>{rotulo}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
      </div>

      <div className="tp-rodape">
        {indice > 0 && (
          <button type="button" className="btn ghost" onClick={voltar} disabled={fase !== 'parada' || travado}>
            <ArrowLeft size={15} /> Voltar
          </button>
        )}
      </div>
    </div>
  )
}
