import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { Meta } from '../../lib'

/**
 * A META É DE UMA PESSOA **OU** DE UM SETOR (0105).
 *
 * Antes havia uma aba inteira à parte — "Metas por setor", com catálogo,
 * fechamento mensal por competência e relatório próprio. Duas tabelas, dois
 * services e duas telas para responder o que `metas` já respondia: o que foi
 * combinado, e isso foi entregue? Saiu tudo.
 *
 * No lugar, dois botões no formulário de meta. Eles trocam o DONO, e nada mais:
 * escolhido o tipo, o mesmo seletor passa a listar setores em vez de pessoas, e
 * o POST leva `setor` no lugar de `user_id`. O cartão, o desfecho, o anexo e o
 * relatório seguem sendo os mesmos — é a mesma linha de `metas`.
 *
 * O seletor é um `listbox` de verdade, e não um `<select>` nativo, porque ele
 * muda de conteúdo com o tipo e precisa do mesmo visual dos outros menus da
 * tela (branco, cantos arredondados, sombra).
 */

const { apiFetch, linhas, visao } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  linhas: {
    metas: [] as unknown[],
    profiles: [] as unknown[],
    citadas: [] as unknown[],
    desligados: [] as unknown[],
  },
  visao: { papel: 'rh' as string, id: 'u-rh' },
}))

function consulta(dados: unknown[]) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    limit: () => passo,
    range: () => passo,
    maybeSingle: () => passo,
    single: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: dados, error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../../shared/services/supabaseClient', () => ({
  supabase: {
    from: (tabela: string) =>
      consulta(tabela === 'metas' ? linhas.metas : tabela === 'profiles' ? linhas.profiles : []),
    rpc: (fn: string) =>
      consulta(
        fn === 'metas_pessoas_citadas'
          ? linhas.citadas
          : fn === 'desligados_ids'
            ? linhas.desligados
            : [],
      ),
  },
}))

vi.mock('../../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.papel,
    realRole: visao.papel,
    session: { user: { id: visao.id } },
  }),
}))

import FeedbackPdiPage from '../FeedbackPdiPage'

const QUADRO = [
  { id: 'u-rh', nome: 'Rita RH', setor: 'RH', papel: 'rh', gestor_id: null },
  { id: 'u1', nome: 'Ana Alves', setor: 'Comercial', papel: 'colaborador', gestor_id: null },
  { id: 'u2', nome: 'Bruno Barros', setor: 'Marketing', papel: 'colaborador', gestor_id: null },
  // Mesmo setor de Ana, escrito com outra caixa: é UM setor na lista, não dois.
  { id: 'u3', nome: 'Carla Costa', setor: 'comercial ', papel: 'colaborador', gestor_id: null },
]

function meta(over: Partial<Meta> = {}): Meta {
  return {
    id: 'm1',
    user_id: 'u1',
    setor: null,
    autor_id: 'u-rh',
    titulo: 'Bater a meta do trimestre',
    descricao: 'Fechar trinta contratos',
    data_venc: '2099-12-31',
    status: 'andamento',
    observacao: null,
    concluida_em: null,
    baixa_por: null,
    baixa_em: null,
    anexo_path: null,
    anexo_nome: null,
    created_at: '2026-01-01T09:00:00Z',
    ...over,
  }
}

/** Abre a aba Metas e espera o formulário aparecer. */
async function abrirMetas() {
  render(<FeedbackPdiPage />)
  fireEvent.click(screen.getByRole('button', { name: 'Metas' }))
  return screen.findByRole('button', { name: 'Meta individual' })
}

/**
 * O gatilho do seletor de dono.
 *
 * Achado pelo RÓTULO DO CAMPO, e não pelo texto que ele mostra: o `<button>` é
 * elemento rotulável, então o `<label for>` do `Field` é o nome acessível dele
 * — "Funcionário vinculado" ou "Setor vinculado", conforme o tipo. O valor
 * escolhido fica no conteúdo, e é por `toHaveTextContent` que se confere.
 */
function gatilho() {
  return screen.getByRole('button', { name: /(Funcionário|Setor) vinculado/ })
}

function abrirSeletor() {
  fireEvent.click(gatilho())
}

beforeEach(() => {
  apiFetch.mockReset()
  apiFetch.mockResolvedValue({ meta: meta() })
  linhas.metas = []
  linhas.profiles = QUADRO
  linhas.citadas = []
  linhas.desligados = []
  visao.papel = 'rh'
  visao.id = 'u-rh'
})

describe('os dois botões do formulário de meta', () => {
  it('a aba Metas não divide mais a tela: "Metas por setor" saiu da barra de abas', () => {
    const { container } = render(<FeedbackPdiPage />)
    const abas = [...container.querySelectorAll('.ftabs > button')].map((b) => b.textContent)
    expect(abas).toEqual(['PDI', 'Feedback', 'Metas', 'Avaliação 360', 'Atas de reuniões'])
  })

  it('abre em "Meta individual", e é esse o botão marcado', async () => {
    const individual = await abrirMetas()
    expect(individual).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Meta setor' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })

  it('em "Meta individual" o seletor lista USUÁRIOS, com o setor de cada um', async () => {
    await abrirMetas()
    abrirSeletor()
    expect(screen.getByRole('option', { name: /Ana Alves/ })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: /Ana Alves/ })).toHaveTextContent('Comercial')
    expect(screen.getByRole('option', { name: /Bruno Barros/ })).toBeInTheDocument()
  })

  it('em "Meta setor" o MESMO seletor passa a listar SETORES, sem repetir caixa diferente', async () => {
    await abrirMetas()
    fireEvent.click(screen.getByRole('button', { name: 'Meta setor' }))
    abrirSeletor()
    // Dentro da LISTA do seletor: a barra de filtros da relação de metas tem
    // `<option>` próprios (o status), e eles não são deste controle.
    const lista = screen.getByRole('listbox', { name: 'Setores' })
    const setores = within(lista).getAllByRole('option').map((o) => o.textContent)
    expect(setores).toEqual(['Comercial', 'Marketing', 'RH'])
    expect(screen.queryByRole('option', { name: /Ana Alves/ })).not.toBeInTheDocument()
  })

  it('escolher no seletor fecha o menu e o gatilho passa a dizer o escolhido', async () => {
    await abrirMetas()
    abrirSeletor()
    fireEvent.click(screen.getByRole('option', { name: /Ana Alves/ }))
    expect(screen.queryByRole('listbox', { name: 'Colaboradores' })).not.toBeInTheDocument()
    expect(gatilho()).toHaveTextContent('Ana Alves')
  })

  it('trocar de tipo LIMPA o dono escolhido — pessoa não vira setor', async () => {
    await abrirMetas()
    abrirSeletor()
    fireEvent.click(screen.getByRole('option', { name: /Ana Alves/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Meta setor' }))
    // O rótulo do campo virou "Setor vinculado", e o gatilho voltou ao vazio.
    expect(gatilho()).toHaveTextContent('— Escolha um setor —')
    expect(gatilho()).not.toHaveTextContent('Ana Alves')
  })
})

describe('o que o formulário envia', () => {
  async function preencherDescricao() {
    fireEvent.change(screen.getByLabelText(/Descrição da meta/), {
      target: { value: 'Fechar trinta contratos' },
    })
  }

  it('meta individual vai com user_id e sem setor', async () => {
    await abrirMetas()
    abrirSeletor()
    fireEvent.click(screen.getByRole('option', { name: /Ana Alves/ }))
    await preencherDescricao()
    fireEvent.click(screen.getByRole('button', { name: /Criar meta/ }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const [rota, init] = apiFetch.mock.calls[0] as [string, { body: string }]
    expect(rota).toBe('/api/feedback-pdi/metas')
    expect(JSON.parse(init.body)).toMatchObject({ user_id: 'u1', setor: null })
  })

  it('meta do setor vai com setor e SEM user_id — não é uma meta por pessoa do setor', async () => {
    await abrirMetas()
    fireEvent.click(screen.getByRole('button', { name: 'Meta setor' }))
    abrirSeletor()
    fireEvent.click(screen.getByRole('option', { name: 'Comercial' }))
    await preencherDescricao()
    fireEvent.click(screen.getByRole('button', { name: /Criar meta/ }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const [, init] = apiFetch.mock.calls[0] as [string, { body: string }]
    expect(JSON.parse(init.body)).toMatchObject({ user_id: null, setor: 'Comercial' })
  })

  it('sem setor escolhido, cobra o setor — e não "escolha o colaborador"', async () => {
    await abrirMetas()
    fireEvent.click(screen.getByRole('button', { name: 'Meta setor' }))
    await preencherDescricao()
    fireEvent.click(screen.getByRole('button', { name: /Criar meta/ }))
    expect(await screen.findByText('Escolha o setor dono da meta.')).toBeInTheDocument()
    expect(apiFetch).not.toHaveBeenCalled()
  })
})

describe('o cartão da meta do setor', () => {
  /*
   * A listagem abre no lado das INDIVIDUAIS, e a meta de setor mora no outro —
   * é a dupla paginação. Atravessar é um clique, e é o que estes dois testes
   * fazem antes de procurar o cartão.
   */
  it('diz de que SETOR a meta é, no lugar do nome de uma pessoa', async () => {
    linhas.metas = [meta({ id: 'ms', user_id: null, setor: 'Comercial', titulo: 'Meta da área' })]
    await abrirMetas()
    fireEvent.click(screen.getByRole('button', { name: /Metas de grupo/ }))
    expect(await screen.findByText('Meta da área')).toBeInTheDocument()
    expect(screen.getByText('Setor · Comercial')).toBeInTheDocument()
  })

  it('o dono do setor aparece até para o colaborador — não é o nome de ninguém', async () => {
    visao.papel = 'colaborador'
    visao.id = 'u1'
    linhas.profiles = [QUADRO[1]]
    linhas.metas = [meta({ id: 'ms', user_id: null, setor: 'Comercial', titulo: 'Meta da área' })]
    render(<FeedbackPdiPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Metas' }))
    fireEvent.click(await screen.findByRole('button', { name: /Metas de grupo/ }))
    expect(await screen.findByText('Meta da área')).toBeInTheDocument()
    expect(screen.getByText('Setor · Comercial')).toBeInTheDocument()
  })
})
