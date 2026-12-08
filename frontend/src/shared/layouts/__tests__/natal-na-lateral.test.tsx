import { describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AppLayout } from '../AppLayout'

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

describe('o Natal na lateral', () => {
  it('troca a marca-d’água do canto inferior direito pelo gorro, no mesmo lugar', () => {
    const { container } = montar()
    const marca = container.querySelector('.sidebar img.aster-wm')
    expect(marca).not.toBeNull()
    expect(marca?.getAttribute('src')).toMatch(/gorro/)
    expect(marca?.getAttribute('src')).not.toMatch(/logo_icon/)
    expect(marca).toHaveAttribute('alt', '')
  })

  it('a logo da marca no topo continua sendo a da BRL', () => {
    const { container } = montar()
    const logo = container.querySelector('.sidebar .brand img')
    expect(logo?.getAttribute('src')).toMatch(/logo_icon/)
  })
})
