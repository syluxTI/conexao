export function sorteio(semente: number): () => number {
  let s = semente
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function vento(t: number): number {
  const base =
    0.42 * Math.sin(t * 0.23) +
    0.27 * Math.sin(t * 0.61 + 1.3) +
    0.14 * Math.sin(t * 1.37 + 2.1)
  const rajada = Math.max(0, Math.sin(t * 0.11 + 0.7)) ** 3
  const v = base * (0.6 + 0.4 * rajada) + 0.17 * rajada * Math.sin(t * 2.9 + 0.4)
  return Math.max(-1, Math.min(1, v))
}

export interface Pendulo {
  angulo: number
  velocidade: number
  rigidez: number
  amortecimento: number
  sensibilidade: number
}

export function penduloEmRepouso(c: {
  rigidez: number
  amortecimento: number
  sensibilidade: number
}): Pendulo {
  return { angulo: 0, velocidade: 0, ...c }
}

export function avancarPendulo(p: Pendulo, forca: number, dt: number): number {
  const aceleracao =
    -p.rigidez * p.angulo - p.amortecimento * p.velocidade + p.sensibilidade * forca
  p.velocidade += aceleracao * dt
  p.angulo += p.velocidade * dt
  return p.angulo
}

export interface Floco {
  x: number
  y: number
  raio: number
  profundidade: number
  queda: number
  balanco: number
  fase: number
  amplitude: number
}

export function criarFlocos(
  qtd: number,
  larg: number,
  alt: number,
  r: () => number,
): Floco[] {
  return Array.from({ length: qtd }, () => {
    const profundidade = r()
    return {
      x: r() * larg,
      y: r() * alt,
      raio: 0.8 + profundidade * 2.6 + r() * 0.5 + (profundidade > 0.9 ? 2.2 : 0),
      profundidade,
      queda: (0.35 + profundidade * 1.25) * (0.85 + r() * 0.3),
      balanco: 0.6 + r() * 1.4,
      fase: r() * Math.PI * 2,
      amplitude: 0.15 + profundidade * 0.35,
    }
  })
}

export function avancarNeve(
  flocos: Floco[],
  forca: number,
  dt: number,
  larg: number,
  alt: number,
  t: number,
): void {
  const folga = 24
  for (const f of flocos) {
    f.y += f.queda * dt
    f.x +=
      (Math.sin(t * f.balanco + f.fase) * f.amplitude + forca * (0.4 + 1.3 * f.profundidade)) * dt
    if (f.y > alt + f.raio) {
      f.y = -f.raio - (f.y - alt - f.raio)
      f.x = ((f.x * 1.7 + 131 + f.fase * 97) % larg + larg) % larg
    }
    if (f.x < -f.raio - folga) f.x += larg + 2 * folga
    else if (f.x > larg + f.raio + folga) f.x -= larg + 2 * folga
  }
}
