import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'

/**
 * O COMPILADO É DE TODOS (28/09/2026).
 *
 * Qualquer colaborador escolhe qualquer pessoa na aba "Resultados & compilado"
 * e vê o compilado e os gráficos dela. O relatório que o RH anexa NÃO passa por
 * aqui: desde 07/10/2026 ele é só anexo — sem números, fora do compilado — e
 * aparece no PDI, para o dono, o líder direto e o RH (ver `anexar-testes.test.tsx`).
 */

const DISC = {
  chart: 'radar',
  dims: ['Dominância', 'Influência', 'Estabilidade', 'Conformidade'],
  vals: { Dominância: 60, Influência: 10, Estabilidade: 10, Conformidade: 20 },
  top: 'Dominância',
}

const { visao, apiFetch, tabelas, compilado } = vi.hoisted(() => ({
  visao: { atual: 'colaborador' as string },
  apiFetch: vi.fn(),
  tabelas: {} as Record<string, unknown[]>,
  compilado: { atual: {} as Record<string, unknown> },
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

function resultadoDaAna(parcial: Record<string, unknown> = {}) {
  return {
    id: 'r-ana',
    user_id: 'u-ana',
    teste: 'disc',
    resultado: DISC,
    origem: 'rh',
    updated_at: '2026-09-20T10:00:00Z',
    ...parcial,
  }
}

beforeEach(() => {
  visao.atual = 'colaborador'
  tabelas.teste_resultados = []
  tabelas.solides_perfil = []
  tabelas.profiles = [
    { id: 'u-eu', nome: 'Eu Mesmo', setor: 'Comercial', papel: 'colaborador', gestor_id: null },
    { id: 'u-ana', nome: 'Ana Prado', setor: 'Marketing', papel: 'colaborador', gestor_id: null },
  ]
  compilado.atual = {
    pessoas: [
      { id: 'u-ana', nome: 'Ana Prado', setor: 'Marketing' },
      { id: 'u-eu', nome: 'Eu Mesmo', setor: 'Comercial' },
    ],
    resultados: [resultadoDaAna()],
    solides: [],
  }
  apiFetch.mockReset()
  apiFetch.mockImplementation((rota: string) =>
    Promise.resolve(rota === '/api/testes/compilado' ? compilado.atual : { url: 'https://assinada' }),
  )
})

async function abrirCompiladoDa(nome: string) {
  render(<TestesPage />)
  fireEvent.click(screen.getByRole('button', { name: /Resultados & compilado/ }))
  const seletor = await screen.findByLabelText('Colaborador')
  await within(seletor).findByRole('option', { name: (acessivel) => acessivel.startsWith(nome) })
  fireEvent.change(seletor, { target: { value: 'u-ana' } })
}

describe('o compilado visível para todos', () => {
  it('o colaborador escolhe outra pessoa e vê o compilado e os gráficos dela', async () => {
    await abrirCompiladoDa('Ana Prado')
    expect(await screen.findByText('Modo operante')).toBeInTheDocument()
    expect(screen.getByText(/lançado pelo RH em 20\/09\/2026/)).toBeInTheDocument()
  })

  it('a lista sai do backend, e não da leitura direta que o RLS restringe', async () => {
    await abrirCompiladoDa('Ana Prado')
    expect(apiFetch).toHaveBeenCalledWith('/api/testes/compilado')
  })

  it('o resultado de outra pessoa não tem Excluir', async () => {
    await abrirCompiladoDa('Ana Prado')
    await screen.findByText('Modo operante')
    expect(screen.queryByRole('button', { name: /Excluir/ })).not.toBeInTheDocument()
  })

  it('o compilado não oferece relatório anexado — ele fica no PDI', async () => {
    // Linha lançada antes de 07/10/2026, com o nome do anexo ainda no corpo.
    compilado.atual.resultados = [resultadoDaAna({ anexo_nome: 'disc-ana.pdf' })]
    await abrirCompiladoDa('Ana Prado')
    await screen.findByText('Modo operante')
    expect(screen.queryByRole('button', { name: /Ver relatório/ })).not.toBeInTheDocument()
  })
})

describe('Meus testes — o que o RH lançou', () => {
  it('o card diz que o resultado veio do RH', async () => {
    tabelas.teste_resultados = [
      {
        id: 'r-eu',
        user_id: 'u-eu',
        teste: 'disc',
        respostas: null,
        resultado: DISC,
        origem: 'rh',
        created_at: '2026-09-20T10:00:00Z',
        updated_at: '2026-09-20T10:00:00Z',
      },
    ]
    render(<TestesPage />)
    expect(await screen.findByText(/Lançado pelo RH em 20\/09\/2026/)).toBeInTheDocument()
  })

  it('avisa quem responde que o compilado é visível para todos', async () => {
    render(<TestesPage />)
    expect(await screen.findByText(/visíveis para todos os colaboradores/)).toBeInTheDocument()
  })
})
