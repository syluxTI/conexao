import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import { useRevelarAoRolar } from '../animacoes'

type Callback = (entradas: { isIntersecting: boolean; target: Element }[]) => void

const observadores: { cb: Callback; alvos: Element[] }[] = []

function instalarObservador() {
  class Falso {
    alvos: Element[] = []
    constructor(cb: Callback) {
      observadores.push({ cb, alvos: this.alvos })
    }
    observe(alvo: Element) {
      this.alvos.push(alvo)
    }
    unobserve(alvo: Element) {
      const i = this.alvos.indexOf(alvo)
      if (i >= 0) this.alvos.splice(i, 1)
    }
    disconnect() {
      this.alvos.length = 0
    }
  }
  vi.stubGlobal('IntersectionObserver', Falso)
}

function rolarAte() {
  for (const o of observadores) {
    o.cb(o.alvos.map((target) => ({ isIntersecting: true, target })))
  }
}

function Cena() {
  const ref = useRevelarAoRolar<HTMLDivElement>()
  return (
    <div ref={ref}>
      <p data-revelar="">primeiro</p>
      <p data-revelar="">segundo</p>
    </div>
  )
}

afterEach(() => {
  observadores.length = 0
  vi.unstubAllGlobals()
})

describe('a revelação ao rolar', () => {
  it('nasce invisível e aparece quando a rolagem a alcança', async () => {
    instalarObservador()
    const { container } = render(<Cena />)
    const alvos = [...container.querySelectorAll<HTMLElement>('[data-revelar]')]

    expect(alvos.every((el) => el.style.opacity === '0')).toBe(true)

    rolarAte()
    await waitFor(() => {
      expect(alvos.every((el) => Number(el.style.opacity || '1') > 0)).toBe(true)
    })
    expect(alvos.every((el) => el.dataset.revelado === 'sim')).toBe(true)
  })

  it('aparece de uma vez em quem pediu menos movimento', () => {
    instalarObservador()
    vi.stubGlobal('matchMedia', (consulta: string) => ({
      matches: consulta.includes('prefers-reduced-motion'),
      media: consulta,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))

    const { container } = render(<Cena />)
    const alvos = [...container.querySelectorAll<HTMLElement>('[data-revelar]')]
    expect(alvos.every((el) => el.style.opacity === '1')).toBe(true)
    expect(observadores).toHaveLength(0)
  })

  it('não some com o conteúdo onde não há IntersectionObserver', () => {
    const { container } = render(<Cena />)
    const alvos = [...container.querySelectorAll<HTMLElement>('[data-revelar]')]
    expect(alvos.every((el) => el.style.opacity === '1')).toBe(true)
  })
})
