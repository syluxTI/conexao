import { Crown, Medal, Trophy } from 'lucide-react'
import { nomeCurto } from '../../../shared/lib/nomes'
import { usePulsarDoPodio } from '../animacoes'
import { tempoPorExtenso } from '../ranking'
import type { LinhaDoRanking } from '../ranking'

const INSIGNIA: Record<number, typeof Crown> = { 1: Crown, 2: Trophy, 3: Medal }

const LUGAR_POR_EXTENSO: Record<number, string> = {
  1: '1º lugar',
  2: '2º lugar',
  3: '3º lugar',
}

interface PodioProps {
  linhas: LinhaDoRanking[]
}

export function Podio({ linhas }: PodioProps) {
  const palcoRef = usePulsarDoPodio<HTMLDivElement>(linhas.length > 0)

  if (linhas.length === 0) {
    return (
      <div className="tdc-podio-vazio">
        Nenhuma trajetória medida ainda — assim que houver data de contrato no quadro, o
        pódio aparece aqui.
      </div>
    )
  }

  return (
    <div className="tdc-podio" ref={palcoRef}>
      <div className="tdc-palco-fundo" aria-hidden="true" />
      <ol className="tdc-degraus" aria-label="Pódio de tempo de casa">
        {linhas.map((p, i) => {
          const lugar = i + 1
          const Insignia = INSIGNIA[lugar] ?? Medal
          return (
            <li
              key={p.id}
              className="tdc-degrau"
              data-degrau=""
              data-lugar={lugar}
            >
              <span className="tdc-aura" data-aura={lugar} aria-hidden="true" />
              <span className="tdc-halo" aria-hidden="true" />

              <span className="tdc-insignia" aria-hidden="true">
                <Insignia />
              </span>

              <div className="tdc-retrato">
                {p.fotoUrl ? (
                  <img src={p.fotoUrl} alt="" loading="lazy" />
                ) : (
                  <span className="tdc-retrato-iniciais">{p.iniciais}</span>
                )}
                <span className="tdc-selo-lugar">{lugar}º</span>
              </div>

              <strong className="tdc-degrau-nome">
                {nomeCurto(p.nome)}
                <span className="tdc-sr"> — {LUGAR_POR_EXTENSO[lugar] ?? `${lugar}º lugar`}</span>
              </strong>
              <span className="tdc-degrau-cargo">{p.cargo}</span>
              <span className="tdc-degrau-nivel">
                Nível {p.nivel} · {p.nomeDoNivel}
              </span>
              <span className="tdc-degrau-tempo">{tempoPorExtenso(p.meses)} de casa</span>
              <span className="tdc-degrau-base" aria-hidden="true" />
            </li>
          )
        })}
      </ol>
    </div>
  )
}
