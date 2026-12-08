import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import {
  TESTE_IDS,
  chaveDeRespondido,
  ehTesteId,
  jaRespondeuTestePublico,
  linkPublicoDoTeste,
  marcarTestePublicoRespondido,
} from '../lib'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))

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
  supabase: { from: () => consulta() },
}))
vi.mock('../../../shared/services/api', () => ({ apiFetch }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: 'colaborador',
    realRole: 'colaborador',
    funcao: null,
    session: { user: { id: 'u-eu' } },
  }),
}))

const { default: TestesPage } = await import('../pages/TestesPage')

describe('o link público de cada teste', () => {
  it('é a rota /teste/<id> na origem do portal', () => {
    expect(linkPublicoDoTeste('disc', 'https://rh.exemplo.com')).toBe(
      'https://rh.exemplo.com/teste/disc',
    )
  })

  it('só reconhece os quatro testes autorrespondidos', () => {
    for (const id of TESTE_IDS) expect(ehTesteId(id)).toBe(true)
    expect(ehTesteId('profile')).toBe(false)
    expect(ehTesteId('')).toBe(false)
    expect(ehTesteId(undefined)).toBe(false)
  })

  it('lembra no navegador quem já respondeu, por teste', () => {
    localStorage.clear()
    expect(jaRespondeuTestePublico('ie')).toBe(false)
    marcarTestePublicoRespondido('ie')
    expect(jaRespondeuTestePublico('ie')).toBe(true)
    expect(jaRespondeuTestePublico('disc')).toBe(false)
    expect(localStorage.getItem(chaveDeRespondido('ie'))).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  })
})

describe('Meus testes — o link público', () => {
  const escrever = vi.fn(() => Promise.resolve())

  beforeEach(() => {
    escrever.mockClear()
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: escrever },
      configurable: true,
    })
  })

  it('cada um dos quatro cards copia o próprio link', async () => {
    render(<TestesPage />)
    const botoes = await screen.findAllByRole('button', { name: 'Copiar link público' })
    expect(botoes).toHaveLength(TESTE_IDS.length)
    const cardDisc = screen.getByRole('heading', { name: 'D · I · S · C' }).closest('.tcard') as HTMLElement
    expect(within(cardDisc).getByText('DISC')).toHaveClass('tc-tag')
    fireEvent.click(within(cardDisc).getByRole('button', { name: 'Copiar link público' }))
    expect(escrever).toHaveBeenCalledWith(`${window.location.origin}/teste/disc`)
    expect(await screen.findByText(/Link copiado/)).toBeInTheDocument()
  })
})
