import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import TempoDeCasaPage from '../pages/TempoDeCasaPage'
import { VARIAVEL_DA_ESCALA } from '../animacoes'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))

const QUADRO = [
  {
    id: 'a',
    nome: 'Ana Souza',
    cargo: 'Diretora de Marketing',
    setor: 'Marketing',
    admissao: '2015-03-02',
    fotoUrl: null,
  },
  {
    id: 'b',
    nome: 'Bruno Lima',
    cargo: 'Analista',
    setor: 'Comercial',
    admissao: '2018-06-10',
    fotoUrl: null,
  },
  {
    id: 'c',
    nome: 'Carla Dias',
    cargo: 'Designer',
    setor: 'Marketing',
    admissao: '2021-01-05',
    fotoUrl: null,
  },
  {
    id: 'd',
    nome: 'Davi Rocha',
    cargo: 'Suporte',
    setor: 'TI',
    admissao: '2026-02-01',
    fotoUrl: null,
  },
]

function switchDasSecoes() {
  return screen.getByRole('tablist', { name: 'Seções do Tempo de casa' })
}

function botaoDoPainel() {
  return screen.getByRole('button', { name: /Painel de cronograma|Voltar ao programa/ })
}

beforeEach(() => {
  apiFetch.mockReset()
  apiFetch.mockResolvedValue({ pessoas: QUADRO })
})

describe('a tela Tempo de casa', () => {
  it('abre no programa, com as três opções do switch e nenhuma a mais', () => {
    render(<TempoDeCasaPage />)
    const abas = within(switchDasSecoes()).getAllByRole('tab')
    expect(abas.map((b) => b.textContent)).toEqual([
      'O programa',
      'Coleção Seleta',
      'Veteranos',
    ])
    expect(abas[0]).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByText('Coleção Seleta do Legado')).toBeInTheDocument()
  })

  it('deixa o botão do painel FORA do switch, e não como uma quarta aba', () => {
    render(<TempoDeCasaPage />)
    expect(switchDasSecoes()).not.toContainElement(botaoDoPainel())
  })

  it('troca de seção ao clicar, mostrando a coleção e os veteranos', () => {
    render(<TempoDeCasaPage />)

    fireEvent.click(screen.getByRole('tab', { name: 'Coleção Seleta' }))
    expect(screen.getByText(/Coleção Seleta do Legado, 1º ao 5º ano/)).toBeInTheDocument()
    expect(screen.getByText('Jaqueta de couro, calça e calçado')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('tab', { name: 'Veteranos' }))
    expect(screen.getByText(/Trajetória de Veteranos, 6º ao 10º ano/)).toBeInTheDocument()
    expect(screen.getByText('Prêmio dos Sonhos')).toBeInTheDocument()
  })

  it('só consulta o cronograma quando o painel é aberto', async () => {
    render(<TempoDeCasaPage />)
    expect(apiFetch).not.toHaveBeenCalled()

    fireEvent.click(botaoDoPainel())
    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/api/tempo-de-casa/cronograma'))
  })

  it('monta o pódio com os três mais antigos e a lista com o quadro inteiro', async () => {
    render(<TempoDeCasaPage />)
    fireEvent.click(botaoDoPainel())

    const podio = await screen.findByRole('list', { name: 'Pódio de tempo de casa' })
    const lugares = within(podio).getAllByRole('listitem')
    expect(lugares).toHaveLength(3)
    expect(lugares[0]).toHaveTextContent('Ana Souza')
    expect(lugares[0]).toHaveAttribute('data-lugar', '1')
    expect(lugares[2]).toHaveTextContent('Carla Dias')

    const lista = screen.getByRole('list', { name: 'Trajetória do quadro ativo' })
    expect(within(lista).getByText('Davi Rocha')).toBeInTheDocument()
  })

  it('mostra cada pessoa como cartão: nome, cargo, entrada e nível com a etapa', async () => {
    render(<TempoDeCasaPage />)
    fireEvent.click(botaoDoPainel())

    const lista = await screen.findByRole('list', { name: 'Trajetória do quadro ativo' })
    const cartoes = within(lista).getAllByRole('listitem')
    expect(cartoes).toHaveLength(QUADRO.length)

    const primeiro = cartoes[0]
    expect(primeiro).toHaveTextContent('Ana Souza')
    expect(primeiro).toHaveTextContent('Diretora de Marketing')
    expect(primeiro).toHaveTextContent('Entrou em 02/03/2015')
    expect(primeiro).toHaveTextContent('de contribuição')
    expect(primeiro).toHaveTextContent(/Nível \d+/)
    expect(primeiro).toHaveTextContent('Realizar')
    expect(primeiro).not.toHaveTextContent('Marketing·')
  })

  it('filtra a lista pela busca sem mexer no pódio', async () => {
    render(<TempoDeCasaPage />)
    fireEvent.click(botaoDoPainel())
    await screen.findByRole('list', { name: 'Pódio de tempo de casa' })

    fireEvent.change(screen.getByRole('searchbox', { name: 'Buscar no painel de cronograma' }), {
      target: { value: 'comercial' },
    })

    const lista = screen.getByRole('list', { name: 'Trajetória do quadro ativo' })
    expect(within(lista).getByText('Bruno Lima')).toBeInTheDocument()
    expect(within(lista).queryByText('Davi Rocha')).not.toBeInTheDocument()
    expect(
      within(screen.getByRole('list', { name: 'Pódio de tempo de casa' })).getAllByRole(
        'listitem',
      ),
    ).toHaveLength(3)
  })

  it('anima a escala do painel quando o range é arrastado', async () => {
    const { container } = render(<TempoDeCasaPage />)
    fireEvent.click(botaoDoPainel())
    await screen.findByRole('list', { name: 'Pódio de tempo de casa' })

    const zoom = container.querySelector('.tdc-zoom') as HTMLElement
    fireEvent.change(screen.getByRole('slider', { name: 'Escala do painel' }), {
      target: { value: '60' },
    })

    await waitFor(() => {
      const escala = Number(zoom.style.getPropertyValue(VARIAVEL_DA_ESCALA))
      expect(escala).toBeGreaterThan(0)
      expect(escala).toBeLessThan(1)
    })
    await waitFor(() => {
      expect(Number(zoom.style.getPropertyValue(VARIAVEL_DA_ESCALA))).toBeCloseTo(0.6, 2)
    })
  })

  it('volta para o programa pelo próprio botão do painel', async () => {
    render(<TempoDeCasaPage />)
    fireEvent.click(botaoDoPainel())
    await screen.findByRole('list', { name: 'Pódio de tempo de casa' })

    fireEvent.click(screen.getByRole('button', { name: 'Voltar ao programa' }))
    expect(screen.getByText('Coleção Seleta do Legado')).toBeInTheDocument()
    expect(
      screen.queryByRole('list', { name: 'Pódio de tempo de casa' }),
    ).not.toBeInTheDocument()
  })

  it('explica a falha em vez de deixar a tela carregando para sempre', async () => {
    apiFetch.mockRejectedValueOnce(new Error('Falha ao falar com o servidor.'))
    render(<TempoDeCasaPage />)
    fireEvent.click(botaoDoPainel())

    expect(await screen.findByText('Falha ao falar com o servidor.')).toBeInTheDocument()
  })
})
