import { describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

/**
 * O CONTÊINER DA PÁGINA — o respiro que toda tela do portal tem.
 *
 * `.wrap` é a caixa de conteúdo do portal (`max-width: 1180px`, centrada, com
 * 30px/28px de folga e 120px no pé — ver o `index.css`). Quem a desenha é a
 * PÁGINA, não o `AppLayout`: a `.scroll` do layout só cuida da rolagem e do
 * vidro da topbar, e entrega o conteúdo encostado nas bordas.
 *
 * "Minha conta" era a única tela DE DENTRO do portal sem ela — nasceu de um
 * fragmento solto, e os blocos iam de ponta a ponta da janela, com a leitura
 * atravessando 2500px numa tela larga enquanto o resto do portal para nos 1180.
 *
 * As telas que legitimamente não têm `.wrap` são as de FORA do portal (login,
 * primeiro acesso, convite, saída, candidatura, banco de talentos): elas têm
 * layout próprio e não passam pelo `AppLayout`. Esta passa.
 */

const { apiFetch } = vi.hoisted(() => ({
  apiFetch: vi.fn(() => Promise.resolve({ url: null })),
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))

/*
 * O modal de recorte fica de fora: ele chama `canvas.getContext()` na montagem,
 * que o jsdom não implementa — o teste passaria, mas cada execução cuspiria um
 * "Not implemented" no meio da saída da suíte. O recorte tem teste próprio, em
 * `recorte.test.ts`, e não é o assunto aqui.
 */
vi.mock('../components/RecorteFoto', () => ({ RecorteFoto: () => null }))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    profile: { id: 'u-eu', nome: 'Ana Souza' },
    session: { user: { email: 'ana@brl.com' } },
    realRole: 'colaborador',
    signOut: vi.fn(),
  }),
}))

const { MinhaContaPage } = await import('../pages/MinhaContaPage')

function montar() {
  const { container } = render(
    <MemoryRouter>
      <MinhaContaPage />
    </MemoryRouter>,
  )
  return container
}

describe('a página Minha conta', () => {
  it('desenha o conteúdo dentro do contêiner `.wrap` do portal', () => {
    const wrap = montar().querySelector('.wrap')
    expect(wrap).not.toBeNull()
  })

  it('põe os três blocos e o cabeçalho DENTRO do contêiner, não ao lado dele', () => {
    const wrap = montar().querySelector('.wrap')
    expect(wrap?.querySelector('.page-head')).not.toBeNull()
    // Dados de acesso, Foto de perfil e Trocar senha.
    expect(wrap?.querySelectorAll('.block').length).toBe(3)
  })
})
