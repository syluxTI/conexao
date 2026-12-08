import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'

/**
 * O SELECT DE "INDICAR DESTAQUE".
 *
 * Mesma história da aba de premiações, e por isso vale repetir o teste aqui em
 * vez de confiar que as duas abas continuem compartilhando a lista: o líder
 * abria o formulário e não encontrava NINGUÉM para indicar. A policy
 * `profiles_select_own` devolve a ele só quem tem `gestor_id` apontando para
 * ele, e esse campo é de ficha — onde ninguém do time o tinha preenchido, o
 * `<select>` nascia com uma opção só, a de "Selecione…".
 *
 * Quem responde "quem eu posso indicar" passou a ser o banco, na RPC da 0087
 * (liderados MAIS o próprio setor). Estes testes medem o que a TELA faz com
 * essa resposta — inclusive quando ela não vem.
 *
 * O painel era a página `/destaques` até 11/10/2026; hoje é uma aba de Folgas &
 * recessos, e a aba ativa chega por prop. Daí o `aba="destaques"` em vez do
 * clique no botão: os botões passaram a ser da FolgasPage.
 */

const { visao, dados } = vi.hoisted(() => ({
  visao: { atual: 'lider' as string },
  dados: { rpcQuebrada: false },
}))

/** O que a policy entrega ao líder `u1`: ele mesmo e a única liderada direta. */
const PERFIS = [
  { id: 'u1', nome: 'Eu Líder', setor: 'Comercial', gestor_id: null },
  { id: 'u2', nome: 'Ana Liderada', setor: 'Comercial', gestor_id: 'u1' },
]

/** O que a RPC entrega: a liderada e a colega de setor que a policy escondia. */
const ELEGIVEIS = [
  { id: 'u2', nome: 'Ana Liderada', setor: 'Comercial' },
  { id: 'u4', nome: 'Carla do Setor', setor: 'Comercial' },
]

function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[] | null; error: unknown }) => unknown) => {
      if (tabela === 'destaques_pessoas_elegiveis') {
        // Banco anterior à 0087: a função não existe e o PostgREST devolve erro.
        const resposta = dados.rpcQuebrada
          ? { data: null, error: { message: 'função inexistente' } }
          : { data: ELEGIVEIS, error: null }
        return Promise.resolve(resposta).then(ok)
      }
      return Promise.resolve({
        data: tabela === 'profiles' ? PERFIS : [],
        error: null,
      }).then(ok)
    },
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (t: string) => consulta(t), rpc: (fn: string) => consulta(fn) },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch: vi.fn() }))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: visao.atual,
    funcao: null,
    session: { user: { id: 'u1' } },
  }),
}))

const { PainelDestaques } = await import('../components/PainelDestaques')

/**
 * Os nomes oferecidos no `<select>` de colaborador destacado, sem o placeholder.
 *
 * Lê as `<option>` em vez de procurar o texto na página: é o que distingue "o
 * nome aparece em algum lugar da tela" de "dá para escolher a pessoa", que é a
 * queixa que trouxe esta correção.
 */
async function nomesOferecidos() {
  const select = await screen.findByLabelText(/Colaborador destacado/)
  return [...select.querySelectorAll('option')]
    .map((o) => o.textContent)
    .filter((texto) => texto !== 'Selecione…')
}

describe('aba Destaques · select de colaborador', () => {
  beforeEach(() => {
    visao.atual = 'lider'
    dados.rpcQuebrada = false
  })

  it('oferece ao líder o colega de setor, e não só quem tem gestor_id', async () => {
    render(<PainelDestaques aba="destaques" />)
    expect(await nomesOferecidos()).toEqual([
      'Ana Liderada · Comercial',
      'Carla do Setor · Comercial',
    ])
  })

  it('não oferece o próprio líder — ninguém se destaca', async () => {
    render(<PainelDestaques aba="destaques" />)
    expect((await nomesOferecidos()).join(' | ')).not.toContain('Eu Líder')
  })

  it('sem a 0087 no banco, cai no filtro antigo em vez de ficar vazio', async () => {
    dados.rpcQuebrada = true
    render(<PainelDestaques aba="destaques" />)
    expect(await nomesOferecidos()).toEqual(['Ana Liderada · Comercial'])
  })

  /*
   * Este caso mede o PAINEL, não o menu: quem esconde as abas de quem não
   * reconhece ninguém é a FolgasPage (`alcancaModulo('destaques', …)`), e isso
   * é medido em `folgas/__tests__/abas-de-destaque.test.tsx`. Aqui a pergunta é
   * outra — montado à força para um colaborador, o painel não oferece o
   * formulário. Duas defesas para a mesma regra, e esta é a de dentro.
   */
  it('o colaborador comum não recebe o formulário de indicar', async () => {
    visao.atual = 'colaborador'
    const { container } = render(<PainelDestaques aba="destaques" />)
    await waitFor(() => expect(container.querySelector('[data-aba="destaques"]')).not.toBeNull())
    expect(screen.queryByLabelText(/Colaborador destacado/)).toBeNull()
  })
})
