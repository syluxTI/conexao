import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import gsap from 'gsap'

export const MARCA_REVELAR = 'data-revelar'

export function movimentoCalmo(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

function aRevelar(raiz: HTMLElement): HTMLElement[] {
  return [...raiz.querySelectorAll<HTMLElement>(`[${MARCA_REVELAR}]:not([data-revelado])`)]
}

function revelar(alvos: HTMLElement[], calmo: boolean): void {
  for (const el of alvos) el.dataset.revelado = 'sim'
  if (calmo) {
    gsap.set(alvos, { opacity: 1, y: 0, clearProps: 'transform' })
    return
  }
  gsap.to(alvos, {
    opacity: 1,
    y: 0,
    duration: 0.62,
    ease: 'power3.out',
    stagger: 0.07,
    overwrite: 'auto',
    clearProps: 'transform',
  })
}

export function useRevelarAoRolar<T extends HTMLElement>(chave = ''): RefObject<T | null> {
  const raizRef = useRef<T | null>(null)

  useEffect(() => {
    const raiz = raizRef.current
    if (raiz == null) return

    const alvos = aRevelar(raiz)
    if (alvos.length === 0) return

    const calmo = movimentoCalmo()
    if (calmo || typeof IntersectionObserver !== 'function') {
      revelar(alvos, true)
      return
    }

    gsap.set(alvos, { opacity: 0, y: 26 })

    const observador = new IntersectionObserver(
      (entradas) => {
        const visiveis = entradas
          .filter((e) => e.isIntersecting)
          .map((e) => e.target as HTMLElement)
        if (visiveis.length === 0) return
        for (const el of visiveis) observador.unobserve(el)
        revelar(visiveis, false)
      },
      { rootMargin: '0px 0px -6% 0px', threshold: 0.06 },
    )
    for (const el of alvos) observador.observe(el)

    return () => {
      observador.disconnect()
      gsap.killTweensOf(alvos)
    }
  }, [chave])

  return raizRef
}

export const VARIAVEL_DA_ESCALA = '--tdc-escala'

export function useEscalaAnimada<T extends HTMLElement>(
  escala: number,
): RefObject<T | null> {
  const alvoRef = useRef<T | null>(null)
  const atual = useRef(escala)

  useEffect(() => {
    const el = alvoRef.current
    if (el == null) return

    if (movimentoCalmo()) {
      atual.current = escala
      el.style.setProperty(VARIAVEL_DA_ESCALA, String(escala))
      return
    }

    const estado = { v: atual.current }
    const tween = gsap.to(estado, {
      v: escala,
      duration: 0.5,
      ease: 'power3.out',
      onUpdate: () => {
        atual.current = estado.v
        el.style.setProperty(VARIAVEL_DA_ESCALA, estado.v.toFixed(4))
      },
    })
    return () => {
      tween.kill()
    }
  }, [escala])

  return alvoRef
}

export function usePulsarDoPodio<T extends HTMLElement>(ativo: boolean): RefObject<T | null> {
  const raizRef = useRef<T | null>(null)

  useEffect(() => {
    const raiz = raizRef.current
    if (raiz == null || !ativo || movimentoCalmo()) return

    const auras = [...raiz.querySelectorAll<HTMLElement>('[data-aura]')]
    const degraus = [...raiz.querySelectorAll<HTMLElement>('[data-degrau]')]
    if (auras.length === 0 && degraus.length === 0) return

    const contexto = gsap.context(() => {
      gsap.from(degraus, {
        opacity: 0,
        y: 34,
        scale: 0.9,
        duration: 0.8,
        ease: 'back.out(1.4)',
        stagger: 0.12,
        clearProps: 'transform,opacity',
      })
      for (const aura of auras) {
        const lugar = Number(aura.dataset.aura ?? '1')
        gsap.to(aura, {
          opacity: `+=${0.22 / lugar}`,
          scale: 1 + 0.05 / lugar,
          duration: 2.4 + lugar * 0.5,
          ease: 'sine.inOut',
          repeat: -1,
          yoyo: true,
        })
        gsap.to(aura, {
          rotate: 360,
          duration: 58 + lugar * 18,
          ease: 'none',
          repeat: -1,
        })
      }
    }, raiz)

    return () => {
      contexto.revert()
    }
  }, [ativo])

  return raizRef
}
