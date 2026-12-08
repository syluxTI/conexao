import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { SecaoColecao } from '../components/SecaoColecao'
import { COLECAO } from '../conteudo'

function abrirAPeca(ano: number) {
  const peca = COLECAO.find((c) => c.ano === ano)!
  fireEvent.click(screen.getByRole('button', { name: new RegExp(peca.nome) }))
  return peca
}

describe('a Coleção Seleta', () => {
  it('nasce sem modal aberto', () => {
    render(<SecaoColecao />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('abre a peça num modal com a foto grande e os dados do marco', () => {
    render(<SecaoColecao />)
    const peca = abrirAPeca(3)

    const modal = screen.getByRole('dialog', { name: `${peca.ano}º ano · ${peca.nome}` })
    expect(within(modal).getByRole('img')).toHaveAttribute('alt', expect.stringContaining(peca.itens))
    expect(within(modal).getByText(peca.faixa)).toBeInTheDocument()
  })

  it('desfoca e escurece o fundo enquanto o modal está aberto', () => {
    const { container } = render(<SecaoColecao />)
    abrirAPeca(1)
    expect(container.querySelector('.modal.open.desfoque')).not.toBeNull()
  })

  it('fecha pelo botão de fechar', () => {
    render(<SecaoColecao />)
    abrirAPeca(2)

    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('fecha com a tecla Esc', () => {
    render(<SecaoColecao />)
    abrirAPeca(4)

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('devolve o foco à peça que abriu o modal', () => {
    render(<SecaoColecao />)
    const peca = abrirAPeca(5)
    const botao = screen.getByRole('button', { name: new RegExp(peca.nome) })

    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }))
    expect(document.activeElement).toBe(botao)
  })
})
