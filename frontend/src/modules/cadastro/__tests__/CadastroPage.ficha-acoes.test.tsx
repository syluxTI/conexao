import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * A FICHA DO PRESTADOR: ROLAGEM DENTRO DELA E AÇÕES NO TOPO.
 *
 * A ficha é longa — contrato, dados pessoais, saúde, anexos — e a barra de
 * rolagem era a da página: a sobreposição escura rolava, e o título grudado
 * deixava o texto passar por cima dele. Mínimo garantido, Gerar nova senha,
 * Editar e Desligar ficavam no fim de tudo; para desligar alguém, o RH descia
 * a ficha inteira.
 *
 * Agora a ficha rola por dentro e as ações ficam fixas no topo. Junto, o erro
 * de "Gerar nova senha" passou a aparecer: fora do modo de edição ele ia para
 * um estado que nenhuma parte da tela lia.
 */

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))

const PRESTADORES = [
  { id: 'p1', nome: 'Bruno Silva', setor: 'Comercial', cargo: 'Analista', papel: 'colaborador', data_contrato: '2024-01-10' },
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

async function abrirFicha() {
  render(<CadastroPage />)
  // Para o RH a página abre em "Novo cadastro"; a lista é a outra aba.
  fireEvent.click(screen.getByRole('button', { name: 'Prestadores cadastrados' }))
  fireEvent.click(await screen.findByText('Bruno Silva'))
  return screen.findByRole('dialog', { name: 'Bruno Silva' })
}

describe('a ficha do prestador na visão do RH', () => {
  beforeEach(() => {
    apiFetch.mockReset()
    apiFetch.mockImplementation((rota: string) =>
      rota.endsWith('/senha')
        ? Promise.reject(new Error('Não foi possível gerar a senha agora.'))
        : Promise.resolve({ arquivos: [] }),
    )
  })

  it('rola por dentro do cadastro, e não a página', async () => {
    expect(await abrirFicha()).toHaveClass('rolagem-interna')
  })

  it('as quatro ações ficam no topo, antes dos dados da ficha', async () => {
    const ficha = await abrirFicha()
    const contrato = within(ficha).getByText('Data de contrato')
    for (const nome of ['Mínimo garantido', /Gerar nova senha/, 'Editar', 'Desligar']) {
      const botao = within(ficha).getByRole('button', { name: nome })
      expect(botao.closest('.modal-acoes')).not.toBeNull()
      expect(botao.compareDocumentPosition(contrato)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    }
  })

  it('o erro de gerar nova senha aparece na ficha', async () => {
    await abrirFicha()
    fireEvent.click(screen.getByRole('button', { name: /Gerar nova senha/ }))
    await waitFor(() =>
      expect(screen.getByText('Não foi possível gerar a senha agora.')).toBeInTheDocument(),
    )
  })
})
