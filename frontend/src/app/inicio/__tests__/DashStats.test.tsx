import { CalendarDays, Target } from 'lucide-react'
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { DashStats } from '../DashStats'
import type { CardDash } from '../lib'

function card(over: Partial<CardDash> = {}): CardDash {
  return {
    chave: 'c1',
    valor: '3',
    rotulo: 'Folgas para aprovar',
    cor: 'orange',
    icone: CalendarDays,
    para: '/folgas',
    escopo: 'agregado',
    ...over,
  }
}

const montar = (cards: CardDash[], carregando = false) =>
  render(
    <MemoryRouter>
      <DashStats cards={cards} carregando={carregando} />
    </MemoryRouter>,
  )

describe('DashStats', () => {
  it('cada card é um link de verdade para o módulo, alcançável pelo teclado', () => {
    // No protótipo era um `div` com `data-goto` e listener de clique — não dava
    // para abrir em nova aba nem chegar pelo teclado.
    montar([
      card(),
      card({ chave: 'c2', valor: '7', rotulo: 'Metas', icone: Target, para: '/feedback-pdi' }),
    ])

    const links = screen.getAllByRole('link')
    expect(links).toHaveLength(2)
    expect(links[0]).toHaveAttribute('href', '/folgas')
    expect(links[1]).toHaveAttribute('href', '/feedback-pdi')
  })

  it('o chip do ícone é uma div, não um span', () => {
    // Regressão visual: o CSS do original tem `.stat span { display: block }` para
    // o rótulo. Com o chip como <span>, esse seletor (0,1,1) vence o `.stat-ic`
    // (0,1,0), o chip perde o `display: grid` e o `place-items: center` deixa de
    // valer — o ícone encosta no canto superior esquerdo. jsdom não calcula
    // layout, então o que dá para travar aqui é a tag.
    const { container } = montar([card()])
    const chip = container.querySelector('.stat-ic')
    expect(chip?.tagName).toBe('DIV')
    // O irmão que embrulha número e rótulo, pelo mesmo motivo.
    expect(chip?.nextElementSibling?.tagName).toBe('DIV')
  })

  it('mostra o número e o rótulo de cada card', () => {
    montar([card({ valor: '12', rotulo: 'Vagas abertas' })])
    expect(screen.getByText('12')).toBeInTheDocument()
    expect(screen.getByText('Vagas abertas')).toBeInTheDocument()
  })

  it('durante o carregamento mostra esqueleto, e nenhum card', () => {
    // Esqueleto na quantidade máxima evita o salto de layout quando os números chegam.
    const { container } = montar([], true)
    expect(container.querySelectorAll('.dash-skel')).toHaveLength(6)
    expect(screen.queryAllByRole('link')).toHaveLength(0)
  })

  it('sem card nenhum não renderiza a grade', () => {
    // O caso da prévia de líder: os agregados saem e não sobra nada — a grade
    // vazia deixaria um buraco antes dos blocos.
    const { container } = montar([])
    expect(container.querySelector('.dash-stats')).toBeNull()
  })
})
