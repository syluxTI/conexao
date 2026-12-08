import { useEffect, useRef, useState } from 'react'
import { Gift, Package, Sparkles, Wallet } from 'lucide-react'
import { Modal } from '../../../shared/components'
import { COLECAO, MARCOS } from '../conteudo'
import type { AnoDaColecao } from '../conteudo'

export function SecaoColecao() {
  const [aberta, setAberta] = useState<AnoDaColecao | null>(null)
  const voltarPara = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (aberta == null) return
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAberta(null)
    }
    document.addEventListener('keydown', aoTeclar)
    return () => document.removeEventListener('keydown', aoTeclar)
  }, [aberta])

  const fechar = () => {
    setAberta(null)
    voltarPara.current?.focus()
  }

  const marco = aberta == null ? null : (MARCOS.find((m) => m.ano === aberta.ano) ?? null)

  return (
    <div className="tdc-secao">
      <h3 className="tdc-titulo" data-revelar="">
        Coleção Seleta do Legado, 1º ao 5º ano
      </h3>
      <p className="tdc-subtitulo" data-revelar="">
        Cada marco entrega uma caixa premium com itens exclusivos BRL, que evoluem do kit de
        entrada ao item statement. Toque em uma caixa para ver de perto.
      </p>

      <div className="tdc-colecao">
        {COLECAO.map((c) => (
          <button
            type="button"
            className="tdc-peca"
            key={c.ano}
            data-revelar=""
            data-ano={c.ano}
            aria-haspopup="dialog"
            onClick={(e) => {
              voltarPara.current = e.currentTarget
              setAberta(c)
            }}
          >
            <span className="tdc-peca-foto">
              <img src={c.foto} alt={`Caixa do ${c.ano}º ano: ${c.itens}`} loading="lazy" />
              <span className="tdc-peca-ano">{c.ano}º</span>
              <span className="tdc-peca-lupa" aria-hidden="true">
                <Sparkles />
                Ver de perto
              </span>
            </span>
            <span className="tdc-peca-nome">{c.nome}</span>
            <span className="tdc-peca-itens">{c.itens}</span>
            <span className="tdc-peca-faixa">{c.faixa}</span>
          </button>
        ))}
      </div>

      <div className="tdc-nota" data-revelar="">
        <h4>Estimativa de investimento</h4>
        <p>
          De R$ 3 a 6 mil por colaborador no ciclo completo de cinco anos. Valores de
          referência, a confirmar com fornecedores na fase de curadoria.
        </p>
      </div>

      {aberta != null && (
        <Modal
          open
          title={`${aberta.ano}º ano · ${aberta.nome}`}
          subtitle="Coleção Seleta do Legado"
          onClose={fechar}
          desfoque
        >
          <div className="tdc-peca-detalhe">
            <figure className="tdc-peca-detalhe-foto">
              <img src={aberta.foto} alt={`Caixa do ${aberta.ano}º ano: ${aberta.itens}`} />
              <figcaption>
                <span className="tdc-peca-ano">{aberta.ano}º</span>
              </figcaption>
            </figure>

            <dl className="tdc-peca-detalhe-dados">
              <div>
                <dt>
                  <Package aria-hidden="true" />O que vem na caixa
                </dt>
                <dd>{aberta.itens}</dd>
              </div>
              <div>
                <dt>
                  <Gift aria-hidden="true" />
                  Marco
                </dt>
                <dd>{marco == null ? aberta.nome : marco.entrega}</dd>
              </div>
              <div>
                <dt>
                  <Wallet aria-hidden="true" />
                  Faixa de investimento
                </dt>
                <dd>{aberta.faixa}</dd>
              </div>
            </dl>

            <p className="tdc-peca-detalhe-nota">
              Peça exclusiva: não pode ser comprada, só se conquista com o tempo de casa.
            </p>
          </div>
        </Modal>
      )}
    </div>
  )
}
