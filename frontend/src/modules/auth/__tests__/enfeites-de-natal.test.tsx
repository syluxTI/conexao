import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import gsap from 'gsap'
import { EnfeitesDeNatal } from '../components/EnfeitesDeNatal'

function quadros(n = 4) {
  return new Promise<void>((pronto) => {
    let i = 0
    const passo = () => (++i >= n ? pronto() : requestAnimationFrame(passo))
    requestAnimationFrame(passo)
  })
}

function transformDe(el: Element | null): string {
  if (el == null) return ''
  return ((el as HTMLElement).style.transform || '') + (el.getAttribute('transform') || '')
}

function rotacao(el: Element | null): number {
  const estilo = /rotate\((-?[\d.]+)deg\)/.exec(transformDe(el))
  if (estilo != null) return Number(estilo[1])
  const matriz = /matrix\((-?[\d.e-]+),\s*(-?[\d.e-]+)/.exec(transformDe(el))
  return matriz == null ? 0 : (Math.atan2(Number(matriz[2]), Number(matriz[1])) * 180) / Math.PI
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

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('os enfeites de Natal do cartão de login', () => {
  it('são cenário: não entram na árvore acessível nem têm texto', () => {
    const { container } = render(<EnfeitesDeNatal />)
    const raiz = container.querySelector('.lgn-enfeites')
    expect(raiz).not.toBeNull()
    expect(raiz).toHaveAttribute('aria-hidden', 'true')
    expect(container.textContent).toBe('')
  })

  it('pendura o festão com a bola vermelha à esquerda e o gorro com o pompom à direita', () => {
    const { container } = render(<EnfeitesDeNatal />)
    expect(container.querySelector('.lgn-festao')).not.toBeNull()
    expect(container.querySelector('.lgn-festao .lgn-bola')).not.toBeNull()
    expect(container.querySelector('.lgn-gorro')).not.toBeNull()
    expect(container.querySelector('.lgn-gorro .lgn-pompom')).not.toBeNull()
  })

  it('faz o festão felpudo com centenas de agulhas e o gorro com pelo de verdade', () => {
    const { container } = render(<EnfeitesDeNatal />)
    const agulhas = [...container.querySelectorAll('.lgn-agulhas path')]
      .map((p) => (p.getAttribute('d')?.match(/M/g) ?? []).length)
      .reduce((s, n) => s + n, 0)
    expect(agulhas).toBeGreaterThan(500)
    const pelos = [...container.querySelectorAll('.lgn-pelo path')]
      .map((p) => (p.getAttribute('d')?.match(/M/g) ?? []).length)
      .reduce((s, n) => s + n, 0)
    expect(pelos).toBeGreaterThan(300)
  })

  it('mantém as mesmas agulhas quando o cartão renderiza de novo', () => {
    const { container, rerender } = render(<EnfeitesDeNatal />)
    const antes = [...container.querySelectorAll('.lgn-agulhas path')].map((p) => p.getAttribute('d'))
    rerender(<EnfeitesDeNatal />)
    const depois = [...container.querySelectorAll('.lgn-agulhas path')].map((p) => p.getAttribute('d'))
    expect(depois).toEqual(antes)
  })

  it('balança a bola e o pompom ao vento, cada um no seu compasso', async () => {
    const { container } = render(<EnfeitesDeNatal />)
    const bola = container.querySelector('.lgn-bola')
    const pompom = container.querySelector('.lgn-pompom')
    await waitFor(() => {
      expect(rotacao(bola)).not.toBe(0)
      expect(rotacao(pompom)).not.toBe(0)
    })
    await quadros(20)
    expect(rotacao(bola)).not.toBe(rotacao(pompom))
  })

  it('segue balançando, mais devagar, para quem pediu menos movimento', async () => {
    pediuMenosMovimento(true)
    const { container } = render(<EnfeitesDeNatal />)
    const bola = container.querySelector('.lgn-bola')
    await waitFor(() => {
      expect(rotacao(bola)).not.toBe(0)
    })
  })

  it('solta o relógio e limpa os transforms ao sair da tela', async () => {
    const { container, unmount } = render(<EnfeitesDeNatal />)
    const bola = container.querySelector('.lgn-bola') as HTMLElement
    const aba = container.querySelector('.lgn-aba') as HTMLElement
    await waitFor(() => {
      expect(rotacao(bola)).not.toBe(0)
    })
    expect(gsap.getTweensOf(aba).length).toBeGreaterThan(0)

    unmount()
    expect(gsap.getTweensOf(aba)).toHaveLength(0)
    expect(transformDe(bola)).toBe('')
    await quadros()
    expect(transformDe(bola)).toBe('')
  })
})
