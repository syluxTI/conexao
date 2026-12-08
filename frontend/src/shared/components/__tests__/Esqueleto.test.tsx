import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import {
  Esqueleto,
  EsqueletoDeCards,
  EsqueletoDeLista,
  EsqueletoDePilha,
  EsqueletoDeTabela,
  EsqueletoDeTexto,
  GrupoDeEsqueleto,
} from '../Esqueleto'

/**
 * O que estes testes guardam não é a aparência — é o contrato que faz o
 * esqueleto servir para o que ele existe: ocupar o lugar do conteúdo sem
 * virar ruído para o leitor de tela.
 */

describe('osso do esqueleto', () => {
  it('é decorativo: o leitor de tela não anuncia retângulo', () => {
    // Trinta ossos numa tabela seriam trinta anúncios vazios. Quem fala é o
    // grupo, uma vez.
    const { container } = render(<Esqueleto largura="50%" />)
    const osso = container.querySelector('.skel')
    expect(osso).toHaveAttribute('aria-hidden', 'true')
  })

  it('número vira pixel e string passa como está', () => {
    // As telas pedem os dois: altura em px (a linha de texto) e largura em
    // porcentagem (a coluna da tabela, que não sabe quantos px tem).
    const { container } = render(<Esqueleto largura="70%" altura={18} />)
    const osso = container.querySelector('.skel') as HTMLElement
    expect(osso.style.width).toBe('70%')
    expect(osso.style.height).toBe('18px')
  })

  it('o osso redondo usa a altura como diâmetro', () => {
    // Avatar com largura e altura diferentes sairia oval.
    const { container } = render(<Esqueleto circulo altura={36} />)
    const osso = container.querySelector('.skel') as HTMLElement
    expect(osso.style.width).toBe('36px')
    expect(osso.style.height).toBe('36px')
    expect(osso.style.borderRadius).toBe('50%')
  })
})

describe('grupo de esqueleto', () => {
  it('anuncia "Carregando…" uma vez só', () => {
    render(
      <GrupoDeEsqueleto>
        <Esqueleto />
        <Esqueleto />
        <Esqueleto />
      </GrupoDeEsqueleto>,
    )
    const avisos = screen.getAllByRole('status')
    expect(avisos).toHaveLength(1)
    expect(avisos[0]).toHaveTextContent('Carregando…')
  })

  it('aceita um rótulo próprio, para a tela dizer o que está carregando', () => {
    render(<GrupoDeEsqueleto rotulo="Carregando as rescisões…">{<Esqueleto />}</GrupoDeEsqueleto>)
    expect(screen.getByRole('status')).toHaveTextContent('Carregando as rescisões…')
  })
})

describe('esqueleto de texto', () => {
  it('a última linha sai mais curta, para o bloco parecer parágrafo', () => {
    const { container } = render(<EsqueletoDeTexto linhas={3} />)
    const ossos = [...container.querySelectorAll('.skel')] as HTMLElement[]
    expect(ossos).toHaveLength(3)
    expect(ossos[0].style.width).toBe('100%')
    expect(ossos[2].style.width).toBe('62%')
  })

  it('com uma linha só ela sai inteira', () => {
    // Uma linha curta sozinha pareceria um campo pela metade, não um texto.
    const { container } = render(<EsqueletoDeTexto linhas={1} />)
    const ossos = [...container.querySelectorAll('.skel')] as HTMLElement[]
    expect(ossos).toHaveLength(1)
    expect(ossos[0].style.width).toBe('100%')
  })
})

describe('esqueleto de tabela', () => {
  const montar = (colunas: number, linhas?: number) =>
    render(
      <table>
        <tbody>
          <EsqueletoDeTabela colunas={colunas} linhas={linhas} />
        </tbody>
      </table>,
    )

  it('desenha uma célula por coluna da tabela de verdade', () => {
    const { container } = montar(5, 4)
    const trs = container.querySelectorAll('tbody > tr')
    expect(trs).toHaveLength(4)
    for (const tr of trs) expect(tr.querySelectorAll('td')).toHaveLength(5)
  })

  it('não põe wrapper entre o tbody e as linhas', () => {
    // `<div>` ali é movido pelo navegador para FORA da tabela, e o esqueleto
    // apareceria acima dela — por isso o componente devolve fragmento.
    const { container } = montar(3, 2)
    const filhos = [...(container.querySelector('tbody') as HTMLElement).children]
    expect(filhos.every((f) => f.tagName === 'TR')).toBe(true)
  })

  it('anuncia uma vez, de dentro da primeira célula', () => {
    montar(4, 3)
    const avisos = screen.getAllByRole('status')
    expect(avisos).toHaveLength(1)
    expect(avisos[0]).toHaveTextContent('Carregando…')
  })

  it('as colunas não saem todas do mesmo tamanho', () => {
    // Cinco ossos iguais parecem gráfico de barras; uma tabela tem nome
    // comprido ao lado de data curta.
    const { container } = montar(5, 1)
    const larguras = [...container.querySelectorAll('td .skel')].map(
      (o) => (o as HTMLElement).style.width,
    )
    expect(new Set(larguras).size).toBeGreaterThan(1)
  })
})

describe('esqueleto de cards', () => {
  it('leva a largura mínima para o CSS decidir quantos cabem por linha', () => {
    const { container } = render(<EsqueletoDeCards quantidade={4} minimo={300} />)
    const grade = container.querySelector('.skel-cards-grade') as HTMLElement
    expect(grade.style.getPropertyValue('--skel-min')).toBe('300px')
    expect(container.querySelectorAll('.skel-card')).toHaveLength(4)
  })
})

describe('esqueleto de pilha', () => {
  it('é coluna única e cada bloco ocupa a largura toda', () => {
    // A grade quebraria em duas colunas num feed de uma só — e a página
    // nasceria com um layout que não é o que vai chegar.
    const { container } = render(<EsqueletoDePilha quantidade={2} altura={240} />)
    expect(container.querySelector('.skel-grupo')).toHaveClass('skel-pilha')
    const ossos = [...container.querySelectorAll('.skel')] as HTMLElement[]
    expect(ossos).toHaveLength(2)
    expect(ossos[0].style.height).toBe('240px')
    expect(ossos[0].style.width).toBe('')
  })
})

describe('esqueleto de lista', () => {
  it('a foto redonda é opcional: lista sem avatar não ganha um', () => {
    const { container } = render(<EsqueletoDeLista quantidade={3} />)
    expect(container.querySelectorAll('.skel-item')).toHaveLength(3)
    expect(container.querySelectorAll('.skel-circ')).toHaveLength(0)
  })

  it('com foto, uma por item', () => {
    const { container } = render(<EsqueletoDeLista quantidade={3} comFoto />)
    expect(container.querySelectorAll('.skel-circ')).toHaveLength(3)
  })
})
