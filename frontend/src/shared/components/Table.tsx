import { useEffect, useRef, type ReactNode } from 'react'

/**
 * Copia o texto de cada `<th>` para o `data-label` da célula da mesma posição.
 *
 * É o que permite a tabela virar cartão no celular sem reescrever as 36 tabelas
 * do portal: o rótulo da coluna já existe no cabeçalho, só não estava ao lado do
 * valor. O CSS o desenha com `content: attr(data-label)` abaixo de 720px.
 *
 * Linha cujo número de células NÃO bate com o cabeçalho fica em paz: é o
 * formato do "nenhum registro" com `colSpan`, que deve continuar sendo uma
 * linha só, da largura toda.
 */
/**
 * O texto do cabeçalho SEM o que é decorativo.
 *
 * Não é `textContent`: um `<th>` que ordena carrega a bolha do `Tooltip` com a
 * direção escrita dentro dele, e a bolha é `aria-hidden`. Pelo `textContent`
 * cru, a coluna ordenada carimbaria "LíquidoDecrescente" ao lado de cada valor
 * no cartão do celular — e mudaria de rótulo a cada clique no cabeçalho.
 *
 * A regra é a do leitor de tela: o que está marcado `aria-hidden` não é o nome
 * da coluna. Vale para a bolha de hoje e para qualquer enfeite que venha depois.
 */
function textoVisivel(no: Node): string {
  if (no.nodeType === Node.TEXT_NODE) return no.textContent ?? ''
  if (no.nodeType !== Node.ELEMENT_NODE) return ''
  if ((no as Element).getAttribute('aria-hidden') === 'true') return ''
  return [...no.childNodes].map(textoVisivel).join('')
}

function carimbarRotulos(tabela: HTMLTableElement): void {
  const cabecalhos = [...tabela.querySelectorAll(':scope > thead > tr > th')].map((th) =>
    textoVisivel(th).trim(),
  )
  if (cabecalhos.length === 0) return

  for (const linha of tabela.querySelectorAll(':scope > tbody > tr')) {
    const celulas = [...linha.children].filter((c) => c.tagName === 'TD')
    if (celulas.length !== cabecalhos.length) continue
    celulas.forEach((td, i) => {
      const rotulo = cabecalhos[i]
      if (rotulo !== '' && td.getAttribute('data-label') !== rotulo) {
        td.setAttribute('data-label', rotulo)
      }
    })
  }
}

/**
 * Quantas linhas cabem antes de a lista passar a rolar dentro do card.
 *
 * Sai daqui, e não de cada tela, para as listas do portal concordarem entre si —
 * seis numa e dez noutra pareceria descuido.
 */
export const LINHAS_ANTES_DE_ROLAR = 6

interface TableProps {
  children: ReactNode
  /**
   * Mantém a rolagem lateral no celular, sem virar cartão.
   *
   * Para tabelas de COMPARAÇÃO — turnover mês a mês, médias da 360, matrizes —
   * onde a coluna ao lado é o sentido da tabela e empilhar destrói a leitura.
   */
  scroll?: boolean
  /**
   * Rola VERTICALMENTE dentro do card, com o cabeçalho fixo no topo.
   *
   * Quem decide é quem chama, porque só ele sabe quantas linhas tem — as
   * `children` chegam aqui como JSX opaco. O padrão é
   * `rolar={lista.length > LINHAS_ANTES_DE_ROLAR}`: com seis linhas ou menos a
   * tabela aparece inteira, sem barra nenhuma.
   */
  rolar?: boolean
}

/** Wrapper de tabela padrão (`.tbl-wrap` + `.tbl`): borda, radius 10, th uppercase, hover em linha. */
export function Table({ children, scroll = false, rolar = false }: TableProps) {
  const ref = useRef<HTMLTableElement>(null)

  /**
   * A altura de N linhas, MEDIDA — não estimada.
   *
   * Uma constante em pixels não serve: a linha que tem dois botões empilhados é
   * quase o dobro da que só tem texto, e um nome comprido quebra em duas. Com
   * altura chutada, "seis linhas" virava três e meia na tela.
   *
   * Mede-se a distância do topo da tabela até a linha N+1: é exatamente o
   * cabeçalho mais as N primeiras, com bordas e tudo.
   */
  function ajustarAltura(tabela: HTMLTableElement): void {
    const wrap = tabela.parentElement
    if (wrap == null) return
    const linhas = [...tabela.querySelectorAll(':scope > tbody > tr')]
    if (linhas.length <= LINHAS_ANTES_DE_ROLAR) {
      wrap.style.removeProperty('--altura-rolagem')
      return
    }
    const primeiraDeFora = linhas[LINHAS_ANTES_DE_ROLAR].getBoundingClientRect().top
    const topo = tabela.getBoundingClientRect().top
    wrap.style.setProperty('--altura-rolagem', `${Math.round(primeiraDeFora - topo)}px`)
  }

  useEffect(() => {
    const tabela = ref.current
    if (tabela == null || scroll) return

    carimbarRotulos(tabela)
    if (rolar) ajustarAltura(tabela)
    // As listas são filtradas, recarregadas e paginadas o tempo todo, e o React
    // troca só as linhas — sem observar, o carimbo valeria para a primeira
    // renderização e sumiria na segunda.
    const observador = new MutationObserver(() => {
      carimbarRotulos(tabela)
      // A lista é filtrada o tempo todo: a altura tem que reacompanhar.
      if (rolar) ajustarAltura(tabela)
    })
    observador.observe(tabela, { childList: true, subtree: true })
    return () => observador.disconnect()
  })

  return (
    <div className={`tbl-wrap${scroll ? ' so-rolagem' : ''}${rolar ? ' rolagem-v' : ''}`}>
      <table className="tbl" ref={ref}>
        {children}
      </table>
    </div>
  )
}
