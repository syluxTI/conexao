import { fatiasDeMetas } from '../lib'
import type { ResumoMetasSetor } from '../lib'

/**
 * A composição das metas do setor por desfecho, na SITUAÇÃO DE HOJE (0114).
 *
 * Era o retrato do mês em que o RH fechou a folha (0106), e mudou por um efeito
 * colateral: sem nenhuma folha fechada a função não devolvia linha e o gráfico
 * simplesmente não existia. Hoje a régua é o dia de hoje, e o piso de 5 metas
 * por setor saiu — ver o cabeçalho da 0114, que registra o que isso custa em
 * privacidade num setor pequeno.
 *
 * TRÊS DECISÕES DE LEITURA, e todas pelo mesmo motivo — a paleta deste portal
 * tem um par que a cor não separa:
 *
 *   `#ef8219` (atrasadas) e `#8bbf4a` (alcançadas) ficam a ΔE 3,8 no OKLab em
 *   deuteranopia, medido e não estimado; o piso aceitável é 8. São os dois
 *   desfechos mais opostos do gráfico. Trocar a cor resolveria na origem, mas
 *   estas cinco cores são as que os cinco blocos da aba Metas usam, e uma
 *   paleta própria aqui faria "verde" significar duas coisas em duas telas.
 *
 *   Então: HACHURA na fatia de atrasadas, VÃO entre as fatias vizinhas
 *   (`VAO_ROSCA`) e LEGENDA EM TEXTO com rótulo, porcentagem e contagem. Nada
 *   do gráfico existe só no gráfico.
 *
 * Daí também o `aria-hidden` no SVG: a legenda ao lado já diz tudo em texto, e
 * anunciar o desenho duplicaria a leitura no leitor de tela. A legenda é uma
 * `<ul>` de verdade, com `aria-label`, porque ela É a tabela do gráfico.
 */
export function RoscaDeMetas({
  resumo,
  compacto = false,
}: {
  resumo: ResumoMetasSetor
  /**
   * O modo do CARD de squad, onde a rosca divide espaço com a bandeira, a nota
   * e os botões. Ele só tira o título e a nota e aperta o espaçamento — pelo
   * CSS, não pelo desenho.
   *
   * O QUE ELE NÃO TIRA é a legenda em texto nem a hachura. As duas não são
   * enfeite: `#ef8219` (atrasadas) e `#8bbf4a` (alcançadas) ficam a ΔE 3,8 em
   * deuteranopia — medido, piso aceitável 8 —, e verde e laranja ficam abaixo
   * de 3:1 de contraste com o cartão. Sem a legenda, o gráfico pequeno seria um
   * anel de cores indistinguíveis para parte dos leitores.
   */
  compacto?: boolean
}) {
  const fatias = fatiasDeMetas(resumo)
  /*
   * Sem fatia não há o que desenhar — e desde a 0114 este é o ÚNICO guarda.
   *
   * Antes o banco também decidia (piso de 5 metas por setor, que não devolvia
   * linha nenhuma); sem ele, o caso de um setor com zero metas chega até aqui, e
   * é aqui que ele não vira um anel vazio.
   */
  if (fatias.length === 0) return null

  // O total do MIOLO é a soma das fatias, a mesma base das porcentagens — e não
  // a coluna `total`, para o centro não contradizer o desenho em volta.
  const total = fatias.reduce((s, f) => s + f.valor, 0)

  return (
    <section className={`sqv-sec sqv-metas${compacto ? ' sqv-metas-compacta' : ''}`}>
      {/*
        NO CARD O TÍTULO SAI, e a razão não é espaço: o card já está dentro de
        um cartão que nomeia a squad e o setor, e um "Metas do setor" ali
        repetiria o que o cabeçalho do cartão diz uma linha acima. No modal, que
        tem várias seções, o título é o que separa esta das outras.

        A nota do mês saiu de vez: a rosca era um retrato de fechamento de folha
        e passou a ser a situação de hoje (0114), e "hoje" não precisa de data.
      */}
      {!compacto && (
        <>
          <h5>Metas do setor</h5>
          <p className="sqv-metas-nota">Situação das metas hoje.</p>
        </>
      )}

      <div className="sqv-metas-corpo">
        <svg viewBox="0 0 160 160" className="sqv-rosca" aria-hidden="true" focusable="false">
          <defs>
            {/*
              A hachura: listras a 45° da cor do CARTÃO sobre a cor da fatia. O
              fundo do `<pattern>` repete `--orange` porque o padrão substitui o
              `stroke` inteiro — sem ele, a fatia ficaria transparente entre as
              listras e deixaria ver o que estiver atrás.
            */}
            <pattern
              id="sqv-hachura"
              width="6"
              height="6"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <rect width="6" height="6" fill="var(--orange)" />
              <line x1="0" y1="0" x2="0" y2="6" stroke="var(--card)" strokeWidth="2.2" />
            </pattern>
          </defs>

          {fatias.map((f) => (
            <circle
              key={f.k}
              className={f.hachura ? 'sqv-rosca-hachura' : undefined}
              cx="80"
              cy="80"
              r="60"
              fill="none"
              stroke={f.hachura ? 'url(#sqv-hachura)' : f.cor}
              strokeWidth="20"
              strokeDasharray={f.dash}
              strokeDashoffset={f.offset}
              transform="rotate(-90 80 80)"
            />
          ))}

          {/* O miolo, que transforma o círculo em rosca. */}
          <circle cx="80" cy="80" r="48" fill="var(--card)" />
          <text x="80" y="76" className="sqv-rosca-total">
            {total}
          </text>
          <text x="80" y="96" className="sqv-rosca-sub">
            {total === 1 ? 'meta' : 'metas'}
          </text>
        </svg>

        <ul className="sqv-metas-leg" aria-label={`Composição das metas de ${resumo.setor}`}>
          {fatias.map((f) => (
            <li key={f.k}>
              <span
                className="sqv-metas-cor"
                style={{ background: f.cor }}
                data-hachura={f.hachura ? '' : undefined}
                aria-hidden="true"
              />
              <span className="sqv-metas-rot">{f.rotulo}</span>
              {/* A porcentagem é o número que o gráfico mostra; a contagem é o
                  que impede "0%" de parecer defeito numa fatia de 1 em 500. */}
              <b className="sqv-metas-pct">{f.pct}%</b>
              <small className="sqv-metas-n">
                {f.valor} {f.valor === 1 ? 'meta' : 'metas'}
              </small>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
