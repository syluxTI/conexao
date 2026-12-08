import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * O SELETOR QUE DEFINE QUEM É O CFO.
 *
 * Sem esta opção, NINGUÉM no portal aprova nada: a assinatura das solicitações
 * financeiras é da função `aprovador_financeiro`, e a única forma de concedê-la
 * é este `<select>` da ficha. Se a opção sumir, o fluxo inteiro do §9 morre em
 * silêncio — a fila enche e não há quem decida.
 *
 * Vale a pena dizer por que ela vive AQUI e não no seletor de papel: "CFO" e
 * "C-Level" são coisas diferentes nesta casa. C-Level é o PAPEL de quem tem
 * visão da empresa; CFO é a FUNÇÃO de quem assina o pagamento. Quem procura
 * "CFO" na lista de perfis não vai encontrar, e é isso que estes testes
 * documentam.
 */

const { visao, apiFetch } = vi.hoisted(() => ({
  visao: { atual: 'rh' as string },
  apiFetch: vi.fn(),
}))

const PERFIS = [
  {
    id: 'p1',
    nome: 'Anderson Lucas',
    papel: 'cfo',
    funcao_especifica: 'financeiro',
    setor: 'Diretoria',
    cargo: 'Diretor',
    gestor_id: null,
    data_contrato: '2024-01-10',
  },
]

function resultado(dados: unknown[]) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    order: () => passo,
    // A ficha pede `maybeSingle` ao carregar o perfil comportamental. Sem ele
    // no stub, a promessa rejeita fora do teste e o vitest acusa erro não
    // tratado — verde no caso, sujo no relatório.
    maybeSingle: () => Promise.resolve({ data: null, error: null }),
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: dados, error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: {
    from: (tabela: string) => resultado(tabela === 'profiles' ? PERFIS : []),
    rpc: () => resultado([]),
  },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: visao.atual,
    funcao: null,
    session: { user: { id: 'u9', email: 'rh@brleducacao.com.br' } },
  }),
}))

const { default: CadastroPage } = await import('../pages/CadastroPage')

/** Abre a ficha do Anderson e clica em Editar — onde os dois seletores vivem. */
async function abrirEdicao() {
  render(<CadastroPage />)
  // A aba inicial é "Novo cadastro"; a ficha vive na de prestadores.
  fireEvent.click(await screen.findByRole('button', { name: 'Prestadores cadastrados' }))
  fireEvent.click(await screen.findByText('Anderson Lucas'))
  fireEvent.click(await screen.findByRole('button', { name: /^Editar$/ }))
  await waitFor(() => expect(screen.getByLabelText(/Função específica/)).toBeInTheDocument())
}

describe('definir quem é o CFO', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ ok: true })
  })

  it('o seletor de função oferece CFO — é a única porta para a alçada de aprovação', async () => {
    await abrirEdicao()
    const funcao = screen.getByLabelText(/Função específica/)
    expect(within(funcao).getByRole('option', { name: 'CFO' })).toBeInTheDocument()
  })

  it('oferece também Financeiro e a opção de não ter função nenhuma', async () => {
    await abrirEdicao()
    const funcao = screen.getByLabelText(/Função específica/)
    expect(within(funcao).getByRole('option', { name: 'Financeiro' })).toBeInTheDocument()
    expect(within(funcao).getByRole('option', { name: '— Nenhuma —' })).toBeInTheDocument()
  })

  /*
   * O caso que explica a confusão de quem procura "CFO" e não acha: ele não
   * está entre os PERFIS. Procurar ali é natural — e é por isso que o texto de
   * ajuda dos dois campos precisa continuar dizendo o que cada um faz.
   */
  it('CFO não aparece no seletor de perfil — lá moram os quatro papéis', async () => {
    await abrirEdicao()
    const papel = screen.getByLabelText(/Perfil de liberação/)
    expect(within(papel).queryByRole('option', { name: 'CFO' })).toBeNull()
    expect(within(papel).getByRole('option', { name: 'C-Level' })).toBeInTheDocument()
  })

})
