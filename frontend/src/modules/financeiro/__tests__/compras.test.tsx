import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * A SOLICITAÇÃO DE COMPRA (0092, 0122) — quem cria, quem decide, onde termina.
 *
 * QUALQUER funcionário cria, em duas MODALIDADES (0122): "solicitar compra" (o
 * item e a quantidade, sem preço) ou "anexar pagamento" (a compra já feita, com
 * valor e NOTA FISCAL — até CINCO delas, porque compra paga sai em mais de uma
 * nota: o produto numa, o frete na outra). Nome e data são dele e de hoje.
 *
 * E a lista BAIXA TODAS NUM CLIQUE: um botão por linha, não um por arquivo. O
 * porquê está em `baixarAnexos` — downloads em série o navegador entrega pela
 * metade, e quem confere a compra não teria como saber que faltou nota.
 *
 * A DECISÃO ANDA EM DUAS ETAPAS DESDE 04/11/2026, pelo chip de status — a mesma
 * máquina da fila de adiantamentos (`etapasDaCompra`): o CFO (função
 * `aprovador_financeiro`) aprova ou reprova a triagem ("Aguardando CFO" →
 * "Aguardando pagamento" / "Reprovado") e depois só lê; o Financeiro assume em
 * "Aguardando pagamento" (→ "Pago" / "Reprovado"), e a reprovada DELE volta a
 * pago quando ele quiser. A do CFO não volta. Reprovar pede justificativa.
 *
 * A barreira de verdade está no servidor (`alterarStatusEmEtapas`, ramo da
 * compra, e o nome gravado a partir do token); aqui se mede que a tela não
 * oferece o que o backend recusaria, e que a compra aparece — e só aparece —
 * onde deve.
 */

const { visao, apiFetch, dados } = vi.hoisted(() => ({
  visao: { atual: 'colaborador' as string, id: 'u1' },
  apiFetch: vi.fn(),
  dados: { solicitacoes: [] as unknown[] },
}))

const PERFIS = [
  { id: 'u1', nome: 'Ana Liderada', setor: 'Comercial' },
  { id: 'ufin', nome: 'Fábio Financeiro', setor: 'Financeiro' },
]

/** Uma compra da Ana, esperando a decisão. */
function compra(parcial: Record<string, unknown> = {}) {
  return {
    id: 'c1',
    tipo: 'compra',
    solicitante_id: 'u1',
    beneficiario_id: 'u1',
    equipe: null,
    setor: 'Comercial',
    valor: null,
    motivo: null,
    motivo_outro: null,
    observacao: 'Cadeira ergonômica',
    quantidade: 3,
    modalidade: 'solicitacao',
    status: 'aguardando_financeiro',
    prazo_em: new Date(Date.now() + 40 * 3600000).toISOString(),
    decidido_por: null,
    decidido_em: null,
    justificativa_decisao: null,
    recebida_por: null,
    recebida_em: null,
    aceita_por: null,
    aceita_em: null,
    comprovante_path: null,
    comprovante_nome: null,
    comprovantes: null,
    created_at: '2026-09-28T13:00:00Z',
    excluida_em: null,
    ...parcial,
  }
}

/** A compra JÁ PAGA: a modalidade "anexar pagamento", com valor e nota. */
function pagamento(parcial: Record<string, unknown> = {}) {
  return compra({
    modalidade: 'pagamento',
    valor: 1250.5,
    comprovante_path: 'u1/abc-nota.pdf',
    comprovante_nome: 'nota.pdf',
    comprovantes: [{ path: 'u1/abc-nota.pdf', nome: 'nota.pdf' }],
    ...parcial,
  })
}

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
    realRole: ['financeiro', 'aprovador_financeiro'].includes(visao.atual) ? 'colaborador' : visao.atual,
    funcao: ['financeiro', 'aprovador_financeiro'].includes(visao.atual) ? visao.atual : null,
    session: { user: { id: visao.id } },
  }),
}))

const { default: FinanceiroPage } = await import('../pages/FinanceiroPage')

async function abrirCompras() {
  render(<FinanceiroPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Solicitações' }))
  // A aba chama-se "Solicitações"; o bloco da lista, "Solicitações de Compra"
  // (04/11/2026). Além do nome, o PAPEL desempata: a aba é `button`, o título
  // do bloco é `heading`.
  return screen.findByRole('heading', { name: 'Solicitações de Compra' })
}

/** A tabela da lista de solicitações (a única da aba). */
async function lista() {
  await abrirCompras()
  return within(await screen.findByRole('table'))
}

/** Escolhe a modalidade no `.seg` do alto do formulário. */
function escolherModalidade(rotulo: RegExp) {
  fireEvent.click(screen.getByRole('radio', { name: rotulo }))
}

/** O corpo (FormData) da chamada que criou a compra. */
async function corpoDoEnvio(): Promise<FormData> {
  return await waitFor(() => {
    const chamada = apiFetch.mock.calls.find(([rota]) => rota === '/api/solicitacoes/compras')
    expect(chamada).toBeDefined()
    return (chamada as [string, { body: FormData }])[1].body
  })
}

beforeEach(() => {
  visao.atual = 'colaborador'
  visao.id = 'u1'
  dados.solicitacoes = []
  apiFetch.mockReset()
  apiFetch.mockResolvedValue({ solicitacao: { id: 'c1' } })
})

describe('qualquer funcionário cria, nas duas modalidades', () => {
  it('a aba e as duas modalidades aparecem para o colaborador', async () => {
    await abrirCompras()
    expect(screen.getByRole('radio', { name: /Solicitar compra/ })).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Anexar pagamento/ })).toBeInTheDocument()
    expect(screen.getByLabelText('Descrição do item')).toBeInTheDocument()
    expect(screen.getByLabelText('Quantidade')).toBeInTheDocument()
  })

  it('o pedido de compra não pede valor nem nota — quem pede não sabe o preço', async () => {
    await abrirCompras()
    expect(screen.queryByLabelText(/Valor pago/)).toBeNull()
    expect(screen.queryByLabelText(/Nota fiscal/)).toBeNull()
  })

  it('o solicitante e a data vêm preenchidos — é quem está logado, hoje', async () => {
    await abrirCompras()
    const hoje = new Date()
    const data = `${String(hoje.getDate()).padStart(2, '0')}/${String(hoje.getMonth() + 1).padStart(2, '0')}/${hoje.getFullYear()}`
    await screen.findByText('Ana Liderada')
    expect(screen.getByText(data)).toBeInTheDocument()
  })

  it('envia a modalidade, o item e a quantidade — o nome sai do token, no servidor', async () => {
    await abrirCompras()
    fireEvent.change(screen.getByLabelText('Descrição do item'), {
      target: { value: 'Cadeira ergonômica' },
    })
    fireEvent.change(screen.getByLabelText('Quantidade'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: /Enviar solicitação/ }))

    const corpo = await corpoDoEnvio()
    expect(corpo.get('modalidade')).toBe('solicitacao')
    expect(corpo.get('item')).toBe('Cadeira ergonômica')
    expect(corpo.get('quantidade')).toBe('3')
    // Nem valor nem nota: é um PEDIDO, e preço nenhum foi informado.
    expect(corpo.get('valor')).toBeNull()
    expect(corpo.get('nota')).toBeNull()
    // Em nome de ninguém mais: o servidor grava solicitante e beneficiário.
    expect(corpo.get('beneficiario_id')).toBeNull()
  })

  it('não envia sem o item', async () => {
    await abrirCompras()
    fireEvent.change(screen.getByLabelText('Quantidade'), { target: { value: '3' } })
    fireEvent.click(screen.getByRole('button', { name: /Enviar solicitação/ }))
    expect(await screen.findByText('Descreva o item a comprar.')).toBeInTheDocument()
    expect(apiFetch).not.toHaveBeenCalledWith('/api/solicitacoes/compras', expect.anything())
  })

  it('não envia sem uma quantidade inteira e positiva', async () => {
    await abrirCompras()
    fireEvent.change(screen.getByLabelText('Descrição do item'), { target: { value: 'Cadeira' } })
    fireEvent.change(screen.getByLabelText('Quantidade'), { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: /Enviar solicitação/ }))
    expect(await screen.findByText(/Informe a quantidade/)).toBeInTheDocument()
    expect(apiFetch).not.toHaveBeenCalledWith('/api/solicitacoes/compras', expect.anything())
  })
})

describe('anexar pagamento — a compra que já foi feita', () => {
  beforeEach(async () => {
    await abrirCompras()
    escolherModalidade(/Anexar pagamento/)
    fireEvent.change(screen.getByLabelText('Descrição do item'), {
      target: { value: 'Cadeira ergonômica' },
    })
    fireEvent.change(screen.getByLabelText('Quantidade'), { target: { value: '3' } })
  })

  it('o formulário passa a pedir o valor pago e a nota fiscal', () => {
    expect(screen.getByLabelText(/Valor pago/)).toBeInTheDocument()
    expect(screen.getByLabelText(/Nota fiscal/)).toBeInTheDocument()
  })

  it('não envia sem o valor — sem ele não há quanto conferir', async () => {
    fireEvent.change(screen.getByLabelText(/Nota fiscal/), {
      target: { files: [new File(['x'], 'nota.pdf', { type: 'application/pdf' })] },
    })
    fireEvent.click(screen.getByRole('button', { name: /Enviar pagamento/ }))
    expect(await screen.findByText('Informe o valor pago.')).toBeInTheDocument()
    expect(apiFetch).not.toHaveBeenCalledWith('/api/solicitacoes/compras', expect.anything())
  })

  it('não envia sem a nota — sem ela não há o que conferir', async () => {
    fireEvent.change(screen.getByLabelText(/Valor pago/), { target: { value: '125050' } })
    fireEvent.click(screen.getByRole('button', { name: /Enviar pagamento/ }))
    expect(await screen.findByText('Anexe a nota fiscal da compra.')).toBeInTheDocument()
    expect(apiFetch).not.toHaveBeenCalledWith('/api/solicitacoes/compras', expect.anything())
  })

  it('envia modalidade, valor e o arquivo da nota', async () => {
    fireEvent.change(screen.getByLabelText(/Valor pago/), { target: { value: '125050' } })
    fireEvent.change(screen.getByLabelText(/Nota fiscal/), {
      target: { files: [new File(['x'], 'nota.pdf', { type: 'application/pdf' })] },
    })
    fireEvent.click(screen.getByRole('button', { name: /Enviar pagamento/ }))

    const corpo = await corpoDoEnvio()
    expect(corpo.get('modalidade')).toBe('pagamento')
    // O `InputMoeda` entrega o decimal canônico — 1250,50 e não 125050.
    expect(corpo.get('valor')).toBe('1250.5')
    expect((corpo.get('nota') as File).name).toBe('nota.pdf')
  })

  /** O campo de notas é um `<input hidden>`; quem o acha é o rótulo do `Field`. */
  function escolherNotas(...nomes: string[]) {
    fireEvent.change(screen.getByLabelText(/Nota fiscal/), {
      target: { files: nomes.map((n) => new File(['x'], n, { type: 'application/pdf' })) },
    })
  }

  it('aceita cinco notas de uma vez, e manda as cinco', async () => {
    fireEvent.change(screen.getByLabelText(/Valor pago/), { target: { value: '125050' } })
    escolherNotas('produto.pdf', 'frete.pdf', 'servico.pdf', 'extra.pdf', 'cupom.pdf')
    fireEvent.click(screen.getByRole('button', { name: /Enviar pagamento/ }))

    /*
     * UMA ENTRADA DE MULTIPART POR ARQUIVO, todas no campo `nota` — é o que o
     * `.array('nota')` do Express e o `getAll` do edge leem. Um `append` de
     * array viraria a string "[object File]", e o servidor receberia zero
     * arquivo sem erro nenhum.
     */
    const corpo = await corpoDoEnvio()
    expect(corpo.getAll('nota').map((f) => (f as File).name)).toEqual([
      'produto.pdf',
      'frete.pdf',
      'servico.pdf',
      'extra.pdf',
      'cupom.pdf',
    ])
  })

  it('escolher de novo SOMA as notas, em vez de trocar as anteriores', async () => {
    // O seletor nativo devolve só os arquivos da ÚLTIMA escolha: substituir
    // perderia as duas primeiras sem avisar, que é a forma mais calada de
    // perder nota fiscal.
    escolherNotas('produto.pdf', 'frete.pdf')
    escolherNotas('cupom.pdf')
    expect(screen.getByText('3 arquivos')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText(/Valor pago/), { target: { value: '125050' } })
    fireEvent.click(screen.getByRole('button', { name: /Enviar pagamento/ }))
    const corpo = await corpoDoEnvio()
    expect(corpo.getAll('nota')).toHaveLength(3)
  })

  it('a sexta nota não entra, e a frase do limite é a mesma do servidor', async () => {
    escolherNotas('a.pdf', 'b.pdf', 'c.pdf', 'd.pdf', 'e.pdf', 'sexta.pdf')
    expect(
      await screen.findByText('Anexe no máximo 5 notas fiscais por compra.'),
    ).toBeInTheDocument()
    // As cinco primeiras ficam; a sexta não entra na lista — e o aviso é o que
    // impede que isso seja um descarte silencioso.
    expect(screen.getByText('5 arquivos')).toBeInTheDocument()
    expect(screen.queryByText('sexta.pdf')).toBeNull()
  })

  it('a nota anexada por engano sai da lista antes do envio', async () => {
    escolherNotas('produto.pdf', 'errada.pdf')
    fireEvent.click(screen.getByRole('button', { name: 'Remover errada.pdf' }))
    expect(screen.getByText('1 arquivo')).toBeInTheDocument()

    fireEvent.change(screen.getByLabelText(/Valor pago/), { target: { value: '125050' } })
    fireEvent.click(screen.getByRole('button', { name: /Enviar pagamento/ }))
    const corpo = await corpoDoEnvio()
    expect(corpo.getAll('nota').map((f) => (f as File).name)).toEqual(['produto.pdf'])
  })
})

/*
 * A COLUNA "ITEM" ABRE SOB DEMANDA (04/11/2026) — pedido do dono do sistema: a
 * coluna "Ação" saiu da tabela e o texto do item saiu da célula; no lugar dele
 * fica um botão "Ver item", e o conteúdo aparece numa bolha ao clicar.
 *
 * A bolha É a única cópia do texto, então ela tem de existir para o leitor de
 * tela também (`role="tooltip"`), e não pode estar no DOM escondida antes do
 * clique — senão a busca visual e a acessível contariam histórias diferentes.
 */
/**
 * A DECISÃO MORA NO CHIP DE STATUS (04/11/2026), como nas outras tabelas do
 * Financeiro: clicar no chip abre Compramos e Recusamos para quem decide. O
 * menu vai para o `document.body` por portal, então se procura em `screen`.
 */
async function menuDoStatus(tabela: ReturnType<typeof within>) {
  fireEvent.click(await tabela.findByRole('button', { name: /^Status de .*Alterar$/ }))
  return within(await screen.findByRole('menu'))
}

/** O gatilho do chip — `null` quando o chip é só leitura, sem menu. */
function gatilhoDoStatus(tabela: ReturnType<typeof within>) {
  return tabela.queryByRole('button', { name: /^Status de / })
}

describe('a coluna Item abre numa bolha, ao clicar', () => {
  beforeEach(() => {
    visao.atual = 'financeiro'
    visao.id = 'ufin'
    dados.solicitacoes = [compra()]
  })

  it('não há mais a coluna "Ação" — nem para quem decide', async () => {
    const tabela = await lista()
    await tabela.findByRole('button', { name: 'Ver item' })
    expect(tabela.queryByRole('columnheader', { name: /^Ação$/ })).not.toBeInTheDocument()
  })

  it('o item não está na célula; "Ver item" abre a bolha com o texto', async () => {
    const tabela = await lista()
    const botao = await tabela.findByRole('button', { name: 'Ver item' })
    expect(tabela.queryByText('Cadeira ergonômica')).not.toBeInTheDocument()
    expect(botao).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(botao)
    const bolha = tabela.getByRole('tooltip')
    expect(bolha).toHaveTextContent('Cadeira ergonômica')
    expect(botao).toHaveAttribute('aria-expanded', 'true')
    expect(botao).toHaveAttribute('aria-describedby', bolha.id)
  })

  it('o segundo clique fecha a bolha', async () => {
    const tabela = await lista()
    const botao = await tabela.findByRole('button', { name: 'Ver item' })
    fireEvent.click(botao)
    fireEvent.click(botao)
    expect(tabela.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('o Esc fecha a bolha', async () => {
    const tabela = await lista()
    fireEvent.click(await tabela.findByRole('button', { name: 'Ver item' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(tabela.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('compra sem descrição mostra travessão, sem botão', async () => {
    dados.solicitacoes = [compra({ observacao: null })]
    const tabela = await lista()
    await tabela.findByText('Aguardando CFO')
    expect(tabela.queryByRole('button', { name: 'Ver item' })).not.toBeInTheDocument()
  })

  it('a busca continua achando o item, mesmo com o texto fora da célula', async () => {
    const tabela = await lista()
    await tabela.findByRole('button', { name: 'Ver item' })
    const campo = screen.getByRole('searchbox', { name: /pesquisar por/i })
    fireEvent.change(screen.getByRole('combobox', { name: /coluna onde pesquisar/i }), {
      target: { value: 'item' },
    })
    fireEvent.change(campo, { target: { value: 'cadeira' } })
    expect(tabela.getByRole('button', { name: 'Ver item' })).toBeInTheDocument()
    fireEvent.change(campo, { target: { value: 'mesa' } })
    expect(tabela.queryByRole('button', { name: 'Ver item' })).not.toBeInTheDocument()
  })

  it('a decisão mora no menu do chip de status — sem botão solto na tabela', async () => {
    visao.atual = 'aprovador_financeiro'
    visao.id = 'ucfo'
    const tabela = await lista()
    await tabela.findByRole('button', { name: /^Status de/ })
    expect(tabela.queryByRole('button', { name: /^(Aprovar|Reprovar|Compramos|Recusamos)$/ })).not.toBeInTheDocument()
    const menu = await menuDoStatus(tabela)
    expect(menu.getAllByRole('menuitem').map((i) => i.textContent?.trim())).toEqual([
      'Aguardando CFO',
      'Aprovar',
      'Reprovar',
    ])
  })
})

describe('quem criou acompanha, e não decide', () => {
  it('vê o status sem os botões da decisão', async () => {
    dados.solicitacoes = [compra()]
    const tabela = await lista()
    fireEvent.click(await tabela.findByRole('button', { name: 'Ver item' }))
    expect(tabela.getByRole('tooltip')).toHaveTextContent('Cadeira ergonômica')
    // "Aguardando CFO": a triagem (`aguardando_financeiro`) lida no vocabulário das etapas.
    expect(tabela.getByText('Aguardando CFO')).toBeInTheDocument()
    // Chip de leitura: sem gatilho, sem menu — e por isso sem Aprovar/Reprovar.
    expect(gatilhoDoStatus(tabela)).toBeNull()
  })

  it('a compra recusada mostra o motivo a quem pediu', async () => {
    dados.solicitacoes = [
      compra({ status: 'reprovada', justificativa_decisao: 'Já temos em estoque.' }),
    ]
    const tabela = await lista()
    expect(tabela.getByText('Reprovado')).toBeInTheDocument()
    expect(tabela.getByText('Já temos em estoque.')).toBeInTheDocument()
  })

  it('a linha diz a modalidade, e o pagamento mostra o valor e a nota', async () => {
    dados.solicitacoes = [pagamento()]
    const tabela = await lista()
    expect(tabela.getByText('Pagamento com NF')).toBeInTheDocument()
    expect(tabela.getByText(/1\.250,50/)).toBeInTheDocument()
    expect(tabela.getByRole('button', { name: /Baixar nota/ })).toBeInTheDocument()
  })

  it('no pedido de compra não há nota para baixar, e a coluna diz isso', async () => {
    dados.solicitacoes = [compra()]
    const tabela = await lista()
    expect(tabela.getByText('Solicitação')).toBeInTheDocument()
    expect(tabela.queryByRole('button', { name: /Baixar nota/ })).not.toBeInTheDocument()
  })

  it('a nota sai por signed URL da rota, nunca por link do bucket', async () => {
    dados.solicitacoes = [pagamento()]
    apiFetch.mockResolvedValue({ url: 'https://exemplo/assinada' })
    const tabela = await lista()
    fireEvent.click(tabela.getByRole('button', { name: /Baixar nota/ }))
    await waitFor(() =>
      expect(apiFetch).toHaveBeenCalledWith('/api/solicitacoes/c1/comprovante?indice=0'),
    )
  })

  /*
   * UM BOTÃO SÓ PARA AS CINCO NOTAS, e o rótulo diz quantas vêm.
   *
   * Um botão por arquivo viraria uma fileira de botões iguais em que o número
   * não diz nada sobre o arquivo — e a pergunta de quem confere uma compra não é
   * "quero a terceira", é "quero ver as notas". O clique pede uma URL assinada
   * POR ARQUIVO (a rota entrega um por chamada, e continua assim) e junta tudo
   * num .zip; o porquê do .zip está em `baixarAnexos`.
   */
  it('um clique só baixa todas as notas da linha, uma URL assinada por arquivo', async () => {
    dados.solicitacoes = [
      pagamento({
        comprovantes: [
          { path: 'u1/a-produto.pdf', nome: 'produto.pdf' },
          { path: 'u1/b-frete.pdf', nome: 'frete.pdf' },
          { path: 'u1/c-cupom.jpg', nome: 'cupom.jpg' },
        ],
      }),
    ]
    apiFetch.mockImplementation((rota: string) =>
      Promise.resolve({ url: `https://exemplo${rota}` }),
    )
    const tabela = await lista()

    const botao = tabela.getByRole('button', { name: 'Baixar 3 notas' })
    // Os nomes ficam no `title`: é onde cabem sem empurrar a coluna.
    expect(botao).toHaveAttribute('title', 'produto.pdf, frete.pdf, cupom.jpg')
    fireEvent.click(botao)

    const assinaturas = () =>
      apiFetch.mock.calls.filter(([rota]) => String(rota).includes('comprovante'))
    await waitFor(() => expect(assinaturas()).toHaveLength(3))
    expect(assinaturas().map(([rota]) => rota)).toEqual([
      '/api/solicitacoes/c1/comprovante?indice=0',
      '/api/solicitacoes/c1/comprovante?indice=1',
      '/api/solicitacoes/c1/comprovante?indice=2',
    ])
  })

  it('com uma nota só, o rótulo não conta arquivo — "Baixar 1 nota" seria ruído', async () => {
    dados.solicitacoes = [pagamento()]
    const tabela = await lista()
    expect(tabela.getByRole('button', { name: 'Baixar nota' })).toBeInTheDocument()
  })
})

/** O corpo do `PATCH /api/solicitacoes/c1/status` de índice `i`. */
function corpoDoPatch(i = 0): { status: string; justificativa?: string } {
  const chamada = apiFetch.mock.calls.filter(([rota]) => rota === '/api/solicitacoes/c1/status')[i]
  expect(chamada).toBeDefined()
  expect((chamada[1] as { method: string }).method).toBe('PATCH')
  return JSON.parse((chamada[1] as { body: string }).body)
}

describe('a primeira etapa é do CFO — a triagem', () => {
  beforeEach(() => {
    visao.atual = 'aprovador_financeiro'
    visao.id = 'ucfo'
    dados.solicitacoes = [compra()]
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({})
  })

  it('a compra nova lê "Aguardando CFO", e o CFO vê Aprovar e Reprovar', async () => {
    const tabela = await lista()
    const menu = await menuDoStatus(tabela)
    expect(menu.getAllByRole('menuitem').map((i) => i.textContent?.trim())).toEqual([
      'Aguardando CFO',
      'Aprovar',
      'Reprovar',
    ])
  })

  it('Aprovar manda para "Aguardando pagamento" — status aprovada, pela rota única de status', async () => {
    const tabela = await lista()
    fireEvent.click((await menuDoStatus(tabela)).getByRole('menuitem', { name: 'Aprovar' }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    expect(corpoDoPatch()).toEqual({ status: 'aprovada' })
    expect(await screen.findByText(/status alterado para aguardando pagamento/)).toBeInTheDocument()
  })

  it('Reprovar abre o campo de justificativa, e ele é obrigatório', async () => {
    const tabela = await lista()
    fireEvent.click((await menuDoStatus(tabela)).getByRole('menuitem', { name: 'Reprovar' }))
    const dialogo = await screen.findByRole('dialog', { name: 'Reprovar solicitação de compra' })

    fireEvent.click(within(dialogo).getByRole('button', { name: 'Confirmar reprovação' }))
    expect(await within(dialogo).findByText('Explique o motivo da reprovação.')).toBeInTheDocument()
    expect(apiFetch).not.toHaveBeenCalled()

    fireEvent.change(within(dialogo).getByLabelText(/Justificativa/), {
      target: { value: 'Já temos em estoque.' },
    })
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Confirmar reprovação' }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    expect(corpoDoPatch()).toEqual({ status: 'reprovada', justificativa: 'Já temos em estoque.' })
  })

  it('ninguém decide o próprio pedido', async () => {
    dados.solicitacoes = [compra({ solicitante_id: 'ucfo', beneficiario_id: 'ucfo' })]
    const tabela = await lista()
    await tabela.findByRole('button', { name: 'Ver item' })
    expect(gatilhoDoStatus(tabela)).toBeNull()
  })

  it('depois de decidir, o CFO só lê — na aguardando pagamento, na reprovada e na paga', async () => {
    dados.solicitacoes = [
      compra({ id: 'c1', status: 'aprovada', aceita_em: '2026-09-28T14:00:00Z' }),
      compra({ id: 'c2', status: 'reprovada', justificativa_decisao: 'Não.' }),
      compra({ id: 'c3', status: 'paga', aceita_em: '2026-09-28T14:00:00Z' }),
    ]
    const tabela = await lista()
    expect(await tabela.findByText('Aguardando pagamento')).toBeInTheDocument()
    expect(tabela.getByText('Reprovado')).toBeInTheDocument()
    expect(tabela.getByText('Pago')).toBeInTheDocument()
    expect(gatilhoDoStatus(tabela)).toBeNull()
  })

  /*
   * O C-LEVEL (papel `cfo`) E O RH LEEM E NÃO DECIDEM — a mesma régua da fila
   * de adiantamentos: o decisor da primeira etapa é a FUNÇÃO
   * `aprovador_financeiro`, e o C-Level inteiro não assina pagamento. O RH
   * alcança a lista pela policy da 0056, mas quem cuida de pessoas não decide
   * a compra de uma cadeira.
   */
  it('cfo vê o chip, sem menu', async () => {
    visao.atual = 'cfo'
    visao.id = 'uoutro'
    const tabela = await lista()
    await tabela.findByText('Aguardando CFO')
    expect(gatilhoDoStatus(tabela)).toBeNull()
  })

  it('o RH abre o menu — ele manda em qualquer status (06/11/2026)', async () => {
    visao.atual = 'rh'
    visao.id = 'uoutro'
    const tabela = await lista()
    await tabela.findByText('Aguardando CFO')
    expect(gatilhoDoStatus(tabela)).not.toBeNull()
  })
})

describe('a segunda etapa é do Financeiro — o pagamento', () => {
  beforeEach(() => {
    visao.atual = 'financeiro'
    visao.id = 'ufin'
    dados.solicitacoes = [compra({ status: 'aprovada', aceita_em: '2026-09-28T14:00:00Z' })]
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({})
  })

  it('o Financeiro não mexe na triagem — a primeira etapa é do CFO', async () => {
    dados.solicitacoes = [compra()]
    const tabela = await lista()
    await tabela.findByText('Aguardando CFO')
    expect(gatilhoDoStatus(tabela)).toBeNull()
  })

  it('em "Aguardando pagamento" vê Aprovar e Reprovar, e Aprovar grava pago', async () => {
    const tabela = await lista()
    const menu = await menuDoStatus(tabela)
    expect(menu.getAllByRole('menuitem').map((i) => i.textContent?.trim())).toEqual([
      'Aguardando pagamento',
      'Aprovar',
      'Reprovar',
    ])
    fireEvent.click(menu.getByRole('menuitem', { name: 'Aprovar' }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    expect(corpoDoPatch()).toEqual({ status: 'paga' })
  })

  it('Reprovar em "Aguardando pagamento" também pede justificativa', async () => {
    const tabela = await lista()
    fireEvent.click((await menuDoStatus(tabela)).getByRole('menuitem', { name: 'Reprovar' }))
    const dialogo = await screen.findByRole('dialog', { name: 'Reprovar solicitação de compra' })
    fireEvent.change(within(dialogo).getByLabelText(/Justificativa/), {
      target: { value: 'Fornecedor sem nota.' },
    })
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Confirmar reprovação' }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    expect(corpoDoPatch()).toEqual({ status: 'reprovada', justificativa: 'Fornecedor sem nota.' })
  })

  it('a reprovada pelo próprio Financeiro volta a pago quando ele quiser', async () => {
    // O carimbo do CFO (`aceita_em`) ficou: foi o Financeiro quem reprovou.
    dados.solicitacoes = [compra({ status: 'reprovada', aceita_em: '2026-09-28T14:00:00Z' })]
    const tabela = await lista()
    fireEvent.click((await menuDoStatus(tabela)).getByRole('menuitem', { name: 'Aprovar' }))
    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    expect(corpoDoPatch()).toEqual({ status: 'paga' })
  })

  it('a reprovada pelo CFO não tem volta pelo Financeiro', async () => {
    dados.solicitacoes = [compra({ status: 'reprovada', aceita_em: null })]
    const tabela = await lista()
    await tabela.findByText('Reprovado')
    expect(gatilhoDoStatus(tabela)).toBeNull()
  })
})

describe('a compra na aba Histórico', () => {
  beforeEach(() => {
    visao.atual = 'aprovador_financeiro'
    visao.id = 'ucfo'
  })

  /*
   * A ABA É "HISTÓRICO" desde 28/10/2026: a fila "Aguardando pagamento" saiu
   * com as ações dela, e sobrou uma tabela só, que lista tudo o que passou
   * pela mesa — decidido ou ainda esperando.
   */
  async function tabelaDoHistorico() {
    render(<FinanceiroPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Histórico' }))
    return within(await screen.findByRole('table'))
  }

  /*
   * A TRAJETÓRIA PEDIDA (0122): decidida na triagem, a compra aparece no
   * histórico. A coluna do prêmio diz o tipo e o quanto, que é o que
   * `rotuloDaSolicitacao` monta para a compra.
   */
  it('decidida com "Compramos", ela está no histórico de decisões', async () => {
    dados.solicitacoes = [
      compra({
        status: 'aprovada',
        aceita_por: 'ufin',
        aceita_em: '2026-09-28T14:00:00Z',
        decidido_por: 'ufin',
        decidido_em: '2026-09-28T14:00:00Z',
      }),
    ]
    const relacao = await tabelaDoHistorico()
    expect(await relacao.findByText('Compra · 3 un.')).toBeInTheDocument()
  })

  it('o pagamento anexado chega ao histórico com o valor pago', async () => {
    dados.solicitacoes = [
      pagamento({
        status: 'aprovada',
        aceita_em: '2026-09-28T14:00:00Z',
        decidido_por: 'ufin',
        decidido_em: '2026-09-28T14:00:00Z',
      }),
    ]
    const relacao = await tabelaDoHistorico()
    expect(await relacao.findByText('Compra · 3 un.')).toBeInTheDocument()
    expect(relacao.getByText(/1\.250,50/)).toBeInTheDocument()
  })

  it('ainda esperando a triagem, ela já aparece no Histórico, dizendo que espera', async () => {
    // Até 29/10/2026 só chegava depois do "Compramos" (`chegouAMesa`). O
    // Histórico passou a contabilizar TODAS as tabelas do Financeiro: a compra
    // entra desde a abertura, com o status dizendo em que pé está — e continua
    // inteira na aba Solicitações.
    dados.solicitacoes = [compra()]
    const relacao = await tabelaDoHistorico()
    expect(await relacao.findByText('Compra · 3 un.')).toBeInTheDocument()
    expect(relacao.getByText(/Aguardando/)).toBeInTheDocument()
  })

  it('recusada na triagem, ela entra no histórico como reprovada, com a justificativa', async () => {
    dados.solicitacoes = [compra({ status: 'reprovada', justificativa_decisao: 'Não.' })]
    const relacao = await tabelaDoHistorico()
    expect(await relacao.findByText('Reprovada')).toBeInTheDocument()
    expect(relacao.getByText('Não.')).toBeInTheDocument()
  })

  /*
   * AS COMPRAS ANTERIORES À 0122 que ficaram em 'aguardando_aprovacao' seguem
   * aparecendo no Histórico, com o status dizendo que esperam — mas sem porta
   * de decisão na tela desde 28/10/2026: a fila saiu com as ações dela. As
   * rotas da mesa continuam servindo o status.
   */
  it('a compra antiga que ficou esperando aparece no histórico, sem ação nenhuma', async () => {
    dados.solicitacoes = [
      compra({ status: 'aguardando_aprovacao', aceita_em: '2026-09-28T14:00:00Z' }),
    ]
    const relacao = await tabelaDoHistorico()
    expect(await relacao.findByText('Compra · 3 un.')).toBeInTheDocument()
    expect(relacao.getByText('Aguardando aprovação')).toBeInTheDocument()
    expect(relacao.queryByRole('button', { name: 'Decidir' })).toBeNull()
  })
})
