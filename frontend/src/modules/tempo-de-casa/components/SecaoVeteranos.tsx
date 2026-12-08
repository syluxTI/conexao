import { Crown, Gem, Plane, Sparkles, Ticket, Wallet } from 'lucide-react'
import { VETERANOS } from '../conteudo'

const INCLUSOES_DO_DECIMO = [
  { icone: Ticket, texto: 'Disney com acompanhante, passagens e hospedagem' },
  { icone: Wallet, texto: 'Ou R$ 20.000 em dinheiro, à escolha de quem completa a década' },
  { icone: Gem, texto: 'Entrega em cerimônia aberta, diante de toda a empresa' },
]

export function SecaoVeteranos() {
  return (
    <div className="tdc-secao">
      <h3 className="tdc-titulo" data-revelar="">
        Trajetória de Veteranos, 6º ao 10º ano
      </h3>
      <p className="tdc-subtitulo" data-revelar="">
        A partir do 6º ano, o reconhecimento passa a ser por viagens com acompanhante e folga
        remunerada. As inclusões crescem a cada marco.
      </p>

      <div className="tdc-veteranos">
        {VETERANOS.map((v) =>
          v.dourado === true ? (
            <article className="tdc-decimo" key={v.ano} data-revelar="">
              <span className="tdc-decimo-brilho" aria-hidden="true" />
              <span className="tdc-decimo-raios" aria-hidden="true" />

              <div className="tdc-decimo-moldura">
                <header className="tdc-decimo-topo">
                  <span className="tdc-decimo-coroa" aria-hidden="true">
                    <Crown />
                  </span>
                  <span className="tdc-decimo-selo">O ápice do programa</span>
                  <span className="tdc-decimo-ano">
                    <b>{v.ano}º</b>
                    <i>ano</i>
                  </span>
                </header>

                <h4 className="tdc-decimo-nome">{v.nome}</h4>
                <strong className="tdc-decimo-destino">{v.destino}</strong>
                <p className="tdc-decimo-linha">{v.inclui}</p>

                <ul className="tdc-decimo-inclusoes">
                  {INCLUSOES_DO_DECIMO.map((i) => {
                    const Icone = i.icone
                    return (
                      <li key={i.texto}>
                        <span className="tdc-decimo-bolinha" aria-hidden="true">
                          <Icone />
                        </span>
                        {i.texto}
                      </li>
                    )
                  })}
                </ul>

                <footer className="tdc-decimo-rodape">
                  <span className="tdc-decimo-ajuda">
                    <Sparkles aria-hidden="true" />
                    {v.ajuda}
                  </span>
                  <span className="tdc-decimo-decada">Uma década de legado</span>
                </footer>
              </div>
            </article>
          ) : (
            <article className="tdc-viagem" key={v.ano} data-revelar="">
              <span className="tdc-viagem-ano">{v.ano}º</span>
              <h4>{v.nome}</h4>
              <strong className="tdc-viagem-destino">{v.destino}</strong>
              <p>{v.inclui}</p>
              <span className="tdc-viagem-ajuda">
                <Plane aria-hidden="true" />
                {v.ajuda}
              </span>
            </article>
          ),
        )}
      </div>

      <div className="tdc-nota" data-revelar="">
        <h4>Como funciona</h4>
        <p>
          Viagens com acompanhante e ajuda de custo de R$ 500 a R$ 2.000, mais o Prêmio dos
          Sonhos no 10º ano — Disney com acompanhante ou R$ 20.000, à escolha de quem
          completa a década.
        </p>
      </div>
    </div>
  )
}
