import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Modal } from '../Modal'

/**
 * Empilhamento: quem abre por último fica na frente.
 *
 * Todos os modais compartilhavam o mesmo `z-index` do CSS, então quem decidia
 * a ordem era a posição no JSX. No Cadastro isso quebrava de verdade: o modal
 * da senha é declarado ANTES do da ficha, e "Gerar nova senha" abria a senha
 * ATRÁS da ficha — dava para fechar a ficha primeiro e só então ver a senha.
 *
 * Corrigir movendo o JSX resolveria este caso e deixaria a armadilha montada
 * para o próximo modal. Por isso a ordem passa a ser a de ABERTURA.
 */

function z(nome: string): number {
  const el = screen.getByRole('dialog', { name: nome })
  return Number(el.style.zIndex)
}

describe('Modal · empilhamento', () => {
  it('o segundo a abrir fica na frente do primeiro, mesmo declarado antes', () => {
    const { rerender } = render(
      <>
        <Modal open={false} title="Senha" onClose={() => {}}>
          senha
        </Modal>
        <Modal open title="Ficha" onClose={() => {}}>
          ficha
        </Modal>
      </>,
    )

    rerender(
      <>
        <Modal open title="Senha" onClose={() => {}}>
          senha
        </Modal>
        <Modal open title="Ficha" onClose={() => {}}>
          ficha
        </Modal>
      </>,
    )

    expect(z('Senha')).toBeGreaterThan(z('Ficha'))
  })

  it('modal fechado não rouba a frente de quem está aberto', () => {
    render(
      <>
        <Modal open title="Aberto" onClose={() => {}}>
          a
        </Modal>
        <Modal open={false} title="Fechado" onClose={() => {}}>
          f
        </Modal>
      </>,
    )
    expect(z('Aberto')).toBeGreaterThan(z('Fechado'))
  })
})

/**
 * Rolagem dentro do card e ações no topo — OPCIONAIS.
 *
 * A ficha do prestador é o modal mais longo do portal: a barra de rolagem era
 * a da página inteira (a sobreposição escura rolava), e Editar/Desligar
 * ficavam no fim, depois de dados pessoais, contrato e anexos. As duas coisas
 * entram como opção porque são 51 modais, a maioria curta, e rolagem interna
 * corta qualquer popover posicionado dentro do corpo.
 */
describe('Modal · rolagem interna e ações no topo', () => {
  it('com rolagemInterna, quem rola é o card, e não a página', () => {
    render(
      <Modal open title="Ficha" rolagemInterna onClose={() => {}}>
        corpo
      </Modal>,
    )
    expect(screen.getByRole('dialog', { name: 'Ficha' })).toHaveClass('rolagem-interna')
  })

  it('as ações ficam entre o título e o corpo — fora da parte que rola', () => {
    render(
      <Modal open title="Ficha" acoes={<button type="button">Editar</button>} onClose={() => {}}>
        corpo
      </Modal>,
    )
    const acoes = screen.getByRole('button', { name: 'Editar' }).closest('.modal-acoes')
    const corpo = screen.getByText('corpo').closest('.modal-body')
    expect(acoes).not.toBeNull()
    expect(acoes?.compareDocumentPosition(corpo as Node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    expect(acoes?.closest('.modal-body')).toBeNull()
  })

  it('sem as opções, o modal continua como sempre foi', () => {
    const { container } = render(
      <Modal open title="Simples" onClose={() => {}}>
        corpo
      </Modal>,
    )
    expect(screen.getByRole('dialog', { name: 'Simples' })).not.toHaveClass('rolagem-interna')
    expect(container.querySelector('.modal-acoes')).toBeNull()
  })
})
