import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'

/**
 * OS TRÊS FILTROS DA ABA REEMBOLSOS (30/10/2026) — pedido do dono do sistema.
 *
 * A pílula de busca desta tabela ganhou data (hoje, 7 dias, mês, período e os
 * meses das linhas), valor (a pastilha que ordena) e status (dropdown). São os
 * MESMOS filtros da fila de adiantamentos e da aba Rescisão, pelo mesmo hook —
 * o que este arquivo prova é que ESTA tabela os ligou, e que eles recortam o
 * que a célula mostra.
 *
 * O STATUS FALA O VOCABULÁRIO DO ADIANTAMENTO, porque a coluna de situação
 * passou a andar nas etapas dele (ver `etapas-do-reembolso-na-tela`): o
 * dropdown lista o fluxo inteiro, e o filtro compara com o texto da célula.
 *
 * ⚠️ SEM ÁREA. A tabela tem Setor, mas o pedido nomeou três filtros, e um
 *    quarto é ruído — fica medido para ninguém o acrescentar "por simetria".
 */

const { visao, apiFetch } = vi.hoisted(() => ({
  visao: { atual: 'rh' as string },
  apiFetch: vi.fn(),
}))

const PERFIS = [
  { id: 'u1', nome: 'Ana Souza', setor: 'Comercial' },
  { id: 'u2', nome: 'Bruno Alves', setor: 'Marketing' },
]

const BASE = {
  tipo: 'reembolso',
  solicitante_id: 'ulider',
  motivo: 'transporte',
  motivo_outro: null,
  observacao: null,
  prazo_em: '2099-01-01T00:00:00.000Z',
  decidido_por: null,
  decidido_em: null,
  justificativa_decisao: null,
  recebida_por: null,
  recebida_em: null,
  data_ocorrencia: null,
  categoria: null,
  contexto: null,
  equipe: null,
  comprovante_path: null,
  comprovante_nome: null,
  excluida_em: null,
  excluida_por: null,
}

/** Dois reembolsos em meses, valores e etapas diferentes — é o que os filtros recortam. */
const REEMBOLSOS = [
  {
    ...BASE,
    id: 'r1',
    beneficiario_id: 'u1',
    setor: 'Comercial',
    valor: 230,
    status: 'aguardando_aprovacao',
    competencia_folha: null,
    created_at: '2026-08-19T09:00:00Z',
  },
  {
    ...BASE,
    id: 'r2',
    beneficiario_id: 'u2',
    setor: 'Marketing',
    valor: 1200,
    status: 'aprovada',
    competencia_folha: '2026-07-01',
    /* Um mês ANTES do pedido da Ana, de propósito: é o que faz o dropdown de
       data oferecer dois meses e o recorte por um deles separar os dois. */
    created_at: '2026-07-10T09:00:00Z',
  },
]

function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) => {
      const data =
        tabela === 'profiles'
          ? PERFIS
          : tabela === 'solicitacoes_financeiras'
            ? REEMBOLSOS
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
    funcao: null,
    viewAsRole: null,
    session: { user: { id: 'ueu' } },
  }),
}))

const { default: FinanceiroPage } = await import('../pages/FinanceiroPage')

/** A seção "Reembolsos", com as duas linhas já na tela. */
async function abaDeReembolsos(): Promise<HTMLElement> {
  render(<FinanceiroPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Reembolso' }))
  const titulo = await screen.findByRole('heading', { name: 'Reembolsos' })
  const secao = titulo.closest('section') as HTMLElement
  await within(secao).findByText('Ana Souza')
  return secao
}

/* A TABELA, e não a seção: o dropdown de status repete "Aguardando CFO",
   "Pagar", "Pago" e "Reprovado" como opções, e a busca pelo texto solto
   acharia a opção e a célula. */
const tabela = (secao: HTMLElement) => secao.querySelector('table') as HTMLElement

/** A PÍLULA, e não a seção inteira — a seção tem outros botões. */
function pilula(secao: HTMLElement): HTMLElement {
  return secao.querySelector('.busca-pilula') as HTMLElement
}

/** Os nomes na ordem em que a tabela os mostra. */
function nomesNaOrdem(secao: HTMLElement): string[] {
  return within(secao)
    .getAllByRole('row')
    .slice(1)
    .map((linha) => within(linha).getAllByRole('cell')[0].textContent ?? '')
}

describe('a aba Reembolsos tem os três filtros em pílula', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    apiFetch.mockReset()
  })

  it('oferece os filtros de data, status e valor ao lado da busca — e nenhum de área', async () => {
    const p = pilula(await abaDeReembolsos())
    expect(within(p).getByRole('combobox', { name: /filtrar por data/i })).toBeInTheDocument()
    expect(within(p).getByRole('combobox', { name: /filtrar por status/i })).toBeInTheDocument()
    expect(within(p).getByRole('button', { name: /ordenar por valor/i })).toBeInTheDocument()
    expect(within(p).queryByRole('combobox', { name: /área|setor/i })).toBeNull()
    // SEM O SELETOR DE COLUNA (30/10/2026): a busca é só pelo nome do colaborador.
    expect(within(p).queryByRole('combobox', { name: 'Coluna onde pesquisar' })).toBeNull()
    expect(within(p).getByRole('searchbox', { name: /pesquisar por colaborador/i })).toBeInTheDocument()
  })

  it('a busca procura só no nome — o setor, visível na tabela, não responde', async () => {
    const a = await abaDeReembolsos()
    const campo = within(pilula(a)).getByRole('searchbox')
    fireEvent.change(campo, { target: { value: 'bruno' } })
    expect(within(tabela(a)).getByText('Bruno Alves')).toBeInTheDocument()
    expect(within(tabela(a)).queryByText('Ana Souza')).toBeNull()
    fireEvent.change(campo, { target: { value: 'Marketing' } })
    expect(
      await within(tabela(a)).findByText(/Nada encontrado em colaborador para “Marketing”/),
    ).toBeInTheDocument()
  })

  it('a data oferece hoje, 7 dias, este mês, o período e os meses das linhas', async () => {
    const a = await abaDeReembolsos()
    const rotulos = within(within(pilula(a)).getByRole('combobox', { name: /filtrar por data/i }))
      .getAllByRole('option')
      .map((o) => o.textContent)
    expect(rotulos).toEqual([
      'Qualquer data',
      'Hoje',
      'Últimos 7 dias',
      'Este mês',
      'Período (de – até)',
      'Agosto de 2026',
      'Julho de 2026',
    ])
  })

  it('filtrar por mês deixa só o reembolso pedido naquele mês', async () => {
    const a = await abaDeReembolsos()
    fireEvent.change(within(pilula(a)).getByRole('combobox', { name: /filtrar por data/i }), {
      target: { value: '2026-07' },
    })
    expect(within(tabela(a)).getByText('Bruno Alves')).toBeInTheDocument()
    expect(within(tabela(a)).queryByText('Ana Souza')).toBeNull()
  })

  it('o status lista o fluxo do adiantamento inteiro, na ordem dele', async () => {
    // Mesmo sem linha paga ou reprovada: o dropdown é o vocabulário do fluxo,
    // e quem o abre está aprendendo o que a lista pode ter.
    const a = await abaDeReembolsos()
    const rotulos = within(within(pilula(a)).getByRole('combobox', { name: /filtrar por status/i }))
      .getAllByRole('option')
      .map((o) => o.textContent)
    expect(rotulos).toEqual(['Qualquer status', 'Aguardando CFO', 'Pagar', 'Pago', 'Reprovado'])
    expect(rotulos).not.toContain('Aguardando aprovação')
    expect(rotulos).not.toContain('Aprovada')
  })

  it('filtrar por status recorta pela etapa em que o reembolso está', async () => {
    const a = await abaDeReembolsos()
    fireEvent.change(within(pilula(a)).getByRole('combobox', { name: /filtrar por status/i }), {
      target: { value: 'Pagar' },
    })
    expect(within(tabela(a)).getByText('Bruno Alves')).toBeInTheDocument()
    expect(within(tabela(a)).queryByText('Ana Souza')).toBeNull()
  })

  it('um clique na pastilha de valor ordena do menor para o maior, e o segundo inverte', async () => {
    // Ana pediu R$ 230 e Bruno R$ 1.200: ela abre a lista no crescente, ele no
    // decrescente. Pelo DINHEIRO, não pelo texto — por texto "1.200" viria antes.
    const a = await abaDeReembolsos()
    const pastilha = within(pilula(a)).getByRole('button', { name: /ordenar por valor/i })
    fireEvent.click(pastilha)
    expect(nomesNaOrdem(a)).toEqual(['Ana Souza', 'Bruno Alves'])
    fireEvent.click(pastilha)
    expect(nomesNaOrdem(a)).toEqual(['Bruno Alves', 'Ana Souza'])
  })

  it('a pastilha ordena sem o cabeçalho ter virado botão', async () => {
    // A tabela de reembolsos nunca teve cabeçalho clicável, e continua sem: a
    // ordem por valor entra pela pílula, não pelo título da coluna.
    const a = await abaDeReembolsos()
    expect(within(a).queryByRole('button', { name: 'Valor' })).toBeNull()
  })

  it('o vazio diz que foi o filtro, não que não há reembolso nenhum', async () => {
    const a = await abaDeReembolsos()
    fireEvent.change(within(pilula(a)).getByRole('combobox', { name: /filtrar por status/i }), {
      target: { value: 'Reprovado' },
    })
    expect(await within(tabela(a)).findByText('Nenhum registro com esses filtros.')).toBeInTheDocument()
  })

  it('a coluna de status fala o vocabulário do adiantamento', async () => {
    const a = await abaDeReembolsos()
    expect(within(tabela(a)).getByText('Aguardando CFO')).toBeInTheDocument()
    expect(within(tabela(a)).getByText('Pagar')).toBeInTheDocument()
    expect(within(tabela(a)).queryByText('Aguardando aprovação')).toBeNull()
    expect(within(tabela(a)).queryByText('Aprovada')).toBeNull()
  })
})
