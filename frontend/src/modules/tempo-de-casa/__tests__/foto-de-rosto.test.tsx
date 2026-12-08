import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { FotoDeRosto } from '../components/FotoDeRosto'

const RECORTADA =
  'https://abc.supabase.co/storage/v1/render/image/sign/fotos/perfil/ana.jpg?token=xyz'

describe('a foto de rosto do painel', () => {
  it('carrega a imagem com tamanho declarado, lazy e decode assíncrono', () => {
    const { container } = render(<FotoDeRosto url={RECORTADA} iniciais="AS" />)
    const img = container.querySelector('img') as HTMLImageElement

    expect(img.getAttribute('src')).toBe(RECORTADA)
    expect(img).toHaveAttribute('loading', 'lazy')
    expect(img).toHaveAttribute('decoding', 'async')
    expect(img).toHaveAttribute('width', '72')
    expect(img).toHaveAttribute('height', '72')
  })

  it('mostra as iniciais quando a imagem falha, em vez de ficar quebrada', () => {
    const { container } = render(<FotoDeRosto url={RECORTADA} iniciais="AS" />)

    fireEvent.error(container.querySelector('img') as HTMLImageElement)
    expect(container.querySelector('img')).toBeNull()
    expect(screen.getByText('AS')).toBeInTheDocument()
  })

  it('mostra as iniciais quando não há foto', () => {
    render(<FotoDeRosto url={null} iniciais="AS" />)
    expect(screen.getByText('AS')).toBeInTheDocument()
  })
})
