import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { BalaoDeAcoes } from '../BalaoDeAcoes'

const OPCOES = [
  { chave: 'docx', label: 'Word (.docx)' },
  { chave: 'pdf', label: 'PDF' },
]

function montar(extra: Partial<Parameters<typeof BalaoDeAcoes>[0]> = {}) {
  const aoEscolher = vi.fn()
  render(
    <BalaoDeAcoes nome="Baixar Contrato de Ana Souza" opcoes={OPCOES} aoEscolher={aoEscolher} {...extra}>
      Baixar
    </BalaoDeAcoes>,
  )
  return { aoEscolher, gatilho: screen.getByRole('button', { name: /Baixar Contrato de Ana Souza/ }) }
}

describe('BalaoDeAcoes', () => {
  it('não fica montado fechado: o menu só nasce no clique', () => {
    const { gatilho } = montar()
    expect(screen.queryByRole('menu')).toBeNull()
    expect(gatilho).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(gatilho)
    expect(screen.getByRole('menu')).toBeInTheDocument()
    expect(gatilho).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('menuitem', { name: /Word/ })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /PDF/ })).toBeInTheDocument()
  })

  it('devolve a chave da opção escolhida e fecha', () => {
    const { aoEscolher, gatilho } = montar()
    fireEvent.click(gatilho)
    fireEvent.click(screen.getByRole('menuitem', { name: /PDF/ }))
    expect(aoEscolher).toHaveBeenCalledWith('pdf')
    expect(screen.queryByRole('menu')).toBeNull()
  })

  it('fecha no Esc e no clique fora, sem escolher nada', () => {
    const { aoEscolher, gatilho } = montar()
    fireEvent.click(gatilho)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('menu')).toBeNull()
    fireEvent.click(gatilho)
    fireEvent.mouseDown(document.body)
    expect(screen.queryByRole('menu')).toBeNull()
    expect(aoEscolher).not.toHaveBeenCalled()
  })

  it('desabilitado não abre e mantém o title que explica o porquê', () => {
    const { gatilho } = montar({ disabled: true, title: 'A ficha deste prestador está incompleta.' })
    expect(gatilho).toBeDisabled()
    expect(gatilho).toHaveAttribute('title', 'A ficha deste prestador está incompleta.')
    fireEvent.click(gatilho)
    expect(screen.queryByRole('menu')).toBeNull()
  })
})
