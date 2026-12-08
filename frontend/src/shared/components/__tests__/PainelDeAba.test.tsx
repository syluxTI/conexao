import { useEffect, useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { PainelDeAba } from '../PainelDeAba'

/**
 * Sonda com estado próprio e contador de montagens — as duas coisas que o
 * painel promete preservar, medidas de uma vez.
 */
function Sonda({ aoMontar }: { aoMontar: () => void }) {
  const [texto, setTexto] = useState('')
  useEffect(() => {
    aoMontar()
  }, [aoMontar])
  return (
    <input aria-label="rascunho" value={texto} onChange={(e) => setTexto(e.target.value)} />
  )
}

/** Nada de <StrictMode> aqui: ele monta duas vezes e o contador viraria 2. */
function Tela({ aoMontar }: { aoMontar: () => void }) {
  const [aba, setAba] = useState<'a' | 'b'>('a')
  return (
    <>
      <button type="button" onClick={() => setAba('a')}>
        A
      </button>
      <button type="button" onClick={() => setAba('b')}>
        B
      </button>
      <PainelDeAba ativa={aba} aba="a">
        <Sonda aoMontar={aoMontar} />
      </PainelDeAba>
      <PainelDeAba ativa={aba} aba="b">
        <p>conteúdo de B</p>
      </PainelDeAba>
    </>
  )
}

describe('PainelDeAba', () => {
  it('não monta a aba que ninguém abriu', () => {
    // É o motivo de a montagem ser preguiçosa: cada aba costuma consultar no
    // mount, e montar todas de saída multiplicaria o trabalho da abertura.
    render(<Tela aoMontar={vi.fn()} />)
    expect(screen.queryByText('conteúdo de B')).toBeNull()
  })

  it('preserva o que foi digitado ao sair da aba e voltar', () => {
    render(<Tela aoMontar={vi.fn()} />)
    fireEvent.change(screen.getByLabelText('rascunho'), { target: { value: 'meio parágrafo' } })

    fireEvent.click(screen.getByRole('button', { name: 'B' }))
    fireEvent.click(screen.getByRole('button', { name: 'A' }))

    expect(screen.getByLabelText('rascunho')).toHaveValue('meio parágrafo')
  })

  it('mantém a aba visitada no documento, apenas escondida', () => {
    render(<Tela aoMontar={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'B' }))

    const campo = screen.getByLabelText('rascunho')
    expect(campo).toBeInTheDocument()
    expect(campo).not.toBeVisible()
  })

  it('não remonta a aba já visitada quando ela volta a ser a ativa', () => {
    // Remontar refaria as consultas do mount e, de quebra, zeraria o formulário
    // — que é exatamente o bug original.
    const aoMontar = vi.fn()
    render(<Tela aoMontar={aoMontar} />)

    fireEvent.click(screen.getByRole('button', { name: 'B' }))
    fireEvent.click(screen.getByRole('button', { name: 'A' }))

    expect(aoMontar).toHaveBeenCalledTimes(1)
  })
})
