import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { ID_ENTREVISTA_DESLIGAMENTO } from '../lib'

/**
 * O "LINK DE SAÍDA" É SÓ DA ENTREVISTA DE DESLIGAMENTO.
 *
 * Ele nascia em TODO cartão da aba Pesquisas, porque a entrevista é uma linha
 * de `pesquisas` como as outras — e ali ele não é um botão a mais, é o botão
 * ERRADO: abre a lista de DESLIGADOS e mostra o acesso de uso único que cada um
 * recebeu ao sair. Numa pesquisa de clima isso oferece ao RH exatamente o
 * conjunto de pessoas que NÃO deveria responder.
 *
 * No lugar dele, nas demais, "Link de formulário": escolhe colaboradores ATIVOS
 * e manda o endereço do questionário por e-mail.
 *
 * ⚠️ UM OU O OUTRO, NUNCA OS DOIS, e nunca nenhum — é o que este arquivo mede
 * em cada cartão. Um cartão com os dois convidaria ao clique errado; um sem
 * nenhum deixaria a pesquisa sem jeito de chegar a quem responde.
 *
 * A CONDIÇÃO É SOBRE O ID, não sobre o nome: o nome é texto livre que o RH
 * edita na própria tela, e um filtro por `/desligamento/i` devolveria a lista
 * de desligados a uma pesquisa de clima no dia em que alguém a renomeasse —
 * sem erro nenhum para avisar. Pesquisa NOVA cai no "Link de formulário" sem
 * precisar de nada, porque a regra não é uma lista a manter.
 */

const PESQUISAS = [
  {
    id: ID_ENTREVISTA_DESLIGAMENTO,
    nome: 'Entrevista de Desligamento',
    descricao: null,
    alvo: 'empresa',
    setor: null,
    data_expiracao: null,
    status: 'ativa',
    mensagem_inicial: null,
    mensagem_final: null,
    criado_por: null,
    created_at: '2026-01-02T00:00:00Z',
  },
  {
    id: 'p-clima',
    nome: 'Clima 2026',
    descricao: null,
    alvo: 'empresa',
    setor: null,
    data_expiracao: null,
    status: 'ativa',
    mensagem_inicial: null,
    mensagem_final: null,
    criado_por: null,
    created_at: '2026-01-01T00:00:00Z',
  },
]

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }))

function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: tabela === 'pesquisas' ? PESQUISAS : [], error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (t: string) => consulta(t) },
}))
vi.mock('../../../shared/services/api', () => ({ apiFetch }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({ role: 'rh', realRole: 'rh', funcao: null, session: { user: { id: 'u1' } } }),
}))

/* Os dois modais buscariam sozinhos no banco; aqui só interessa QUAL abriu. */
vi.mock('../ModalLinkDeSaida', () => ({
  ModalLinkDeSaida: ({ pesquisaId }: { pesquisaId: string }) => (
    <div data-testid="modal-saida">{pesquisaId}</div>
  ),
}))
vi.mock('../ModalEnvioDeFormulario', () => ({
  ModalEnvioDeFormulario: ({ pesquisa }: { pesquisa: { id: string } }) => (
    <div data-testid="modal-formulario">{pesquisa.id}</div>
  ),
}))

const { default: PesquisasPage } = await import('../pages/PesquisasPage')

/** O cartão daquela pesquisa, pelo título dentro dele. */
function cartao(nome: string): HTMLElement {
  const alvo = screen.getByRole('heading', { name: nome }).closest('.pq-card')
  if (alvo == null) throw new Error(`não achei o cartão de ${nome}`)
  return alvo as HTMLElement
}

async function abrirAba() {
  apiFetch.mockReset()
  apiFetch.mockResolvedValue({})
  render(<PesquisasPage />)
  await screen.findByRole('heading', { name: 'Clima 2026' })
}

describe('os botões de link na aba Pesquisas', () => {
  it('dá o “Link de saída” à Entrevista de Desligamento, e só a ela', async () => {
    await abrirAba()

    const entrevista = within(cartao('Entrevista de Desligamento'))
    expect(entrevista.getByRole('button', { name: /Link de saída/ })).toBeInTheDocument()
    expect(entrevista.queryByRole('button', { name: /Link de formulário/ })).toBeNull()
  })

  it('dá o “Link de formulário” às demais pesquisas, e nelas não oferece o de saída', async () => {
    await abrirAba()

    const clima = within(cartao('Clima 2026'))
    expect(clima.getByRole('button', { name: /Link de formulário/ })).toBeInTheDocument()
    expect(clima.queryByRole('button', { name: /Link de saída/ })).toBeNull()
  })

  it('abre a lista de desligados pelo botão da entrevista', async () => {
    await abrirAba()

    fireEvent.click(
      within(cartao('Entrevista de Desligamento')).getByRole('button', { name: /Link de saída/ }),
    )

    expect(screen.getByTestId('modal-saida')).toHaveTextContent(ID_ENTREVISTA_DESLIGAMENTO)
    expect(screen.queryByTestId('modal-formulario')).toBeNull()
  })

  it('abre o envio por e-mail pelo botão das demais, já apontado para aquela pesquisa', async () => {
    await abrirAba()

    fireEvent.click(within(cartao('Clima 2026')).getByRole('button', { name: /Link de formulário/ }))

    expect(screen.getByTestId('modal-formulario')).toHaveTextContent('p-clima')
    expect(screen.queryByTestId('modal-saida')).toBeNull()
  })
})
