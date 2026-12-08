import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * QUEM LIBERA ADIANTAMENTO: O CFO, DEPOIS O FINANCEIRO (28/10/2026).
 *
 * Eram três etapas (0127), com o CRO na primeira. O pedido de 28/10 o tirou do
 * fluxo: o pedido nasce `aguardando_cfo`, o CFO aprova (→ `aprovado_para_pagamento`,
 * "Pagar") ou reprova (→ `recusado`, "Reprovado") e perde a
 * linha de vista; o Financeiro aprova com a data (→ `paga`) ou reprova — e a
 * reprovada POR ELE ele mesmo volta a aprovar, quando quiser.
 *
 * A DECISÃO MORA NO CHIP DE STATUS (26/10/2026), e não numa coluna "Ação".
 * Quem decide a etapa clica no próprio status da linha e recebe duas opções —
 * "Aprovar" e "Reprovar", e nada além delas. Quem não decide aquela etapa
 * recebe o chip de leitura, sem botão e sem cursor de clique: a tela não finge
 * interatividade para quem levaria 403. O CRO, o RH e o C-Level caem sempre
 * nesse caso.
 *
 * ⚠️ A SEPARAÇÃO É O PONTO, e o teste que mais importa aqui é o do Financeiro
 *    NA ETAPA DO CFO: a 0101 deu à função `financeiro` os acessos do CFO, e sem
 *    o `podeDecidirEtapa` ela aprovaria a etapa do CFO e depois a própria —
 *    levando um pedido até `paga` com uma assinatura só.
 *
 * ⚠️ A barreira de verdade NÃO está aqui. Está no `podeDecidirEtapa` dos dois
 *    services, nas guardas de rota (que não listam mais o CRO) e no `where`
 *    da `adiantamentos_da_gestao()` (0127, que o CRO continua lendo). Estes
 *    testes seguram a TELA, que é a metade que o usuário vê.
 *
 * O MOTIVO quem decide vê; a JUSTIFICATIVA do prestador, só o RH. Quem faz esse
 * recorte é o banco, não o componente: o campo chega nulo e a tela só desenha o
 * que recebeu. Por isso o teste da justificativa espia o `title` da célula — é
 * o único lugar onde ela apareceria.
 */

const { visao, apiFetch, dados } = vi.hoisted(() => ({
  /** `previa` = o RH "vendo como" `atual`: o papel real é rh, e a função real é nenhuma. */
  visao: { atual: 'rh' as string, previa: false },
  apiFetch: vi.fn(),
  dados: {
    // Como o banco entrega: para o RH vem motivo E justificativa; para quem
    // decide as outras etapas, a `adiantamentos_da_gestao()` anula a segunda.
    comJustificativa: true,
    /** Em que etapa a linha está — é o que decide o que o menu oferece. */
    status: 'aguardando_cfo' as string,
    /** O carimbo do CFO: é dele que se deriva até onde o pedido tinha subido. */
    cfoEm: null as string | null,
    /** A fila sem nenhuma linha — para medir o `colSpan` do vazio. */
    vazio: false,
  },
}))

const PERFIS = [
  { id: 'u1', nome: 'Matheus Santana', setor: 'Comercial' },
  { id: 'u2', nome: 'Ana Souza', setor: 'Marketing' },
]

function daGestao() {
  if (dados.vazio) return []
  return [
    {
      id: 'a1',
      user_id: 'u1',
      valor: 1500,
      salario_base: 15000,
      percentual: 10,
      motivo: 'despesa_familiar',
      justificativa: dados.comJustificativa ? 'minha mãe está internada' : null,
      recebimento_desejado: '2026-09-01',
      status: dados.status,
      data_pagamento: dados.status === 'paga' ? '2026-09-05' : null,
      competencia_desconto: dados.status === 'paga' ? '2026-10-01' : null,
      justificativa_rh: dados.status === 'recusado' ? 'Fora da política.' : null,
      decidido_por: null,
      // A mesa do CRO não existe mais (0129): pedido novo nasce sem o carimbo.
      aprovado_cro_por: null,
      aprovado_cro_em: null,
      aprovado_cfo_por: dados.cfoEm == null ? null : 'ucfo',
      aprovado_cfo_em: dados.cfoEm,
      created_at: '2026-08-20T12:00:00Z',
    },
  ]
}

/*
 * Um reembolso e uma diária, para a lista ter o que juntar. São de OUTRA pessoa
 * que não a do adiantamento — é assim na vida real, e mantém os testes de
 * adiantamento podendo procurar o Matheus por nome sem achar três linhas.
 */
const SOLICITACOES = [
  {
    id: 's1', tipo: 'reembolso', solicitante_id: 'ueu', beneficiario_id: 'u2',
    setor: 'Comercial', valor: 230, motivo: 'transporte', motivo_outro: null,
    observacao: null, status: 'aguardando_aprovacao', prazo_em: '2026-08-21',
    decidido_por: null, decidido_em: null, justificativa_decisao: null,
    recebida_por: null, recebida_em: null, created_at: '2026-08-19T09:00:00Z',
    data_ocorrencia: null, categoria: null, contexto: null, equipe: null,
  },
  {
    id: 's2', tipo: 'diaria', solicitante_id: 'ueu', beneficiario_id: 'u2',
    setor: 'Comercial', valor: 125, motivo: 'lideranca', motivo_outro: null,
    observacao: null, status: 'aprovada', prazo_em: '2026-07-11',
    decidido_por: null, decidido_em: null, justificativa_decisao: null,
    recebida_por: null, recebida_em: null, created_at: '2026-07-10T09:00:00Z',
    data_ocorrencia: '2026-07-09', categoria: 'lideranca', contexto: 'interno_dia_util', equipe: null,
  },
]

function consulta(alvo: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) => {
      const data =
        // `pessoas_das_diarias` é a fonte dos nomes do CRO, e a 0127 a alargou
        // para quem tem adiantamento: sem ela a coluna Colaborador sai toda
        // em '—' na visão dele, com HTTP 200 e nenhum erro para mostrar.
        alvo === 'profiles' ||
        alvo === 'prestadores_do_financeiro' ||
        alvo === 'pessoas_das_diarias'
          ? PERFIS
          : alvo === 'adiantamentos_da_gestao'
            ? daGestao()
            : alvo === 'solicitacoes_financeiras'
              ? SOLICITACOES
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

/** As duas funções que decidem etapa, mais o CRO, que só lê. Papel real: colaborador. */
const FUNCOES = ['aprovador_cro', 'aprovador_financeiro', 'financeiro']

vi.mock('../../auth/useAuth', () => ({
  useAuth: () =>
    visao.previa
      ? {
          // O RH na PRÉVIA: `role` é a visão escolhida, e o resto é dele mesmo.
          // É exatamente o que o `AuthProvider` entrega quando se escolhe
          // "ver como" uma função — e foi o cenário em que o chip não abria.
          role: visao.atual,
          realRole: 'rh',
          funcao: null,
          viewAsRole: visao.atual,
          session: { user: { id: 'ueu' } },
        }
      : {
          role: visao.atual,
          // Os decisores reais desta base têm papel de COLABORADOR e a função —
          // nenhum é do RH, e é por isso que a justificativa não sai para eles.
          realRole: FUNCOES.includes(visao.atual) ? 'colaborador' : visao.atual,
          funcao: FUNCOES.includes(visao.atual) ? visao.atual : null,
          viewAsRole: null,
          session: { user: { id: 'ueu' } },
        },
}))

const { default: FinanceiroPage } = await import('../pages/FinanceiroPage')

/**
 * O bloco "Solicitações" da aba Adiantamento, ou null se a visão não o alcança.
 *
 * CLICA NA ABA, e não conta com o padrão: a aba que abre para o CRO é Diárias
 * (`role === 'aprovador_cro' ? 'diarias' : 'adiantamento'`), porque até a 0127
 * a diária de evento era o único trabalho dele. Agora ele também é a primeira
 * etapa do adiantamento, e sem este clique os testes do CRO mediriam a aba
 * errada — foi o que aconteceu na primeira vez que rodaram.
 */
async function blocoDaGestao() {
  render(<FinanceiroPage />)
  // A aba, e não o primeiro botão com esse nome: "Adiantamento" aparece
  // também como opção de dropdown em outras abas da tela.
  const abas = document.querySelector('.ftabs') as HTMLElement
  fireEvent.click(within(abas).getByRole('button', { name: 'Adiantamento' }))
  // Por PAPEL, não por texto: a aba de compras também se chama "Solicitações"
  // desde a 0122, e um findAllByText pegaria o botão dela — cujo
  // closest('section') é null.
  const titulo = await screen.findAllByRole('heading', { name: 'Solicitações' }).catch(() => [])
  if (titulo.length === 0) return null
  const secao = titulo[0].closest('section') as HTMLElement
  // O título sai num render e as linhas noutro; sem esperar a linha, os
  // getByText síncronos dos testes correm contra o carregamento e falham de
  // vez em quando na suíte cheia.
  if (!dados.vazio) await within(secao).findByText('Matheus Santana')
  return secao
}

/**
 * O gatilho da célula de Status, ou null quando ela é chip de leitura.
 *
 * `null` É UMA RESPOSTA, e a mais importante deste arquivo: quem não decide a
 * etapa não recebe botão nenhum. Uma célula clicável que abrisse um menu vazio
 * prometeria uma decisão que o servidor recusa com 403.
 */
function gatilhoDoStatus(bloco: HTMLElement): HTMLElement | null {
  return within(bloco).queryByRole('button', { name: /^Status de Matheus Santana:/ })
}

/** Abre o menu da célula de Status e devolve o `role="menu"`. */
function abrirMenuDoStatus(bloco: HTMLElement): HTMLElement {
  const gatilho = gatilhoDoStatus(bloco)
  if (gatilho == null) throw new Error('A célula de status não abre menu nesta visão.')
  fireEvent.click(gatilho)
  return screen.getByRole('menu', { name: /Status de Matheus Santana/ })
}

/** As opções que o menu oferece, na ordem em que aparecem. */
function opcoesDoMenu(menu: HTMLElement): string[] {
  return within(menu)
    .getAllByRole('menuitem')
    .map((o) => (o.textContent ?? '').trim())
}

/**
 * Posiciona o cenário numa etapa, com o carimbo do CFO coerente com ela.
 *
 * `ateOnde` existe para a linha REPROVADA: é o carimbo que diz em que etapa a
 * reprovação aconteceu, e é dele que depende o Financeiro poder ou não voltar
 * a aprová-la.
 */
function naEtapa(status: string, ateOnde?: 'cfo') {
  dados.status = status
  dados.vazio = false
  dados.cfoEm =
    ateOnde === 'cfo' || ['aprovado_para_pagamento', 'paga'].includes(status)
      ? '2026-08-22T12:00:00Z'
      : null
}

/** A linha reprovada PELO FINANCEIRO — a única que volta a ser aprovável, e só por ele. */
function recusadaNaUltimaEtapa() {
  naEtapa('recusado', 'cfo')
}

describe('a coluna Ação saiu e a decisão foi para o chip de status', () => {
  beforeEach(() => {
    visao.atual = 'aprovador_financeiro'
    dados.comJustificativa = false
    naEtapa('aguardando_cfo')
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ adiantamento: { id: 'a1' } })
  })

  it('a tabela não tem mais cabeçalho de Ação', async () => {
    const b = (await blocoDaGestao()) as HTMLElement
    expect(within(b).queryByRole('columnheader', { name: 'Ação' })).toBeNull()
  })

  it('nenhum botão de decisão fica solto na linha: eles vivem dentro do menu', async () => {
    const b = (await blocoDaGestao()) as HTMLElement
    // Com o menu fechado não há Aprovar nem Reprovar em lugar nenhum da tela —
    // só o chip que os abre.
    expect(within(b).queryByRole('button', { name: 'Aprovar' })).toBeNull()
    expect(within(b).queryByRole('button', { name: 'Reprovar' })).toBeNull()
    expect(gatilhoDoStatus(b)).not.toBeNull()
  })

  it('o botão Retroceder não existe mais em tela nenhuma da fila', async () => {
    // ⚠️ A ROTA `/adiantamentos/:id/retroceder` continua de pé nos dois
    //    services, e `podeRetroceder` também: o que saiu foi o botão. Tirar a
    //    rota seria revogar uma capacidade que ninguém pediu para revogar.
    for (const quem of ['rh', 'aprovador_cro', 'aprovador_financeiro', 'financeiro']) {
      visao.atual = quem
      naEtapa('recusado')
      const b = (await blocoDaGestao()) as HTMLElement
      expect(within(b).queryByRole('button', { name: 'Retroceder' })).toBeNull()
    }
  })

  it('a linha de "nenhum adiantamento" atravessa a tabela inteira', async () => {
    // O `colSpan` tem de acompanhar o `<thead>`: com a coluna Ação fora, são
    // seis colunas para quem participa da fila — e um número a mais deixaria a
    // célula vazia esticando a tabela além da última coluna.
    dados.vazio = true
    const b = (await blocoDaGestao()) as HTMLElement
    const colunasDoCabecalho = within(b).getAllByRole('columnheader').length
    const vazio = within(b).getByText('Nenhum adiantamento solicitado.')
    expect(vazio.getAttribute('colspan')).toBe(String(colunasDoCabecalho))
    dados.vazio = false
  })
})

/**
 * O CRO SÓ LÊ (28/10/2026). Ele era a primeira etapa desde a 0127; o pedido o
 * tirou do fluxo — "não deve ter acesso a nenhuma ação ou opção na tabela".
 * A fila continua chegando para ele (o `where` da `adiantamentos_da_gestao()`
 * não mudou); o que some é o menu, em todo status.
 */
describe('o CRO só lê — ele saiu do fluxo', () => {
  beforeEach(() => {
    visao.atual = 'aprovador_cro'
    dados.comJustificativa = false
    naEtapa('aguardando_cfo')
    apiFetch.mockReset()
  })

  it('continua enxergando a fila', async () => {
    const b = (await blocoDaGestao()) as HTMLElement
    expect(within(b).getByText('Matheus Santana')).toBeInTheDocument()
  })

  it('não recebe menu em etapa nenhuma, nem no fim', async () => {
    for (const status of ['aguardando_cfo', 'aprovado_para_pagamento', 'paga', 'recusado']) {
      naEtapa(status)
      const b = (await blocoDaGestao()) as HTMLElement
      expect(gatilhoDoStatus(b)).toBeNull()
    }
    recusadaNaUltimaEtapa()
    expect(gatilhoDoStatus((await blocoDaGestao()) as HTMLElement)).toBeNull()
  })

  it("o pedido legado em 'aguardando_cro' também é só leitura para ele — e lê como a mesa do CFO", async () => {
    // A mesa dele não existe mais: o legado que esperava por ele vai para o
    // CFO, e o chip diz isso em vez de prometer uma decisão que o servidor
    // recusa com 403.
    naEtapa('aguardando_cro')
    const b = (await blocoDaGestao()) as HTMLElement
    expect(gatilhoDoStatus(b)).toBeNull()
    // No CORPO da tabela: o filtro de status da pílula também escreve o rótulo.
    expect(within(corpoDaLista(b)).getByText('Aguardando CFO')).toBeInTheDocument()
  })
})

describe('a etapa do CFO — a primeira, onde o pedido nasce', () => {
  beforeEach(() => {
    visao.atual = 'aprovador_financeiro'
    dados.comJustificativa = false
    naEtapa('aguardando_cfo')
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ adiantamento: { id: 'a1' } })
  })

  it('o chip da etapa dele abre aprovar e reprovar, e só os dois', async () => {
    const b = (await blocoDaGestao()) as HTMLElement
    expect(opcoesDoMenu(abrirMenuDoStatus(b))).toEqual(['Aguardando CFO', 'Aprovar', 'Reprovar'])
  })

  it('aprovar chama a rota, que é quem de fato autoriza', async () => {
    const b = (await blocoDaGestao()) as HTMLElement
    const menu = abrirMenuDoStatus(b)
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Aprovar' }))
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        '/api/financeiro/adiantamentos/a1/aprovar',
        expect.objectContaining({ method: 'POST' }),
      ),
    )
  })

  it('aprovar a etapa dele não pede data — só a do Financeiro paga', async () => {
    const b = (await blocoDaGestao()) as HTMLElement
    const menu = abrirMenuDoStatus(b)
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Aprovar' }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    /*
     * PELA CLASSE `open`, e não pela ausência do campo. O `Modal` do portal
     * renderiza o conteúdo SEMPRE e mostra ou esconde por CSS — então o
     * `<input type="date">` existe no DOM de qualquer forma, e um
     * `queryByLabelText(...).toBeNull()` falharia mesmo com o modal fechado.
     */
    const modal = screen.getByRole('dialog', { name: 'Aprovar para pagamento' })
    expect(modal.className).not.toContain('open')
  })

  it('clicar no status que já vale fecha o menu sem gravar nada', async () => {
    // A opção do status ATUAL está no menu para dizer onde a linha está: um
    // menu que mostrasse só os destinos esconderia isso. Ela não é uma ação.
    const b = (await blocoDaGestao()) as HTMLElement
    const menu = abrirMenuDoStatus(b)
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Aguardando CFO' }))
    expect(apiFetch).not.toHaveBeenCalled()
    expect(screen.queryByRole('menu', { name: /Status de Matheus Santana/ })).toBeNull()
  })

  it("o legado 'aguardando_cro' chega à mesa dele como qualquer pedido novo", async () => {
    // A 0129 converte as linhas; esta é a que escapou pela janela de deploy.
    naEtapa('aguardando_cro')
    const b = (await blocoDaGestao()) as HTMLElement
    expect(opcoesDoMenu(abrirMenuDoStatus(b))).toEqual(['Aguardando CFO', 'Aprovar', 'Reprovar'])
  })

  it('depois de decidir, a linha é só leitura para ele — aprovada ou reprovada', async () => {
    for (const status of ['aprovado_para_pagamento', 'agendado', 'paga', 'recusado']) {
      naEtapa(status)
      const b = (await blocoDaGestao()) as HTMLElement
      expect(gatilhoDoStatus(b)).toBeNull()
    }
    // Nem a reprovada pelo Financeiro: o fim não é dele.
    recusadaNaUltimaEtapa()
    expect(gatilhoDoStatus((await blocoDaGestao()) as HTMLElement)).toBeNull()
  })

  it('vê o motivo, e não a justificativa do prestador', async () => {
    const b = (await blocoDaGestao()) as HTMLElement
    const celula = within(b).getByText('Despesa familiar')
    expect(celula.getAttribute('title')).toBeNull()
  })

  it('o selo nomeia os quatro que leem a fila', async () => {
    const b = (await blocoDaGestao()) as HTMLElement
    expect(
      within(b).getByText(/Acesso restrito ao RH, ao CRO, ao CFO e ao Financeiro/i),
    ).toBeInTheDocument()
  })
})

describe('a etapa do Financeiro — a última, que paga', () => {
  beforeEach(() => {
    visao.atual = 'financeiro'
    dados.comJustificativa = false
    naEtapa('aprovado_para_pagamento')
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ adiantamento: { id: 'a1' } })
  })

  it('o chip da etapa dele abre aprovar e reprovar', async () => {
    const b = (await blocoDaGestao()) as HTMLElement
    expect(opcoesDoMenu(abrirMenuDoStatus(b))).toEqual([
      'Pagar',
      'Aprovar',
      'Reprovar',
    ])
  })

  it('NÃO decide a etapa do CFO — é o ponto das duas assinaturas', async () => {
    /*
     * A 0101 deu à função `financeiro` todos os acessos do CFO, e a guarda de
     * ROTA continua assim de propósito (há um teste de propriedade exigindo
     * isso). Sem o `podeDecidirEtapa`, o Financeiro aprovaria a etapa do CFO e
     * em seguida a própria, levando o pedido de `aguardando_cfo` até `paga`
     * sozinho.
     */
    naEtapa('aguardando_cfo')
    const b = (await blocoDaGestao()) as HTMLElement
    expect(gatilhoDoStatus(b)).toBeNull()
  })

  it('aprovar pede a DATA DE PAGAMENTO, porque é dela que sai a competência', async () => {
    // ⚠️ Sem data não há competência, e sem competência a folha paga o
    //    adiantamento e nunca o desconta — sem erro e sem log. O menu mostra
    //    "Aprovar" como pedido; o que ele abre na ÚLTIMA etapa é o modal.
    const b = (await blocoDaGestao()) as HTMLElement
    const menu = abrirMenuDoStatus(b)
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Aprovar' }))
    expect(await screen.findByLabelText(/Data de pagamento/i)).toBeInTheDocument()
    // E nada foi enviado antes de a data existir.
    expect(apiFetch).not.toHaveBeenCalled()
  })

  it('confirmado o pagamento, a data vai no corpo da chamada', async () => {
    const b = (await blocoDaGestao()) as HTMLElement
    const menu = abrirMenuDoStatus(b)
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Aprovar' }))
    fireEvent.change(await screen.findByLabelText(/Data de pagamento/i), {
      target: { value: '2026-09-05' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Confirmar pagamento/i }))
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        '/api/financeiro/adiantamentos/a1/aprovar',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ data_pagamento: '2026-09-05' }),
        }),
      ),
    )
  })

  it('a linha paga oferece reprovar — ele mexe no fim mesmo depois de aprovar', async () => {
    /*
     * Pedido de 28/10/2026 (segundo): "o financeiro pode mudar o estado do
     * status mesmo após aprovado". Um clique, sem justificativa: é correção
     * do fim, não a decisão de reprovar. ⚠️ `paga` carrega `data_pagamento` e
     * `competencia_desconto`, e é com eles que a folha desconta — quem os
     * apaga é o service, na MESMA escrita; a tela só pede a mudança.
     */
    naEtapa('paga')
    const b = (await blocoDaGestao()) as HTMLElement
    const menu = abrirMenuDoStatus(b)
    expect(opcoesDoMenu(menu)).toEqual(['Pago', 'Reprovar'])
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Reprovar' }))
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith('/api/financeiro/adiantamentos/a1/status', {
        method: 'PATCH',
        body: JSON.stringify({ status: 'recusado' }),
      }),
    )
  })

  it("o legado 'agendado' lê Pagar e abre aprovar e reprovar para ele", async () => {
    // "Agendar" era a liberação do CFO com a data (antes da 0127); a 0130
    // carimba essas linhas, e elas esperam o Financeiro marcar "Pago".
    naEtapa('agendado', 'cfo')
    const b = (await blocoDaGestao()) as HTMLElement
    expect(opcoesDoMenu(abrirMenuDoStatus(b))).toEqual(['Pagar', 'Aprovar', 'Reprovar'])
  })

  it('a reprovada POR ELE volta a ser aprovável, e aí pede a data', async () => {
    /*
     * Pedido de 28/10/2026: "podendo mudar para aprovado quando quiser,
     * somente pelo perfil financeiro". Virar `paga` é liberar dinheiro, e
     * dinheiro liberado precisa de competência: a mesma data que a etapa dele
     * pede. A porta é `PATCH /status`, porque não é decisão de etapa — é a
     * volta do fim.
     */
    recusadaNaUltimaEtapa()
    const b = (await blocoDaGestao()) as HTMLElement
    const menu = abrirMenuDoStatus(b)
    expect(opcoesDoMenu(menu)).toEqual(['Reprovado', 'Aprovar'])
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Aprovar' }))
    expect(await screen.findByLabelText(/Data de pagamento/i)).toBeInTheDocument()
    expect(apiFetch).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText(/Data de pagamento/i), {
      target: { value: '2026-09-05' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Confirmar pagamento/i }))
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith('/api/financeiro/adiantamentos/a1/status', {
        method: 'PATCH',
        body: JSON.stringify({ status: 'paga', data_pagamento: '2026-09-05' }),
      }),
    )
  })

  it('a reprovada pelo CFO não é dele: falta a assinatura do CFO', async () => {
    /*
     * ⚠️ A TRAVA DE DINHEIRO. Reprovada na primeira etapa, a linha não tem o
     *    carimbo do CFO — promovê-la a `paga` daria o adiantamento sem a
     *    assinatura dele. O caminho de volta dela é `retroceder`, pela rota.
     */
    naEtapa('recusado')
    const b = (await blocoDaGestao()) as HTMLElement
    expect(gatilhoDoStatus(b)).toBeNull()
  })
})

describe('a reprovação', () => {
  beforeEach(() => {
    dados.comJustificativa = true
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ adiantamento: { id: 'a1' } })
  })

  it('manda a justificativa, que é obrigatória', async () => {
    visao.atual = 'aprovador_financeiro'
    naEtapa('aguardando_cfo')
    const b = (await blocoDaGestao()) as HTMLElement
    const menu = abrirMenuDoStatus(b)
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Reprovar' }))
    fireEvent.change(await screen.findByLabelText(/Justificativa da recusa/i), {
      target: { value: 'Fora da politica.' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Confirmar recusa/i }))
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        '/api/financeiro/adiantamentos/a1/recusar',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ justificativa_rh: 'Fora da politica.' }),
        }),
      ),
    )
  })

  it('o Financeiro reprova pelo mesmo caminho, na etapa dele', async () => {
    visao.atual = 'financeiro'
    naEtapa('aprovado_para_pagamento')
    const b = (await blocoDaGestao()) as HTMLElement
    const menu = abrirMenuDoStatus(b)
    fireEvent.click(within(menu).getByRole('menuitem', { name: 'Reprovar' }))
    expect(await screen.findByLabelText(/Justificativa da recusa/i)).toBeInTheDocument()
    expect(apiFetch).not.toHaveBeenCalled()
  })

  it('a linha reprovada pelo CFO fica só leitura para os dois decisores', async () => {
    // Ela não está em etapa nenhuma, e o Financeiro só volta atrás na
    // reprovação DELE. Quem a destrava é a rota `/retroceder`.
    for (const quem of ['aprovador_financeiro', 'financeiro']) {
      visao.atual = quem
      naEtapa('recusado')
      const b = (await blocoDaGestao()) as HTMLElement
      expect(gatilhoDoStatus(b)).toBeNull()
    }
  })
})

/**
 * O RH ACOMPANHA A FILA SEM MEXER EM NADA (28/10/2026).
 *
 * Até aqui ele alternava o fim entre pago e recusado (26/10). O pedido novo diz
 * que a reprovada volta a ser aprovada "somente pelo perfil financeiro", e
 * mais ninguém mexe no fim — o RH incluído.
 *
 * ⚠️ É RESTRIÇÃO DE TELA. No servidor o papel `rh` continua atravessando toda
 *    guarda (`rhIrrestrito`, e `rh-irrestrito.test.ts` varre as duas árvores
 *    exigindo isso de todo 403 de service).
 */
describe('o RH acompanha a fila sem mexer em nada', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    dados.comJustificativa = true
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ adiantamento: { id: 'a1' } })
  })

  it('abre o menu em toda etapa — ele manda em qualquer status (06/11/2026)', async () => {
    for (const etapa of ['aguardando_cfo', 'aprovado_para_pagamento']) {
      naEtapa(etapa)
      const b = (await blocoDaGestao()) as HTMLElement
      expect(gatilhoDoStatus(b)).not.toBeNull()
    }
  })

  it('e no fim também: paga e reprovada abrem para ele', async () => {
    naEtapa('paga')
    expect(gatilhoDoStatus((await blocoDaGestao()) as HTMLElement)).not.toBeNull()
    recusadaNaUltimaEtapa()
    expect(gatilhoDoStatus((await blocoDaGestao()) as HTMLElement)).not.toBeNull()
  })

  it('mas continua vendo a justificativa do prestador — só ele a lê', async () => {
    naEtapa('aguardando_cfo')
    const b = (await blocoDaGestao()) as HTMLElement
    const celula = within(b).getByText('Despesa familiar')
    expect(celula.getAttribute('title')).toBe('minha mãe está internada')
  })
})

/**
 * O RH NA PRÉVIA VÊ O MENU DE QUEM ELE ESTÁ VENDO (28/10/2026).
 *
 * "Ver como CFO" entrega à página `role = 'aprovador_financeiro'` com a função
 * real zerada — a prévia existe para mostrar o que a OUTRA pessoa vê, e por
 * isso não soma a função de quem confere. Mas a função SENDO VISTA é a da
 * prévia: o CFO vê "Aprovar" e "Reprovar", então a prévia do CFO tem de
 * mostrar os dois. Sem isto o dono do sistema testava o fluxo pela prévia e
 * concluía que o chip não abria — foi o relato de 28/10.
 *
 * O servidor segue sendo a barreira: na prévia quem clica é o RH, e o RH
 * atravessa as guardas (`rhIrrestrito`).
 */
describe('o RH vendo como outra função vê o menu dela', () => {
  beforeEach(() => {
    visao.previa = true
    dados.comJustificativa = true
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ adiantamento: { id: 'a1' } })
  })
  afterEach(() => {
    visao.previa = false
  })

  it('vendo como CFO, o chip da etapa do CFO abre aprovar e reprovar', async () => {
    visao.atual = 'aprovador_financeiro'
    naEtapa('aguardando_cfo')
    const b = (await blocoDaGestao()) as HTMLElement
    expect(opcoesDoMenu(abrirMenuDoStatus(b))).toEqual(['Aguardando CFO', 'Aprovar', 'Reprovar'])
  })

  it('vendo como Financeiro, o chip de aguardando pagamento abre aprovar e reprovar', async () => {
    visao.atual = 'financeiro'
    naEtapa('aprovado_para_pagamento')
    const b = (await blocoDaGestao()) as HTMLElement
    expect(opcoesDoMenu(abrirMenuDoStatus(b))).toEqual([
      'Pagar',
      'Aprovar',
      'Reprovar',
    ])
  })

  it('vendo como CRO, nada abre — é o que o CRO vê', async () => {
    visao.atual = 'aprovador_cro'
    naEtapa('aguardando_cfo')
    const b = (await blocoDaGestao()) as HTMLElement
    expect(gatilhoDoStatus(b)).toBeNull()
  })

  it('a prévia não soma a função real de quem confere', async () => {
    // Vendo como C-Level, o RH não ganha o menu do CFO só por ser RH.
    visao.atual = 'cfo'
    naEtapa('aguardando_cfo')
    const b = (await blocoDaGestao()) as HTMLElement
    expect(gatilhoDoStatus(b)).toBeNull()
  })
})

/** O corpo da tabela — é nele que as linhas moram. */
function corpoDaLista(bloco: HTMLElement): HTMLElement {
  return bloco.querySelector('tbody') as HTMLElement
}

/**
 * A LISTA DA GESTÃO É SÓ DE ADIANTAMENTO (25/10/2026).
 *
 * Ela juntava adiantamento, reembolso e diária, e isso se desfez: a aba se
 * chama Adiantamento, e reembolso e diária têm aba própria, com o fluxo de
 * decisão de cada um. Misturar os três aqui dava uma fila em que dois terços
 * das linhas não tinham ação nenhuma — e, para contá-las, três colunas (tipo,
 * motivo, ação) que só o adiantamento preenchia.
 *
 * O cenário da base NÃO mudou: o reembolso e a diária continuam chegando do
 * `solicitacoes_financeiras`, e é isso que torna estes testes uma medida de
 * verdade — eles provam que a tela os deixa de fora, não que não existem.
 *
 * Com o tipo fora da tabela, saíram também os filtros de tipo e de período: o
 * de tipo não tem mais o que recortar, e sobrou a pílula de busca, que abre no
 * Colaborador — a pergunta que esta fila responde é "cadê o pedido do
 * Matheus".
 */
describe('a lista da gestão é só de adiantamento', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    dados.comJustificativa = true
    naEtapa('aguardando_cfo')
    apiFetch.mockReset()
  })

  it('mostra o adiantamento e deixa reembolso e diária de fora', async () => {
    const corpo = corpoDaLista((await blocoDaGestao()) as HTMLElement)
    // O adiantamento é do Matheus; o reembolso e a diária são da Ana.
    expect(within(corpo).getByText('Matheus Santana')).toBeInTheDocument()
    expect(within(corpo).queryByText('Ana Souza')).not.toBeInTheDocument()
  })

  it('não tem coluna Tipo — a lista toda é de um tipo só', async () => {
    const b = (await blocoDaGestao()) as HTMLElement
    expect(within(b).queryByRole('columnheader', { name: /Tipo/ })).toBeNull()
  })

  it('a pílula não tem dropdown de coluna: procura sempre no Colaborador', async () => {
    /*
     * A ÚNICA PÍLULA DO FINANCEIRO SEM O SELETOR DE COLUNA (26/10/2026), e é
     * pedido do dono do sistema. Esta fila responde a uma pergunta só — "cadê o
     * pedido do Matheus" —, e as outras cinco colunas do catálogo (Área,
     * Solicitado em, Valor, Motivo, Status) ainda ordenam pelo cabeçalho: o
     * dropdown oferecia procurar texto em data e em valor, que é a pergunta que
     * ninguém faz aqui.
     */
    const b = (await blocoDaGestao()) as HTMLElement
    expect(within(b).queryByRole('combobox', { name: 'Coluna onde pesquisar' })).toBeNull()
    // O campo fica, e continua dizendo onde procura.
    expect(within(b).getByRole('searchbox', { name: /colaborador/i })).toBeInTheDocument()
  })

  it('não tem filtro de tipo nem de período', async () => {
    const b = (await blocoDaGestao()) as HTMLElement
    expect(within(b).queryByLabelText('Tipo')).toBeNull()
    expect(within(b).queryByLabelText('De')).toBeNull()
    expect(within(b).queryByLabelText('Até')).toBeNull()
    expect(within(b).queryByRole('button', { name: 'Limpar filtro' })).toBeNull()
  })

  it('a pílula de busca abre no Colaborador, que é por quem se procura', async () => {
    const b = (await blocoDaGestao()) as HTMLElement
    expect(within(b).getByRole('searchbox', { name: /colaborador/i })).toBeInTheDocument()
  })

  it('a busca por nome recorta a lista', async () => {
    const b = (await blocoDaGestao()) as HTMLElement
    fireEvent.change(within(b).getByRole('searchbox'), { target: { value: 'matheus' } })
    expect(await within(b).findByText('1 de 1')).toBeInTheDocument()
    // 'Souza', e não 'Ana': "Santana" tem "ana" dentro, e a busca é por pedaço
    // — o teste passaria achando o Matheus e medindo o contrário do que diz.
    fireEvent.change(within(b).getByRole('searchbox'), { target: { value: 'souza' } })
    expect(await within(b).findByText('0 de 1')).toBeInTheDocument()
  })

  it('a contagem no cabeçalho conta só os adiantamentos, e no singular', async () => {
    // Três solicitações na base, UMA na tela: o reembolso e a diária da Ana
    // não entram mais no total. E com a lista de um tipo só a pílula pode
    // dizer de que tipo ela é — "1 adiantamento", não "1 solicitações".
    const b = (await blocoDaGestao()) as HTMLElement
    expect(within(b).getByText('1 adiantamento')).toBeInTheDocument()
  })
})

describe('quem só contabiliza não decide', () => {
  beforeEach(() => {
    dados.comJustificativa = false
    naEtapa('aguardando_cfo')
    apiFetch.mockReset()
  })

  it('o C-Level lê a lista, mas sem menu e sem motivo', async () => {
    visao.atual = 'cfo'
    const b = (await blocoDaGestao()) as HTMLElement
    expect(within(b).getByText('Matheus Santana')).toBeInTheDocument()
    expect(gatilhoDoStatus(b)).toBeNull()
    expect(within(b).queryByText('Despesa familiar')).not.toBeInTheDocument()
    expect(within(b).getByText('Somente leitura')).toBeInTheDocument()
  })

  it('nem na linha paga', async () => {
    visao.atual = 'cfo'
    naEtapa('paga')
    const b = (await blocoDaGestao()) as HTMLElement
    expect(gatilhoDoStatus(b)).toBeNull()
  })
})
