import type { CSSProperties, ReactNode } from 'react'

/**
 * OS ESQUELETOS DE CARREGAMENTO.
 *
 * Toda tela do portal lê do banco, e até a resposta chegar havia duas condutas,
 * as duas ruins: uma frase ("Carregando as rescisões…") ou nada. A frase conta
 * que algo está acontecendo mas não diz ONDE — a página é uma linha de texto, e
 * quando os dados chegam ela vira uma tabela de trinta linhas, com o conteúdo
 * saltando sob o cursor de quem já ia clicar. O nada é pior: a tela parece
 * vazia, e "não tem nenhuma folga pendente" é indistinguível de "ainda não
 * carregou".
 *
 * O esqueleto resolve os dois de uma vez: ele OCUPA O LUGAR do que vem. A
 * página nasce do tamanho que vai ter, o olho já sabe que ali vem uma tabela, e
 * a chegada dos dados é uma troca de conteúdo no lugar — não um pulo de layout.
 *
 * ── Como usar ──────────────────────────────────────────────────────────────
 *
 *   {lista == null ? <EsqueletoDeTabela colunas={5} /> : lista.map(…)}
 *
 * A regra é a FORMA, não o tamanho exato: o esqueleto de uma tabela de cinco
 * colunas tem cinco colunas, e o de uma grade de cards tem cards. Acertar o
 * pixel não é o ponto — o que não pode é um retângulo só no lugar de uma lista.
 *
 * ── Acessibilidade ────────────────────────────────────────────────────────
 *
 * Os ossos são DECORATIVOS (`aria-hidden`): para o leitor de tela, um retângulo
 * cinza não é informação, e trinta deles são trinta nadas. O que o leitor ouve
 * é um `role="status"` com o rótulo escrito — "Carregando…" uma vez, não por
 * osso. É por isso que o rótulo vive no grupo e não no osso.
 *
 * ── Tema ──────────────────────────────────────────────────────────────────
 *
 * A cor sai de `--skel-base`/`--skel-brilho` (ver `index.css`), redefinidos no
 * escuro como todo token. Cor na mão aqui ficaria clara dentro da tela escura,
 * que é justamente o erro que o CLAUDE.md descreve.
 */

interface EsqueletoProps {
  /** Largura do osso. Número vira px; string passa como está (`'70%'`). */
  largura?: number | string
  /** Altura do osso. O padrão (12px) é a altura de uma linha de texto. */
  altura?: number | string
  /** Raio do canto. O padrão (6px) é o do texto; cards pedem 10 ou 12. */
  radius?: number | string
  /** Osso redondo — avatar, foto, ícone. Usa `altura` como diâmetro. */
  circulo?: boolean
  className?: string
  style?: CSSProperties
}

/**
 * UM OSSO: o retângulo que ocupa o lugar de um pedaço de conteúdo.
 *
 * É a peça de que todos os outros esqueletos são feitos, e serve direto para o
 * caso solto — um valor no cabeçalho, uma foto, um título.
 */
export function Esqueleto({
  largura,
  altura = 12,
  radius = 6,
  circulo = false,
  className = '',
  style,
}: EsqueletoProps) {
  const medida = (v: number | string | undefined) => (typeof v === 'number' ? `${v}px` : v)
  return (
    <span
      // `aria-hidden` por desenho, não por descuido: ver o cabeçalho do arquivo.
      aria-hidden="true"
      className={`skel${circulo ? ' skel-circ' : ''} ${className}`.trim()}
      style={{
        width: circulo ? medida(altura) : medida(largura),
        height: medida(altura),
        borderRadius: circulo ? '50%' : medida(radius),
        ...style,
      }}
    />
  )
}

/** O rótulo que o leitor de tela ouve uma vez por grupo de ossos. */
const ROTULO_PADRAO = 'Carregando…'

/**
 * O GRUPO: o que carrega o `role="status"` e o rótulo audível.
 *
 * Existe separado porque todo esqueleto composto precisa dele, e porque há
 * telas que montam o próprio arranjo de ossos — elas embrulham com isto em vez
 * de repetir o `role` e o texto escondido na mão.
 */
export function GrupoDeEsqueleto({
  rotulo = ROTULO_PADRAO,
  className = '',
  children,
}: {
  rotulo?: string
  className?: string
  children: ReactNode
}) {
  return (
    <div className={`skel-grupo ${className}`.trim()} role="status" aria-live="polite">
      <span className="skel-sr">{rotulo}</span>
      {children}
    </div>
  )
}

/**
 * TEXTO CORRIDO: n linhas, a última mais curta.
 *
 * A última encurtada não é enfeite — é o que faz o bloco parecer parágrafo e
 * não tabela. Para um texto de uma linha só, `linhas={1}`: aí ela sai inteira,
 * porque uma única linha curta pareceria um campo pela metade.
 */
export function EsqueletoDeTexto({
  linhas = 3,
  altura = 12,
  rotulo,
  className = '',
}: {
  linhas?: number
  altura?: number
  rotulo?: string
  className?: string
}) {
  return (
    <GrupoDeEsqueleto rotulo={rotulo} className={`skel-texto ${className}`.trim()}>
      {Array.from({ length: linhas }, (_, i) => (
        <Esqueleto
          key={i}
          altura={altura}
          largura={linhas > 1 && i === linhas - 1 ? '62%' : '100%'}
        />
      ))}
    </GrupoDeEsqueleto>
  )
}

/**
 * LINHAS DE TABELA, para pousar dentro do `<tbody>`.
 *
 * Devolve `<tr>`s e nada mais: é o único esqueleto sem `<div>` em volta, porque
 * entre `<tbody>` e `<tr>` o HTML não aceita outra coisa — um wrapper ali é
 * movido pelo navegador para FORA da tabela, e o esqueleto apareceria acima
 * dela. O `role="status"` então viaja dentro da primeira célula.
 *
 * As larguras variam de coluna em coluna de propósito: cinco ossos do mesmo
 * tamanho parecem um gráfico de barras, e não uma tabela com nomes e datas.
 */
export function EsqueletoDeTabela({
  colunas,
  linhas = 5,
  rotulo = ROTULO_PADRAO,
}: {
  colunas: number
  linhas?: number
  rotulo?: string
}) {
  /* Padrão que se repete a cada cinco colunas — o bastante para não parecer
     régua, pouco o bastante para não parecer aleatório. */
  const LARGURAS = ['72%', '48%', '60%', '38%', '84%']
  return (
    <>
      {Array.from({ length: linhas }, (_, l) => (
        <tr key={l} className="skel-tr">
          {Array.from({ length: colunas }, (_, c) => (
            <td key={c}>
              {l === 0 && c === 0 && (
                <span className="skel-sr" role="status" aria-live="polite">
                  {rotulo}
                </span>
              )}
              <Esqueleto largura={LARGURAS[(c + l) % LARGURAS.length]} />
            </td>
          ))}
        </tr>
      ))}
    </>
  )
}

/**
 * GRADE DE CARDS: n blocos do tamanho de um card.
 *
 * `minimo` é a largura mínima de cada card, e é o que diz quantos cabem por
 * linha — o mesmo `auto-fill` das grades do portal, para o esqueleto quebrar
 * onde a grade de verdade vai quebrar.
 */
export function EsqueletoDeCards({
  quantidade = 3,
  altura = 104,
  minimo = 240,
  rotulo,
  className = '',
}: {
  quantidade?: number
  altura?: number
  minimo?: number
  rotulo?: string
  className?: string
}) {
  return (
    <GrupoDeEsqueleto rotulo={rotulo} className={`skel-cards ${className}`.trim()}>
      <span className="skel-cards-grade" style={{ '--skel-min': `${minimo}px` } as CSSProperties}>
        {Array.from({ length: quantidade }, (_, i) => (
          <Esqueleto key={i} altura={altura} radius={12} className="skel-card" />
        ))}
      </span>
    </GrupoDeEsqueleto>
  )
}

/**
 * PILHA: n blocos em COLUNA ÚNICA, um embaixo do outro.
 *
 * É o irmão de `EsqueletoDeCards` para o que não é grade — o feed do blog, a
 * fila de cards de um painel, a sequência de sanfonas. A diferença não é
 * cosmética: numa grade o esqueleto tem de quebrar onde a grade quebra, e numa
 * pilha ele tem de ocupar a largura toda, senão a página nasce estreita e
 * alarga quando os dados chegam.
 */
export function EsqueletoDePilha({
  quantidade = 3,
  altura = 88,
  radius = 12,
  rotulo,
  className = '',
}: {
  quantidade?: number
  altura?: number
  radius?: number
  rotulo?: string
  className?: string
}) {
  return (
    <GrupoDeEsqueleto rotulo={rotulo} className={`skel-pilha ${className}`.trim()}>
      {Array.from({ length: quantidade }, (_, i) => (
        <Esqueleto key={i} altura={altura} radius={radius} />
      ))}
    </GrupoDeEsqueleto>
  )
}

/**
 * LISTA DE ITENS: uma linha por item, com foto redonda opcional e duas tiras
 * de texto — o formato do comentário, do integrante da squad, do anexo.
 */
export function EsqueletoDeLista({
  quantidade = 3,
  comFoto = false,
  rotulo,
  className = '',
}: {
  quantidade?: number
  comFoto?: boolean
  rotulo?: string
  className?: string
}) {
  return (
    <GrupoDeEsqueleto rotulo={rotulo} className={`skel-lista ${className}`.trim()}>
      {Array.from({ length: quantidade }, (_, i) => (
        <span key={i} className="skel-item">
          {comFoto && <Esqueleto circulo altura={36} />}
          <span className="skel-item-texto">
            <Esqueleto largura={i % 2 === 0 ? '42%' : '56%'} altura={13} />
            <Esqueleto largura={i % 2 === 0 ? '78%' : '66%'} altura={11} />
          </span>
        </span>
      ))}
    </GrupoDeEsqueleto>
  )
}
