import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

/**
 * O FINANCEIRO LÊ A FOLHA E NÃO MEXE NELA.
 *
 * A garantia de verdade é do servidor: só `GET /folha` aceita a função, e todo o
 * resto continua `requireRole('rh')`. Estes testes cuidam do outro lado — a tela
 * não pode oferecer um botão que o backend vai recusar com 403.
 *
 * O ponto de atenção é o `ehRh`, que é o que esconde as ações. Ele foi deixado
 * de fora da mudança de propósito, e é justamente isso que estes testes fixam:
 * se alguém, um dia, o afrouxar para incluir a função, os botões voltam e aqui
 * fica vermelho.
 */

const { visao, apiFetch } = vi.hoisted(() => ({
  visao: { atual: 'financeiro' as string },
  apiFetch: vi.fn(),
}))

function consulta() {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: [], error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: () => consulta(), rpc: () => consulta() },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: visao.atual === 'financeiro' ? 'colaborador' : visao.atual,
    funcao: visao.atual === 'financeiro' ? 'financeiro' : null,
    session: { user: { id: 'u1' } },
  }),
}))

const { default: FinanceiroPage } = await import('../pages/FinanceiroPage')

describe('o módulo Financeiro na visão da função específica', () => {
  beforeEach(() => {
    visao.atual = 'financeiro'
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ competencia: '2026-08-01', status: 'aberta', linhas: [] })
  })

  it('abre a aba de pagamentos, que o colaborador comum não tem', async () => {
    render(<FinanceiroPage />)
    expect(await screen.findByRole('button', { name: 'Folha de Pagamentos' })).toBeInTheDocument()
  })

  it('o colaborador comum continua sem a aba de pagamentos', async () => {
    visao.atual = 'colaborador'
    render(<FinanceiroPage />)
    await waitFor(() =>
      // Por ROLE: 'Adiantamento' também é uma opção do filtro de tipo da lista
      // de solicitações, e `getByText` passou a achar dois.
      expect(screen.getByRole('button', { name: 'Adiantamento' })).toBeInTheDocument(),
    )
    expect(screen.queryByRole('button', { name: 'Folha de Pagamentos' })).not.toBeInTheDocument()
  })

  it('a folha abre marcada como somente leitura', async () => {
    render(<FinanceiroPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Folha de Pagamentos' }))
    await waitFor(() => expect(screen.getAllByText('Somente leitura').length).toBeGreaterThan(0))
  })

  it('não oferece fechar a folha — quem fecha é o RH', async () => {
    render(<FinanceiroPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Folha de Pagamentos' }))
    await waitFor(() => expect(screen.getAllByText('Somente leitura').length).toBeGreaterThan(0))
    expect(screen.queryByRole('button', { name: /Fechar folha/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Reabrir folha/i })).not.toBeInTheDocument()
  })

  it('não oferece a coluna de ação nem o botão de ajustes', async () => {
    render(<FinanceiroPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Folha de Pagamentos' }))
    await waitFor(() => expect(screen.getAllByText('Somente leitura').length).toBeGreaterThan(0))
    expect(screen.queryByRole('button', { name: /Ajustes/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'Ação' })).not.toBeInTheDocument()
  })

  it('não decide adiantamento de ninguém: nada de agendar nem recusar', async () => {
    render(<FinanceiroPage />)
    await waitFor(() =>
      // Por ROLE: 'Adiantamento' também é uma opção do filtro de tipo da lista
      // de solicitações, e `getByText` passou a achar dois.
      expect(screen.getByRole('button', { name: 'Adiantamento' })).toBeInTheDocument(),
    )
    expect(screen.queryByRole('button', { name: /Agendar/i })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Recusar/i })).not.toBeInTheDocument()
  })
})
