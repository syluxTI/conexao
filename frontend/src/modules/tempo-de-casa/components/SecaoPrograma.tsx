import { Check } from 'lucide-react'
import {
  FASES,
  INDICADORES,
  INTEGRACOES,
  OBJETIVOS,
  OBJETIVO_GERAL,
  PILARES,
  PRATICAS,
  PREMIACOES,
} from '../conteudo'

export function SecaoPrograma() {
  return (
    <div className="tdc-secao">
      <section className="tdc-hero" data-revelar="">
        <span className="tdc-hero-selo">A grande ideia</span>
        <h2>Coleção Seleta do Legado</h2>
        <p className="tdc-hero-linha">
          Peças e itens exclusivos BRL, conquistados ano a ano. A cada ciclo completado, o
          colaborador recebe uma nova peça e se aproxima de um conjunto completo, símbolo do
          legado que constrói.
        </p>
        <p className="tdc-hero-fina">
          Exclusiva · não pode ser comprada · só se conquista com o tempo
        </p>
      </section>

      <h3 className="tdc-titulo" data-revelar="">
        Por que reconhecer o tempo de casa
      </h3>
      <div className="tdc-grade tdc-grade-3" data-bloco="pilares">
        {PILARES.map((p, i) => {
          const Icone = p.icone
          return (
            <article
              className="tdc-cartao tdc-cartao--pilar"
              key={p.titulo}
              data-revelar=""
              data-ordem={i + 1}
            >
              <span className="tdc-cartao-icone">
                <Icone aria-hidden="true" />
              </span>
              <h4>{p.titulo}</h4>
              <p>{p.texto}</p>
            </article>
          )
        })}
      </div>

      <div className="tdc-objetivos" data-revelar="" data-bloco="objetivos">
        <div className="tdc-objetivo-geral">
          <h3>Objetivo geral</h3>
          <p>{OBJETIVO_GERAL}</p>
        </div>
        <div className="tdc-objetivo-lista">
          <h3>Objetivos específicos</h3>
          <ul>
            {OBJETIVOS.map((o) => (
              <li key={o}>
                <Check aria-hidden="true" />
                {o}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <h3 className="tdc-titulo" data-revelar="">
        As 7 premiações a cada marco
      </h3>
      <p className="tdc-subtitulo" data-revelar="">
        Ao completar um marco da coleção (1 a 5 anos), o colaborador recebe sete premiações
        que combinam tempo, símbolo, mensagem, memória, presente, reconhecimento público e
        diversão.
      </p>
      <div className="tdc-grade tdc-grade-4" data-bloco="premiacoes">
        {PREMIACOES.map((p) => {
          const Icone = p.icone
          return (
            <article className="tdc-premio" key={p.numero} data-revelar="">
              <span className="tdc-premio-num">{p.numero}</span>
              <span className="tdc-cartao-icone">
                <Icone aria-hidden="true" />
              </span>
              <h4>{p.titulo}</h4>
              <p>{p.texto}</p>
            </article>
          )
        })}
      </div>

      <h3 className="tdc-titulo" data-revelar="">
        O que as grandes empresas praticam
      </h3>
      <div className="tdc-grade tdc-grade-3" data-bloco="praticas">
        {PRATICAS.map((p) => {
          const Icone = p.icone
          return (
            <article
              className="tdc-cartao tdc-cartao-fino tdc-cartao--pratica"
              key={p.titulo}
              data-revelar=""
            >
              <span className="tdc-cartao-icone">
                <Icone aria-hidden="true" />
              </span>
              <h4>{p.titulo}</h4>
              <p>{p.texto}</p>
            </article>
          )
        })}
      </div>

      <h3 className="tdc-titulo" data-revelar="">
        Reconhecimento digital e social
      </h3>
      <p className="tdc-subtitulo" data-revelar="">
        O programa se integra ao Sistema RH da BRL para que a celebração aconteça o ano
        inteiro, não só no dia da entrega.
      </p>
      <div className="tdc-grade tdc-grade-3" data-bloco="integracoes">
        {INTEGRACOES.map((p) => {
          const Icone = p.icone
          return (
            <article
              className="tdc-cartao tdc-cartao--integracao"
              key={p.titulo}
              data-revelar=""
            >
              <span className="tdc-cartao-icone">
                <Icone aria-hidden="true" />
              </span>
              <h4>{p.titulo}</h4>
              <p>{p.texto}</p>
            </article>
          )
        })}
      </div>

      <h3 className="tdc-titulo" data-revelar="">
        Cronograma de implementação
      </h3>
      <ol className="tdc-fases" data-bloco="fases">
        {FASES.map((f) => (
          <li className="tdc-fase" key={f.numero} data-revelar="">
            <span className="tdc-fase-num">{f.numero}</span>
            <div>
              <h4>{f.titulo}</h4>
              <p>{f.texto}</p>
              <span className="tdc-fase-quando">{f.quando}</span>
            </div>
          </li>
        ))}
      </ol>

      <h3 className="tdc-titulo" data-revelar="">
        Indicadores de acompanhamento
      </h3>
      <div className="tdc-grade tdc-grade-4" data-bloco="indicadores">
        {INDICADORES.map((p) => {
          const Icone = p.icone
          return (
            <article
              className="tdc-cartao tdc-cartao-fino tdc-cartao--indicador"
              key={p.titulo}
              data-revelar=""
            >
              <span className="tdc-cartao-icone">
                <Icone aria-hidden="true" />
              </span>
              <h4>{p.titulo}</h4>
              <p>{p.texto}</p>
            </article>
          )
        })}
      </div>

      <p className="tdc-assinatura" data-revelar="">
        Um legado que se veste, se coleciona e se vive.
      </p>
    </div>
  )
}
