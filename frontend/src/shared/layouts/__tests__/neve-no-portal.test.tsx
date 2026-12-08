import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AppLayout } from '../AppLayout'
import { Neve } from '../../components/Neve'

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

function montar(rota: string) {
  return render(
    <MemoryRouter initialEntries={[rota]}>
      <Routes>
        <Route element={<AppLayout />}>
          <Route path="/" element={<p>início</p>} />
          <Route path="/cadastro" element={<p>cadastro</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  )
}

describe('a neve do portal', () => {
  it('cai por cima de toda tela logada, e não só do Início', () => {
    const inicio = montar('/')
    expect(screen.getByText('início')).toBeInTheDocument()
    const neve = inicio.container.querySelector('canvas.neve-do-portal')
    expect(neve).not.toBeNull()
    expect(neve).toHaveAttribute('aria-hidden', 'true')
    expect(Number(neve?.getAttribute('data-flocos'))).toBeGreaterThan(0)
    inicio.unmount()

    const cadastro = montar('/cadastro')
    expect(screen.getByText('cadastro')).toBeInTheDocument()
    expect(cadastro.container.querySelector('canvas.neve-do-portal')).not.toBeNull()
  })

  it('é uma só por tela', () => {
    const { container } = montar('/')
    expect(container.querySelectorAll('canvas.neve-do-portal')).toHaveLength(1)
  })

  it('é mais rala que a do login, para não disputar com o conteúdo', () => {
    const cheia = render(<Neve className="a" />)
    const flocosCheia = Number(cheia.container.querySelector('canvas')?.dataset.flocos)
    cheia.unmount()

    const { container } = render(<Neve className="b" densidade={0.55} />)
    const flocosLeve = Number(container.querySelector('canvas')?.dataset.flocos)
    expect(flocosLeve).toBeGreaterThan(0)
    expect(flocosLeve).toBeLessThan(flocosCheia * 0.7)
  })
})
