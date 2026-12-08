import { useMemo, useState } from 'react'
import { CalendarDays, Search, ZoomIn, ZoomOut } from 'lucide-react'
import { EsqueletoDeLista } from '../../../shared/components'
import { formatarData } from '../../cadastro/lib'
import { useEscalaAnimada } from '../animacoes'
import { ANOS_DO_TOPO } from '../conteudo'
import { filtrarRanking, podioDoRanking, tempoPorExtenso } from '../ranking'
import type { LinhaDoRanking } from '../ranking'
import { FotoDeRosto } from './FotoDeRosto'
import { Podio } from './Podio'

export const ESCALA_MIN = 55
export const ESCALA_MAX = 100

interface PainelDeCronogramaProps {
  linhas: LinhaDoRanking[] | null
  erro: string
}

export function PainelDeCronograma({ linhas, erro }: PainelDeCronogramaProps) {
  const [escalaPct, setEscalaPct] = useState(ESCALA_MAX)
  const [busca, setBusca] = useState('')
  const zoomRef = useEscalaAnimada<HTMLDivElement>(escalaPct / 100)

  const podio = useMemo(() => podioDoRanking(linhas ?? []), [linhas])
  const visiveis = useMemo(() => filtrarRanking(linhas ?? [], busca), [linhas, busca])

  return (
    <section className="tdc-painel" aria-label="Painel de cronograma">
      <header className="tdc-painel-topo">
        <div>
          <h2>Painel de cronograma</h2>
          <p>
            Todo o quadro ativo da BRL, do mais antigo ao mais recente. O nível compara o
            tempo de casa de cada pessoa com o topo do programa, de {ANOS_DO_TOPO} anos.
          </p>
        </div>

        <div className="tdc-painel-controles">
          <label className="tdc-busca">
            <Search aria-hidden="true" />
            <input
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por nome, cargo ou área"
              aria-label="Buscar no painel de cronograma"
            />
          </label>

          <div className="tdc-escala">
            <ZoomOut aria-hidden="true" />
            <input
              type="range"
              min={ESCALA_MIN}
              max={ESCALA_MAX}
              step={5}
              value={escalaPct}
              onChange={(e) => setEscalaPct(Number(e.target.value))}
              aria-label="Escala do painel"
              aria-valuetext={`${escalaPct}%`}
            />
            <ZoomIn aria-hidden="true" />
            <output className="tdc-escala-valor">{escalaPct}%</output>
          </div>
        </div>
      </header>

      {erro !== '' && <p className="tdc-erro">{erro}</p>}

      {linhas == null ? (
        erro === '' ? (
          <EsqueletoDeLista quantidade={6} comFoto rotulo="Carregando o painel de cronograma…" />
        ) : null
      ) : (
        <div className="tdc-zoom" ref={zoomRef}>
          <Podio linhas={podio} />

          <ul className="tdc-cards" aria-label="Trajetória do quadro ativo">
            {visiveis.map((l) => (
              <li
                className="tdc-card"
                key={l.id}
                data-lugar={l.posicao <= 3 ? l.posicao : undefined}
              >
                <span className="tdc-card-pos">{l.posicao}</span>

                <FotoDeRosto url={l.fotoUrl} iniciais={l.iniciais} />

                <div className="tdc-card-dados">
                  <p className="tdc-card-nome">{l.nome}</p>
                  <p className="tdc-card-cargo">{l.cargo}</p>

                  <p className="tdc-card-entrada">
                    <CalendarDays aria-hidden="true" />
                    Entrou em {formatarData(l.admissao)}
                    <span className="tdc-card-contribuicao">
                      {tempoPorExtenso(l.meses)} de contribuição
                    </span>
                  </p>

                  <div className="tdc-card-nivel">
                    <span className="tdc-card-etapa">
                      <b>Nível {l.nivel}</b>
                      <i>{l.nomeDoNivel}</i>
                      <em>{l.percentual}%</em>
                    </span>
                    <span className="tdc-card-barra">
                      <span
                        className="tdc-card-cheia"
                        style={{ width: `${l.percentual}%` }}
                        data-nivel={l.nivel}
                      />
                    </span>
                  </div>
                </div>
              </li>
            ))}
          </ul>

          {visiveis.length === 0 && (
            <p className="tdc-lista-vazia">Ninguém encontrado com esse termo.</p>
          )}
        </div>
      )}
    </section>
  )
}
