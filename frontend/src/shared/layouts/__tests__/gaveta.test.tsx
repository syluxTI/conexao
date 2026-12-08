import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AppLayout } from '../AppLayout'

/**
 * `useAuth` mockado, e não o AuthContext de verdade: ele importa o
 * `supabaseClient`, que ESTOURA no import quando não há VITE_SUPABASE_URL. Com
 * o `.env.local` da máquina o teste passava; no CI, que não tem env nenhuma,
 * quebrava a suíte inteira. Mesmo caminho do mock de FeedbackPdiPage.test.tsx.
 */
vi.mock('../../../modules/auth/useAuth', () => ({
  useAuth: () => ({
    session: { user: { id: 'u1', email: 'rh@teste.local' } },
    profile: { id: 'u1', nome: 'Dulce Martins', papel: 'rh', setor: 'RH' },
    role: 'rh',
    realRole: 'rh',
    funcao: null,
    acesso: null,
    viewAsRole: null,
    setViewAs: () => {},
    loading: false,
    signIn: async () => ({ error: null }),
    signOut: async () => {},
  }),
}))

/**
 * A gaveta de navegação do celular.
 *
 * O jsdom não aplica media query, então a gaveta existe aqui o tempo todo — o
 * que se mede é o COMPORTAMENTO, que é onde uma gaveta costuma falhar: fica
 * aberta depois de navegar, não fecha no Esc, e continua no caminho do leitor
 * de tela quando fechada.
 */

function montar() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route element={<AppLayout />}>
          <Route path="/" element={<p>início</p>} />
          <Route path="/cadastro" element={<p>cadastro</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

/**
 * O jsdom não implementa `matchMedia`. Sem ele, `useTelaEstreita` devolve
 * `false` e o shell renderiza como desktop — que é o padrão certo, e não o que
 * este arquivo quer medir. Aqui a janela diz que é estreita.
 */
beforeEach(() => {
  window.matchMedia = ((consulta: string) => ({
    matches: true,
    media: consulta,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
})

/** O rótulo alterna entre "Abrir menu" e "Fechar menu" — /menu/ pega os dois. */
const botaoMenu = () => screen.getByRole('button', { name: /menu/i })
const gaveta = () => document.querySelector('.sidebar') as HTMLElement

describe('gaveta de navegação', () => {
  it('nasce fechada, e fechada não existe para o leitor de tela', () => {
    montar()
    expect(botaoMenu()).toHaveAttribute('aria-expanded', 'false')
    expect(gaveta().getAttribute('aria-hidden')).toBe('true')
  })

  it('abre no botão', () => {
    montar()
    fireEvent.click(botaoMenu())
    expect(botaoMenu()).toHaveAttribute('aria-expanded', 'true')
    expect(gaveta().getAttribute('aria-hidden')).toBe('false')
  })

  it('fecha ao navegar — senão a pessoa toca no módulo e continua olhando o menu', () => {
    montar()
    fireEvent.click(botaoMenu())
    // Nome EXATO: o RH também alcança "Cadastro (Financeiro)" pela seção de
    // acesso adicional, e um regex frouxo casaria com os dois.
    fireEvent.click(screen.getByRole('link', { name: 'Cadastro' }))
    expect(botaoMenu()).toHaveAttribute('aria-expanded', 'false')
  })

  it('fecha no véu', () => {
    montar()
    fireEvent.click(botaoMenu())
    fireEvent.click(document.querySelector('.sb-veu') as HTMLElement)
    expect(botaoMenu()).toHaveAttribute('aria-expanded', 'false')
  })

  it('fecha no Esc', () => {
    montar()
    fireEvent.click(botaoMenu())
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(botaoMenu()).toHaveAttribute('aria-expanded', 'false')
  })

  it('trava a rolagem do fundo enquanto está aberta', () => {
    montar()
    fireEvent.click(botaoMenu())
    expect(document.body.classList.contains('sem-rolagem')).toBe(true)
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(document.body.classList.contains('sem-rolagem')).toBe(false)
  })
})
