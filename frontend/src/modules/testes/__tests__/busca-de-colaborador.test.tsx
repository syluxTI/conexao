import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'

/**
 * PESQUISAR PELO NOME NOS DOIS CAMPOS DE COLABORADOR DO MÓDULO.
 *
 * "Resultados & compilado" e "Anexar testes" listam o cadastro inteiro num
 * campo só. A lista do portal agora traz um campo de pesquisa no topo, e estes
 * testes seguram o que importa na tela: a pesquisa existe nos DOIS, filtra os
 * nomes e escolher pela lista filtrada muda o campo de verdade.
 *
 * O comportamento do componente está em `shared/components/__tests__/Select.test.tsx`;
 * aqui é só a ligação com as duas abas.
 */

const { visao, apiFetch, tabelas } = vi.hoisted(() => ({
  visao: { atual: 'rh' as string },
  apiFetch: vi.fn(),
  tabelas: {} as Record<string, unknown[]>,
}))

function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: tabelas[tabela] ?? [], error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (tabela: string) => consulta(tabela) },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: visao.atual,
    funcao: null,
    session: { user: { id: 'u-eu' } },
  }),
}))

const { default: TestesPage } = await import('../pages/TestesPage')

const PESSOAS = [
  { id: 'u-eu', nome: 'Eu Mesmo', setor: 'RH', papel: 'rh', gestor_id: null },
  { id: 'u-ana', nome: 'Ana Prado', setor: 'Marketing', papel: 'colaborador', gestor_id: null },
  { id: 'u-ines', nome: 'Inês Gonçalves', setor: 'Vendas', papel: 'colaborador', gestor_id: null },
]

beforeEach(() => {
  visao.atual = 'rh'
  tabelas.teste_resultados = []
  tabelas.solides_perfil = []
  tabelas.profiles = PESSOAS
  apiFetch.mockReset()
  apiFetch.mockImplementation((rota: string) =>
    Promise.resolve(
      rota === '/api/testes/compilado'
        ? {
            pessoas: PESSOAS.map((p) => ({ id: p.id, nome: p.nome, setor: p.setor })),
            resultados: [],
            solides: [],
          }
        : { anexos: [] },
    ),
  )
})

/** Abre a aba, abre a lista do campo de colaborador e devolve a pesquisa. */
async function abrirAListaDe(aba: RegExp | string) {
  const tela = render(<TestesPage />)
  fireEvent.click(screen.getByRole('button', { name: aba }))
  await screen.findByLabelText('Colaborador')
  fireEvent.click(tela.container.querySelector('.dd-gatilho') as HTMLElement)
  return screen.getByPlaceholderText('Pesquisar pelo nome…')
}

function naLista() {
  return [...document.querySelectorAll('.dd-opcao')].map((b) => b.textContent)
}

function escolherNaLista(nome: string) {
  const opcao = [...document.querySelectorAll('.dd-opcao')].find(
    (b) => b.textContent?.startsWith(nome),
  ) as HTMLElement
  fireEvent.click(opcao)
}

describe('pesquisar pelo nome no campo de colaborador', () => {
  it('em Resultados & compilado, a pesquisa filtra e escolher troca de pessoa', async () => {
    const busca = await abrirAListaDe(/Resultados & compilado/)
    fireEvent.change(busca, { target: { value: 'ines goncalves' } })
    expect(naLista()).toEqual(['Inês Gonçalves · Vendas'])
    escolherNaLista('Inês Gonçalves')
    expect(screen.getByLabelText('Colaborador')).toHaveValue('u-ines')
  })

  it('em Anexar testes, a pesquisa filtra e escolher troca de pessoa', async () => {
    const busca = await abrirAListaDe('Anexar testes')
    fireEvent.change(busca, { target: { value: 'ana' } })
    expect(naLista()).toEqual(['Ana Prado · Marketing'])
    escolherNaLista('Ana Prado')
    expect(screen.getByLabelText('Colaborador')).toHaveValue('u-ana')
  })

  it('o nome que não está no cadastro avisa, em vez de devolver lista vazia', async () => {
    const busca = await abrirAListaDe('Anexar testes')
    fireEvent.change(busca, { target: { value: 'quem nao existe' } })
    expect(naLista()).toEqual([])
    expect(screen.getByText('Nenhum colaborador com esse nome.')).toBeInTheDocument()
  })
})
