import { describe, expect, it } from 'vitest'
import {
  TETO_ROSTO,
  comprimirImagem,
  ehComprimivel,
  medidaReduzida,
  nomeConvertido,
} from '../imagem'

const arquivo = (nome: string, tipo: string, bytes = 1024): File =>
  new File([new Uint8Array(bytes)], nome, { type: tipo })

describe('a redução de medida antes de subir a imagem', () => {
  it('encolhe pelo lado maior e preserva a proporção', () => {
    expect(medidaReduzida(4000, 3000, 1000)).toEqual({ largura: 1000, altura: 750 })
    expect(medidaReduzida(3000, 4000, 1000)).toEqual({ largura: 750, altura: 1000 })
  })

  it('não amplia imagem que já cabe no teto', () => {
    expect(medidaReduzida(640, 480, TETO_ROSTO)).toEqual({ largura: 640, altura: 480 })
  })

  it('nunca devolve lado zero, nem na foto mais estreita', () => {
    expect(medidaReduzida(8000, 3, 1000)).toEqual({ largura: 1000, altura: 1 })
  })
})

describe('o que vale comprimir', () => {
  it('comprime foto de câmera e print de tela', () => {
    expect(ehComprimivel(arquivo('ana.jpg', 'image/jpeg'))).toBe(true)
    expect(ehComprimivel(arquivo('print.png', 'image/png'))).toBe(true)
  })

  it('deixa passar intacto o que o canvas estragaria', () => {
    expect(ehComprimivel(arquivo('logo.svg', 'image/svg+xml'))).toBe(false)
    expect(ehComprimivel(arquivo('animado.gif', 'image/gif'))).toBe(false)
    expect(ehComprimivel(arquivo('contrato.pdf', 'application/pdf'))).toBe(false)
  })
})

describe('o nome do arquivo convertido', () => {
  it('troca a extensão pela do formato de saída', () => {
    expect(nomeConvertido('BRL-0470-Editar-2.jpeg', 'image/webp')).toBe('BRL-0470-Editar-2.webp')
    expect(nomeConvertido('print.png', 'image/jpeg')).toBe('print.jpg')
  })

  it('aguenta nome sem extensão', () => {
    expect(nomeConvertido('foto', 'image/webp')).toBe('foto.webp')
  })
})

describe('a compressão quando o navegador não ajuda', () => {
  it('devolve o arquivo original em vez de bloquear o envio', async () => {
    const original = arquivo('ana.jpg', 'image/jpeg')
    expect(await comprimirImagem(original)).toBe(original)
  })

  it('devolve o original sem nem tentar, quando não é imagem comprimível', async () => {
    const pdf = arquivo('relatorio.pdf', 'application/pdf')
    expect(await comprimirImagem(pdf)).toBe(pdf)
  })
})
