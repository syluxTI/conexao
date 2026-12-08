import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { CHAVE_TEMA, trocarTema } from '../../lib/tema'

/**
 * A CHAVE DO TEMA NA LATERAL — a seção "Aparência", abaixo dos módulos (o
 * último grupo do menu é o Financeiro).
 *
 * O que se cobre aqui é a emenda: a chave ligada ao `data-tema` do documento e
 * à preferência gravada. A paleta e o contraste são medidos em
 * `shared/lib/__tests__/tema.test.ts`, sobre o próprio CSS.
 */

const { visao } = vi.hoisted(() => ({
  visao: { role: 'rh' as string | null, funcao: null as string | null },
}))

vi.mock('../../../modules/auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.role,
    realRole: visao.role,
    funcao: visao.funcao,
    profile: { clt: false },
    session: { user: { id: 'u1' } },
  }),
}))

vi.mock('../../../modules/auth/useVisaoDaRota', () => ({
  PARAM_ACESSO: 'acesso',
  useVisaoDaRota: () => ({ modulo: null, acesso: null, visao: visao.role }),
}))

const { Sidebar } = await import('../Sidebar')

function montar() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Sidebar />
    </MemoryRouter>,
  )
}

/** A chave. O nome acessível é FIXO; quem diz o estado é o `aria-checked`. */
function chave() {
  return screen.getByRole('switch', { name: 'Modo escuro' })
}

describe('a chave do tema na lateral', () => {
  beforeEach(() => {
    visao.role = 'rh'
    visao.funcao = null
    localStorage.clear()
    trocarTema('claro')
  })

  afterEach(() => {
    trocarTema('claro')
    localStorage.clear()
  })

  it('tem seção própria, abaixo dos módulos', () => {
    montar()
    expect(screen.getByText('Aparência')).toBeInTheDocument()
    // `role="group"`, e não um link a mais: o menu é navegação, e isto é
    // preferência — contada entre os vinte links, ela seria um deles.
    expect(screen.getByRole('group', { name: 'Aparência' })).toContainElement(chave())
  })

  it('começa desligada no tema claro e diz em que modo a tela está', () => {
    montar()
    expect(chave()).toHaveAttribute('aria-checked', 'false')
    expect(chave()).toHaveTextContent('Modo claro')
  })

  it('o clique pinta o documento de escuro e grava a preferência', () => {
    montar()
    fireEvent.click(chave())
    expect(document.documentElement.dataset.tema).toBe('escuro')
    expect(localStorage.getItem(CHAVE_TEMA)).toBe('escuro')
    expect(chave()).toHaveAttribute('aria-checked', 'true')
    expect(chave()).toHaveTextContent('Modo escuro')
  })

  it('o segundo clique volta ao claro', () => {
    montar()
    fireEvent.click(chave())
    fireEvent.click(chave())
    expect(document.documentElement.dataset.tema).toBe('claro')
    expect(localStorage.getItem(CHAVE_TEMA)).toBe('claro')
    expect(chave()).toHaveAttribute('aria-checked', 'false')
  })

  it('abre já no escuro para quem escolheu o escuro antes', () => {
    trocarTema('escuro')
    montar()
    expect(chave()).toHaveAttribute('aria-checked', 'true')
  })

  it('aparece para todo papel, e não só para quem vê o Financeiro', () => {
    // A seção fica abaixo do último grupo do menu, e o último grupo é o
    // Financeiro — que o colaborador não vê. A chave não é módulo: é de todos.
    visao.role = 'colaborador'
    montar()
    expect(chave()).toBeInTheDocument()
  })
})
