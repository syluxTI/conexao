import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'

/**
 * O CARD "SOLICITAR ADIANTAMENTO" É UMA SANFONA, E NASCE FECHADO (05/11/2026)
 * — pedido do dono do sistema para a aba Adiantamento do Financeiro.
 *
 * A aba abre por padrão, e o formulário de pedir ocupava a primeira dobra
 * inteira para todo mundo — inclusive para quem entra ali só para olhar a fila
 * ou os próprios pedidos. Fechado, o card vira uma linha com o título; quem
 * quer pedir clica e o formulário desce.
 *
 * O que estes testes guardam:
 *
 * 1. Fechado é FECHADO: os campos não estão no documento (não é `display:
 *    none`), e o cabeçalho se anuncia recolhido.
 * 2. Um clique no cabeçalho abre; outro fecha.
 * 3. O que o cabeçalho diz continua legível fechado — o título e a etiqueta de
 *    quem está olhando.
 */

const { visao, apiFetch } = vi.hoisted(() => ({
  visao: { atual: 'colaborador' as string, id: 'u1' },
  apiFetch: vi.fn(),
}))

const PERFIS = [{ id: 'u1', nome: 'Ana Liderada', setor: 'Comercial' }]

function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: tabela === 'profiles' ? PERFIS : [], error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (t: string) => consulta(t), rpc: (f: string) => consulta(f) },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: visao.atual,
    funcao: null,
    session: { user: { id: visao.id } },
  }),
}))

const { default: FinanceiroPage } = await import('../pages/FinanceiroPage')

/** O cabeçalho-botão do card — a aba Adiantamento é a que abre por padrão. */
async function cabecalho() {
  return await screen.findByRole('button', { name: /Solicitar adiantamento/ })
}

beforeEach(() => {
  apiFetch.mockReset()
  apiFetch.mockResolvedValue({ adiantamento: { id: 'a1' } })
  visao.atual = 'colaborador'
})

describe('o card "Solicitar adiantamento" nasce fechado', () => {
  it('o cabeçalho é um botão recolhido, e o formulário não está na tela', async () => {
    render(<FinanceiroPage />)
    const botao = await cabecalho()
    expect(botao).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByLabelText(/Valor solicitado/)).toBeNull()
    expect(screen.queryByRole('button', { name: /^Solicitar$/ })).toBeNull()
  })

  it('o título e a etiqueta de quem olha continuam legíveis com o card fechado', async () => {
    render(<FinanceiroPage />)
    const botao = await cabecalho()
    expect(within(botao).getByRole('heading', { name: 'Solicitar adiantamento' })).toBeInTheDocument()
    expect(botao).toHaveTextContent('Visão do colaborador')
  })

  it('para o RH também nasce fechado, com a etiqueta de emergência no cabeçalho', async () => {
    visao.atual = 'rh'
    render(<FinanceiroPage />)
    const botao = await cabecalho()
    expect(botao).toHaveAttribute('aria-expanded', 'false')
    expect(botao).toHaveTextContent('Emergência · RH')
    expect(screen.queryByLabelText(/Colaborador/)).toBeNull()
  })
})

describe('o clique no cabeçalho abre e fecha como sanfona', () => {
  it('um clique abre: os campos do pedido aparecem', async () => {
    render(<FinanceiroPage />)
    const botao = await cabecalho()
    fireEvent.click(botao)
    expect(botao).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByLabelText(/Valor solicitado/)).toBeInTheDocument()
    expect(screen.getByLabelText(/Motivação/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Solicitar$/ })).toBeInTheDocument()
  })

  it('o segundo clique fecha de novo, e os campos saem do documento', async () => {
    render(<FinanceiroPage />)
    const botao = await cabecalho()
    fireEvent.click(botao)
    expect(screen.getByLabelText(/Valor solicitado/)).toBeInTheDocument()
    fireEvent.click(botao)
    expect(botao).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByLabelText(/Valor solicitado/)).toBeNull()
  })

  it('o que está embaixo do card não depende dele: "Meus adiantamentos" segue na tela', async () => {
    render(<FinanceiroPage />)
    await cabecalho()
    expect(await screen.findByRole('heading', { name: 'Meus adiantamentos' })).toBeInTheDocument()
  })
})
