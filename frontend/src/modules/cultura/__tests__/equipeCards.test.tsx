import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

/**
 * OS CARDS DO "NOSSO TIME" NA TRILHA DE ONBOARDING.
 *
 * O que só se vê montando o componente:
 *
 * 1. O ROSTO E O NOME ANDAM JUNTOS. A foto vem do backend já ASSINADA, no
 *    próprio `/api/cultura/equipe` — a tela não pede foto por pessoa.
 * 2. QUEM NÃO TEM FOTO OCUPA O MESMO CÍRCULO, com as iniciais. Sem isso a
 *    grade fica com buraco onde falta rosto, que é a maioria das fichas hoje.
 * 3. URL ASSINADA VENCE (300 s). Se a imagem não carregar, o card cai nas
 *    iniciais em vez de deixar o ícone de imagem quebrada.
 */

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))

const { EquipeCards } = await import('../components/EquipeCards')

function membro(over: Record<string, unknown> = {}) {
  return { nome: 'Ana Souza', cargo: 'Analista', setor: 'TI', fotoUrl: null, ...over }
}

describe('cards do time na trilha de onboarding', () => {
  beforeEach(() => {
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ equipe: [membro()] })
  })

  it('pede a equipe do setor da trilha', async () => {
    render(<EquipeCards setor="TI" />)
    await screen.findByText('Ana Souza')
    expect(apiFetch).toHaveBeenCalledWith('/api/cultura/equipe?setor=TI')
  })

  it('mostra a foto ao lado do nome de quem tem', async () => {
    apiFetch.mockResolvedValue({ equipe: [membro({ fotoUrl: 'https://exemplo/ana.jpg' })] })
    const { container } = render(<EquipeCards setor={null} />)
    await screen.findByText('Ana Souza')
    const img = container.querySelector('img.onb-time-foto') as HTMLImageElement | null
    expect(img).not.toBeNull()
    expect(img?.src).toBe('https://exemplo/ana.jpg')
  })

  it('põe as iniciais no mesmo círculo de quem não tem foto', async () => {
    const { container } = render(<EquipeCards setor={null} />)
    await screen.findByText('Ana Souza')
    expect(container.querySelector('img.onb-time-foto')).toBeNull()
    expect(container.querySelector('.onb-time-iniciais')?.textContent).toBe('AS')
  })

  it('cai nas iniciais quando a URL assinada não carrega', async () => {
    apiFetch.mockResolvedValue({ equipe: [membro({ fotoUrl: 'https://exemplo/vencida.jpg' })] })
    const { container } = render(<EquipeCards setor={null} />)
    await screen.findByText('Ana Souza')
    fireEvent.error(container.querySelector('img.onb-time-foto') as HTMLImageElement)
    // Timeout folgado de propósito: rodando a suíte INTEIRA, com os workers
    // disputando a máquina, o re-render depois do evento já passou do 1 s
    // padrão do waitFor e o teste falhou sozinho. Sob `vitest run` deste
    // arquivo ele responde na hora.
    await waitFor(
      () => expect(container.querySelector('.onb-time-iniciais')?.textContent).toBe('AS'),
      { timeout: 5000 },
    )
    expect(container.querySelector('img.onb-time-foto')).toBeNull()
  })

  it('mostra cargo e setor na mesma linha, separados por ponto', async () => {
    render(<EquipeCards setor={null} />)
    expect(await screen.findByText('Analista · TI')).toBeInTheDocument()
  })

  it('avisa quando não há ninguém no setor, em vez de deixar a seção vazia', async () => {
    apiFetch.mockResolvedValue({ equipe: [] })
    render(<EquipeCards setor="Jurídico" />)
    expect(await screen.findByText(/Nenhuma pessoa do setor “Jurídico”/)).toBeInTheDocument()
  })

  it('mostra primeiro nome e último sobrenome no card, e não o nome completo', async () => {
    apiFetch.mockResolvedValue({ equipe: [membro({ nome: 'Maria Clara de Souza Lima' })] })
    render(<EquipeCards setor={null} />)
    expect(await screen.findByText('Maria Lima')).toBeInTheDocument()
    expect(screen.queryByText('Maria Clara de Souza Lima')).toBeNull()
  })

  it('não deixa quem está sem nome sumir do time', async () => {
    apiFetch.mockResolvedValue({ equipe: [membro({ nome: null })] })
    const { container } = render(<EquipeCards setor={null} />)
    expect(await screen.findByText('Sem nome')).toBeInTheDocument()
    expect(container.querySelector('.onb-time-iniciais')?.textContent).toBe('?')
  })
})
