import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { organizarDestaques } from '../destaquesDoMes'
import type { LinhaDoDestaque } from '../destaquesDoMes'

/**
 * O quadro do Início mostra SÓ o que o RH publicou (0145). O recorte é do
 * banco: a função `destaques_do_mes()` devolve apenas as indicações publicadas
 * da competência, e a policy `destaques_select` (0006) continua restrita à
 * gestão. Aqui se prende o que é da TELA — a ordem das categorias, o rosto que
 * cai para iniciais e o quadro que não nasce em mês sem ninguém.
 */

const { apiFetch, rpc } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  rpc: vi.fn(),
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))
vi.mock('../../../shared/services/supabaseClient', () => ({ supabase: { rpc } }))

import { DashDestaques } from '../DashDestaques'

function linha(over: Partial<LinhaDoDestaque> = {}): LinhaDoDestaque {
  return {
    user_id: 'u-1',
    nome: 'Ana Beatriz Ferreira dos Santos',
    cargo: 'Analista de Customer Success',
    setor: 'Customer Success',
    categoria: 'desempenho',
    justificativa: 'Fechou o mês com a melhor nota de satisfação.',
    tem_foto: false,
    ...over,
  }
}

beforeEach(() => {
  apiFetch.mockReset()
  apiFetch.mockResolvedValue({ url: 'https://exemplo/foto.webp' })
  rpc.mockReset()
  rpc.mockResolvedValue({ data: [], error: null })
})

describe('organizarDestaques', () => {
  it('ordena pelas quatro categorias do original, e o nome só desempata', () => {
    const lista = organizarDestaques([
      linha({ user_id: 'a', nome: 'Zuleica Dias', categoria: 'colaboracao' }),
      linha({ user_id: 'b', nome: 'Bruno Lima', categoria: 'valores' }),
      linha({ user_id: 'c', nome: 'Ana Prado', categoria: 'colaboracao' }),
      linha({ user_id: 'd', nome: 'Caio Borges', categoria: 'desempenho' }),
    ])
    expect(lista.map((p) => p.nome)).toEqual([
      'Caio Borges',
      'Bruno Lima',
      'Ana Prado',
      'Zuleica Dias',
    ])
  })

  it('encurta o nome, como o mural faz', () => {
    const [p] = organizarDestaques([linha()])
    expect(p.nome).toBe('Ana Santos')
  })

  it('justificativa em branco vira ausência, e não uma linha vazia na tela', () => {
    expect(organizarDestaques([linha({ justificativa: '   ' })])[0].justificativa).toBeNull()
    expect(organizarDestaques([linha({ justificativa: null })])[0].justificativa).toBeNull()
  })

  it('a mesma pessoa reconhecida em duas categorias aparece duas vezes', () => {
    const lista = organizarDestaques([
      linha({ categoria: 'desempenho' }),
      linha({ categoria: 'superacao' }),
    ])
    expect(lista).toHaveLength(2)
    expect(lista.map((p) => p.categoria)).toEqual(['desempenho', 'superacao'])
  })

  it('nome nulo não descarta a pessoa do quadro', () => {
    expect(organizarDestaques([linha({ nome: null })])[0].nome).toBe('—')
  })
})

describe('Quadro de destaques do Início', () => {
  it('mês sem destaque publicado não desenha o quadro', async () => {
    render(<DashDestaques />)
    await waitFor(() => expect(rpc).toHaveBeenCalled())
    expect(screen.queryByText('Destaques do mês')).toBeNull()
  })

  it('pergunta ao banco pela competência do mês corrente', async () => {
    render(<DashDestaques />)
    await waitFor(() => expect(rpc).toHaveBeenCalled())
    const [nome, args] = rpc.mock.calls[0] as [string, { referencia: string }]
    expect(nome).toBe('destaques_do_mes')
    expect(args.referencia).toMatch(/^\d{4}-\d{2}-01$/)
  })

  it('desenha nome, cargo e a categoria de cada pessoa reconhecida', async () => {
    rpc.mockResolvedValue({ data: [linha()], error: null })
    render(<DashDestaques />)

    expect(await screen.findByText('Destaques do mês')).toBeInTheDocument()
    expect(screen.getByText('Ana Santos')).toBeInTheDocument()
    expect(screen.getByText('Analista de Customer Success')).toBeInTheDocument()
    expect(screen.getByText('Desempenho / resultado')).toBeInTheDocument()
    expect(
      screen.getByText('Fechou o mês com a melhor nota de satisfação.'),
    ).toBeInTheDocument()
  })

  it('quem não tem foto entra pelas iniciais, e o quadro não pede a imagem', async () => {
    rpc.mockResolvedValue({ data: [linha({ tem_foto: false })], error: null })
    render(<DashDestaques />)

    expect(await screen.findByText('AS')).toBeInTheDocument()
    expect(apiFetch).not.toHaveBeenCalled()
  })

  it('quem tem foto recebe a URL assinada pelo backend, não um caminho do Storage', async () => {
    rpc.mockResolvedValue({ data: [linha({ tem_foto: true })], error: null })
    render(<DashDestaques />)

    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/api/destaques/u-1/foto'))
  })

  it('foto que o backend recusa cai nas iniciais, em vez de deixar o buraco', async () => {
    apiFetch.mockRejectedValue(new Error('Esta pessoa não está no quadro deste mês.'))
    rpc.mockResolvedValue({ data: [linha({ user_id: 'u-sem-foto', tem_foto: true })], error: null })
    render(<DashDestaques />)

    expect(await screen.findByText('AS')).toBeInTheDocument()
  })
})
