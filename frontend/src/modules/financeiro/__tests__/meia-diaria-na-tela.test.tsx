import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { escolherPeriodo } from '../../../test/calendario'

const { visao, apiFetch, dados } = vi.hoisted(() => ({
  visao: { atual: 'lider' as string, papelReal: null as string | null, funcao: null as string | null },
  apiFetch: vi.fn(),
  dados: { solicitacoes: [] as unknown[] },
}))

const PERFIS = [
  { id: 'ueu', nome: 'Eu Mesmo', setor: 'Comercial' },
  { id: 'u1', nome: 'Ana Liderada', setor: 'Comercial' },
  { id: 'u2', nome: 'Beto Produção', setor: 'Produção' },
]

function consulta(fonte: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) => {
      const data =
        fonte === 'solicitacoes_financeiras'
          ? dados.solicitacoes
          : fonte === 'profiles' || fonte === 'prestadores_do_financeiro'
            ? PERFIS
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
    realRole: visao.papelReal ?? visao.atual,
    funcao: visao.funcao,
    session: { user: { id: 'ueu' } },
  }),
}))

const { default: FinanceiroPage } = await import('../pages/FinanceiroPage')

const SEXTA = '2026-09-04'
const DOMINGO = '2026-09-06'

function diaria(parcial: Record<string, unknown> = {}) {
  return {
    id: 'd1',
    tipo: 'diaria',
    solicitante_id: 'ulider',
    beneficiario_id: 'u1',
    equipe: null,
    setor: 'Comercial',
    valor: 62.5,
    motivo: 'turbo',
    motivo_outro: null,
    observacao: null,
    status: 'aguardando_aprovacao',
    prazo_em: '2099-01-01T00:00:00.000Z',
    decidido_por: null,
    decidido_em: null,
    justificativa_decisao: null,
    recebida_por: null,
    recebida_em: null,
    created_at: '2026-09-04T10:00:00.000Z',
    data_ocorrencia: SEXTA,
    categoria: 'operacao',
    contexto: 'interno_dia_util',
    vencimento_dias: null,
    vencimento_em: null,
    comprovante_path: null,
    comprovante_nome: null,
    competencia_folha: null,
    excluida_em: null,
    excluida_por: null,
    evento: false,
    meia_diaria: true,
    aprovada_cro_por: null,
    aprovada_cro_em: null,
    ...parcial,
  }
}

async function abrirDiarias() {
  render(<FinanceiroPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Diárias' }))
}

function chaveDaFracao() {
  return screen.getByRole('switch', { name: 'Meia diária' })
}

function campoDoValor(): HTMLElement {
  return chaveDaFracao().closest('.ro') as HTMLElement
}

function corpoDoPedido(): Record<string, unknown> {
  const chamada = apiFetch.mock.calls.find(([rota]) => rota === '/api/solicitacoes/diarias')
  if (chamada == null) throw new Error('a diária não foi enviada')
  return JSON.parse(String((chamada[1] as RequestInit).body))
}

async function preencher(pessoa: string, inicio: string, fim = inicio) {
  fireEvent.change(await screen.findByLabelText(/Colaborador/), { target: { value: pessoa } })
  await escolherPeriodo(/Data da diária/, inicio, fim)
}

beforeEach(() => {
  visao.atual = 'lider'
  visao.papelReal = null
  visao.funcao = null
  dados.solicitacoes = []
  apiFetch.mockReset()
  apiFetch.mockResolvedValue({ solicitacao: { id: 'd1' } })
})

describe('a chave de meia diária no formulário', () => {
  it('nasce em "Inteira", com o valor cheio da tabela', async () => {
    await abrirDiarias()
    await preencher('u1', SEXTA)
    expect(chaveDaFracao()).toHaveAttribute('aria-checked', 'false')
    expect(campoDoValor().textContent).toMatch(/125,00/)
  })

  it('ligada, mostra a metade sem precisar de outro clique', async () => {
    await abrirDiarias()
    await preencher('u1', SEXTA)
    fireEvent.click(chaveDaFracao())
    expect(chaveDaFracao()).toHaveAttribute('aria-checked', 'true')
    expect(campoDoValor().textContent).toMatch(/62,50/)
  })

  it('vale no domingo, sobre o valor de fim de semana e não sobre o do dia útil', async () => {
    await abrirDiarias()
    await preencher('u1', DOMINGO)
    expect(campoDoValor().textContent).toMatch(/250,00/)
    fireEvent.click(chaveDaFracao())
    expect(campoDoValor().textContent).toMatch(/125,00/)
    expect(campoDoValor().textContent).not.toMatch(/62,50/)
  })

  it('divide cada dia do período, e não só o total', async () => {
    await abrirDiarias()
    await preencher('u2', SEXTA, DOMINGO)
    fireEvent.click(chaveDaFracao())
    const dias = within(screen.getByRole('list', { name: 'Valor de cada dia' }))
    expect(dias.getByText(/125,00/)).toBeTruthy()
    expect(dias.getAllByText(/250,00/)).toHaveLength(2)
  })

  it('manda a metade para o servidor decidir, não o valor', async () => {
    await abrirDiarias()
    await preencher('u1', SEXTA)
    fireEvent.click(chaveDaFracao())
    fireEvent.click(screen.getByRole('button', { name: /Enviar para o CRO/ }))
    await waitFor(() => expect(corpoDoPedido().meia_diaria).toBe(true))
    expect(corpoDoPedido()).not.toHaveProperty('valor')
  })

  it('desligada, o pedido diz que a diária é inteira', async () => {
    await abrirDiarias()
    await preencher('u1', SEXTA)
    fireEvent.click(screen.getByRole('button', { name: /Enviar para o CRO/ }))
    await waitFor(() => expect(corpoDoPedido().meia_diaria).toBe(false))
  })

  it('volta para "Inteira" depois de enviar, para o próximo lançamento', async () => {
    await abrirDiarias()
    await preencher('u1', SEXTA)
    fireEvent.click(chaveDaFracao())
    fireEvent.click(screen.getByRole('button', { name: /Enviar para o CRO/ }))
    await waitFor(() => expect(chaveDaFracao()).toHaveAttribute('aria-checked', 'false'))
  })
})

async function abrirLista() {
  render(<FinanceiroPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Diárias' }))
  fireEvent.click(await screen.findByRole('button', { name: 'Lista' }))
  return within(await screen.findByRole('table'))
}

async function abrirEdicao() {
  const tabela = await abrirLista()
  fireEvent.click(tabela.getByRole('button', { name: /Editar/ }))
  return within(await screen.findByRole('dialog', { name: /Editar diária/i }))
}

function corpoDoPatch(): Record<string, unknown> {
  const chamada = apiFetch.mock.calls.find(
    ([rota, opcoes]) =>
      rota === '/api/solicitacoes/diarias/d1' &&
      (opcoes as { method?: string } | undefined)?.method === 'PATCH',
  )
  if (chamada == null) throw new Error('a diária não foi salva')
  return JSON.parse(String((chamada[1] as RequestInit).body))
}

describe('a meia diária já lançada', () => {
  it('aparece marcada na lista, para a linha não parecer diária inteira barata', async () => {
    visao.atual = 'rh'
    dados.solicitacoes = [diaria()]
    const tabela = await abrirLista()
    expect(tabela.getByText(/½ meia/)).toBeTruthy()
  })

  it('a diária inteira não ganha o selo', async () => {
    visao.atual = 'rh'
    dados.solicitacoes = [diaria({ meia_diaria: false, valor: 125 })]
    const tabela = await abrirLista()
    expect(tabela.queryByText(/½ meia/)).toBeNull()
  })

  it('abre a correção já pela metade, e não volta ao valor inteiro', async () => {
    visao.atual = 'financeiro'
    dados.solicitacoes = [diaria()]
    const modal = await abrirEdicao()
    const chave = modal.getByRole('switch', { name: 'Corrigir para meia diária' })
    expect(chave).toHaveAttribute('aria-checked', 'true')
    expect(modal.getByText(/62,50/)).toBeTruthy()
    fireEvent.change(modal.getByLabelText(/Motivo/), { target: { value: 'jantar' } })
    fireEvent.click(modal.getByRole('button', { name: /Salvar/ }))
    await waitFor(() => expect(corpoDoPatch().meia_diaria).toBe(true))
  })

  it('a correção desfaz a metade quando a chave é desligada', async () => {
    visao.atual = 'financeiro'
    dados.solicitacoes = [diaria()]
    const modal = await abrirEdicao()
    fireEvent.click(modal.getByRole('switch', { name: 'Corrigir para meia diária' }))
    expect(modal.getByText(/125,00/)).toBeTruthy()
    fireEvent.click(modal.getByRole('button', { name: /Salvar/ }))
    await waitFor(() => expect(corpoDoPatch().meia_diaria).toBe(false))
  })
})
