import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'

/**
 * Baixar o mapa do organograma é do RH.
 *
 * Quem consulta a aba vê o mesmo desenho na tela; o arquivo existe para quem
 * APRESENTA o organograma fora do portal, e isso é trabalho do RH. O teste
 * prende os dois lados: o botão aparece para o RH e não aparece para os demais.
 */

const { apiFetch, papel, baixarOrganogramaPng } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  papel: { atual: 'rh' as string },
  baixarOrganogramaPng: vi.fn(),
}))

function consulta() {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    limit: () => passo,
    maybeSingle: () => passo,
    single: () => passo,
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
    role: papel.atual,
    realRole: papel.atual,
    session: { user: { id: 'u-1' } },
  }),
}))

vi.mock('../organogramaImagem', async () => {
  const real = await vi.importActual<typeof import('../organogramaImagem')>('../organogramaImagem')
  return { ...real, baixarOrganogramaPng }
})

import CulturaPage from '../pages/CulturaPage'

const PESSOAS = [
  { id: '1', nome: 'Ana Prado', cargo: 'CEO · Proprietária', setor: 'Liderança' },
  { id: '2', nome: 'Carla Dias', cargo: 'Gerente Comercial', setor: 'Comercial' },
]

/** Abre a aba Organograma com o elenco já carregado. */
async function abrirOrganograma() {
  render(<CulturaPage />)
  fireEvent.click(screen.getByRole('button', { name: 'Organograma' }))
  await screen.findByText('Organograma · BRL Educação')
  await waitFor(() => expect(screen.getByText('colaboradores')).toBeInTheDocument())
}

beforeEach(() => {
  papel.atual = 'rh'
  apiFetch.mockReset()
  baixarOrganogramaPng.mockReset()
  baixarOrganogramaPng.mockResolvedValue(undefined)
  apiFetch.mockImplementation((rota: string) =>
    String(rota).includes('organograma')
      ? Promise.resolve({ pessoas: PESSOAS })
      : Promise.resolve({}),
  )
})

describe('Organograma — baixar a imagem', () => {
  it('o total de colaboradores aparece no canto, e conta o CEO junto', async () => {
    await abrirOrganograma()
    const caixa = document.querySelector('.oc-total')
    expect(caixa?.querySelector('b')?.textContent).toBe('2')
    expect(caixa?.querySelector('span')?.textContent).toBe('colaboradores')
  })

  it('quem não é RH também vê o total — o número não é do RH, é da empresa', async () => {
    papel.atual = 'lider'
    await abrirOrganograma()
    expect(document.querySelector('.oc-total b')?.textContent).toBe('2')
  })

  it('o RH tem o botão no cabeçalho do bloco', async () => {
    await abrirOrganograma()
    expect(screen.getByRole('button', { name: /Baixar imagem/ })).toBeInTheDocument()
  })

  it('quem não é RH não tem o botão', async () => {
    papel.atual = 'lider'
    await abrirOrganograma()
    expect(screen.queryByRole('button', { name: /Baixar imagem/ })).toBeNull()
  })

  it('clicar gera o PNG a partir do organograma montado', async () => {
    await abrirOrganograma()
    fireEvent.click(screen.getByRole('button', { name: /Baixar imagem/ }))

    await waitFor(() => expect(baixarOrganogramaPng).toHaveBeenCalledTimes(1))
    const [org, nome] = baixarOrganogramaPng.mock.calls[0] as [
      { ceo: { nome: string } | null },
      string,
    ]
    expect(org.ceo?.nome).toBe('Ana Prado')
    expect(nome).toMatch(/^Organograma BRL - \d{4}-\d{2}-\d{2}\.png$/)
  })

  it('o clique reconsulta o Cadastro, e desenha quem chegou depois de a aba abrir', async () => {
    await abrirOrganograma()
    const chamadasAteAqui = apiFetch.mock.calls.filter((c) =>
      String(c[0]).includes('organograma'),
    ).length

    apiFetch.mockImplementation((rota: string) =>
      String(rota).includes('organograma')
        ? Promise.resolve({
            pessoas: [
              ...PESSOAS,
              { id: '3', nome: 'Davi Reis', cargo: 'Closer', setor: 'Comercial' },
            ],
          })
        : Promise.resolve({}),
    )
    fireEvent.click(screen.getByRole('button', { name: /Baixar imagem/ }))

    await waitFor(() => expect(baixarOrganogramaPng).toHaveBeenCalledTimes(1))
    expect(
      apiFetch.mock.calls.filter((c) => String(c[0]).includes('organograma')).length,
    ).toBeGreaterThan(chamadasAteAqui)

    const [org] = baixarOrganogramaPng.mock.calls[0] as [
      { colunas: { areas: { membros: { nome: string }[] }[] }[] },
    ]
    const todos = org.colunas.flatMap((c) => c.areas.flatMap((a) => a.membros.map((m) => m.nome)))
    expect(todos).toContain('Davi Reis')
  })

  it('consulta que falha no clique ainda baixa, com o que está na tela', async () => {
    await abrirOrganograma()
    apiFetch.mockRejectedValue(new Error('rede fora'))
    fireEvent.click(screen.getByRole('button', { name: /Baixar imagem/ }))

    await waitFor(() => expect(baixarOrganogramaPng).toHaveBeenCalledTimes(1))
    const [org] = baixarOrganogramaPng.mock.calls[0] as [{ ceo: { nome: string } | null }]
    expect(org.ceo?.nome).toBe('Ana Prado')
  })

  it('falha ao gerar vira aviso na tela, não silêncio', async () => {
    // Um botão que não faz nada visível é indistinguível de um botão quebrado.
    baixarOrganogramaPng.mockRejectedValue(new Error('Não foi possível gerar a imagem.'))
    await abrirOrganograma()
    fireEvent.click(screen.getByRole('button', { name: /Baixar imagem/ }))

    expect(await screen.findByText('Não foi possível gerar a imagem.')).toBeInTheDocument()
  })
})
