import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { Block, Tag } from '../Block'

/**
 * O `Block` é o card de todo o portal, e ganhou um modo SANFONA (`recolhivel`).
 *
 * O que este teste protege é o contrato do modo novo, e sobretudo o que ele NÃO
 * faz: sem a prop, nada muda. O componente é usado em dezenas de telas, e um
 * card que começasse fechado por engano esconderia formulário inteiro sem erro
 * nenhum no console.
 */

describe('Block — o card de sempre', () => {
  it('sem `recolhivel`, o corpo está na tela e o header não é botão', () => {
    render(
      <Block title="Dados do contrato">
        <p>corpo do card</p>
      </Block>,
    )
    expect(screen.getByText('corpo do card')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('sem `recolhivel`, um `aberto={false}` esquecido não esconde o corpo', () => {
    // A prop só vale no modo sanfona. Se ela valesse sempre, bastaria alguém
    // passá-la sem `recolhivel` para o card virar uma casca vazia.
    render(
      <Block title="Dados do contrato" aberto={false}>
        <p>corpo do card</p>
      </Block>,
    )
    expect(screen.getByText('corpo do card')).toBeInTheDocument()
  })
})

describe('Block — modo sanfona', () => {
  it('aberto, o corpo está no documento e o header se anuncia expandido', () => {
    render(
      <Block title="Metas em andamento" recolhivel aberto aoAlternar={() => {}}>
        <p>corpo do card</p>
      </Block>,
    )
    const header = screen.getByRole('button', { name: /Metas em andamento/ })
    expect(header).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('corpo do card')).toBeInTheDocument()
  })

  it('fechado, o corpo SAI do documento — não é `display: none`', () => {
    // A diferença que importa: escondido por CSS, um textarea do corpo segue
    // tabulável e lido pelo leitor de tela.
    render(
      <Block title="Metas alcançadas" recolhivel aberto={false} aoAlternar={() => {}}>
        <textarea defaultValue="observações" />
      </Block>,
    )
    expect(screen.getByRole('button', { name: /Metas alcançadas/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
    expect(screen.queryByRole('textbox')).toBeNull()
  })

  it('o clique no header avisa quem controla o estado', () => {
    const alternar = vi.fn()
    render(
      <Block title="Metas atrasadas" recolhivel aberto={false} aoAlternar={alternar}>
        <p>corpo do card</p>
      </Block>,
    )
    fireEvent.click(screen.getByRole('button', { name: /Metas atrasadas/ }))
    expect(alternar).toHaveBeenCalledTimes(1)
  })

  it('o `headerRight` continua legível com o bloco fechado', () => {
    // É o que permite usar a sanfona fechada como resumo: a contagem de cada
    // bloco fica no cabeçalho, do lado de fora do corpo.
    render(
      <Block
        title="Metas inconclusas"
        recolhivel
        aberto={false}
        aoAlternar={() => {}}
        headerRight={<Tag>7</Tag>}
      >
        <p>corpo do card</p>
      </Block>,
    )
    expect(screen.getByRole('button', { name: /Metas inconclusas/ })).toHaveTextContent('7')
  })

  it('aberto, `aria-controls` aponta para o corpo que existe', () => {
    const { container } = render(
      <Block title="Metas em andamento" recolhivel aberto aoAlternar={() => {}}>
        <p>corpo do card</p>
      </Block>,
    )
    const alvo = screen.getByRole('button', { name: /Metas em andamento/ }).getAttribute('aria-controls')
    expect(alvo).not.toBeNull()
    expect(container.querySelector(`#${alvo}`)).toHaveClass('bb')
  })
})
