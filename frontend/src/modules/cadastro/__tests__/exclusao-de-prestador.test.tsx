import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))

const PRESTADORES = [
  {
    id: 'p1',
    nome: 'Bruno Silva',
    setor: 'Comercial',
    cargo: 'Analista',
    papel: 'colaborador',
    data_contrato: '2024-01-10',
  },
]

function resultado(dados: unknown[]) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    order: () => passo,
    maybeSingle: () => Promise.resolve({ data: null, error: null }),
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: dados, error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: {
    from: (tabela: string) => resultado(tabela === 'profiles' ? PRESTADORES : []),
    rpc: () => resultado([]),
  },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: 'rh',
    realRole: 'rh',
    funcao: null,
    session: { user: { id: 'u-rh', email: 'rh@brleducacao.com.br' } },
  }),
}))

const { default: CadastroPage } = await import('../pages/CadastroPage')

const PREVIA = {
  simulado: true,
  user_id: 'p1',
  nome: 'Bruno Silva',
  total: 7,
  itens: [
    { tabela: 'fichas', coluna: 'user_id', acao: 'apagar', linhas: 1 },
    { tabela: 'ponto_registros', coluna: 'user_id', acao: 'apagar', linhas: 4 },
    { tabela: 'profiles', coluna: 'id', acao: 'apagar', linhas: 1 },
    { tabela: 'agenda_eventos', coluna: 'criado_por', acao: 'desvincular', linhas: 1 },
  ],
}

async function abrirExclusao() {
  render(<CadastroPage />)
  fireEvent.click(screen.getByRole('button', { name: 'Prestadores cadastrados' }))
  fireEvent.click(await screen.findByText('Bruno Silva'))
  const ficha = await screen.findByRole('dialog', { name: 'Bruno Silva' })
  fireEvent.click(within(ficha).getByRole('button', { name: /Excluir/ }))
  return screen.findByRole('dialog', { name: 'Excluir Bruno Silva' })
}

describe('excluir um prestador pela ficha', () => {
  beforeEach(() => {
    apiFetch.mockReset()
    apiFetch.mockImplementation((rota: string, init?: { method?: string }) => {
      if (rota.endsWith('/exclusao')) return Promise.resolve({ previa: PREVIA })
      if (init?.method === 'DELETE') {
        return Promise.resolve({ exclusao: { ...PREVIA, simulado: false } })
      }
      return Promise.resolve({ arquivos: [] })
    })
  })

  it('mostra quanto vai apagar antes de pedir a confirmação', async () => {
    const modal = await abrirExclusao()
    await waitFor(() => expect(apiFetch).toHaveBeenCalledWith('/api/cadastro/prestadores/p1/exclusao'))
    expect(await within(modal).findByText('7')).toBeInTheDocument()
    expect(within(modal).getByText(/ficha cadastral/)).toBeInTheDocument()
    expect(within(modal).getByText(/registros de ponto/)).toBeInTheDocument()
  })

  it('separa o que é apagado do que apenas perde o vínculo', async () => {
    const modal = await abrirExclusao()
    const mantidos = await within(modal).findByText(/são\s+mantidos, sem o vínculo/)
    expect(mantidos.textContent).toContain('agenda eventos')
    expect(within(modal).queryByRole('listitem', { name: /agenda/ })).toBeNull()
  })

  it('não exclui enquanto a palavra de confirmação não for escrita', async () => {
    const modal = await abrirExclusao()
    const botao = within(modal).getByRole('button', { name: /Excluir definitivamente/ })
    expect(botao).toBeDisabled()

    fireEvent.change(within(modal).getByPlaceholderText('EXCLUIR'), { target: { value: 'excluir' } })
    expect(botao).not.toBeDisabled()
  })

  it('apaga pela rota DELETE e fecha a ficha ao terminar', async () => {
    const modal = await abrirExclusao()
    fireEvent.change(within(modal).getByPlaceholderText('EXCLUIR'), { target: { value: 'EXCLUIR' } })
    fireEvent.click(within(modal).getByRole('button', { name: /Excluir definitivamente/ }))

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith('/api/cadastro/prestadores/p1', { method: 'DELETE' }),
    )
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Excluir Bruno Silva' })).toBeNull(),
    )
    expect(screen.queryByRole('dialog', { name: 'Bruno Silva' })).toBeNull()
    expect(await screen.findByText(/foi excluído — 7 registro\(s\) apagados\./)).toBeInTheDocument()
  })

  it('o erro do servidor fica na tela e não apaga nada em silêncio', async () => {
    apiFetch.mockImplementation((rota: string, init?: { method?: string }) => {
      if (rota.endsWith('/exclusao')) return Promise.resolve({ previa: PREVIA })
      if (init?.method === 'DELETE') {
        return Promise.reject(new Error('Esta é a conta de administração do portal.'))
      }
      return Promise.resolve({ arquivos: [] })
    })

    const modal = await abrirExclusao()
    fireEvent.change(within(modal).getByPlaceholderText('EXCLUIR'), { target: { value: 'EXCLUIR' } })
    fireEvent.click(within(modal).getByRole('button', { name: /Excluir definitivamente/ }))

    expect(
      await within(modal).findByText('Esta é a conta de administração do portal.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: 'Excluir Bruno Silva' })).toBeInTheDocument()
  })
})
