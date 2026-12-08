import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * A ABA SAÍDA — a costura do offboarding.
 *
 * O que estes testes prendem é quem vê o quê e o que cada clique MANDA. A
 * aritmética do progresso e a dos equipamentos em aberto é assunto de
 * `saida.test.ts`, que não precisa montar a página.
 *
 * Duas regras merecem nome, porque são as que se perdem primeiro numa
 * refatoração:
 *
 *   1. O C-LEVEL LÊ E NÃO OPERA. É a mesma assimetria da ficha, e a barreira
 *      que vale é a do backend — a tela só não oferece.
 *   2. MARCAR UMA ETAPA NÃO REESCREVE O TÍTULO DELA. O título é uma CÓPIA do
 *      modelo, feita na abertura da saída (0079); mandá-lo de volta a cada
 *      PATCH abriria a porta para a tela sobrepor o que o banco guardou.
 */

const { visao, apiFetch, dados } = vi.hoisted(() => ({
  visao: { atual: 'rh' as string },
  apiFetch: vi.fn(),
  dados: {
    checklist: [] as Record<string, unknown>[],
    equipamentos: [] as Record<string, unknown>[],
    distratos: [] as Record<string, unknown>[],
  },
}))

/** O acerto já calculado do Bruno — é ele que pré-preenche o valor do distrato. */
const RESCISOES = [{ user_id: 'p2', total: 1200, a_favor_da_empresa: false }]

const PERFIS = [
  {
    id: 'p1', nome: 'Ana Souza', papel: 'colaborador', funcao_especifica: null,
    setor: 'Comercial', cargo: 'Consultora', gestor_id: null, data_contrato: '2018-11-28',
  },
  {
    id: 'p2', nome: 'Bruno Alves', papel: 'colaborador', funcao_especifica: null,
    setor: 'Comercial', cargo: 'Analista', gestor_id: null, data_contrato: '2024-01-10',
  },
  /* Saída importada do protótipo: o motivo real nunca foi levantado (0060). */
  {
    id: 'p3', nome: 'Carla Dias', papel: 'colaborador', funcao_especifica: null,
    setor: 'Comercial', cargo: 'Consultora', gestor_id: null, data_contrato: '2022-03-01',
  },
]

/* Os dois saíram: a aba Saída só trata de quem tem linha em `desligamentos`. */
const DESLIGAMENTOS = [
  { user_id: 'p1', motivo: 'a_pedido_empresa', data: '2026-09-10', obs: null,
    decidido_por: null, created_at: '2026-09-10T12:00:00Z' },
  { user_id: 'p2', motivo: 'a_pedido_prestador', data: '2026-08-15', obs: null,
    decidido_por: null, created_at: '2026-08-15T12:00:00Z' },
  { user_id: 'p3', motivo: 'pendente', data: '2026-07-01', obs: null,
    decidido_por: null, created_at: '2026-07-01T12:00:00Z' },
]

/** Uma etapa do checklist do Bruno; a Ana continua sem checklist aberto. */
function etapa(over: Record<string, unknown> = {}) {
  return {
    id: 'i1', user_id: 'p2', modelo_id: 'm1', ordem: 10,
    titulo: 'Revogar acessos e contas', descricao: null, responsavel: 'ti',
    obrigatorio: true, status: 'pendente', observacao: null,
    concluido_por: null, concluido_em: null, created_at: '2026-08-15T12:00:00Z',
    ...over,
  }
}

function equipamento(over: Record<string, unknown> = {}) {
  return {
    id: 'e1', user_id: 'p2', descricao: 'Notebook Dell', quantidade: 1,
    numero_serie: null, valor: null, entregue_em: '2026-01-10',
    status: 'em_uso', observacao: null, devolvido_em: null, estado_devolucao: null,
    registrado_por: 'ueu', created_at: '2026-08-15T12:00:00Z',
    ...over,
  }
}

const MODELO = [
  { id: 'm1', ordem: 10, titulo: 'Revogar acessos e contas', descricao: null,
    responsavel: 'ti', obrigatorio: true, ativo: true,
    created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
]

function consulta(alvo: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    order: () => passo,
    maybeSingle: () => Promise.resolve({ data: null, error: null }),
    is: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) => {
      const data =
        alvo === 'profiles' ? PERFIS
          : alvo === 'desligamentos' ? DESLIGAMENTOS
            : alvo === 'saida_checklist' ? dados.checklist
              : alvo === 'equipamentos' ? dados.equipamentos
                : alvo === 'saida_itens_modelo' ? MODELO
                  : alvo === 'solicitacoes_financeiras' ? dados.distratos
                    : []
      return Promise.resolve({ data, error: null }).then(ok)
    },
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (t: string) => consulta(t), rpc: (f: string) => consulta(f) },
}))
vi.mock('../../../shared/services/api', () => ({ apiFetch }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: visao.atual === 'financeiro' ? 'colaborador' : visao.atual,
    funcao: visao.atual === 'financeiro' ? 'financeiro' : null,
    session: { user: { id: 'ueu', email: 'rh@brleducacao.com.br' } },
  }),
}))

const { default: CadastroPage } = await import('../pages/CadastroPage')

/** Monta a página e entra na aba Saída. */
async function abrirAba() {
  render(<CadastroPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Offboarding' }))
}

/**
 * Entra na aba e abre o painel do Bruno, que é quem tem checklist.
 *
 * O `name` no findByRole não é enfeite: a página mantém outros `<Modal>`
 * montados e fechados (senha, desligar), e todos carregam `role="dialog"`.
 * Sem o nome, a busca acha vários e falha sem dizer qual é o certo.
 */
async function conduzirBruno() {
  await abrirAba()
  const linha = (await screen.findByText('Bruno Alves')).closest('tr') as HTMLElement
  fireEvent.click(within(linha).getByRole('button', { name: 'Conduzir' }))
  return await screen.findByRole('dialog', { name: /Saída — Bruno Alves/ })
}

beforeEach(() => {
  visao.atual = 'rh'
  dados.checklist = [etapa(), etapa({ id: 'i3', user_id: 'p3' })]
  dados.equipamentos = [equipamento()]
  dados.distratos = []
  apiFetch.mockReset()
  apiFetch.mockImplementation((caminho: string) =>
    caminho.startsWith('/api/financeiro/rescisoes')
      ? Promise.resolve({ rescisoes: RESCISOES })
      : Promise.resolve({}),
  )
})

/** As chamadas de escrita — a leitura da rescisão passa pelo mesmo spy. */
function escritas() {
  return apiFetch.mock.calls.filter(
    ([caminho]) => !String(caminho).startsWith('/api/financeiro/rescisoes'),
  )
}

describe('quem alcança a aba Saída', () => {
  for (const papel of ['rh', 'cfo', 'financeiro']) {
    it(`${papel} vê a aba`, async () => {
      visao.atual = papel
      render(<CadastroPage />)
      expect(await screen.findByRole('button', { name: 'Offboarding' })).toBeInTheDocument()
      cleanup()
    })
  }

  it('o financeiro lê a saída como o C-Level (0132), e também não edita o modelo', async () => {
    visao.atual = 'financeiro'
    await abrirAba()
    await screen.findByText('Bruno Alves')
    expect(
      screen.queryByRole('button', { name: /Editar modelo do checklist/i }),
    ).not.toBeInTheDocument()
  })

  it('o C-Level lê a saída e não edita o modelo', async () => {
    visao.atual = 'cfo'
    await abrirAba()
    await screen.findByText('Bruno Alves')
    expect(
      screen.queryByRole('button', { name: /Editar modelo do checklist/i }),
    ).not.toBeInTheDocument()
  })
})

describe('abrir o checklist de uma saída', () => {
  it('quem ainda não tem checklist ganha o botão de abrir', async () => {
    await abrirAba()
    const linha = (await screen.findByText('Ana Souza')).closest('tr') as HTMLElement
    fireEvent.click(within(linha).getByRole('button', { name: 'Abrir checklist' }))

    await waitFor(() => expect(escritas()).toHaveLength(1))
    const [rota, opcoes] = escritas()[0]
    expect(rota).toBe('/api/saida/p1/abrir')
    expect((opcoes as { method: string }).method).toBe('POST')
  })

  it('quem já tem checklist não reabre — conduz', async () => {
    await abrirAba()
    const linha = (await screen.findByText('Bruno Alves')).closest('tr') as HTMLElement
    expect(within(linha).queryByRole('button', { name: 'Abrir checklist' })).not.toBeInTheDocument()
    expect(within(linha).getByRole('button', { name: 'Conduzir' })).toBeInTheDocument()
  })
})

describe('conduzir a saída', () => {
  it('marcar a etapa manda o status, e NUNCA o título', async () => {
    const painel = await conduzirBruno()
    fireEvent.change(
      within(painel).getByLabelText('Status da etapa Revogar acessos e contas'),
      { target: { value: 'concluido' } },
    )

    await waitFor(() => expect(escritas()).toHaveLength(1))
    const [rota, opcoes] = escritas()[0]
    expect(rota).toBe('/api/saida/itens/i1')
    expect((opcoes as { method: string }).method).toBe('PATCH')
    const corpo = JSON.parse((opcoes as { body: string }).body)
    expect(corpo).toEqual({ status: 'concluido' })
  })

  it('acrescentar equipamento manda a descrição digitada', async () => {
    const painel = await conduzirBruno()
    fireEvent.change(within(painel).getByLabelText(/Equipamento/), {
      target: { value: '  Crachá  ' },
    })
    fireEvent.click(within(painel).getByRole('button', { name: /Acrescentar/i }))

    await waitFor(() => expect(escritas()).toHaveLength(1))
    const [rota, opcoes] = escritas()[0]
    // A mesma rota do Controle de equipamentos (0109): o item acrescentado na
    // saída entra na tabela única, sem data de entrega.
    expect(rota).toBe('/api/equipamentos')
    expect((opcoes as { method: string }).method).toBe('POST')
    const corpo = JSON.parse((opcoes as { body: string }).body)
    // Aparado: o RH que deixa um espaço sobrando não cria um item diferente.
    expect(corpo).toEqual({ user_id: 'p2', descricao: 'Crachá', quantidade: 1 })
  })

  it('o que foi entregue na entrada já aparece na lista, com a data da entrega', async () => {
    dados.equipamentos = [
      equipamento(),
      equipamento({ id: 'e2', descricao: 'Chip corporativo', entregue_em: null }),
    ]
    const painel = await conduzirBruno()
    const notebook = within(within(painel).getByText('Notebook Dell').closest('tr') as HTMLElement)
    expect(notebook.getByText('10/01/2026')).toBeInTheDocument()
    const chip = within(within(painel).getByText('Chip corporativo').closest('tr') as HTMLElement)
    expect(chip.getByText('Não registrado na entrada')).toBeInTheDocument()
  })

  it('dar baixa no equipamento manda o status para a rota do Controle', async () => {
    const painel = await conduzirBruno()
    fireEvent.change(within(painel).getByLabelText('Status do equipamento Notebook Dell'), {
      target: { value: 'devolvido' },
    })

    await waitFor(() => expect(escritas()).toHaveLength(1))
    const [rota, opcoes] = escritas()[0]
    expect(rota).toBe('/api/equipamentos/e1')
    expect((opcoes as { method: string }).method).toBe('PATCH')
    expect(JSON.parse((opcoes as { body: string }).body)).toEqual({ status: 'devolvido' })
  })

  it('excluir o equipamento usa a rota do Controle', async () => {
    const painel = await conduzirBruno()
    fireEvent.click(within(painel).getByRole('button', { name: 'Excluir Notebook Dell' }))

    await waitFor(() => expect(escritas()).toHaveLength(1))
    expect(escritas()[0]).toEqual(['/api/equipamentos/e1', { method: 'DELETE' }])
  })

  it('equipamento sem descrição não chega a sair da tela', async () => {
    const painel = await conduzirBruno()
    fireEvent.click(within(painel).getByRole('button', { name: /Acrescentar/i }))

    expect(await within(painel).findByText(/Descreva o equipamento/i)).toBeInTheDocument()
    expect(escritas()).toHaveLength(0)
  })

  it('o C-Level não tem o seletor de status — lê o estado por extenso', async () => {
    visao.atual = 'cfo'
    const painel = await conduzirBruno()
    expect(
      within(painel).queryByLabelText('Status da etapa Revogar acessos e contas'),
    ).not.toBeInTheDocument()
    expect(within(painel).getByText('Pendente')).toBeInTheDocument()
  })
})

describe('o que a lista avisa antes de alguém abrir a saída', () => {
  it('equipamento NÃO DEVOLVIDO continua contando como em aberto', async () => {
    // Não é etapa encerrada: é dívida, e o financeiro precisa vê-la.
    dados.equipamentos = [equipamento({ status: 'nao_devolvido' })]
    await abrirAba()
    const linha = (await screen.findByText('Bruno Alves')).closest('tr') as HTMLElement
    expect(within(linha).getByText('1 em aberto')).toBeInTheDocument()
  })

  it('tudo devolvido não avisa nada', async () => {
    dados.equipamentos = [equipamento({ status: 'devolvido' })]
    await abrirAba()
    const linha = (await screen.findByText('Bruno Alves')).closest('tr') as HTMLElement
    expect(within(linha).getByText('Nada em aberto')).toBeInTheDocument()
  })

  it('saída com obrigatória pendente não aparece como concluída', async () => {
    await abrirAba()
    const linha = (await screen.findByText('Bruno Alves')).closest('tr') as HTMLElement
    expect(within(linha).getByText('0/1 etapas')).toBeInTheDocument()
  })

  it('saída com tudo resolvido aparece como concluída', async () => {
    dados.checklist = [etapa({ status: 'nao_aplica' })]
    await abrirAba()
    const linha = (await screen.findByText('Bruno Alves')).closest('tr') as HTMLElement
    expect(within(linha).getByText('1/1 concluídas')).toBeInTheDocument()
  })
})

describe('o distrato: valor, vencimento e a mesa do CFO', () => {
  /** Abre o painel de quem já tem checklist. */
  async function conduzir(nome: string) {
    await abrirAba()
    const linha = (await screen.findByText(nome)).closest('tr') as HTMLElement
    fireEvent.click(within(linha).getByRole('button', { name: 'Conduzir' }))
    return await screen.findByRole('dialog', { name: new RegExp(`Saída — ${nome}`) })
  }

  it('o valor abre com o total já calculado da rescisão', async () => {
    const painel = await conduzirBruno()
    await waitFor(() =>
      expect(within(painel).getByLabelText(/Valor do distrato/)).toHaveValue(1200),
    )
  })

  it('e o RH pode mudá-lo — o acerto final é negociado', async () => {
    const painel = await conduzirBruno()
    await waitFor(() =>
      expect(within(painel).getByLabelText(/Valor do distrato/)).toHaveValue(1200),
    )
    fireEvent.change(within(painel).getByLabelText(/Valor do distrato/), {
      target: { value: '950' },
    })
    fireEvent.change(within(painel).getByLabelText(/O que está sendo acertado/), {
      target: { value: 'Descontado o notebook não devolvido.' },
    })
    fireEvent.click(within(painel).getByRole('button', { name: /Enviar ao CFO/i }))

    await waitFor(() => expect(escritas()).toHaveLength(1))
    const [rota, opcoes] = escritas()[0]
    expect(rota).toBe('/api/solicitacoes/distratos')
    const corpo = JSON.parse((opcoes as { body: string }).body)
    expect(corpo.valor).toBe(950)
  })

  it('manda o vencimento em dias corridos, e NUNCA a data da saída', async () => {
    // `data_ocorrencia` e `motivo` são lidos de `desligamentos` pelo servidor.
    // Mandá-los daqui deixaria a tela empurrar o vencimento para frente por um
    // campo que ninguém confere.
    const painel = await conduzirBruno()
    fireEvent.change(within(painel).getByLabelText(/O que está sendo acertado/), {
      target: { value: 'Dias trabalhados em agosto.' },
    })
    fireEvent.click(within(painel).getByRole('button', { name: /Enviar ao CFO/i }))

    await waitFor(() => expect(escritas()).toHaveLength(1))
    const corpo = JSON.parse((escritas()[0][1] as { body: string }).body)
    expect(corpo.vencimento_dias).toBe(30)
    expect(corpo).not.toHaveProperty('data_ocorrencia')
    expect(corpo).not.toHaveProperty('motivo')
  })

  it('mostra a data resultante — 15/08 mais 30 dias corridos é 14/09', async () => {
    const painel = await conduzirBruno()
    expect(await within(painel).findByText(/14\/09\/2026/)).toBeInTheDocument()
  })

  it('avisa do equipamento em aberto antes de mandar o pedido', async () => {
    const painel = await conduzirBruno()
    expect(within(painel).getByText(/há 1 equipamento.*em aberto/i)).toBeInTheDocument()
  })

  it('saída com motivo PENDENTE não manda distrato — manda arrumar o motivo', async () => {
    const painel = await conduzir('Carla Dias')
    expect(within(painel).queryByRole('button', { name: /Enviar ao CFO/i })).not.toBeInTheDocument()
    expect(within(painel).getByText(/Defina o motivo real na aba Desligados/i)).toBeInTheDocument()
  })

  it('com distrato já aberto o formulário sai de cena e sobra o estado dele', async () => {
    dados.distratos = [
      {
        id: 'd1', beneficiario_id: 'p2', valor: 1200, status: 'aguardando_aprovacao',
        vencimento_dias: 30, vencimento_em: '2026-09-14',
      },
    ]
    const painel = await conduzirBruno()
    await waitFor(() =>
      expect(within(painel).getByText(/vence em 14\/09\/2026/)).toBeInTheDocument(),
    )
    expect(within(painel).queryByLabelText(/Valor do distrato/)).not.toBeInTheDocument()
  })

  it('o C-Level lê o distrato e não o abre', async () => {
    visao.atual = 'cfo'
    const painel = await conduzirBruno()
    expect(within(painel).queryByRole('button', { name: /Enviar ao CFO/i })).not.toBeInTheDocument()
    expect(within(painel).getByText(/Nenhum distrato aberto/i)).toBeInTheDocument()
  })
})
