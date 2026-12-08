import { describe, expect, it } from 'vitest'
import { FOTO_MAX, problemaNaFoto } from '../foto'

/** Um arquivo qualquer, do jeito que o <input type="file"> entrega. */
function arquivo(tipo: string, tamanho: number): File {
  const f = new File(['x'], 'foto.jpg', { type: tipo })
  // `size` é somente leitura no File; para o teste, o que importa é o número.
  Object.defineProperty(f, 'size', { value: tamanho })
  return f
}

describe('problemaNaFoto', () => {
  it('pede um arquivo quando nada foi escolhido', () => {
    expect(problemaNaFoto(null)).toMatch(/escolha uma imagem/i)
  })

  it('aceita uma imagem dentro do limite', () => {
    expect(problemaNaFoto(arquivo('image/jpeg', 500_000))).toBeNull()
  })

  it('recusa arquivo que não é imagem', () => {
    expect(problemaNaFoto(arquivo('application/pdf', 1000))).toMatch(/imagem/i)
  })

  it('recusa arquivo sem tipo declarado', () => {
    expect(problemaNaFoto(arquivo('', 1000))).toMatch(/imagem/i)
  })

  it('aceita o arquivo exatamente no limite', () => {
    expect(problemaNaFoto(arquivo('image/png', FOTO_MAX))).toBeNull()
  })

  it('recusa um byte acima do limite', () => {
    expect(problemaNaFoto(arquivo('image/png', FOTO_MAX + 1))).toMatch(/10 MB/)
  })

  it('recusa arquivo vazio — o navegador entrega 0 byte quando a leitura falha', () => {
    expect(problemaNaFoto(arquivo('image/png', 0))).toMatch(/vazio/i)
  })
})
