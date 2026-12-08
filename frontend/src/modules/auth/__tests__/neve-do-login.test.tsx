import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import { NeveDoLogin } from '../components/NeveDoLogin'

function quadros(n = 4) {
  return new Promise<void>((pronto) => {
    let i = 0
    const passo = () => (++i >= n ? pronto() : requestAnimationFrame(passo))
    requestAnimationFrame(passo)
  })
}

const pintura = { flocos: 0, limpezas: 0 }

function contextoFalso() {
  return new Proxy({} as CanvasRenderingContext2D, {
    get(_alvo, nome) {
      if (nome === 'drawImage') return () => void pintura.flocos++
      if (nome === 'clearRect') return () => void pintura.limpezas++
      if (nome === 'createRadialGradient') return () => ({ addColorStop: () => {} })
      if (nome === 'canvas') return document.createElement('canvas')
      return () => {}
    },
    set() {
      return true
    },
  })
}

function pediuMenosMovimento(sim: boolean) {
  vi.stubGlobal('matchMedia', (consulta: string) => ({
    matches: sim,
    media: consulta,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }))
}

beforeEach(() => {
  pintura.flocos = 0
  pintura.limpezas = 0
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => contextoFalso() as unknown as RenderingContext,
  )
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('a neve da tela de login', () => {
  it('é cenário: um canvas fora da árvore acessível, sem texto', () => {
    const { container } = render(<NeveDoLogin />)
    const canvas = container.querySelector('canvas.lg-neve')
    expect(canvas).not.toBeNull()
    expect(canvas).toHaveAttribute('aria-hidden', 'true')
    expect(container.textContent).toBe('')
  })

  it('pinta os flocos a cada quadro', async () => {
    render(<NeveDoLogin />)
    await waitFor(() => {
      expect(pintura.limpezas).toBeGreaterThan(2)
    })
    expect(pintura.flocos).toBeGreaterThan(100)
  })

  it('fica mais rala para quem pediu menos movimento, em vez de parar', async () => {
    pediuMenosMovimento(false)
    const cheia = render(<NeveDoLogin />)
    const flocosCheia = Number(cheia.container.querySelector('canvas')?.dataset.flocos)
    cheia.unmount()

    pediuMenosMovimento(true)
    const { container } = render(<NeveDoLogin />)
    const flocosCalma = Number(container.querySelector('canvas')?.dataset.flocos)
    expect(flocosCalma).toBeGreaterThan(0)
    expect(flocosCalma).toBeLessThan(flocosCheia)
    pintura.limpezas = 0
    await waitFor(() => {
      expect(pintura.limpezas).toBeGreaterThan(1)
    })
  })

  it('para de pintar ao sair da tela', async () => {
    const { unmount } = render(<NeveDoLogin />)
    await waitFor(() => {
      expect(pintura.limpezas).toBeGreaterThan(1)
    })
    unmount()
    await quadros(2)
    const depois = pintura.limpezas
    await quadros(4)
    expect(pintura.limpezas).toBe(depois)
  })
})
