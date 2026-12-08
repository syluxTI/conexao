import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * A ABA PREMIAÇÕES DE DESTAQUES DO MÊS — hoje uma aba de Folgas & recessos.
 *
 * O que o servidor garante é o servidor que garante: `POST /premiacoes` exige
 * papel líder/RH/C-Level e o service revalida que o líder só premia liderados.
 * Estes testes cuidam do outro lado — a tela não pode oferecer um formulário
 * que o backend vai recusar, nem esconder da pessoa o que ela pode pedir.
 *
 * O caso mais delicado é o do TIME: ele não tem `gestor_id` para conferir, e a
 * régua passa a ser o setor. Oferecer ao líder um setor que não é o dele
 * produziria um 403 só depois do formulário inteiro preenchido.
 */

const { visao, apiFetch, dados } = vi.hoisted(() => ({
  visao: { atual: 'lider' as string },
  apiFetch: vi.fn(),
  dados: { premiacoes: [] as unknown[], rpcQuebrada: false },
}))

/**
 * Perfis COMO A POLICY OS ENTREGA ao líder `u1`.
 *
 * `Carla do Setor` é o caso que trouxe o bug: colega de setor com `gestor_id`
 * em branco — a ficha dela nunca teve o campo preenchido. A policy
 * `profiles_select_own` NÃO a devolve ao líder, e por isso ela não está aqui:
 * quem sabe dela é a RPC da 0087, logo abaixo.
 */
const PERFIS = [
  { id: 'u1', nome: 'Eu Líder', setor: 'Comercial', gestor_id: null },
  { id: 'u2', nome: 'Ana Liderada', setor: 'Comercial', gestor_id: 'u1' },
  { id: 'u3', nome: 'Bruno de Outra Área', setor: 'Marketing', gestor_id: 'u9' },
]

/** Todo mundo que existe — o que a RPC enxerga, com a service_role do banco. */
const EMPRESA = [
  ...PERFIS,
  { id: 'u4', nome: 'Carla do Setor', setor: 'Comercial', gestor_id: null },
]

/**
 * O que `destaques_pessoas_elegiveis()` (0087) devolveria a quem está olhando.
 *
 * Reproduz a regra do banco em JS porque a suíte não tem Postgres: RH, C-Level,
 * CFO e Financeiro (0088) recebem todo mundo ativo; o líder recebe os
 * liderados MAIS o setor dele; ninguém se recebe. Só id, nome e setor saem de
 * lá — `gestor_id` fica no banco, e é justamente por isso que a tela não pode
 * refiltrar por ele.
 */
function elegiveisDoBanco() {
  const eu = EMPRESA[0]
  const ehRh = ['rh', 'cfo', 'aprovador_financeiro', 'financeiro'].includes(visao.atual)
  return EMPRESA.filter(
    (p) =>
      p.id !== eu.id &&
      (ehRh || (visao.atual === 'lider' && (p.gestor_id === eu.id || p.setor === eu.setor))),
  )
    .map((p) => ({ id: p.id, nome: p.nome, setor: p.setor }))
    .sort((a, b) => (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR'))
}

/**
 * Stub encadeável do supabase-js. `from('x')` guarda a tabela e o `then`
 * devolve o conjunto daquela tabela — é o que permite a mesma consulta servir
 * destaques, profiles e solicitações no `Promise.all` da página.
 */
function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[] | null; error: unknown }) => unknown) => {
      // Banco anterior à 0087: a função não existe e o PostgREST devolve erro.
      // É o estado do deploy em que o frontend chega antes da migration.
      if (tabela === 'destaques_pessoas_elegiveis' && dados.rpcQuebrada) {
        return Promise.resolve({ data: null, error: { message: 'função inexistente' } }).then(ok)
      }
      const data =
        tabela === 'profiles'
          ? PERFIS
          : tabela === 'solicitacoes_financeiras'
            ? dados.premiacoes
            : tabela === 'destaques_pessoas_elegiveis'
              ? elegiveisDoBanco()
              : []
      return Promise.resolve({ data, error: null }).then(ok)
    },
  }
  return passo
}

vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: (t: string) => consulta(t), rpc: (fn: string) => consulta(fn) },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: visao.atual,
    funcao: null,
    session: { user: { id: 'u1' } },
  }),
}))

const { PainelDestaques } = await import('../components/PainelDestaques')

/**
 * Monta o painel na aba Premiações e devolve um escopo restrito a ESSE painel.
 *
 * A aba vem por PROP desde 11/10/2026: os botões passaram a ser da FolgasPage,
 * que é onde as duas abas moram agora.
 *
 * O escopo não é conveniência: o `PainelDeAba` mantém montada (escondida) toda
 * aba já visitada, e a de destaques tem o próprio `<select>` com as mesmas
 * pessoas. Consultar o documento inteiro acharia dois "Ana Liderada" e mediria
 * a tela errada no dia em que um caso visitar as duas.
 */
async function abrirPremiacoes() {
  const { container } = render(<PainelDestaques aba="premiacoes" />)
  const painel = await waitFor(() => {
    const achado = container.querySelector('[data-aba="premiacoes"]')
    if (!(achado instanceof HTMLElement)) throw new Error('painel de premiações não montou')
    return achado
  })
  return within(painel)
}

describe('aba Premiações', () => {
  beforeEach(() => {
    visao.atual = 'lider'
    dados.premiacoes = []
    dados.rpcQuebrada = false
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ solicitacao: { id: 's1' } })
  })

  /*
   * Os BOTÕES das duas abas são da FolgasPage desde 11/10/2026, e quem os mede
   * é `folgas/__tests__/abas-de-destaque.test.tsx`. O que sobra para medir aqui
   * é a preguiça do `PainelDeAba`: pedida a aba de premiações, a de destaques
   * não monta — e não é detalhe, é o que mantém um `<select>` só no documento.
   */
  it('monta só o painel pedido — o de destaques não nasce junto', async () => {
    const { container } = render(<PainelDestaques aba="premiacoes" />)
    await waitFor(() =>
      expect(container.querySelector('[data-aba="premiacoes"]')).not.toBeNull(),
    )
    expect(container.querySelector('[data-aba="destaques"]')).toBeNull()
  })

  it('oferece ao líder o formulário de solicitar premiação', async () => {
    const aba = await abrirPremiacoes()
    expect(await aba.findByRole('button', { name: /Enviar para o CFO/ })).toBeInTheDocument()
  })

  it('não alcança quem é de outro setor e de outro gestor', async () => {
    const aba = await abrirPremiacoes()
    await waitFor(() => expect(aba.getByText(/Ana Liderada/)).toBeInTheDocument())
    // Bruno é do Marketing e tem outro gestor: o backend recusaria.
    expect(aba.queryByText(/Bruno de Outra Área/)).not.toBeInTheDocument()
  })

  it('oferece o colega de setor sem gestor_id cadastrado', async () => {
    // O CASO QUE DEIXAVA O SELECT VAZIO: a ficha da Carla nunca teve gestor
    // preenchido, então a policy de `profiles` não a devolve ao líder. Onde
    // NINGUÉM do time tinha o campo, o select inteiro nascia sem uma opção.
    const aba = await abrirPremiacoes()
    expect(await aba.findByText(/Carla do Setor/)).toBeInTheDocument()
  })

  it('sem a 0087 no banco, volta ao filtro antigo em vez de esvaziar a tela', async () => {
    dados.rpcQuebrada = true
    const aba = await abrirPremiacoes()
    await waitFor(() => expect(aba.getByText(/Ana Liderada/)).toBeInTheDocument())
    expect(aba.queryByText(/Carla do Setor/)).not.toBeInTheDocument()
  })

  it('não deixa o líder premiar a si mesmo', async () => {
    // Pergunta às OPÇÕES do select, e não ao painel inteiro: o nome do líder
    // aparece lá em cima, de propósito, no campo "Solicitante" — quem pede é
    // ele. O que a regra proíbe é ele estar entre quem RECEBE.
    const aba = await abrirPremiacoes()
    const select = await aba.findByLabelText(/Colaborador premiado/)
    await waitFor(() => expect(within(select).getByText(/Ana Liderada/)).toBeInTheDocument())
    expect(within(select).queryByText(/Eu Líder/)).not.toBeInTheDocument()
  })

  it('pede o texto do prêmio quando o líder escolhe "Outro prêmio"', async () => {
    const aba = await abrirPremiacoes()
    const premio = await aba.findByLabelText(/^Prêmio/)
    expect(aba.queryByLabelText(/Qual prêmio/)).not.toBeInTheDocument()
    fireEvent.change(premio, { target: { value: 'outro' } })
    expect(await aba.findByLabelText(/Qual prêmio/)).toBeInTheDocument()
  })

  it('recusa o envio sem observação, sem chamar o servidor', async () => {
    const aba = await abrirPremiacoes()
    fireEvent.change(await aba.findByLabelText(/Colaborador premiado/), { target: { value: 'u2' } })
    fireEvent.click(aba.getByRole('button', { name: /Enviar para o CFO/ }))
    expect(await aba.findByText(/Descreva o motivo da premiação/)).toBeInTheDocument()
    expect(apiFetch).not.toHaveBeenCalled()
  })

  it('manda a pessoa e deixa a equipe nula quando o alvo é um colaborador', async () => {
    const aba = await abrirPremiacoes()
    fireEvent.change(await aba.findByLabelText(/Colaborador premiado/), { target: { value: 'u2' } })
    fireEvent.change(aba.getByLabelText(/Observação/), {
      target: { value: 'Fechou o trimestre sozinha.' },
    })
    fireEvent.click(aba.getByRole('button', { name: /Enviar para o CFO/ }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const [rota, opcoes] = apiFetch.mock.calls[0]
    expect(rota).toBe('/api/solicitacoes/premiacoes')
    const corpo = JSON.parse((opcoes as { body: string }).body)
    expect(corpo.beneficiario_id).toBe('u2')
    expect(corpo.equipe).toBeNull()
  })

  it('não manda o setor da pessoa — quem o resolve é o servidor', async () => {
    // Deixar o navegador dizer em nome de qual setor o pedido conta seria
    // deixá-lo escolher quem enxerga o pedido depois, via RLS.
    const aba = await abrirPremiacoes()
    fireEvent.change(await aba.findByLabelText(/Colaborador premiado/), { target: { value: 'u2' } })
    fireEvent.change(aba.getByLabelText(/Observação/), { target: { value: 'Motivo.' } })
    fireEvent.click(aba.getByRole('button', { name: /Enviar para o CFO/ }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const corpo = JSON.parse((apiFetch.mock.calls[0][1] as { body: string }).body)
    expect(corpo.setor).toBeNull()
  })

  it('ao premiar um time, oferece ao líder apenas o setor dele', async () => {
    const aba = await abrirPremiacoes()
    fireEvent.click(await aba.findByRole('radio', { name: 'Um time' }))
    const setor = await aba.findByLabelText(/^Setor/)
    const opcoes = [...setor.querySelectorAll('option')].map((o) => o.textContent)
    expect(opcoes).toEqual(['Selecione…', 'Comercial'])
    expect(opcoes).not.toContain('Marketing')
  })

  it('o RH escolhe qualquer setor ao premiar um time', async () => {
    visao.atual = 'rh'
    const aba = await abrirPremiacoes()
    fireEvent.click(await aba.findByRole('radio', { name: 'Um time' }))
    const setor = await aba.findByLabelText(/^Setor/)
    const opcoes = [...setor.querySelectorAll('option')].map((o) => o.textContent)
    expect(opcoes).toContain('Comercial')
    expect(opcoes).toContain('Marketing')
  })

  it('o colaborador comum lê a relação mas não pede premiação', async () => {
    visao.atual = 'colaborador'
    const aba = await abrirPremiacoes()
    expect(await aba.findByText('Premiações solicitadas')).toBeInTheDocument()
    expect(aba.queryByRole('button', { name: /Enviar para o CFO/ })).not.toBeInTheDocument()
  })
})

describe('relação de premiações', () => {
  beforeEach(() => {
    visao.atual = 'lider'
    dados.rpcQuebrada = false
    apiFetch.mockReset()
    dados.premiacoes = [
      {
        id: 's1',
        tipo: 'premiacao',
        solicitante_id: 'u1',
        beneficiario_id: 'u2',
        equipe: null,
        setor: 'Comercial',
        valor: 250,
        motivo: 'pix_250',
        motivo_outro: null,
        observacao: 'Fechou o trimestre.',
        status: 'aguardando_aprovacao',
        // Muito longe: nunca "vencendo", para o teste não depender do relógio.
        prazo_em: new Date(Date.now() + 40 * 3600000).toISOString(),
        decidido_por: null,
        decidido_em: null,
        justificativa_decisao: null,
        recebida_por: null,
        recebida_em: null,
        created_at: new Date().toISOString(),
      },
    ]
  })

  /** Só a tabela — o `<select>` de prêmios do formulário tem os mesmos nomes. */
  async function abrirRelacao() {
    const aba = await abrirPremiacoes()
    return within(await aba.findByRole('table'))
  }

  it('mostra o prêmio pelo nome, e não pela chave do banco', async () => {
    const tabela = await abrirRelacao()
    expect(await tabela.findByText('PIX R$ 250')).toBeInTheDocument()
    expect(tabela.queryByText('pix_250')).not.toBeInTheDocument()
  })

  it('mostra o status e quanto falta para o prazo do CFO', async () => {
    const tabela = await abrirRelacao()
    expect(await tabela.findByText('Aguardando CFO')).toBeInTheDocument()
    expect(tabela.getByText(/faltam \d+h/)).toBeInTheDocument()
  })

  it('para de cobrar prazo depois de decidida', async () => {
    dados.premiacoes = [{ ...(dados.premiacoes[0] as object), status: 'aprovada' }]
    const tabela = await abrirRelacao()
    expect(await tabela.findByText('Aguardando pagamento')).toBeInTheDocument()
    expect(tabela.queryByText(/faltam \d+h/)).not.toBeInTheDocument()
  })

  it('mostra a justificativa de quem reprovou', async () => {
    dados.premiacoes = [
      {
        ...(dados.premiacoes[0] as object),
        status: 'reprovada',
        justificativa_decisao: 'Fora do orçamento do trimestre.',
      },
    ]
    const tabela = await abrirRelacao()
    expect(await tabela.findByText('Fora do orçamento do trimestre.')).toBeInTheDocument()
  })
})

/* ─────────── O QUE O SELO DE RESTRIÇÃO PROMETE ────────────────────────────
 *
 * O selo dizia "Acesso restrito ao RH e C-Level" em cima das premiações
 * solicitadas, e isso é falso por dois motivos ao mesmo tempo:
 *
 *   1. O C-LEVEL NÃO ENTRAVA NESTE MÓDULO quando a frase foi escrita: `MODULES`
 *      liberava /destaques para líder e RH, e quem era `cfo` nem chegava à
 *      tela para ler a frase. Hoje ele entra, e por isso o selo o nomeia.
 *   2. A LISTA NÃO É DO RH. A policy da 0056 mostra a linha ao dono, ao
 *      beneficiário, ao líder dos liderados, ao RH e ao financeiro. O líder
 *      está olhando a lista enquanto lê que ela é restrita ao RH.
 *
 * Selo que promete errado é pior que selo nenhum: alguém confia nele para
 * decidir o que pode falar em voz alta.
 */
describe('o selo de restrição diz a verdade', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    dados.premiacoes = []
    dados.rpcQuebrada = false
    apiFetch.mockReset()
  })

  it('não promete restrição ao C-Level, que nem acessa o módulo', async () => {
    const painel = await abrirPremiacoes()
    expect(painel.queryByText(/restrito ao RH e C-Level/i)).not.toBeInTheDocument()
  })

  it('não chama de restrita ao RH a lista que o líder também vê', async () => {
    const painel = await abrirPremiacoes()
    expect(painel.queryByText(/Acesso restrito ao RH$/i)).not.toBeInTheDocument()
  })

  it('descreve o alcance real da lista, papel por papel', async () => {
    const painel = await abrirPremiacoes()
    const nota = painel.getByText(/vê apenas as próprias/i)
    expect(nota).toHaveTextContent(/líder/i)
    expect(nota).toHaveTextContent(/RH/)
    expect(nota).toHaveTextContent(/Financeiro/i)
  })

  it('conta as solicitações para quem quer que esteja olhando', async () => {
    // Antes o RH via o selo no lugar da contagem, e o líder via a contagem.
    // O número serve aos dois.
    visao.atual = 'lider'
    const painel = await abrirPremiacoes()
    expect(await painel.findByText(/0 solicitad/)).toBeInTheDocument()
  })
})

/*
 * O C-LEVEL NA ABA DE PREMIAÇÕES.
 *
 * O backend já aceitava o pedido dele (`requireRole('lider','rh','cfo')`) e o
 * RLS da 0056 já o listava; só o gate do menu o mantinha fora. Estes testes
 * seguram as duas pontas disso:
 *
 * 1. Ele ENCONTRA o formulário — sem isso, abrir o menu seria só decoração.
 * 2. O crachá diz o NOME CERTO. O escopo do C-Level é igual ao do RH, e por
 *    isso a tela usa um booleano só para escolher entre quem premiar; mas
 *    escrever "Visão do RH" para quem é C-Level seria falso, e rótulo falso
 *    nesta tela já custou caro.
 */
describe('C-Level na aba de premiações', () => {
  beforeEach(() => {
    dados.premiacoes = []
    dados.rpcQuebrada = false
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ solicitacao: { id: 'p1' } })
  })

  it('encontra o formulário de pedir premiação, como o líder', async () => {
    visao.atual = 'cfo'
    const painel = await abrirPremiacoes()
    expect(await painel.findByRole('button', { name: /Enviar para o CFO/ })).toBeInTheDocument()
  })

  it('o crachá diz C-Level, e não "Visão do RH"', async () => {
    visao.atual = 'cfo'
    const painel = await abrirPremiacoes()
    expect(await painel.findByText('Visão do C-Level')).toBeInTheDocument()
    expect(painel.queryByText('Visão do RH')).toBeNull()
  })

  it('para o RH o crachá continua dizendo RH', async () => {
    visao.atual = 'rh'
    const painel = await abrirPremiacoes()
    expect(await painel.findByText('Visão do RH')).toBeInTheDocument()
  })

  it('escolhe entre todo mundo, e não só entre liderados — o escopo é o do RH', async () => {
    visao.atual = 'cfo'
    const painel = await abrirPremiacoes()
    expect(await painel.findByText(/Bruno de Outra Área/)).toBeInTheDocument()
  })
})

/*
 * O CRACHÁ DO CONSOLIDADO.
 *
 * O bloco aparece para `ehRh`, que é `rh || cfo` — o C-Level VÊ. O crachá
 * dizia "Acesso restrito ao RH", o que é falso. Antes isso passava despercebido
 * porque o C-Level nem abria a página; abrir o módulo para ele é o que põe a
 * mentira na tela.
 *
 * O teste pergunta pelo TEXTO do crachá, e não pela presença do bloco: é a
 * frase que promete uma coisa que o `ehRh` logo acima não cumpre.
 */
describe('o crachá do Consolidado promete o que entrega', () => {
  beforeEach(() => {
    dados.premiacoes = []
    dados.rpcQuebrada = false
    apiFetch.mockReset()
  })

  it('nomeia os quatro que o veem, e não só o RH', async () => {
    visao.atual = 'cfo'
    render(<PainelDestaques aba="destaques" />)
    expect(
      await screen.findByText('Acesso restrito ao RH, C-Level, CFO e Financeiro'),
    ).toBeInTheDocument()
    expect(screen.queryByText('Acesso restrito ao RH')).toBeNull()
  })

  it('o líder não alcança o Consolidado — ele lê só as próprias indicações', async () => {
    visao.atual = 'lider'
    render(<PainelDestaques aba="destaques" />)
    // Espera o painel pronto antes de afirmar a ausência: sem isto o caso
    // passaria pela tela ainda vazia, medindo nada.
    expect(await screen.findByText('Indicar destaque')).toBeInTheDocument()
    expect(screen.queryByText('Consolidado do RH')).toBeNull()
  })
})

/*
 * O CFO (a função `aprovador_financeiro`) EM DESTAQUES DO MÊS.
 *
 * Nesta base "C-Level" e "CFO" são coisas diferentes: o primeiro é o PAPEL
 * `cfo`, o segundo é a FUNÇÃO. Abrir o módulo para o papel não abriu para a
 * função, e abrir o gate da função sozinho não bastaria: medido em Postgres,
 * ela lia zero destaques e um perfil. Quem a faz enxergar é a 0069.
 *
 * Daqui se vê o outro lado: a tela tem de tratá-la com o MESMO escopo do RH e
 * do C-Level, e o crachá tem de dizer o nome dela — não "Visão do RH".
 *
 * A função `financeiro` entra pelo mesmo caminho (0101): ela tem os mesmos
 * acessos do CFO, e o crachá diz o nome DELA.
 */
describe.each([
  ['o CFO', 'aprovador_financeiro', 'Visão do CFO'],
  ['o Financeiro', 'financeiro', 'Visão do Financeiro'],
])('%s em Destaques do mês', (_rotulo, funcao, cracha) => {
  beforeEach(() => {
    visao.atual = funcao
    dados.premiacoes = []
    dados.rpcQuebrada = false
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ solicitacao: { id: 'p1' } })
  })

  it('encontra o formulário de pedir premiação', async () => {
    const painel = await abrirPremiacoes()
    expect(await painel.findByRole('button', { name: /Enviar para o CFO/ })).toBeInTheDocument()
  })

  it('escolhe entre todo mundo, e não só entre liderados', async () => {
    const painel = await abrirPremiacoes()
    expect(await painel.findByText(/Bruno de Outra Área/)).toBeInTheDocument()
  })

  it(`o crachá diz "${cracha}", e não "Visão do RH"`, async () => {
    const painel = await abrirPremiacoes()
    expect(await painel.findByText(cracha)).toBeInTheDocument()
    expect(painel.queryByText('Visão do RH')).toBeNull()
  })

  it('alcança o Consolidado, como o RH e o C-Level', async () => {
    render(<PainelDestaques aba="destaques" />)
    expect(await screen.findByText('Consolidado do RH')).toBeInTheDocument()
  })
})

/*
 * QUEM PEDIU A PREMIAÇÃO.
 *
 * A relação mostrava o beneficiário e escondia o solicitante, e os dois quase
 * nunca são a mesma pessoa: o líder pede para o liderado, o RH pede para o
 * time de outra área. Sem a coluna, a única leitura possível da tabela era
 * "alguém pediu isto" — e a fila do CFO (Financeiro) já nomeia quem pediu na
 * coluna "Solicitante", com o mesmo título e a mesma resolução de nome.
 *
 * No formulário o mesmo nome aparece PREENCHIDO, nunca perguntado: o servidor
 * tira `solicitante_id` do token, então um campo editável ali só serviria para
 * prometer um pedido em nome de outra pessoa que o backend recusaria depois.
 */
describe('quem solicita a premiação', () => {
  beforeEach(() => {
    visao.atual = 'lider'
    dados.premiacoes = []
    dados.rpcQuebrada = false
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ solicitacao: { id: 'p1' } })
  })

  /** Só o card do formulário — a tabela abaixo também diz "Solicitante". */
  async function abrirFormulario() {
    const aba = await abrirPremiacoes()
    const bloco = (await aba.findByText('Solicitar premiação')).closest('section')
    if (!(bloco instanceof HTMLElement)) throw new Error('bloco do formulário não montou')
    return within(bloco)
  }

  it('preenche o solicitante com o nome de quem está logado', async () => {
    const form = await abrirFormulario()
    await waitFor(() => expect(form.getByText('Solicitante')).toBeInTheDocument())
    expect(form.getByText('Eu Líder')).toBeInTheDocument()
  })

  it('diz de onde o nome veio, em vez de deixá-lo parecer digitado', async () => {
    const form = await abrirFormulario()
    expect(await form.findByText('via login')).toBeInTheDocument()
  })

  it('não oferece o solicitante como campo a preencher', async () => {
    // Quem grava `solicitante_id` é o servidor, a partir do token. Um campo
    // editável aqui prometeria um pedido em nome de outra pessoa.
    const form = await abrirFormulario()
    await waitFor(() => expect(form.getByText('Eu Líder')).toBeInTheDocument())
    expect(form.queryByLabelText(/^Solicitante/)).not.toBeInTheDocument()
  })

  it('mostra o nome do C-Level quando é ele quem pede', async () => {
    visao.atual = 'cfo'
    const form = await abrirFormulario()
    await waitFor(() => expect(form.getByText('Eu Líder')).toBeInTheDocument())
  })

  it('não manda o solicitante no corpo do pedido — quem o resolve é o servidor', async () => {
    const aba = await abrirPremiacoes()
    fireEvent.change(await aba.findByLabelText(/Colaborador premiado/), { target: { value: 'u2' } })
    fireEvent.change(aba.getByLabelText(/Observação/), { target: { value: 'Motivo.' } })
    fireEvent.click(aba.getByRole('button', { name: /Enviar para o CFO/ }))

    await waitFor(() => expect(apiFetch).toHaveBeenCalled())
    const corpo = JSON.parse((apiFetch.mock.calls[0][1] as { body: string }).body)
    expect(corpo).not.toHaveProperty('solicitante_id')
  })
})

describe('a coluna do solicitante na relação', () => {
  const base = {
    tipo: 'premiacao',
    equipe: null,
    setor: 'Comercial',
    valor: 250,
    motivo: 'pix_250',
    motivo_outro: null,
    status: 'aguardando_aprovacao',
    prazo_em: new Date(Date.now() + 40 * 3600000).toISOString(),
    decidido_por: null,
    decidido_em: null,
    justificativa_decisao: null,
    recebida_por: null,
    recebida_em: null,
    created_at: new Date().toISOString(),
  }

  beforeEach(() => {
    visao.atual = 'rh'
    dados.rpcQuebrada = false
    apiFetch.mockReset()
    dados.premiacoes = [
      { ...base, id: 's1', solicitante_id: 'u1', beneficiario_id: 'u2', observacao: 'Pedido do líder.' },
      { ...base, id: 's2', solicitante_id: 'u2', beneficiario_id: 'u3', observacao: 'Pedido da Ana.' },
    ]
  })

  it('mostra o nome de quem criou cada solicitação', async () => {
    const aba = await abrirPremiacoes()
    const tabela = within(await aba.findByRole('table'))
    const cabecalhos = tabela.getAllByRole('columnheader').map((c) => c.textContent)
    expect(cabecalhos).toContain('Solicitante')
    const coluna = cabecalhos.indexOf('Solicitante')

    // Célula a célula, e não por texto solto na tabela: "Ana Liderada" é
    // beneficiária de um pedido e solicitante do outro, e procurá-la no bloco
    // inteiro não distinguiria os dois papéis — que é justamente o que a
    // coluna nova existe para distinguir.
    const linhas = tabela.getAllByRole('row').slice(1)
    const quemPediu = linhas.map((l) => within(l).getAllByRole('cell')[coluna].textContent)
    expect(quemPediu).toEqual(['Eu Líder', 'Ana Liderada'])
  })

  it('escreve "—" onde o perfil de quem pediu não chegou, sem esconder a linha', async () => {
    // A policy de `profiles` não entrega a empresa inteira a todo mundo: um
    // solicitante fora do alcance de quem lê deixa o nome em branco, e some
    // com a premiação seria pior do que mostrá-la sem o nome.
    dados.premiacoes = [{ ...base, id: 's3', solicitante_id: 'u77', beneficiario_id: 'u2', observacao: 'De quem não conheço.' }]
    const aba = await abrirPremiacoes()
    const tabela = within(await aba.findByRole('table'))
    const linha = within(tabela.getAllByRole('row')[1])
    expect(linha.getByText('De quem não conheço.')).toBeInTheDocument()
    expect(linha.queryByText('u77')).not.toBeInTheDocument()
  })
})
