export const TETO_ROSTO = 1024
export const TETO_IMAGEM = 1600
export const TETO_BANDEIRA = 512
export const QUALIDADE_PADRAO = 0.82

const NAO_COMPRIMIVEIS = ['image/svg+xml', 'image/gif', 'image/avif']

export interface Medida {
  largura: number
  altura: number
}

export interface OpcoesDeCompressao {
  teto?: number
  qualidade?: number
  tipo?: 'image/webp' | 'image/jpeg'
}

export function medidaReduzida(largura: number, altura: number, teto: number): Medida {
  const maior = Math.max(largura, altura)
  if (maior <= teto || maior === 0) return { largura, altura }
  const fator = teto / maior
  return {
    largura: Math.max(1, Math.round(largura * fator)),
    altura: Math.max(1, Math.round(altura * fator)),
  }
}

export function ehComprimivel(arquivo: File): boolean {
  if (!arquivo.type.startsWith('image/')) return false
  return !NAO_COMPRIMIVEIS.includes(arquivo.type)
}

export function nomeConvertido(nome: string, tipo: string): string {
  const extensao = tipo === 'image/jpeg' ? 'jpg' : 'webp'
  const semExtensao = nome.replace(/\.[^.]+$/, '')
  return `${semExtensao === '' ? 'imagem' : semExtensao}.${extensao}`
}

function contextoDe(largura: number, altura: number): CanvasRenderingContext2D | null {
  try {
    const canvas = document.createElement('canvas')
    canvas.width = largura
    canvas.height = altura
    return canvas.getContext('2d')
  } catch {
    return null
  }
}

function paraBlob(canvas: HTMLCanvasElement, tipo: string, qualidade: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob((blob) => resolve(blob), tipo, qualidade)
    } catch {
      resolve(null)
    }
  })
}

export async function comprimirImagem(
  arquivo: File,
  opcoes: OpcoesDeCompressao = {},
): Promise<File> {
  const { teto = TETO_IMAGEM, qualidade = QUALIDADE_PADRAO, tipo = 'image/webp' } = opcoes

  if (!ehComprimivel(arquivo)) return arquivo
  if (typeof createImageBitmap !== 'function') return arquivo

  let bitmap: ImageBitmap | null = null
  try {
    bitmap = await createImageBitmap(arquivo, { imageOrientation: 'from-image' })
    const { largura, altura } = medidaReduzida(bitmap.width, bitmap.height, teto)

    const contexto = contextoDe(largura, altura)
    if (contexto == null) return arquivo

    if (tipo === 'image/jpeg') {
      contexto.fillStyle = '#ffffff'
      contexto.fillRect(0, 0, largura, altura)
    }
    contexto.drawImage(bitmap, 0, 0, largura, altura)

    const blob = await paraBlob(contexto.canvas, tipo, qualidade)
    if (blob == null || blob.size === 0 || blob.size >= arquivo.size) return arquivo

    return new File([blob], nomeConvertido(arquivo.name, tipo), {
      type: tipo,
      lastModified: Date.now(),
    })
  } catch {
    return arquivo
  } finally {
    bitmap?.close()
  }
}

export function comprimirRosto(arquivo: File): Promise<File> {
  return comprimirImagem(arquivo, { teto: TETO_ROSTO, qualidade: 0.84 })
}
