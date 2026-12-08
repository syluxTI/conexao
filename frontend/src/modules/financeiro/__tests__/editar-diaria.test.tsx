import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * EDITAR A DIÁRIA — a coluna "Ação" da tabela de Diárias (13/10/2026).
 *
 * O PEDIDO: "dentro da aba financeiro na sessão diárias, dentro da tabela crie
 * uma coluna chamada Ação e adicione um Editar para alterar as informações de
 * cada item". Quem altera: Financeiro, CFO, CRO e RH — mais o C-Level, que
 * assina junto com o CFO e já muda o status da mesma linha.
 *
 * QUATRO COISAS QUE ESTES TESTES EXISTEM PARA SEGURAR:
 *
 * 1. O VALOR CONTINUA NÃO SENDO DIGITADO. Ele sai da tabela do §8 pelo par
 *    (categoria, contexto) e da DATA, que sobe o dia útil para fim de semana.
 *    O corpo do PATCH não manda `valor` — se alguém transformar o campo num
 *    `<input>`, aqui fica vermelho.
 * 2. A CATEGORIA VEM DO SETOR DE QUEM RECEBE, também na edição. Trocar o
 *    colaborador reescreve setor, categoria e valor de uma vez, à vista.
 * 3. QUEM NÃO OPERA A TABELA NÃO VÊ A COLUNA. Coluna de ação vazia é pior que
 *    coluna ausente: ela promete uma ação e não entrega nenhuma.
 * 4. "É DE EVENTO" NÃO MUDA DEPOIS DE DECIDIDA. Ela é o CAMINHO da diária (o
 *    CRO antes do CFO), e reescrever o caminho de uma diária que já foi
 *    decidida desfaria a decisão sem passar pela mesa. O menu de status já tem
 *    a saída: devolver para a fila.
 */

const { visao, apiFetch, dados } = vi.hoisted(() => ({
  visao: { atual: 'financeiro' as string },
  apiFetch: vi.fn(),
  dados: { solicitacoes: [] as unknown[] },
}))

const PERFIS = [
  { id: 'ueu', nome: 'Eu Financeiro', setor: 'Financeiro' },
  { id: 'u1', nome: 'Ana Liderada', setor: 'Comercial' },
  { id: 'u2', nome: 'Carla Limpeza', setor: 'Limpeza' },
  // Fora da empresa: o seletor da edição não o oferece, mas quem JÁ é o
  // beneficiário da linha continua aparecendo — ver o teste do desligado.
  { id: 'u9', nome: 'Bruno Desligado', setor: 'Comercial' },
]

const DESLIGADOS = [{ user_id: 'u9' }]

function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) => {
      const data =
        // Com a função `financeiro`, o mapa de nomes sai da RPC da 0053 — a
        // policy de `profiles` não a conhece.
        tabela === 'profiles' || tabela === 'prestadores_do_financeiro'
          ? PERFIS
          : tabela === 'desligados_ids'
            ? DESLIGADOS
            : tabela === 'solicitacoes_financeiras'
              ? dados.solicitacoes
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
    realRole: visao.atual,
    funcao: visao.atual === 'financeiro' ? 'financeiro' : null,
    session: { user: { id: 'ueu' } },
  }),
}))

const { default: FinanceiroPage } = await import('../pages/FinanceiroPage')

/** Uma diária de segunda-feira (10/08/2026), Comercial → operação, R$ 125. */
function diaria(campos: Record<string, unknown> = {}) {
  return {
    id: 'd1',
    tipo: 'diaria',
    solicitante_id: 'ulider',
    beneficiario_id: 'u1',
    equipe: null,
    setor: 'Comercial',
    valor: 125,
    motivo: 'turbo',
    motivo_outro: null,
    observacao: 'Apoio no turno da tarde',
    status: 'aguardando_aprovacao',
    prazo_em: new Date(Date.now() + 40 * 3600000).toISOString(),
    decidido_por: null,
    decidido_em: null,
    justificativa_decisao: null,
    recebida_por: null,
    recebida_em: null,
    created_at: '2026-08-09T10:00:00.000Z',
    data_ocorrencia: '2026-08-10',
    categoria: 'operacao',
    contexto: 'interno_dia_util',
    evento: false,
    aprovada_cro_em: null,
    aprovada_cro_por: null,
    vencimento_dias: null,
    vencimento_em: null,
    comprovante_path: null,
    comprovante_nome: null,
    competencia_folha: null,
    excluida_em: null,
    excluida_por: null,
    ...campos,
  }
}

async function abrirDiarias() {
  render(<FinanceiroPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Diárias' }))
  // A aba abre no calendário (29/10/2026); o Editar mora na lista.
  fireEvent.click(await screen.findByRole('button', { name: 'Lista' }))
  return within(await screen.findByRole('table'))
}

/** Abre a tabela, clica no Editar da única linha e devolve o modal. */
async function abrirEdicao() {
  const tabela = await abrirDiarias()
  fireEvent.click(tabela.getByRole('button', { name: /Editar/ }))
  return within(await screen.findByRole('dialog', { name: /Editar diária/i }))
}

/** O PATCH da diária, se saiu. */
function patchDaDiaria() {
  return apiFetch.mock.calls.find(
    ([rota, opcoes]) =>
      rota === '/api/solicitacoes/diarias/d1' &&
      (opcoes as { method?: string } | undefined)?.method === 'PATCH',
  )
}

/** O corpo do PATCH, já desserializado. */
function corpoDoPatch(): Record<string, unknown> {
  return JSON.parse((patchDaDiaria()![1] as { body: string }).body)
}

describe('a coluna Ação na tabela de diárias', () => {
  beforeEach(() => {
    cleanup()
    visao.atual = 'financeiro'
    dados.solicitacoes = [diaria()]
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ solicitacao: { id: 'd1' } })
  })

  it('a tabela ganha a coluna "Ação", com um Editar por linha', async () => {
    const tabela = await abrirDiarias()
    expect(tabela.getByRole('columnheader', { name: 'Ação' })).toBeInTheDocument()
    expect(tabela.getByRole('button', { name: /Editar/ })).toBeInTheDocument()
  })

  it('"Ação" no singular: aqui só há uma, e a NF continua com "Ações"', async () => {
    // Na nota fiscal a coluna tem Baixar e Editar — plural. A diária não tem
    // comprovante para baixar, e "Ações" prometeria uma segunda que não existe.
    const tabela = await abrirDiarias()
    expect(tabela.queryByRole('columnheader', { name: 'Ações' })).toBeNull()
    expect(tabela.queryByRole('columnheader', { name: 'Comprovante' })).toBeNull()
  })

  it('quem não opera a tabela não ganha a coluna', async () => {
    // Coluna de ação vazia promete uma ação e não entrega nenhuma. O
    // colaborador vê a própria diária — e a vê sem a coluna.
    visao.atual = 'colaborador'
    dados.solicitacoes = [diaria({ beneficiario_id: 'ueu' })]
    const tabela = await abrirDiarias()
    expect(tabela.queryByRole('columnheader', { name: 'Ação' })).toBeNull()
    expect(tabela.queryByRole('button', { name: /Editar/ })).toBeNull()
  })
})

describe('o modal de editar diária', () => {
  beforeEach(() => {
    cleanup()
    visao.atual = 'financeiro'
    dados.solicitacoes = [diaria()]
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ solicitacao: { id: 'd1' } })
  })

  it('abre PREENCHIDO com o que a diária tem', async () => {
    // Modal de correção que abre vazio obriga a redigitar o que estava certo —
    // e é assim que se troca o campo errado.
    const modal = await abrirEdicao()
    expect(modal.getByLabelText(/Colaborador/)).toHaveValue('u1')
    expect(modal.getByLabelText(/Data da diária/)).toHaveValue('2026-08-10')
    expect(modal.getByLabelText(/Contexto/)).toHaveValue('interno_dia_util')
    expect(modal.getByLabelText(/Motivo/)).toHaveValue('turbo')
    expect(modal.getByLabelText(/Observação/)).toHaveValue('Apoio no turno da tarde')
    expect(modal.getByText(/125,00/)).toBeInTheDocument()
  })

  it('mostra o setor e a categoria a que ele levou — a derivação se lê', async () => {
    const modal = await abrirEdicao()
    expect(modal.getByText('Comercial')).toBeInTheDocument()
    expect(modal.getByText(/Operação/i)).toBeInTheDocument()
  })

  it('trocar o colaborador reescreve setor, categoria e valor', async () => {
    // Carla é da Limpeza: a coluna da tabela muda de Operação (125) para
    // Limpeza (100). É a mesma derivação do lançamento.
    const modal = await abrirEdicao()
    fireEvent.change(modal.getByLabelText(/Colaborador/), { target: { value: 'u2' } })
    expect(await modal.findByText(/100,00/)).toBeInTheDocument()
    expect(modal.queryByText(/125,00/)).toBeNull()
    // DUAS vezes "Limpeza": o setor do cadastro e a coluna a que ele levou. No
    // setor Comercial os dois textos são diferentes (ver o caso acima) — aqui
    // coincidem, e é o par que importa, não a palavra.
    expect(modal.getAllByText('Limpeza')).toHaveLength(2)
  })

  it('o valor acompanha a DATA: sábado paga a linha de fim de semana', async () => {
    // 15/08/2026 é sábado. O servidor recalcula de todo jeito; mostrar 125 aqui
    // e 250 no histórico pareceria erro do portal.
    const modal = await abrirEdicao()
    fireEvent.change(modal.getByLabelText(/Data da diária/), { target: { value: '2026-08-15' } })
    expect(await modal.findByText(/250,00/)).toBeInTheDocument()
  })

  it('o par sem valor na tabela é recusado antes do envio', async () => {
    // Viagem + Limpeza é N/A na tabela oficial. O servidor recusaria igual.
    const modal = await abrirEdicao()
    fireEvent.change(modal.getByLabelText(/Colaborador/), { target: { value: 'u2' } })
    fireEvent.change(modal.getByLabelText(/Contexto/), { target: { value: 'viagem' } })
    fireEvent.click(modal.getByRole('button', { name: /Salvar/ }))
    expect(await modal.findByText(/não prevê diária de viagem para a Limpeza/i)).toBeInTheDocument()
    expect(patchDaDiaria()).toBeUndefined()
  })

  it('salva com PATCH na rota da diária — e sem `valor` no corpo', async () => {
    const modal = await abrirEdicao()
    fireEvent.change(modal.getByLabelText(/Contexto/), { target: { value: 'viagem' } })
    fireEvent.click(modal.getByRole('button', { name: /Salvar/ }))
    await waitFor(() => expect(patchDaDiaria()).toBeDefined())
    const corpo = corpoDoPatch()
    expect(corpo.beneficiario_id).toBe('u1')
    expect(corpo.contexto).toBe('viagem')
    expect(corpo.categoria).toBe('operacao')
    expect(corpo.motivo).toBe('turbo')
    expect(corpo.data_ocorrencia).toBe('2026-08-10')
    // Quem determina o valor é a tabela do servidor. Mandá-lo daqui só criaria
    // a dúvida sobre qual dos dois vale.
    expect(corpo.valor).toBeUndefined()
  })

  it('"Outros" sem observação não sai — a mesma exigência do lançamento', async () => {
    const modal = await abrirEdicao()
    fireEvent.change(modal.getByLabelText(/Motivo/), { target: { value: 'outros' } })
    fireEvent.change(modal.getByLabelText(/Observação/), { target: { value: '   ' } })
    fireEvent.click(modal.getByRole('button', { name: /Salvar/ }))
    expect(await modal.findByText(/Descreva o motivo da diária/i)).toBeInTheDocument()
    expect(patchDaDiaria()).toBeUndefined()
  })

  it('o desligado some do seletor, mas o beneficiário atual continua lá', async () => {
    // Trocar calado a pessoa de uma diária porque ela saiu da empresa seria o
    // modal reescrevendo o lançamento sozinho.
    dados.solicitacoes = [diaria({ beneficiario_id: 'u9', setor: 'Comercial' })]
    const modal = await abrirEdicao()
    const pessoas = modal.getByLabelText(/Colaborador/) as HTMLSelectElement
    expect(pessoas).toHaveValue('u9')
    expect([...pessoas.options].map((o) => o.value)).toContain('u9')
    expect([...pessoas.options].map((o) => o.value)).toContain('u1')
  })
})

describe('"é de evento" é o CAMINHO da diária, não um campo qualquer', () => {
  beforeEach(() => {
    cleanup()
    visao.atual = 'financeiro'
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ solicitacao: { id: 'd1' } })
  })

  it('na fila, muda — e vai no corpo', async () => {
    dados.solicitacoes = [diaria()]
    const modal = await abrirEdicao()
    fireEvent.click(modal.getByRole('radio', { name: /Sim/ }))
    fireEvent.click(modal.getByRole('button', { name: /Salvar/ }))
    await waitFor(() => expect(patchDaDiaria()).toBeDefined())
    expect(corpoDoPatch().evento).toBe(true)
  })

  it('decidida, NÃO muda: o caminho dela já foi andado', async () => {
    dados.solicitacoes = [diaria({ status: 'aprovada', competencia_folha: '2026-08-01' })]
    const modal = await abrirEdicao()
    expect(modal.getByRole('radio', { name: /Sim/ })).toBeDisabled()
    expect(modal.getByRole('radio', { name: /Não/ })).toBeDisabled()
    // E a tela diz por quê, com a saída que existe: devolver para a fila.
    expect(modal.getByText(/devolva.*para a fila/i)).toBeInTheDocument()
  })

  it('a diária que já entrou na folha avisa ANTES de salvar', async () => {
    // O valor dela está somado na folha daquela competência, e `computarFolha`
    // recalcula a cada leitura: editar aqui muda aquele fechamento.
    dados.solicitacoes = [diaria({ status: 'aprovada', competencia_folha: '2026-08-01' })]
    const modal = await abrirEdicao()
    expect(modal.getByText(/folha de Agosto de 2026/i)).toBeInTheDocument()
  })
})
