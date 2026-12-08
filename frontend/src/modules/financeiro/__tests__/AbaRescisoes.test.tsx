import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * AS RESCISÕES — a aba Rescisão.
 *
 * Já foram aba própria, depois a segunda página da aba Adiantamento (atrás de
 * um switch), e voltaram a ser aba (06/10/2026). O que este arquivo mede não
 * mudou com isso; o que muda é o CAMINHO, e ele está num helper só (`abrir`)
 * para a troca não se espalhar. A barra de abas inteira está em
 * `quatro-abas.test.tsx`.
 *
 * Ela é a única tela onde o dinheiro de quem saiu aparece: `computarFolha`
 * filtra o desligado por PRESENÇA de linha em `desligamentos`, sem olhar a
 * data, então quem sai dia 15 some da folha do mês inteiro — dos 15 dias que
 * trabalhou, dos reembolsos aprovados e do desconto do adiantamento.
 *
 * ⚠️ A conta em si é assunto de `rescisao.test.ts`, e a autorização de verdade
 * está no `requireAcesso` das rotas. Aqui se prende a COSTURA: quem vê a aba,
 * o que a linha mostra, e o que a decisão pelo chip de status chama. A máquina
 * de etapas em si (quem decide o quê, em qual status) está em
 * `etapas-da-rescisao.test.tsx`.
 */

const { visao, apiFetch, dados } = vi.hoisted(() => ({
  visao: { atual: 'rh' as string },
  apiFetch: vi.fn(),
  dados: {
    pago: false,
    pendentes: 0,
    aprovada: false,
    /** O status do distrato que a decisão gravou — 'reprovada' quando recusada. */
    statusDoDistrato: 'aguardando_aprovacao' as string,
    /**
     * A conta SEM VALOR A PAGAR — base 0 e total 0, que é a ficha sem valor
     * mensal. O banco recusa um distrato de valor zero (0080), e era por aí que
     * a aprovação voltava 500.
     */
    semValor: false,
  },
}))

/**
 * O status DERIVADO que o servidor devolve para cada status do distrato — a
 * tabela do contrato de 30/10/2026, no vocabulário do adiantamento.
 */
const STATUS_DO_DISTRATO: Record<string, string> = {
  aguardando_aprovacao: 'aguardando_cfo',
  aprovada: 'aprovado_para_pagamento',
  paga: 'paga',
  reprovada: 'recusado',
}

function rescisoes() {
  const status = dados.pago
    ? 'paga'
    : dados.aprovada
      ? STATUS_DO_DISTRATO[dados.statusDoDistrato]
      : 'aguardando_cfo'
  return [
    {
      user_id: 'p1', nome: 'Bruno Alves', cargo: 'Analista', setor: 'Comercial',
      data_contrato: '2024-01-10', data_saida: '2026-08-15',
      base: dados.semValor ? 0 : 3000, valor_dia: dados.semValor ? 0 : 100,
      dias_trabalhados: 15, dias_falta: 0,
      trabalhados: dados.semValor ? 0 : 1500, faltas: 0,
      creditos: dados.semValor
        ? { valor: 0, itens: [] }
        : { valor: 200, itens: [{ id: 's1', valor: 200, motivo: 'transporte', descricao: null }] },
      adiantamentos: dados.semValor
        ? { valor: 0, itens: [] }
        : { valor: 500, itens: [{ id: 'a1', valor: 500, motivo: 'saude', descricao: null }] },
      total: dados.semValor ? 0 : 1200, a_favor_da_empresa: false,
      pendentes: dados.pendentes,
      pago: dados.pago
        ? { total: 1200, pago_em: '2026-08-20T12:00:00Z', pago_por: 'fin' }
        : null,
      // Aprovada = já existe distrato vivo para esta saída. O servidor deriva;
      // a tela só lê.
      aprovada: dados.aprovada
        ? { distrato_id: 'd1', status: dados.statusDoDistrato }
        : null,
      status,
      // O carimbo do CFO existe quando o distrato passou da mesa dele.
      aprovado_cfo_em:
        dados.aprovada && ['aprovada', 'paga'].includes(dados.statusDoDistrato)
          ? '2026-08-18T12:00:00Z'
          : null,
      data_pagamento: dados.pago ? '2026-08-20T12:00:00Z' : null,
    },
  ]
}

function consulta() {
  const passo: Record<string, unknown> = {
    select: () => passo, eq: () => passo, in: () => passo, order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) =>
      Promise.resolve({ data: [], error: null }).then(ok),
  }
  return passo
}

/**
 * As tabelas lidas pela página, em ordem — é como se conta se a decisão
 * RECARREGOU as solicitações. O distrato que a aprovação abre é uma linha de
 * `solicitacoes_financeiras`, e sem uma segunda leitura ele não apareceria no
 * Histórico sem F5.
 */
const lidas: string[] = []

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: {
    from: (t: string) => {
      lidas.push(t)
      return consulta()
    },
    rpc: () => consulta(),
  },
}))

vi.mock('../../../shared/services/api', () => ({
  apiFetch: (caminho: string, opcoes?: RequestInit) => {
    if (caminho.startsWith('/api/financeiro/rescisoes')) {
      apiFetch(caminho, opcoes)
      if (opcoes?.method === 'POST') {
        /*
         * TRÊS POSTs na mesma raiz, e cada um faz coisa diferente: `/pagar`
         * (legado, sem tela) congela os números, `/aprovar` na etapa do CFO
         * abre o distrato JÁ ASSINADO por ele, e `/reprovar` abre um JÁ
         * REPROVADO. Os dois últimos marcam o mesmo `dados.aprovada`, porque o
         * campo `aprovada` da linha é a EXISTÊNCIA de um distrato vivo para a
         * saída, de qualquer status (ver `computarRescisoes`).
         */
        if (caminho.endsWith('/aprovar') || caminho.endsWith('/reprovar')) {
          dados.aprovada = true
          dados.statusDoDistrato = caminho.endsWith('/reprovar') ? 'reprovada' : 'aprovada'
        } else {
          dados.pago = true
        }
        return Promise.resolve({ rescisao: rescisoes()[0] })
      }
      return Promise.resolve({ rescisoes: rescisoes() })
    }
    apiFetch(caminho, opcoes)
    return Promise.resolve({})
  },
}))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: ['financeiro', 'aprovador_financeiro'].includes(visao.atual) ? 'colaborador' : visao.atual,
    funcao: ['financeiro', 'aprovador_financeiro'].includes(visao.atual) ? visao.atual : null,
    session: { user: { id: 'ueu' } },
  }),
}))

const { default: FinanceiroPage } = await import('../pages/FinanceiroPage')

/**
 * O CAMINHO ATÉ AS RESCISÕES: a aba Rescisão. Quem não as alcança não tem a
 * aba — é a mesma pergunta que o `veRescisoes` da página responde.
 */
/** A aba Rescisão, ou null se a pessoa não a alcança. */
const aAba = () => screen.queryByRole('button', { name: 'Rescisão' })

async function irParaAsRescisoes() {
  fireEvent.click((await screen.findByRole('button', { name: 'Rescisão' })) as HTMLElement)
}

async function abrir() {
  render(<FinanceiroPage />)
  await irParaAsRescisoes()
  return (await screen.findByText('Bruno Alves')).closest('tr') as HTMLElement
}

describe('quem alcança as rescisões', () => {
  beforeEach(() => {
    dados.pago = false
    dados.semValor = false
    dados.pendentes = 0
    apiFetch.mockReset()
  })

  for (const papel of ['rh', 'cfo', 'financeiro', 'aprovador_financeiro']) {
    it(`${papel} chega à página`, async () => {
      visao.atual = papel
      render(<FinanceiroPage />)
      await irParaAsRescisoes()
      expect(await screen.findByRole('heading', { name: 'Rescisões' })).toBeInTheDocument()
    })
  }

  for (const papel of ['colaborador', 'lider']) {
    it(`${papel} NÃO chega — é dinheiro de terceiro`, async () => {
      visao.atual = papel
      render(<FinanceiroPage />)
      await screen.findByRole('button', { name: 'Adiantamento' })
      // Sem a aba, o `AbaRescisoes` nem é construído.
      expect(aAba()).not.toBeInTheDocument()
      expect(screen.queryByRole('heading', { name: 'Rescisões' })).not.toBeInTheDocument()
    })
  }
})

describe('a lista de rescisões', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    dados.pago = false
    dados.semValor = false
    dados.pendentes = 0
    dados.aprovada = false
    apiFetch.mockReset()
  })

  it('mostra nome, cargo, entrada, saída e o total a pagar', async () => {
    const linha = await abrir()
    for (const texto of ['Bruno Alves', 'Analista', '10/01/2024', '15/08/2026']) {
      expect(within(linha).getByText(texto)).toBeInTheDocument()
    }
    expect(within(linha).getByText(/1\.200,00/)).toBeInTheDocument()
  })

  it('abre as parcelas, para o total poder ser conferido', async () => {
    // Um total de rescisão que não se abre é um número que ninguém assina.
    const linha = await abrir()
    expect(within(linha).getByText(/15 dias/)).toBeInTheDocument()
    expect(within(linha).getByText(/200,00 em aberto/)).toBeInTheDocument()
    // O recesso NÃO é parcela da rescisão: a BRL paga o que se trabalhou.
    expect(within(linha).queryByText(/recesso/i)).not.toBeInTheDocument()
  })

  it('avisa quando há adiantamento ainda solicitado', async () => {
    // Ele NÃO entra na conta: ninguém decidiu. Mas o financeiro precisa saber
    // que existe antes de fechar.
    dados.pendentes = 1
    const linha = await abrir()
    expect(within(linha).getByText(/1 adiantamento\(s\) a decidir/i)).toBeInTheDocument()
  })

  /*
   * A COLUNA "AÇÃO" SAIU DA TABELA — e com ela o botão "Marcar paga".
   *
   * ⚠️ A BAIXA PERDEU A TELA, NÃO A CAPACIDADE. A rota
   * `POST /api/financeiro/rescisoes/:id/pagar` continua de pé, e o
   * `pagarRescisao` do service também — o que não existe mais é tela que os
   * chame. Desde 30/10/2026 pagar é a última etapa do fluxo, pelo chip de
   * status: `POST /aprovar` com a data, na mesa do Financeiro.
   *
   * Estes casos medem a AUSÊNCIA para todo mundo, inclusive para quem mais
   * podia — a função `financeiro`. Se a coluna voltar sem decisão, aqui fica
   * vermelho.
   */
  it('nenhum acesso tem botão de marcar paga', async () => {
    for (const quem of ['financeiro', 'aprovador_financeiro', 'rh', 'cfo']) {
      // `cleanup` entre as montagens: o Testing Library só limpa ENTRE `it`s, e
      // sem isto a segunda montagem fica no DOM ao lado da primeira — daí duas
      // abas Rescisão e uma consulta ambígua.
      cleanup()
      visao.atual = quem
      const linha = await abrir()
      expect(within(linha).queryByRole('button', { name: /Marcar paga/i })).not.toBeInTheDocument()
    }
  })

  it('e a tabela tem as mesmas seis colunas para todos os acessos', async () => {
    // Era a única coluna que aparecia ou não conforme quem olhava. E a sexta se
    // chama "Status" (30/10/2026), como na fila de adiantamentos — não mais
    // "Situação".
    const colunas = ['Prestador', 'Cargo', 'Entrada', 'Saída', 'Valor', 'Status']
    for (const quem of ['financeiro', 'rh', 'cfo', 'aprovador_financeiro']) {
      cleanup()
      visao.atual = quem
      await abrir()
      const tabela = within(screen.getByRole('table'))
      expect(tabela.getAllByRole('columnheader').map((c) => c.textContent)).toEqual(colunas)
    }
  })

  it('a tela não chama mais a rota que dá baixa', async () => {
    visao.atual = 'financeiro'
    await abrir()
    expect(apiFetch).not.toHaveBeenCalledWith(
      '/api/financeiro/rescisoes/p1/pagar',
      expect.anything(),
    )
  })

  /*
   * O QUE A BAIXA DEIXOU NA TELA: a rescisão JÁ PAGA continua se lendo inteira.
   * Tirar o botão não apaga o passado — quem deu baixa antes da coluna sair tem
   * o chip "Pago" e a data, e é o que impede a linha de voltar a parecer em
   * aberto.
   */
  it('já paga mostra o chip "Pago" e a data da baixa', async () => {
    visao.atual = 'financeiro'
    dados.pago = true
    const linha = await abrir()
    expect(within(linha).getByText('Pago')).toBeInTheDocument()
    expect(within(linha).getByText(/20\/08\/2026/)).toBeInTheDocument()
  })
})

/*
 * O STATUS QUE DECIDE A ETAPA — aprovar a rescisão pela própria coluna.
 *
 * APROVAR É ABRIR O DISTRATO, JÁ ASSINADO. A aba Distratos já descrevia o par:
 * a rescisão é a conta derivada, o distrato é a ordem de pagá-la. Desde
 * 30/10/2026 o fluxo é o do adiantamento: o CFO aprova em UM CLIQUE (nasce o
 * distrato com o carimbo dele, e a linha passa a "Pagar"), o Financeiro paga
 * com a data. Reprovar continua perguntando antes.
 *
 * O menu é feito à mão, e não é um `<select>`: a reprovação não grava sozinha
 * — ela abre uma confirmação. Um `<select>` nativo mostraria o valor já
 * trocado no instante do clique, e teria de ser desfeito no "Cancelar".
 */
describe('o status editável da rescisão', () => {
  beforeEach(() => {
    visao.atual = 'aprovador_financeiro'
    dados.pago = false
    dados.semValor = false
    dados.pendentes = 0
    dados.aprovada = false
    dados.statusDoDistrato = 'aguardando_aprovacao'
    apiFetch.mockReset()
  })

  const gatilho = (linha: HTMLElement) =>
    within(linha).queryByRole('button', { name: /^Status de Bruno Alves:/ })

  /**
   * O `Modal` do portal NÃO DESMONTA ao fechar: `open` só troca a classe, e
   * quem o esconde é o `display:none` do CSS. A suíte não carrega o index.css,
   * então nem `toBeVisible()` nem procurar o título contam alguma coisa —
   * estariam lá com o modal fechado. Quem responde "está aberto?" é a classe.
   */
  const confirmacao = (pergunta: string) => screen.getByRole('dialog', { name: pergunta })
  const estaAberta = (pergunta = 'Reprovar a rescisão?') =>
    confirmacao(pergunta).classList.contains('open')

  function escolher(linha: HTMLElement, opcao: string) {
    fireEvent.click(gatilho(linha) as HTMLElement)
    fireEvent.click(screen.getByRole('menuitem', { name: opcao }))
  }

  /*
   * QUEM ABRE O MENU EM "AGUARDANDO CFO" É O CFO — a função
   * `aprovador_financeiro`, e só ela. É a mesma separação da fila de
   * adiantamentos: o Financeiro tem os acessos do CFO (0101) mas NÃO decide a
   * etapa dele, senão levaria a rescisão de "Aguardando CFO" a "Pago" com uma
   * assinatura só. O RH e o C-Level leem. (Até 29/10 os quatro abriam o
   * seletor; o fluxo em etapas trocou isso de propósito.)
   */
  it('na primeira etapa o CFO abre o menu; Financeiro e C-Level leem (o RH manda em qualquer status, 06/11/2026)', async () => {
    expect(gatilho(await abrir())).toBeInTheDocument()
    cleanup()
    visao.atual = 'rh'
    expect(gatilho(await abrir())).toBeInTheDocument()
    for (const quem of ['financeiro', 'cfo']) {
      cleanup()
      visao.atual = quem
      expect(gatilho(await abrir())).toBeNull()
    }
  })

  it('oferece o status atual, Aprovar e Reprovar — e nenhuma quarta opção', async () => {
    const linha = await abrir()
    fireEvent.click(gatilho(linha) as HTMLElement)
    const opcoes = screen.getAllByRole('menuitem').map((o) => o.textContent)
    expect(opcoes).toEqual(['Aguardando CFO', 'Aprovar', 'Reprovar'])
  })

  it('nasce fechado — o status só muda depois do clique', async () => {
    await abrir()
    expect(screen.queryByRole('menuitem')).not.toBeInTheDocument()
    expect(estaAberta()).toBe(false)
  })

  it('"Aprovar" na etapa do CFO chama a rota que abre o distrato, em um clique', async () => {
    const linha = await abrir()
    escolher(linha, 'Aprovar')
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith('/api/financeiro/rescisoes/p1/aprovar', {
        method: 'POST',
      }),
    )
  })

  it('aprovada, a rescisão FICA na lista, lendo "Pagar", sem recarregar a página', async () => {
    // Pedido do dono do sistema (29/10): nenhum item sai da tabela onde nasceu
    // por estar no Histórico. A linha fica, e o chip diz em que etapa ela está.
    const linha = await abrir()
    escolher(linha, 'Aprovar')
    // NA LINHA, e não na tela: o dropdown de status da pílula também escreve
    // "Pagar", e ele está lá desde antes da aprovação.
    expect(await within(linha).findByText('Pagar')).toBeInTheDocument()
    expect(within(linha).getByText('Bruno Alves')).toBeInTheDocument()
    expect(within(linha).getByText(/Distrato na aba Histórico/)).toBeInTheDocument()
  })

  /*
   * E APARECE NO HISTÓRICO NO MESMO GESTO.
   *
   * O distrato que a aprovação abre é uma linha de `solicitacoes_financeiras`
   * — a lista que a aba Histórico lê, carregada uma vez na montagem da página.
   * Sem a segunda leitura, quem aprovava trocava de aba e não encontrava nada
   * até alguém dar F5.
   *
   * O teste conta as LEITURAS DA TABELA, e não o que está na tela: o mock do
   * supabase aqui devolve lista vazia para tudo (esta suíte é da aba Rescisão),
   * então a linha do distrato não teria como ser renderizada. Quem cobra a
   * tabela montada é `distrato.test.tsx`.
   */
  it('e a aba Histórico relê as solicitações — o distrato não espera um F5', async () => {
    const linha = await abrir()
    const antes = lidas.filter((t) => t === 'solicitacoes_financeiras').length
    escolher(linha, 'Aprovar')

    await waitFor(() =>
      expect(lidas.filter((t) => t === 'solicitacoes_financeiras').length).toBeGreaterThan(antes),
    )
  })

  it('a reprovação relê também — o histórico de decisões é outra tabela da mesma lista', async () => {
    const linha = await abrir()
    const antes = lidas.filter((t) => t === 'solicitacoes_financeiras').length
    escolher(linha, 'Reprovar')
    fireEvent.click(
      within(confirmacao('Reprovar a rescisão?')).getByRole('button', { name: /Tenho certeza/ }),
    )

    await waitFor(() =>
      expect(lidas.filter((t) => t === 'solicitacoes_financeiras').length).toBeGreaterThan(antes),
    )
  })

  it('escolher o status que já vale só fecha o menu', async () => {
    const linha = await abrir()
    escolher(linha, 'Aguardando CFO')

    expect(screen.queryByRole('menuitem')).not.toBeInTheDocument()
    expect(estaAberta()).toBe(false)
    expect(apiFetch).not.toHaveBeenCalledWith(
      '/api/financeiro/rescisoes/p1/aprovar',
      expect.anything(),
    )
  })

  /*
   * A REPROVAÇÃO PERGUNTA ANTES. Pela tela não há "desfazer" para a reprovação
   * do CFO (o índice `solicitacoes_distrato_unico` da 0080 deixa um distrato
   * por saída, e desfazer exige excluí-lo); um menu que gravasse no clique
   * tornaria a reprovação de uma rescisão um acidente de um pixel.
   *
   * ONDE ELA CAI: no Histórico, como distrato reprovado, com quem clicou como
   * responsável.
   */
  const confirmacaoDaReprovacao = () => confirmacao('Reprovar a rescisão?')

  it('escolher "Reprovar" pergunta antes, sem chamar o servidor', async () => {
    const linha = await abrir()
    escolher(linha, 'Reprovar')

    expect(estaAberta('Reprovar a rescisão?')).toBe(true)
    expect(apiFetch).not.toHaveBeenCalledWith(
      '/api/financeiro/rescisoes/p1/reprovar',
      expect.anything(),
    )
  })

  it('cancelar a reprovação não manda nada, e a rescisão fica', async () => {
    const linha = await abrir()
    escolher(linha, 'Reprovar')
    fireEvent.click(within(confirmacaoDaReprovacao()).getByRole('button', { name: 'Cancelar' }))

    expect(estaAberta('Reprovar a rescisão?')).toBe(false)
    expect(apiFetch).not.toHaveBeenCalledWith(
      '/api/financeiro/rescisoes/p1/reprovar',
      expect.anything(),
    )
    expect(screen.getByText('Bruno Alves')).toBeInTheDocument()
  })

  it('confirmar a reprovação chama a rota de reprovar', async () => {
    const linha = await abrir()
    escolher(linha, 'Reprovar')
    fireEvent.click(
      within(confirmacaoDaReprovacao()).getByRole('button', { name: /Tenho certeza/ }),
    )

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        '/api/financeiro/rescisoes/p1/reprovar',
        expect.objectContaining({ method: 'POST' }),
      ),
    )
  })

  it('reprovada, a rescisão fica na lista lendo "Reprovado", como a aprovada fica', async () => {
    const linha = await abrir()
    escolher(linha, 'Reprovar')
    fireEvent.click(
      within(confirmacaoDaReprovacao()).getByRole('button', { name: /Tenho certeza/ }),
    )

    expect(await screen.findByText('Reprovado')).toBeInTheDocument()
    expect(screen.getByText('Bruno Alves')).toBeInTheDocument()
    expect(estaAberta('Reprovar a rescisão?')).toBe(false)
  })

  it('o distrato já assinado pelo CFO fica "Pagar", sem menu para ele, dizendo onde está', async () => {
    dados.aprovada = true
    dados.statusDoDistrato = 'aprovada'
    const linha = await abrir()
    expect(within(linha).getByText('Pagar')).toBeInTheDocument()
    expect(within(linha).getByText(/Distrato na aba Histórico/)).toBeInTheDocument()
    expect(within(linha).queryByRole('button')).toBeNull()
    expect(screen.queryByText(/as aprovadas estão na aba Histórico/i)).toBeNull()
  })

  /*
   * A CONTA SEM VALOR A PAGAR NÃO VAI À MESA — e a linha diz por quê.
   *
   * O BUG RELATADO: aprovar a rescisão de quem não tem ficha devolvia
   * **500 Erro interno do servidor**. Base 0 → total 0, e o insert do distrato
   * batia na constraint `solicitacoes_distrato_completo` da 0080 (`valor > 0`).
   *
   * O servidor passou a recusar com a frase certa; aqui o menu nem abre, que é
   * a regra deste portal — a tela não oferece o clique que o servidor recusa —,
   * e a razão vai escrita sob o chip, onde quem olha a lê sem clicar.
   */
  it('sem valor a pagar, o chip é só leitura, com o motivo escrito sob ele', async () => {
    dados.semValor = true
    const linha = await abrir()
    expect(gatilho(linha)).toBeNull()
    expect(within(linha).getByText(/valor mensal/i)).toBeInTheDocument()
    expect(apiFetch).not.toHaveBeenCalledWith(
      '/api/financeiro/rescisoes/p1/aprovar',
      expect.anything(),
    )
  })

  it('com valor a pagar as duas decisões continuam liberadas', async () => {
    // O contrário do teste acima: a trava não pode pegar a conta normal.
    const linha = await abrir()
    fireEvent.click(gatilho(linha) as HTMLElement)
    expect(screen.getByRole('menuitem', { name: 'Aprovar' })).toBeEnabled()
    expect(screen.getByRole('menuitem', { name: 'Reprovar' })).toBeEnabled()
  })

  it('a baixa antiga não se reprova: lê "Pago" e fica sem menu, até para o Financeiro', async () => {
    // Não há distrato por trás dela para reprovar — o servidor recusa com 409,
    // e oferecer o clique aqui prometeria o que ele nega.
    visao.atual = 'financeiro'
    dados.pago = true
    const linha = await abrir()
    expect(within(linha).getByText('Pago')).toBeInTheDocument()
    expect(gatilho(linha)).toBeNull()
  })
})
