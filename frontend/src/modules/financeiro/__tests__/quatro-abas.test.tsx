import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

/**
 * ADIANTAMENTO, RESCISÃO, REEMBOLSO E COMISSÕES — QUATRO ABAS, SEM SWITCH.
 *
 * Eram duas abas ("Adiantamento / Rescisões" e "Reembolsos / Comissões"), cada
 * uma com um switch que trocava a página inteira. O pedido (06/10/2026) foi
 * separar em quatro abas próprias: a segunda página de cada uma ficava
 * escondida atrás de um controle que nem todo mundo achava.
 *
 * O QUE ESTE ARQUIVO PRENDE:
 *
 *   1. as quatro abas existem, na ordem pedida, e os nomes antigos e os
 *      switches não existem mais;
 *   2. Rescisão e Comissões só aparecem para quem as alcança — RH, C-Level e
 *      as funções Financeiro e CFO. Adiantamento e Reembolso são de todo mundo
 *      (o colaborador pede e lê os dele ali);
 *   3. cada aba abre a própria tela, e só ela.
 */

const { visao, apiFetch } = vi.hoisted(() => ({
  visao: { atual: 'rh' as string },
  apiFetch: vi.fn(),
}))

function consulta() {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: [], error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: () => consulta(), rpc: () => consulta() },
}))

vi.mock('../../../shared/services/api', () => ({
  apiFetch: (caminho: string, opcoes?: RequestInit) => {
    apiFetch(caminho, opcoes)
    if (caminho.startsWith('/api/financeiro/rescisoes')) {
      return Promise.resolve({ rescisoes: [] })
    }
    return Promise.resolve({})
  },
}))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: ['financeiro', 'aprovador_financeiro'].includes(visao.atual)
      ? 'colaborador'
      : visao.atual,
    funcao: ['financeiro', 'aprovador_financeiro'].includes(visao.atual) ? visao.atual : null,
    viewAsRole: null,
    session: { user: { id: 'ueu' } },
  }),
}))

const { default: FinanceiroPage } = await import('../pages/FinanceiroPage')

const aba = (nome: string) => screen.queryByRole('button', { name: nome })

/** Os nomes das abas, na ordem da barra. */
function nomesDasAbas(): string[] {
  const barra = document.querySelector('.ftabs') as HTMLElement
  return [...barra.querySelectorAll('button')].map((b) => b.textContent?.trim() ?? '')
}

/** Abre a página e espera a primeira aba. */
async function abrir() {
  render(<FinanceiroPage />)
  await screen.findByRole('button', { name: 'Adiantamento' })
}

const QUEM_OPERA = ['rh', 'cfo', 'financeiro', 'aprovador_financeiro']

describe('as quatro abas', () => {
  beforeEach(() => {
    apiFetch.mockReset()
  })

  for (const papel of QUEM_OPERA) {
    it(`${papel} tem Adiantamento, Rescisão, Reembolso e Comissões, nessa ordem`, async () => {
      visao.atual = papel
      await abrir()
      const nomes = nomesDasAbas()
      const quatro = ['Adiantamento', 'Rescisão', 'Reembolso', 'Comissões']
      for (const nome of quatro) expect(nomes).toContain(nome)
      const posicoes = quatro.map((nome) => nomes.indexOf(nome))
      expect([...posicoes].sort((a, b) => a - b)).toEqual(posicoes)
    })
  }

  for (const papel of ['colaborador', 'lider']) {
    it(`${papel} tem Adiantamento e Reembolso, e não Rescisão nem Comissões — são dinheiro de terceiro`, async () => {
      visao.atual = papel
      await abrir()
      expect(aba('Reembolso')).toBeInTheDocument()
      expect(aba('Rescisão')).toBeNull()
      expect(aba('Comissões')).toBeNull()
    })
  }

  for (const papel of [...QUEM_OPERA, 'colaborador']) {
    it(`${papel} não vê mais as abas juntas nem os switches`, async () => {
      visao.atual = papel
      await abrir()
      expect(aba('Adiantamento / Rescisões')).toBeNull()
      expect(aba('Reembolsos / Comissões')).toBeNull()
      expect(screen.queryByRole('switch')).toBeNull()
    })
  }
})

describe('cada aba abre a própria tela', () => {
  beforeEach(() => {
    apiFetch.mockReset()
    visao.atual = 'rh'
  })

  it('Adiantamento é a aba de entrada: o pedido, sem as rescisões', async () => {
    await abrir()
    expect(screen.getByText('Solicitar adiantamento')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Rescisões' })).toBeNull()
  })

  it('Rescisão mostra as rescisões, sem o pedido de adiantamento', async () => {
    await abrir()
    fireEvent.click(aba('Rescisão') as HTMLElement)
    expect(await screen.findByRole('heading', { name: 'Rescisões' })).toBeInTheDocument()
    expect(screen.queryByText('Solicitar adiantamento')).toBeNull()
  })

  it('Comissões mostra o lançamento de comissão, sem o reembolso', async () => {
    await abrir()
    fireEvent.click(aba('Comissões') as HTMLElement)
    expect(await screen.findByRole('heading', { name: 'Comissões' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Lançar comissão' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Solicitar reembolso' })).toBeNull()
  })

  it('Reembolso mostra o reembolso, sem a comissão', async () => {
    await abrir()
    fireEvent.click(aba('Reembolso') as HTMLElement)
    expect(await screen.findByRole('heading', { name: 'Solicitar reembolso' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Lançar comissão' })).toBeNull()
  })

  it('a aba escolhida fica marcada', async () => {
    await abrir()
    fireEvent.click(aba('Comissões') as HTMLElement)
    expect(aba('Comissões')?.className).toMatch(/\bactive\b/)
    expect(aba('Reembolso')?.className).not.toMatch(/\bactive\b/)
  })
})
