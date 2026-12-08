import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AppLayout } from '../AppLayout'

/**
 * A LATERAL ENCOLHIDA — o modo trilho, só com os ícones.
 *
 * O jsdom não aplica media query nem anima nada, então o que se mede aqui é o
 * COMPORTAMENTO, que é onde um menu encolhível costuma falhar:
 *
 *   • O RÓTULO NÃO PODE SAIR DO DOM. Encolher é decisão visual; `display: none`
 *     no texto tiraria o nome acessível de todos os 20 links e deixaria o menu
 *     como vinte botões sem nome para quem usa leitor de tela. O texto fica, e
 *     é o CSS que o apaga com `max-width` e `opacity`.
 *   • A ESCOLHA PRECISA SOBREVIVER AO F5. Encolher é preferência de quem
 *     trabalha o dia inteiro no portal; voltar expandido a cada recarga é a
 *     forma mais rápida de a pessoa desistir do botão.
 *   • O CELULAR NÃO HERDA A PREFERÊNCIA. Lá a lateral é GAVETA, e gaveta
 *     encolhida é uma gaveta de ícones sem nome em cima da página.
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

function montar() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <Routes>
        <Route element={<AppLayout />}>
          <Route path="/" element={<p>início</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

/** `matchMedia` não existe no jsdom; `false` é a tela larga, que é o padrão. */
function janela(estreita: boolean) {
  window.matchMedia = ((consulta: string) => ({
    matches: estreita,
    media: consulta,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
}

const botao = () => screen.getByRole('button', { name: /a lateral/i })
const app = () => document.querySelector('.app') as HTMLElement

beforeEach(() => {
  janela(false)
  localStorage.clear()
})

afterEach(() => {
  localStorage.clear()
})

describe('o botão de encolher a lateral', () => {
  it('nasce expandida, e o botão diz o que vai fazer', () => {
    montar()
    expect(app().classList.contains('lateral-encolhida')).toBe(false)
    expect(botao()).toHaveAttribute('aria-pressed', 'false')
  })

  it('um clique encolhe; outro expande', () => {
    montar()
    fireEvent.click(botao())
    expect(app().classList.contains('lateral-encolhida')).toBe(true)
    expect(botao()).toHaveAttribute('aria-pressed', 'true')

    fireEvent.click(botao())
    expect(app().classList.contains('lateral-encolhida')).toBe(false)
    expect(botao()).toHaveAttribute('aria-pressed', 'false')
  })

  it('encolhida, os links continuam tendo nome — o texto só é apagado pelo CSS', () => {
    montar()
    fireEvent.click(botao())
    expect(screen.getByRole('link', { name: 'Início' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Cadastro' })).toBeTruthy()
  })

  it('encolhida, cada link ganha o nome em `title` — o ícone sozinho não se explica', () => {
    montar()
    fireEvent.click(botao())
    expect(screen.getByRole('link', { name: 'Início' })).toHaveAttribute('title', 'Início')
  })

  it('expandida, não há `title` repetindo o rótulo que já está escrito do lado', () => {
    montar()
    expect(screen.getByRole('link', { name: 'Início' })).not.toHaveAttribute('title')
  })
})

describe('a preferência de quem trabalha no portal o dia inteiro', () => {
  it('sobrevive ao recarregar a página', () => {
    const { unmount } = montar()
    fireEvent.click(botao())
    unmount()

    montar()
    expect(app().classList.contains('lateral-encolhida')).toBe(true)
  })

  /*
   * NO CELULAR O BOTÃO NÃO EXISTE, e não é só estética: ele é
   * `position: fixed`, e lá a `.sidebar` ganha `transform` para virar gaveta.
   * Transform faz do elemento o bloco contêiner dos filhos fixos — o botão
   * passaria a viajar com a gaveta e a ser recortado com ela, aparecendo fora
   * da tela quando ela está fechada.
   */
  it('no celular o botão nem é renderizado — lá a lateral é gaveta', () => {
    janela(true)
    montar()
    /*
     * A busca é no DOM, e NÃO por `queryByRole`: fechada, a gaveta leva
     * `aria-hidden`, e aí `queryByRole` devolveria `null` de qualquer forma
     * — inclusive com o botão renderizado. O teste passaria pelo motivo
     * errado, medindo o `aria-hidden` que já existia em vez da decisão de
     * não renderizar, que é o que importa aqui.
     */
    expect(document.querySelector('.sb-encolher')).toBeNull()
  })

  it('no celular a lateral não nasce encolhida, mesmo com a preferência gravada', () => {
    const { unmount } = montar()
    fireEvent.click(botao())
    unmount()

    janela(true)
    montar()
    expect(app().classList.contains('lateral-encolhida')).toBe(false)
  })
})
