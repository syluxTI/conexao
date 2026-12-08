import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * A RESCISÃO GANHA O FLUXO DO ADIANTAMENTO (30/10/2026).
 *
 * Pedido do dono do sistema: a coluna "Situação" da aba Rescisão passa a se
 * chamar "Status", e cada linha ganha EXATAMENTE a mesma regra de aprovação e
 * as mesmas etapas da fila de adiantamentos — o CFO assina a primeira etapa,
 * o Financeiro paga a segunda (com a data), e o Financeiro mexe no fim.
 *
 *   aguardando_cfo ──aprova──► aprovado_para_pagamento ──aprova (data)──► paga
 *         │                              │
 *      reprova                        reprova
 *         ▼                              ▼
 *      recusado                       recusado ──Financeiro marca paga──► paga
 *                                     paga ──Financeiro marca recusado──► recusado
 *
 * O `status`, o carimbo `aprovado_cfo_em` e a `data_pagamento` vêm DERIVADOS
 * do servidor (do distrato e da trilha dele); a tela reaproveita o
 * `opcoesDeStatus` de `etapasDoAdiantamento.ts` sem tradução nenhuma.
 *
 * ⚠️ A barreira de verdade está no service, nas duas cópias — aqui se mede a
 *    TELA: quem vê menu em qual etapa, o que cada opção chama, e o que fica só
 *    leitura.
 */

const { visao, apiFetch, dados } = vi.hoisted(() => ({
  visao: { atual: 'aprovador_financeiro' as string },
  apiFetch: vi.fn(),
  dados: {
    /** O status derivado, no vocabulário do adiantamento. */
    status: 'aguardando_cfo' as string,
    /** O carimbo do CFO na trilha do distrato — é o que separa as duas reprovadas. */
    cfoEm: null as string | null,
    /** `pago.pago_em` da baixa antiga, ou `recebida_em` do distrato pago. */
    dataPagamento: null as string | null,
    /** Há distrato para esta saída? A linha em `aguardando_cfo` normalmente não tem. */
    comDistrato: false,
    /** A baixa pela rota antiga: `pago != null` sem distrato nenhum. */
    baixaAntiga: false,
    /** Ficha sem valor mensal: base 0, total 0 — o distrato não pode nascer. */
    semValor: false,
  },
}))

/** O status do DISTRATO que produz cada status derivado (ver o contrato). */
const DISTRATO_DE: Record<string, string> = {
  aguardando_cfo: 'aguardando_aprovacao',
  aprovado_para_pagamento: 'aprovada',
  paga: 'paga',
  recusado: 'reprovada',
}

function rescisoes() {
  return [
    {
      user_id: 'p1',
      nome: 'Bruno Alves',
      cargo: 'Analista',
      setor: 'Comercial',
      data_contrato: '2024-01-10',
      data_saida: '2026-08-15',
      base: dados.semValor ? 0 : 3000,
      valor_dia: dados.semValor ? 0 : 100,
      dias_trabalhados: 15,
      dias_falta: 0,
      trabalhados: dados.semValor ? 0 : 1500,
      faltas: 0,
      creditos: { valor: 0, itens: [] },
      adiantamentos: { valor: 0, itens: [] },
      total: dados.semValor ? 0 : 1500,
      a_favor_da_empresa: false,
      pendentes: 0,
      pago: dados.baixaAntiga
        ? { total: 1500, pago_em: '2026-08-20T12:00:00Z', pago_por: 'fin' }
        : null,
      aprovada:
        dados.comDistrato && !dados.baixaAntiga
          ? { distrato_id: 'd1', status: DISTRATO_DE[dados.status] }
          : null,
      status: dados.baixaAntiga ? 'paga' : dados.status,
      aprovado_cfo_em: dados.cfoEm,
      data_pagamento: dados.dataPagamento,
    },
  ]
}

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
      if (opcoes?.method != null) return Promise.resolve({ rescisao: rescisoes()[0] })
      return Promise.resolve({ rescisoes: rescisoes() })
    }
    return Promise.resolve({})
  },
}))

/** As duas funções que decidem etapa. Papel real: colaborador. */
const FUNCOES = ['aprovador_financeiro', 'financeiro']

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: FUNCOES.includes(visao.atual) ? 'colaborador' : visao.atual,
    funcao: FUNCOES.includes(visao.atual) ? visao.atual : null,
    viewAsRole: null,
    session: { user: { id: 'ueu' } },
  }),
}))

const { default: FinanceiroPage } = await import('../pages/FinanceiroPage')

/** A linha do Bruno na aba Rescisão. */
async function abrir(): Promise<HTMLElement> {
  render(<FinanceiroPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Rescisão' }))
  return (await screen.findByText('Bruno Alves')).closest('tr') as HTMLElement
}

/**
 * O gatilho da célula de Status, ou null quando ela é chip de leitura.
 *
 * `null` É UMA RESPOSTA: quem não decide a etapa não recebe botão nenhum —
 * célula clicável que abre menu vazio promete uma decisão que o servidor
 * recusa com 403.
 */
function gatilho(linha: HTMLElement): HTMLElement | null {
  return within(linha).queryByRole('button', { name: /^Status de Bruno Alves:/ })
}

function abrirMenu(linha: HTMLElement): HTMLElement {
  const g = gatilho(linha)
  if (g == null) throw new Error('A célula de status não abre menu nesta visão.')
  fireEvent.click(g)
  return screen.getByRole('menu', { name: /Status de Bruno Alves/ })
}

function opcoesDoMenu(menu: HTMLElement): string[] {
  return within(menu)
    .getAllByRole('menuitem')
    .map((o) => (o.textContent ?? '').trim())
}

/**
 * Posiciona a linha numa etapa, com o distrato e o carimbo coerentes com ela.
 *
 * `ateOnde` é para a REPROVADA: o carimbo diz se foi o CFO ou o Financeiro
 * que reprovou — e só a segunda volta a ser aprovável.
 */
function naEtapa(status: string, ateOnde?: 'cfo') {
  dados.status = status
  dados.comDistrato = status !== 'aguardando_cfo'
  dados.baixaAntiga = false
  dados.semValor = false
  dados.cfoEm =
    ateOnde === 'cfo' || ['aprovado_para_pagamento', 'paga'].includes(status)
      ? '2026-08-22T12:00:00Z'
      : null
  dados.dataPagamento = status === 'paga' ? '2026-09-05T12:00:00.000Z' : null
}

/** O modal da data de pagamento está aberto? Pela classe: o `Modal` não desmonta ao fechar. */
const modalDaData = () => screen.getByRole('dialog', { name: 'Aprovar para pagamento' })

function limparMocks() {
  apiFetch.mockReset()
}

describe('a coluna se chama Status, como na fila de adiantamentos', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    naEtapa('aguardando_cfo')
    limparMocks()
  })

  it('o cabeçalho diz "Status" e não "Situação"', async () => {
    await abrir()
    const tabela = within(screen.getByRole('table'))
    const colunas = tabela.getAllByRole('columnheader').map((c) => c.textContent)
    expect(colunas).toEqual(['Prestador', 'Cargo', 'Entrada', 'Saída', 'Valor', 'Status'])
    expect(tabela.queryByRole('columnheader', { name: /Situação/ })).toBeNull()
  })

  it('a linha recém-desligada lê "Aguardando CFO", e não "Em aberto"', async () => {
    const linha = await abrir()
    expect(within(linha).getByText('Aguardando CFO')).toBeInTheDocument()
    expect(within(linha).queryByText('Em aberto')).toBeNull()
  })
})

describe('a etapa do CFO — a primeira, onde a rescisão nasce', () => {
  beforeEach(() => {
    visao.atual = 'aprovador_financeiro'
    naEtapa('aguardando_cfo')
    limparMocks()
  })

  it('o chip da etapa dele abre aprovar e reprovar, e só os dois', async () => {
    const linha = await abrir()
    expect(opcoesDoMenu(abrirMenu(linha))).toEqual(['Aguardando CFO', 'Aprovar', 'Reprovar'])
  })

  it('aprovar é UM clique: chama a rota sem corpo e sem modal', async () => {
    const linha = await abrir()
    fireEvent.click(within(abrirMenu(linha)).getByRole('menuitem', { name: 'Aprovar' }))
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith('/api/financeiro/rescisoes/p1/aprovar', {
        method: 'POST',
      }),
    )
    expect(modalDaData().className).not.toContain('open')
  })

  it('o distrato aberto pelo RH em Cadastro › Saída também espera a assinatura dele', async () => {
    // Distrato em `aguardando_aprovacao` lê "Aguardando CFO" e abre o menu do
    // CFO — é a mesma mesa, só que a conta já tinha virado distrato antes.
    naEtapa('aguardando_cfo')
    dados.comDistrato = true
    const linha = await abrir()
    expect(opcoesDoMenu(abrirMenu(linha))).toEqual(['Aguardando CFO', 'Aprovar', 'Reprovar'])
    expect(within(linha).getByText(/Distrato na aba Histórico/)).toBeInTheDocument()
  })

  it('depois de assinar, "Pagar" é chip solto para ele — a etapa é do Financeiro', async () => {
    naEtapa('aprovado_para_pagamento')
    const linha = await abrir()
    expect(within(linha).getByText('Pagar')).toBeInTheDocument()
    expect(gatilho(linha)).toBeNull()
  })

  it('nem o fim é dele: paga e reprovada são só leitura', async () => {
    naEtapa('paga')
    expect(gatilho(await abrir())).toBeNull()
  })

  it('a reprovada pelo Financeiro também não volta por ele', async () => {
    naEtapa('recusado', 'cfo')
    expect(gatilho(await abrir())).toBeNull()
  })

  it('reprovar pergunta antes, e confirmar chama a rota de reprovar', async () => {
    const linha = await abrir()
    fireEvent.click(within(abrirMenu(linha)).getByRole('menuitem', { name: 'Reprovar' }))
    const modal = screen.getByRole('dialog', { name: 'Reprovar a rescisão?' })
    expect(modal.className).toContain('open')
    expect(apiFetch).not.toHaveBeenCalledWith(
      '/api/financeiro/rescisoes/p1/reprovar',
      expect.anything(),
    )
    fireEvent.click(within(modal).getByRole('button', { name: /Tenho certeza, reprovar/ }))
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        '/api/financeiro/rescisoes/p1/reprovar',
        expect.objectContaining({ method: 'POST' }),
      ),
    )
  })
})

describe('a etapa do Financeiro — a última, que paga', () => {
  beforeEach(() => {
    visao.atual = 'financeiro'
    naEtapa('aprovado_para_pagamento')
    limparMocks()
  })

  it('NÃO decide a etapa do CFO — é o ponto das duas assinaturas', async () => {
    naEtapa('aguardando_cfo')
    expect(gatilho(await abrir())).toBeNull()
  })

  it('o chip da etapa dele abre aprovar e reprovar', async () => {
    const linha = await abrir()
    expect(opcoesDoMenu(abrirMenu(linha))).toEqual(['Pagar', 'Aprovar', 'Reprovar'])
  })

  it('aprovar pede a DATA DE PAGAMENTO, e nada é enviado antes dela', async () => {
    const linha = await abrir()
    fireEvent.click(within(abrirMenu(linha)).getByRole('menuitem', { name: 'Aprovar' }))
    expect(modalDaData().className).toContain('open')
    expect(await screen.findByLabelText(/Data de pagamento/i)).toBeInTheDocument()
    expect(apiFetch).not.toHaveBeenCalledWith(
      '/api/financeiro/rescisoes/p1/aprovar',
      expect.anything(),
    )
  })

  it('confirmado o pagamento, a data vai no corpo da chamada de aprovar', async () => {
    const linha = await abrir()
    fireEvent.click(within(abrirMenu(linha)).getByRole('menuitem', { name: 'Aprovar' }))
    fireEvent.change(await screen.findByLabelText(/Data de pagamento/i), {
      target: { value: '2026-09-05' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Confirmar pagamento/i }))
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith('/api/financeiro/rescisoes/p1/aprovar', {
        method: 'POST',
        body: JSON.stringify({ data_pagamento: '2026-09-05' }),
      }),
    )
  })

  it('a linha paga mostra a data e oferece reprovar — ele mexe no fim', async () => {
    naEtapa('paga')
    const linha = await abrir()
    expect(within(linha).getByText('05/09/2026')).toBeInTheDocument()
    const menu = abrirMenu(linha)
    expect(opcoesDoMenu(menu)).toEqual(['Pago', 'Reprovar'])
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Reprovar' }))
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith('/api/financeiro/rescisoes/p1/status', {
        method: 'PATCH',
        body: JSON.stringify({ status: 'recusado' }),
      }),
    )
  })

  it('a reprovada POR ELE volta a ser aprovável, e aí pede a data', async () => {
    naEtapa('recusado', 'cfo')
    const linha = await abrir()
    const menu = abrirMenu(linha)
    expect(opcoesDoMenu(menu)).toEqual(['Reprovado', 'Aprovar'])
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Aprovar' }))
    expect(apiFetch).not.toHaveBeenCalledWith(
      '/api/financeiro/rescisoes/p1/status',
      expect.anything(),
    )
    fireEvent.change(await screen.findByLabelText(/Data de pagamento/i), {
      target: { value: '2026-09-05' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Confirmar pagamento/i }))
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith('/api/financeiro/rescisoes/p1/status', {
        method: 'PATCH',
        body: JSON.stringify({ status: 'paga', data_pagamento: '2026-09-05' }),
      }),
    )
  })

  it('a reprovada pelo CFO não é dele: falta a assinatura do CFO', async () => {
    // A trava de dinheiro: sem o carimbo, promovê-la a paga pagaria sem a
    // primeira assinatura.
    naEtapa('recusado')
    expect(gatilho(await abrir())).toBeNull()
  })

  it('a baixa pela rota antiga lê "Pago" e é só leitura — não há distrato para reprovar', async () => {
    naEtapa('aguardando_cfo')
    dados.baixaAntiga = true
    dados.dataPagamento = '2026-08-20T12:00:00Z'
    const linha = await abrir()
    expect(within(linha).getByText('Pago')).toBeInTheDocument()
    expect(within(linha).getByText('20/08/2026')).toBeInTheDocument()
    expect(gatilho(linha)).toBeNull()
  })
})

describe('quem acompanha sem decidir', () => {
  beforeEach(() => {
    limparMocks()
  })

  it('o RH abre menu em toda etapa e no fim — ele manda em qualquer status (06/11/2026)', async () => {
    visao.atual = 'rh'
    for (const status of ['aguardando_cfo', 'aprovado_para_pagamento', 'paga', 'recusado']) {
      cleanup()
      naEtapa(status)
      expect(gatilho(await abrir())).not.toBeNull()
    }
  })

  for (const quem of ['cfo']) {
    it(`${quem} não abre menu em etapa nenhuma, nem no fim`, async () => {
      visao.atual = quem
      for (const status of ['aguardando_cfo', 'aprovado_para_pagamento', 'paga', 'recusado']) {
        // `cleanup` entre as montagens: o Testing Library só limpa ENTRE `it`s,
        // e sem isto a segunda página fica no DOM ao lado da primeira.
        cleanup()
        naEtapa(status)
        expect(gatilho(await abrir())).toBeNull()
      }
      cleanup()
      naEtapa('recusado', 'cfo')
      expect(gatilho(await abrir())).toBeNull()
    })
  }
})

describe('a conta que não pode virar distrato', () => {
  beforeEach(() => {
    visao.atual = 'aprovador_financeiro'
    naEtapa('aguardando_cfo')
    dados.semValor = true
    limparMocks()
  })

  it('fica só leitura, com o motivo escrito sob o chip', async () => {
    // O banco recusa distrato de valor zero (0080); antes a opção ficava
    // desabilitada dentro do menu, agora o menu nem abre — e a razão aparece
    // na linha, onde quem olha a lê sem precisar clicar.
    const linha = await abrir()
    expect(gatilho(linha)).toBeNull()
    expect(within(linha).getByText('Aguardando CFO')).toBeInTheDocument()
    expect(within(linha).getByText(/valor mensal/i)).toBeInTheDocument()
  })
})
