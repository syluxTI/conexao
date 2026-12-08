import { describe, expect, it, vi } from 'vitest'
import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { PiscaPisca } from '../PiscaPisca'

vi.mock('../../../modules/auth/useAuth', () => ({
  useAuth: () => ({
    profile: { nome: 'Anderson Lucas' },
    session: { user: { id: 'u1', email: 'a@b.c' } },
    role: 'rh',
    realRole: 'rh',
    funcao: null,
    viewAsRole: null,
    setViewAs: vi.fn(),
    signOut: vi.fn(),
  }),
}))

vi.mock('../../../modules/auth/useVisaoDaRota', () => ({
  PARAM_ACESSO: 'acesso',
  useVisaoDaRota: () => ({ modulo: null, acesso: null, visao: 'rh' }),
}))

const { Topbar } = await import('../Topbar')

describe('o pisca-pisca da topbar', () => {
  it('é enfeite: fora da árvore acessível e sem texto', () => {
    const { container } = render(<PiscaPisca largura={1200} />)
    const fio = container.querySelector('.pp-fio')
    expect(fio).not.toBeNull()
    expect(fio).toHaveAttribute('aria-hidden', 'true')
    expect(container.textContent).toBe('')
  })

  it('dá no máximo oito voltas por fora da barra, e a parte de trás some atrás dela', () => {
    const { container } = render(<PiscaPisca largura={1200} />)
    const voltas = [...container.querySelectorAll('.pp-volta')]
    expect(voltas.length).toBeGreaterThan(4)
    expect(voltas.length).toBeLessThanOrEqual(8)
    expect(container.querySelector('.pp-atras')).toBeNull()
    for (const v of voltas) {
      const numeros = (v.getAttribute('d') ?? '').match(/-?[\d.]+/g)?.map(Number) ?? []
      const ys = numeros.filter((_, i) => i % 2 === 1)
      const xs = numeros.filter((_, i) => i % 2 === 0)
      expect(ys[0]).toBeGreaterThan(58)
      expect(ys[ys.length - 1]).toBeLessThan(2)
      expect(xs[xs.length - 1] - xs[0]).toBeLessThan(1200 / voltas.length / 2)
    }
  })

  it('tem lâmpadas miúdas espalhadas pela largura toda', () => {
    const { container } = render(<PiscaPisca largura={1200} />)
    const lampadas = [...container.querySelectorAll('.pp-lampada')]
    expect(lampadas.length).toBeGreaterThan(20)
    const xs = lampadas.map((l) => Number(l.getAttribute('cx')))
    expect(Math.min(...xs)).toBeLessThan(120)
    expect(Math.max(...xs)).toBeGreaterThan(1080)
    const raios = lampadas.map((l) => Number(l.getAttribute('r')))
    expect(Math.max(...raios)).toBeLessThanOrEqual(3)
  })

  it('pisca em dois turnos alternados: vizinha acesa, vizinha apagada', () => {
    const { container } = render(<PiscaPisca largura={1200} />)
    const lampadas = [...container.querySelectorAll('.pp-lampada')].sort(
      (a, b) => Number(a.getAttribute('cx')) - Number(b.getAttribute('cx')),
    )
    const turnos = lampadas.map((l) => (l.classList.contains('pp-par') ? 'par' : 'impar'))
    for (let i = 1; i < turnos.length; i++) expect(turnos[i]).not.toBe(turnos[i - 1])
  })

  it('alterna as cores clássicas ao longo do fio', () => {
    const { container } = render(<PiscaPisca largura={1200} />)
    const cores = new Set(
      [...container.querySelectorAll('.pp-lampada')].map((l) => l.getAttribute('fill')),
    )
    expect(cores.size).toBeGreaterThanOrEqual(4)
  })

  it('acompanha a largura da barra', () => {
    const estreita = render(<PiscaPisca largura={400} />)
    const poucas = estreita.container.querySelectorAll('.pp-lampada').length
    estreita.unmount()
    const larga = render(<PiscaPisca largura={1600} />)
    const muitas = larga.container.querySelectorAll('.pp-lampada').length
    expect(muitas).toBeGreaterThan(poucas * 2)
  })

  it('vem pendurado na topbar do portal', () => {
    const { container } = render(
      <MemoryRouter>
        <Topbar menuAberto={false} aoAlternarMenu={vi.fn()} />
      </MemoryRouter>,
    )
    expect(container.querySelector('.topbar .pp-fio')).not.toBeNull()
  })
})
