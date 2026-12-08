import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Tooltip } from '../Tooltip'

/**
 * O QUE DÁ PARA MEDIR AQUI.
 *
 * Aparecer no hover é CSS, e jsdom não tem `:hover` — o que se segura no teste
 * é o contrato do DOM: a bolha existe com o texto, o gatilho continua inteiro
 * dentro do embrulho, e sem texto não sobra embrulho nenhum.
 */
describe('Tooltip', () => {
  it('mantém o gatilho no lugar', () => {
    render(
      <Tooltip texto="Crescente">
        <button type="button">Valor</button>
      </Tooltip>,
    )
    expect(screen.getByRole('button', { name: 'Valor' })).toBeInTheDocument()
  })

  it('põe a dica no DOM, para o CSS revelar no hover', () => {
    render(
      <Tooltip texto="Decrescente">
        <button type="button">Valor</button>
      </Tooltip>,
    )
    expect(screen.getByText('Decrescente')).toBeInTheDocument()
  })

  it('não deixa a dica no nome acessível do gatilho', () => {
    // A bolha é `aria-hidden`: quem usa leitor de tela já ouve a informação
    // pelo elemento (um `aria-sort`, um rótulo), e ouvi-la duas vezes atrapalha.
    render(
      <Tooltip texto="Crescente">
        <button type="button">Valor</button>
      </Tooltip>,
    )
    expect(screen.getByRole('button', { name: 'Valor' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Crescente/ })).toBeNull()
  })

  it('sem texto não embrulha nada — some do DOM em vez de virar bolha vazia', () => {
    const { container } = render(
      <Tooltip texto="">
        <button type="button">Valor</button>
      </Tooltip>,
    )
    expect(container.querySelector('.tt')).toBeNull()
    expect(screen.getByRole('button', { name: 'Valor' })).toBeInTheDocument()
  })
})
