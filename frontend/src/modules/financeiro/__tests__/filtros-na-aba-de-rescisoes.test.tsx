import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'

/**
 * OS TRÊS FILTROS DA ABA RESCISÃO (30/10/2026).
 *
 * Pedido do dono do sistema: a pílula desta tabela ganha os filtros de data,
 * de valor e de status — os mesmos da fila de adiantamentos, menos o de área,
 * que esta tabela não tem como coluna.
 *
 * A DATA É A DE SAÍDA, porque é a fila: quem saiu por último é quem está no
 * topo. O VALOR é a coluna "Valor" (era "A pagar" até 30/10/2026). O STATUS lista o FLUXO inteiro na ordem
 * dele (Aguardando CFO → Pagar → Pago → Reprovado), pela mesma regra que a
 * fila de adiantamentos usa — é a mesma máquina de estados, e o dropdown tem
 * de contar a mesma história nas duas abas.
 *
 * ⚠️ OS FILTROS SÃO OPT-IN NO COMPONENTE; este teste prova que ESTA tabela os
 *    ligou. `busca-nas-tabelas` guarda o lado das que não ligaram.
 */

const { visao, apiFetch } = vi.hoisted(() => ({
  visao: { atual: 'rh' as string },
  apiFetch: vi.fn(),
}))

const BASE = {
  cargo: 'Analista',
  setor: 'Comercial',
  data_contrato: '2024-01-10',
  base: 3000,
  valor_dia: 100,
  dias_falta: 0,
  faltas: 0,
  creditos: { valor: 0, itens: [] },
  adiantamentos: { valor: 0, itens: [] },
  a_favor_da_empresa: false,
  pendentes: 0,
  pago: null,
  data_pagamento: null,
}

/** Duas saídas em meses diferentes, com valores e etapas diferentes — é o que os filtros recortam. */
const RESCISOES = [
  {
    ...BASE,
    user_id: 'p1',
    nome: 'Bruno Alves',
    data_saida: '2026-08-15',
    dias_trabalhados: 12,
    trabalhados: 1200,
    total: 1200,
    aprovada: null,
    status: 'aguardando_cfo',
    aprovado_cfo_em: null,
  },
  {
    ...BASE,
    user_id: 'p2',
    nome: 'Carla Dias',
    /* Um mês ANTES da saída do Bruno, de propósito: é o que faz o dropdown de
       data oferecer dois meses e o recorte por um deles separar os dois. */
    data_saida: '2026-07-20',
    dias_trabalhados: 20,
    trabalhados: 2000,
    total: 3000,
    aprovada: { distrato_id: 'd2', status: 'aprovada' },
    status: 'aprovado_para_pagamento',
    aprovado_cfo_em: '2026-07-22T12:00:00Z',
  },
]

function consulta() {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: [], error: null }).then(ok),
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: () => consulta(), rpc: () => consulta() },
}))

vi.mock('../../../shared/services/api', () => ({
  apiFetch: (caminho: string, opcoes?: RequestInit) => {
    apiFetch(caminho, opcoes)
    if (caminho.startsWith('/api/financeiro/rescisoes')) {
      return Promise.resolve({ rescisoes: RESCISOES })
    }
    return Promise.resolve({})
  },
}))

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

/** A seção "Rescisões", com as duas linhas já na tela. */
async function abaDeRescisoes(): Promise<HTMLElement> {
  render(<FinanceiroPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Rescisão' }))
  const titulo = await screen.findByRole('heading', { name: 'Rescisões' })
  const secao = titulo.closest('section') as HTMLElement
  await within(secao).findByText('Bruno Alves')
  return secao
}

/**
 * A PÍLULA, e não a seção inteira: o cabeçalho ordenável também tem um botão
 * "Ordenar por valor", e o teste passaria achando o cabeçalho no lugar da
 * pastilha.
 */
function pilula(secao: HTMLElement): HTMLElement {
  return secao.querySelector('.busca-pilula') as HTMLElement
}

describe('a aba Rescisão tem os três filtros em pílula', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    apiFetch.mockReset()
  })

  it('oferece os filtros de saída, status e valor ao lado da busca', async () => {
    const p = pilula(await abaDeRescisoes())
    expect(within(p).getByRole('combobox', { name: /filtrar por saída/i })).toBeInTheDocument()
    expect(within(p).getByRole('combobox', { name: /filtrar por status/i })).toBeInTheDocument()
    expect(within(p).getByRole('button', { name: /ordenar por valor/i })).toBeInTheDocument()
    // Sem área: a tabela não tem essa coluna, e um filtro por ela recortaria
    // por um texto que não está na tela.
    expect(within(p).queryByRole('combobox', { name: /área/i })).toBeNull()
    // SEM O SELETOR DE COLUNA (30/10/2026, pedido do dono do sistema): a busca
    // é só pelo nome do prestador, e o campo diz isso no próprio rótulo.
    expect(within(p).queryByRole('combobox', { name: 'Coluna onde pesquisar' })).toBeNull()
    expect(within(p).getByRole('searchbox', { name: /pesquisar por prestador/i })).toBeInTheDocument()
  })

  it('a busca procura só no nome do prestador — cargo e status não respondem', async () => {
    const a = await abaDeRescisoes()
    const campo = within(pilula(a)).getByRole('searchbox')
    fireEvent.change(campo, { target: { value: 'carla' } })
    expect(within(a).getByText('Carla Dias')).toBeInTheDocument()
    expect(within(a).queryByText('Bruno Alves')).toBeNull()
    // "Analista" é o cargo das duas, visível na tabela, e mesmo assim não acha
    // nenhuma: a coluna é fixa no nome.
    fireEvent.change(campo, { target: { value: 'Analista' } })
    // E o vazio diz ONDE procurou — em prestador — para quem estranhar não
    // achar um cargo que está na tela.
    expect(
      await within(a).findByText(/Nada encontrado em prestador para “Analista”/),
    ).toBeInTheDocument()
  })

  it('o status oferece o fluxo inteiro, na ordem dele — mesmo o que não está na lista', async () => {
    // A mesma regra da fila de adiantamentos: "Pago" e "Reprovado" entram sem
    // haver linha paga ou reprovada, porque o dropdown é o vocabulário do
    // fluxo, e quem o abre está aprendendo o que a lista pode ter.
    const a = await abaDeRescisoes()
    const rotulos = within(within(pilula(a)).getByRole('combobox', { name: /filtrar por status/i }))
      .getAllByRole('option')
      .map((o) => o.textContent)
    expect(rotulos).toEqual(['Qualquer status', 'Aguardando CFO', 'Pagar', 'Pago', 'Reprovado'])
    expect(rotulos).not.toContain('Em aberto')
    expect(rotulos).not.toContain('Aprovada')
  })

  it('filtrar por status recorta pela etapa em que a rescisão está', async () => {
    const a = await abaDeRescisoes()
    fireEvent.change(within(pilula(a)).getByRole('combobox', { name: /filtrar por status/i }), {
      target: { value: 'Pagar' },
    })
    expect(within(a).getByText('Carla Dias')).toBeInTheDocument()
    expect(within(a).queryByText('Bruno Alves')).not.toBeInTheDocument()
  })

  it('o filtro de data oferece os meses de SAÍDA que estão na lista, depois dos recortes', async () => {
    const a = await abaDeRescisoes()
    const rotulos = within(within(pilula(a)).getByRole('combobox', { name: /filtrar por saída/i }))
      .getAllByRole('option')
      .map((o) => o.textContent)
    expect(rotulos).toEqual([
      'Qualquer saída',
      'Hoje',
      'Últimos 7 dias',
      'Este mês',
      'Período (de – até)',
      'Agosto de 2026',
      'Julho de 2026',
    ])
  })

  it('escolher um mês deixa na tela só quem saiu naquele mês', async () => {
    const a = await abaDeRescisoes()
    fireEvent.change(within(pilula(a)).getByRole('combobox', { name: /filtrar por saída/i }), {
      target: { value: '2026-07' },
    })
    expect(within(a).getByText('Carla Dias')).toBeInTheDocument()
    expect(within(a).queryByText('Bruno Alves')).not.toBeInTheDocument()
  })

  it('um clique na pastilha de valor ordena crescente, e o segundo inverte', async () => {
    // Bruno deve R$ 1.200 e Carla R$ 3.000: ele abre a lista no crescente, ela
    // no decrescente. É o MESMO ciclo do clique no cabeçalho — a pastilha não
    // tem ordem própria. E é UM clique (30/10/2026), não dois.
    const a = await abaDeRescisoes()
    const pastilha = within(pilula(a)).getByRole('button', { name: /ordenar por valor/i })

    fireEvent.click(pastilha)
    expect(within(within(a).getAllByRole('row')[1]).getByText('Bruno Alves')).toBeInTheDocument()

    fireEvent.click(pastilha)
    expect(within(within(a).getAllByRole('row')[1]).getByText('Carla Dias')).toBeInTheDocument()
  })

  it('a coluna do dinheiro se chama "Valor", como na fila de adiantamentos', async () => {
    // Era "A pagar". A pastilha herda o nome da coluna, e "Ordenar por a pagar"
    // não era frase que ninguém dizia.
    const a = await abaDeRescisoes()
    const colunas = within(a).getAllByRole('columnheader').map((c) => c.textContent)
    expect(colunas).toEqual(['Prestador', 'Cargo', 'Entrada', 'Saída', 'Valor', 'Status'])
  })

  it('o cabeçalho conta "x de y" ao filtrar, e "N em aberto" quando não filtra', async () => {
    // Em aberto = em alguma etapa. As duas estão: uma espera o CFO, a outra o
    // Financeiro.
    const a = await abaDeRescisoes()
    expect(within(a).getByText('2 em aberto')).toBeInTheDocument()
    fireEvent.change(within(pilula(a)).getByRole('combobox', { name: /filtrar por status/i }), {
      target: { value: 'Pagar' },
    })
    expect(await within(a).findByText('1 de 2')).toBeInTheDocument()
  })

  it('a tabela vazia por filtro não diz que ninguém foi desligado', async () => {
    const a = await abaDeRescisoes()
    fireEvent.change(within(pilula(a)).getByRole('combobox', { name: /filtrar por status/i }), {
      target: { value: 'Pago' },
    })
    expect(await within(a).findByText(/Nenhuma rescisão com esses filtros/)).toBeInTheDocument()
    expect(within(a).queryByText('Nenhum prestador desligado.')).toBeNull()
  })
})
