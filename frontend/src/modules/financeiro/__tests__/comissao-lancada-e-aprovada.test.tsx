import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * A COMISSÃO LANÇADA À MÃO, E APROVADA (0108).
 *
 * Ela era uma PLANILHA importada: o Financeiro subia o arquivo e os valores
 * caíam na folha no mesmo instante, sem decisão nenhuma. Virou o sétimo tipo de
 * `solicitacoes_financeiras` — lançada à mão, aprovada por outra pessoa, e só
 * então somada na folha.
 *
 * POR QUE A APROVAÇÃO EXISTE AQUI: o valor é apurado FORA do portal (a regra de
 * cálculo é do negócio) e vem digitado. Não há tabela de onde derivá-lo, como a
 * `TABELA_DIARIA` faz com a diária, nem catálogo, como a premiação. Onde o
 * sistema não pode calcular, alguém precisa olhar — e é a mesma razão pela qual
 * o reembolso exige comprovante.
 *
 * O QUE ESTE ARQUIVO PRENDE:
 *
 *   1. a aba Comissões é só de quem opera a folha. Reembolso é de todo mundo
 *      (o colaborador lê os dele ali), e comissão é lançamento de TERCEIRO —
 *      a aba para o colaborador prometeria uma tela que a rota recusaria com
 *      403;
 *   2. a coluna "Aprovação" oferece TRÊS opções, e nenhuma quarta. 'recebida' e
 *      'paga' ficam de fora: comissão não se entrega, e quem registra o
 *      pagamento é o fechamento da folha;
 *   3. o lançamento vai para a rota da comissão, com a data de HOJE já
 *      preenchida — é o caso comum, e campo vazio obrigaria a digitar a data
 *      mais provável lançamento após lançamento.
 */

const { visao, apiFetch, dados } = vi.hoisted(() => ({
  visao: { atual: 'financeiro' as string },
  apiFetch: vi.fn(),
  dados: { solicitacoes: [] as unknown[] },
}))

const PERFIS = [
  { id: 'u1', nome: 'Ana Comercial', setor: 'Comercial' },
  { id: 'u2', nome: 'Bruno Vendas', setor: 'Comercial' },
]

/** Uma comissão em aberto. Cada caso muda só o que importa. */
function comissao(campos: Record<string, unknown> = {}) {
  return {
    id: 'c1',
    tipo: 'comissao',
    solicitante_id: 'u2',
    beneficiario_id: 'u1',
    equipe: null,
    setor: 'Comercial',
    valor: 1250,
    motivo: 'comissao',
    motivo_outro: null,
    observacao: null,
    status: 'aguardando_aprovacao',
    prazo_em: new Date(Date.now() + 40 * 3600000).toISOString(),
    decidido_por: null,
    decidido_em: null,
    justificativa_decisao: null,
    recebida_por: null,
    recebida_em: null,
    created_at: '2026-10-01T10:00:00.000Z',
    data_ocorrencia: '2026-09-30',
    categoria: null,
    contexto: null,
    comprovante_path: null,
    comprovante_nome: null,
    competencia_folha: null,
    excluida_em: null,
    excluida_por: null,
    ...campos,
  }
}

function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) => {
      const data =
        tabela === 'profiles' || tabela === 'prestadores_do_financeiro'
          ? PERFIS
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

vi.mock('../../../shared/services/api', () => ({
  apiFetch: (caminho: string, opcoes?: RequestInit) => {
    apiFetch(caminho, opcoes)
    if (caminho.startsWith('/api/financeiro/rescisoes')) {
      return Promise.resolve({ rescisoes: [] })
    }
    return Promise.resolve({ solicitacao: { id: 'c1' } })
  },
}))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: ['financeiro', 'aprovador_financeiro'].includes(visao.atual)
      ? 'colaborador'
      : visao.atual,
    funcao: ['financeiro', 'aprovador_financeiro'].includes(visao.atual) ? visao.atual : null,
    viewAsRole: null,
    session: { user: { id: 'ueu' } },
  }),
}))

const { default: FinanceiroPage } = await import('../pages/FinanceiroPage')

const ABA = 'Comissões'

/** A aba Comissões, ou null se a pessoa não a alcança. */
const aAba = () => screen.queryByRole('button', { name: ABA })

/** Abre a página na aba Comissões. */
async function abrirComissao() {
  render(<FinanceiroPage />)
  fireEvent.click(await screen.findByRole('button', { name: ABA }))
  return await screen.findByRole('heading', { name: 'Comissões' })
}

/** A tabela de comissões — a segunda do bloco (a primeira é o formulário). */
async function tabelaDeComissoes() {
  await abrirComissao()
  const tabelas = await screen.findAllByRole('table')
  return within(tabelas[tabelas.length - 1])
}

describe('quem alcança a página de Comissão', () => {
  beforeEach(() => {
    visao.atual = 'financeiro'
    dados.solicitacoes = []
    apiFetch.mockReset()
  })

  for (const papel of ['financeiro', 'aprovador_financeiro', 'rh', 'cfo']) {
    it(`${papel} tem a aba Comissões — é quem opera a folha`, async () => {
      visao.atual = papel
      render(<FinanceiroPage />)
      expect(await screen.findByRole('button', { name: ABA })).toBeInTheDocument()
    })
  }

  /*
   * O COLABORADOR E O LÍDER LEEM OS REEMBOLSOS DELES na aba Reembolso, e não
   * podem ver comissão: ali se lança o valor de OUTRA pessoa, e a rota
   * `POST /api/solicitacoes/comissoes` recusa os dois com 403.
   */
  for (const papel of ['colaborador', 'lider']) {
    it(`${papel} não tem a aba Comissões — comissão é lançamento de terceiro`, async () => {
      visao.atual = papel
      render(<FinanceiroPage />)
      fireEvent.click(await screen.findByRole('button', { name: 'Reembolso' }))
      expect(aAba()).toBeNull()
      expect(screen.queryByRole('heading', { name: 'Lançar comissão' })).toBeNull()
      cleanup()
    })
  }

  it('a aba Reembolso não mostra a comissão — cada uma tem a sua', async () => {
    render(<FinanceiroPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Reembolso' }))
    expect(screen.queryByRole('heading', { name: 'Lançar comissão' })).toBeNull()
  })
})

describe('lançar comissão', () => {
  beforeEach(() => {
    visao.atual = 'financeiro'
    dados.solicitacoes = []
    apiFetch.mockReset()
  })

  it('a data já vem preenchida com hoje', async () => {
    await abrirComissao()
    const campo = document.getElementById('com-data') as HTMLInputElement
    const hoje = new Date()
    const esperado = `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(
      hoje.getDate(),
    ).padStart(2, '0')}`
    expect(campo.value).toBe(esperado)
  })

  it('sem pessoa escolhida, avisa e não chama o servidor', async () => {
    await abrirComissao()
    fireEvent.click(screen.getByRole('button', { name: /Lançar comissão/ }))
    expect(await screen.findByText('Escolha quem recebe a comissão.')).toBeInTheDocument()
    expect(apiFetch).not.toHaveBeenCalledWith(
      '/api/solicitacoes/comissoes',
      expect.anything(),
    )
  })

  it('sem valor maior que zero, avisa e não chama o servidor', async () => {
    await abrirComissao()
    fireEvent.change(document.getElementById('com-pessoa') as HTMLElement, {
      target: { value: 'u1' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Lançar comissão/ }))
    expect(await screen.findByText('Informe um valor maior que zero.')).toBeInTheDocument()
    expect(apiFetch).not.toHaveBeenCalledWith(
      '/api/solicitacoes/comissoes',
      expect.anything(),
    )
  })

  /*
   * O QUE ESTE TESTE TRAVA É A ROTA E OS TRÊS CAMPOS. Mandar para
   * `/api/comissoes/importar` (a rota que saiu) ou esquecer a
   * `data_ocorrencia` faria a comissão nascer sem a data do fato — e o check
   * `solicitacoes_comissao_completa` da 0108 recusaria a escrita inteira.
   */
  it('manda pessoa, valor e data para a rota da comissão', async () => {
    await abrirComissao()
    fireEvent.change(document.getElementById('com-pessoa') as HTMLElement, {
      target: { value: 'u1' },
    })
    fireEvent.change(document.getElementById('com-valor') as HTMLElement, {
      target: { value: '1250,50' },
    })
    fireEvent.change(document.getElementById('com-data') as HTMLElement, {
      target: { value: '2026-09-30' },
    })
    fireEvent.click(screen.getByRole('button', { name: /Lançar comissão/ }))

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        '/api/solicitacoes/comissoes',
        expect.objectContaining({ method: 'POST' }),
      ),
    )
    const chamada = apiFetch.mock.calls.find(
      ([rota]) => rota === '/api/solicitacoes/comissoes',
    ) as [string, { body: string }]
    expect(JSON.parse(chamada[1].body)).toMatchObject({
      beneficiario_id: 'u1',
      valor: 1250.5,
      data_ocorrencia: '2026-09-30',
    })
  })
})

describe('a coluna Aprovação da tabela de comissões', () => {
  beforeEach(() => {
    visao.atual = 'financeiro'
    dados.solicitacoes = [comissao()]
    apiFetch.mockReset()
  })

  it('a tabela mostra pessoa, valor, data e a aprovação', async () => {
    const tabela = await tabelaDeComissoes()
    expect(tabela.getAllByRole('columnheader').map((c) => c.textContent)).toEqual([
      'Colaborador',
      'Valor',
      'Data',
      'Folha',
      'Aprovação',
    ])
    expect(tabela.getByText('Ana Comercial')).toBeInTheDocument()
    expect(tabela.getByText(/1\.250,00/)).toBeInTheDocument()
    expect(tabela.getByText('30/09/2026')).toBeInTheDocument()
  })

  /*
   * TRÊS OPÇÕES, E NENHUMA QUARTA. 'recebida' e 'paga' ficam de fora — a
   * primeira porque comissão não se entrega, a segunda porque quem registra o
   * pagamento é o fechamento da folha. Se alguém reaproveitar as opções da
   * diária aqui, este caso acusa.
   */
  it('o menu oferece em aberto, reprovar e aprovar', async () => {
    const tabela = await tabelaDeComissoes()
    fireEvent.click(tabela.getByRole('button', { name: /Em aberto/ }))
    const menu = within(await screen.findByRole('menu'))
    expect(menu.getAllByRole('menuitem').map((o) => o.textContent)).toEqual([
      'Em aberto',
      'Reprovada',
      'Aprovada',
    ])
  })

  it('o estado inicial se lê "Em aberto", e não "Aguardando aprovação"', async () => {
    const tabela = await tabelaDeComissoes()
    expect(tabela.getByText('Em aberto')).toBeInTheDocument()
    expect(tabela.queryByText('Aguardando aprovação')).toBeNull()
  })

  it('aprovar chama a rota de status', async () => {
    const tabela = await tabelaDeComissoes()
    fireEvent.click(tabela.getByRole('button', { name: /Em aberto/ }))
    const menu = within(await screen.findByRole('menu'))
    fireEvent.click(menu.getByRole('menuitem', { name: 'Aprovada' }))

    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith(
        '/api/solicitacoes/c1/status',
        expect.objectContaining({ method: 'PATCH' }),
      ),
    )
  })

  /*
   * A COMPETÊNCIA SÓ EXISTE DEPOIS DA APROVAÇÃO — é o carimbo de `decidir()`, e
   * é a resposta a "em que folha isto caiu?". Antes dela, travessão: prometer um
   * mês para o que ninguém aprovou seria dizer que o dinheiro já está na folha.
   */
  it('a coluna Folha fica vazia até a aprovação, e mostra o mês depois', async () => {
    let tabela = await tabelaDeComissoes()
    expect(within(tabela.getByText('Ana Comercial').closest('tr')!).getByText('—')).toBeInTheDocument()

    cleanup()
    dados.solicitacoes = [
      comissao({ status: 'aprovada', decidido_por: 'ucfo', competencia_folha: '2026-10' }),
    ]
    tabela = await tabelaDeComissoes()
    expect(tabela.getByText(/10\/2026|outubro/i)).toBeInTheDocument()
  })

  /*
   * NINGUÉM DECIDE O QUE ABRIU — `recusarAutoDecisao` no backend, e a régua de
   * `statusDaSolicitacao` espelhando aqui para a tela não oferecer o 403. O
   * lançamento deste caso foi aberto por `ueu`, que é quem está olhando.
   */
  /*
   * E A CÉLULA NEM VIRA BOTÃO. É o `podeMexerNoStatus`: quando TODAS as opções
   * do tipo estão impedidas, a coluna volta a ser o chip de leitura de sempre.
   * Na comissão isso acontece com quem a lançou — as três caem fora de uma vez
   * ("já está neste status" na primeira, conflito de interesse nas outras
   * duas). Um gatilho que abrisse um menu com três itens desabilitados
   * prometeria uma decisão que não existe para aquela pessoa naquela linha.
   */
  it('quem lançou não decide a própria comissão — a célula não vira menu', async () => {
    dados.solicitacoes = [comissao({ solicitante_id: 'ueu' })]
    const tabela = await tabelaDeComissoes()
    expect(tabela.getByText('Em aberto')).toBeInTheDocument()
    expect(tabela.queryByRole('button', { name: /Em aberto/ })).toBeNull()
  })

  /*
   * E O CONTRÁRIO VALE: lançada por outra pessoa, a célula é menu. Sem este
   * par, o caso acima passaria também se o menu tivesse desaparecido para todo
   * mundo — por exemplo, se `opcoesDeStatus` deixasse de conhecer `comissao`.
   */
  it('lançada por outra pessoa, a célula é menu', async () => {
    dados.solicitacoes = [comissao({ solicitante_id: 'u2' })]
    const tabela = await tabelaDeComissoes()
    expect(tabela.getByRole('button', { name: /Em aberto/ })).toBeInTheDocument()
  })
})
