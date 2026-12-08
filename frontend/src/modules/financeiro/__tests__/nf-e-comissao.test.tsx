import { beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

/**
 * AS ABAS DE NOTA FISCAL (§6) E COMISSÃO (§5).
 *
 * Três coisas que estes testes existem para segurar:
 *
 * 1. A NF É SEMPRE DO PRÓPRIO USUÁRIO. Não há select de pessoa, e o corpo não
 *    manda `beneficiario_id` — o servidor o tira do token. Um campo aqui
 *    deixaria alguém emitir nota em nome de outra pessoa.
 * 2. A NF NÃO ENTRA NA FOLHA. Para o PJ ela É o pagamento mensal, que já está
 *    na base. A coluna "Folha" não aparece no histórico dela.
 * 3. A COMISSÃO É TUDO OU NADA, e os erros de planilha aparecem TODOS de uma
 *    vez, com o número da linha do Excel.
 */

const { visao, apiFetch, dados } = vi.hoisted(() => ({
  visao: { atual: 'colaborador' as string },
  apiFetch: vi.fn(),
  dados: { solicitacoes: [] as unknown[], importacoes: [] as unknown[] },
}))

const PERFIS = [
  { id: 'ueu', nome: 'Ana Prestadora', setor: 'Comercial' },
  // As duas de baixo só existem para os testes de ordenação: a NF é sempre do
  // próprio usuário, então na aba nunca há seletor de pessoa — mas o HISTÓRICO
  // do CFO junta as notas de todo mundo, e é ele que se ordena por colaborador.
  { id: 'u2', nome: 'Zuleica Souza', setor: 'Operações' },
  { id: 'u3', nome: 'Ângela Reis', setor: 'Almoxarifado' },
]

function consulta(tabela: string) {
  const passo: Record<string, unknown> = {
    select: () => passo,
    eq: () => passo,
    in: () => passo,
    order: () => passo,
    then: (ok: (r: { data: unknown[]; error: null }) => unknown) => {
      const data =
        // `prestadores_do_financeiro` é a RPC que o mapa de nomes usa QUANDO
        // quem olha tem a função financeiro — a policy de `profiles` não a
        // conhece, e sem a RPC a coluna de colaborador sairia vazia justamente
        // para quem precisa saber a quem está pagando. Devolve a mesma forma.
        tabela === 'profiles' || tabela === 'prestadores_do_financeiro'
          ? PERFIS
          : tabela === 'solicitacoes_financeiras'
            ? dados.solicitacoes
            : tabela === 'comissao_importacoes'
              ? dados.importacoes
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

async function abrir(aba: string) {
  render(<FinanceiroPage />)
  fireEvent.click(await screen.findByRole('button', { name: aba }))
}

describe('nota fiscal', () => {
  beforeEach(() => {
    visao.atual = 'colaborador'
    dados.solicitacoes = []
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ solicitacao: { id: 'nf1' } })
  })

  it('mostra o valor a emitir quando a folha do mês está fechada', async () => {
    // O número vem do servidor, que só o entrega DEPOIS de a folha fechar —
    // e é sempre o do próprio usuário. O campo já nasce preenchido com ele.
    apiFetch.mockImplementation((path: string) =>
      path === '/api/financeiro/minha-nf'
        ? Promise.resolve({ competencia: '2026-08-01', valor: 3500 })
        : Promise.resolve({ solicitacao: { id: 'nf1' } }),
    )
    await abrir('Nota Fiscal')
    expect(await screen.findByText(/valor a emitir/i)).toBeInTheDocument()
    expect(screen.getByText(/3\.500,00/)).toBeInTheDocument()
    expect(screen.getByText(/Folha de Agosto de 2026 fechada/)).toBeInTheDocument()
    // Já mascarado: ponto no milhar e vírgula nos centavos, como o campo mostra
    // o que a pessoa digita.
    expect(screen.getByLabelText(/Valor da NF/)).toHaveValue('3.500,00')
  })

  it('sem folha fechada, nenhum valor aparece — só o aviso de esperar', async () => {
    // Antes do fechamento a folha ainda muda; número que muda depois da nota
    // emitida é retrabalho. O prestador segue podendo digitar.
    apiFetch.mockImplementation((path: string) =>
      path === '/api/financeiro/minha-nf'
        ? Promise.resolve({ competencia: null, valor: null })
        : Promise.resolve({ solicitacao: { id: 'nf1' } }),
    )
    await abrir('Nota Fiscal')
    await screen.findByText(/quando o RH fechar a folha/i)
    expect(screen.queryByText(/fechada — valor a emitir/)).toBeNull()
    expect(screen.getByLabelText(/Valor da NF/)).toHaveValue('')
  })

  it('a rota do valor fora do ar não derruba a aba', async () => {
    // Netlify publica antes de a edge function subir: o 404 dessa janela não
    // pode quebrar o envio da nota, que sempre funcionou sem o valor.
    apiFetch.mockImplementation((path: string) =>
      path === '/api/financeiro/minha-nf'
        ? Promise.reject(new Error('Rota não encontrada'))
        : Promise.resolve({ solicitacao: { id: 'nf1' } }),
    )
    await abrir('Nota Fiscal')
    expect(await screen.findByLabelText(/Valor da NF/)).toHaveValue('')
  })

  it('a aba é de todo mundo — cada prestador manda a própria nota', async () => {
    for (const papel of ['colaborador', 'lider', 'rh', 'cfo', 'financeiro']) {
      visao.atual = papel
      const { unmount } = render(<FinanceiroPage />)
      expect(await screen.findByRole('button', { name: 'Nota Fiscal' })).toBeInTheDocument()
      unmount()
    }
  })

  it('mostra o próprio nome, sem select de pessoa', async () => {
    await abrir('Nota Fiscal')
    expect(await screen.findByText('Ana Prestadora')).toBeInTheDocument()
    expect(screen.queryByLabelText(/Emitente/)).toBeNull()
  })

  it('não manda beneficiario_id — quem o define é o token', async () => {
    await abrir('Nota Fiscal')
    fireEvent.change(await screen.findByLabelText(/Valor da NF/), { target: { value: '500000' } })
    fireEvent.change(screen.getByLabelText(/Arquivo da NF/), {
      target: { files: [new File(['x'], 'nf.pdf', { type: 'application/pdf' })] },
    })
    fireEvent.click(screen.getByRole('button', { name: /Enviar nota fiscal/ }))

    // A aba também consulta /minha-nf ao abrir; o envio é a chamada da rota
    // de notas, não necessariamente a primeira.
    const chamada = await waitFor(() => {
      const achada = apiFetch.mock.calls.find(([rota]) => rota === '/api/solicitacoes/notas-fiscais')
      expect(achada).toBeDefined()
      return achada as [string, { body: FormData }]
    })
    const corpo = chamada[1].body
    expect(corpo.get('beneficiario_id')).toBeNull()
    expect(corpo.get('tipo_nf')).toBe('servico_mensal')
  })

  it('recusa envio sem o arquivo da nota', async () => {
    await abrir('Nota Fiscal')
    fireEvent.change(await screen.findByLabelText(/Valor da NF/), { target: { value: '500000' } })
    fireEvent.click(screen.getByRole('button', { name: /Enviar nota fiscal/ }))
    expect(await screen.findByText(/Anexe o arquivo/)).toBeInTheDocument()
    // A consulta do /minha-nf ao abrir não conta: o que não pode sair é a nota.
    expect(apiFetch).not.toHaveBeenCalledWith('/api/solicitacoes/notas-fiscais', expect.anything())
  })

  it('oferece os quatro tipos do §6', async () => {
    await abrir('Nota Fiscal')
    const tipos = [...(await screen.findByLabelText(/Tipo da NF/)).querySelectorAll('option')].map(
      (o) => o.textContent,
    )
    expect(tipos).toEqual(['Prestação de serviço mensal', 'Diária', 'Comissão', 'Demais'])
  })

  it('o histórico da NF não tem coluna de folha', async () => {
    // Ela já está na base do PJ; uma coluna "Folha" aqui sugeriria um segundo
    // pagamento que não existe.
    dados.solicitacoes = [
      {
        id: 'nf1',
        tipo: 'nota_fiscal',
        solicitante_id: 'ueu',
        beneficiario_id: 'ueu',
        equipe: null,
        setor: 'Comercial',
        valor: 5000,
        motivo: 'servico_mensal',
        motivo_outro: null,
        observacao: null,
        status: 'aguardando_aprovacao',
        prazo_em: new Date(Date.now() + 40 * 3600000).toISOString(),
        decidido_por: null,
        decidido_em: null,
        justificativa_decisao: null,
        recebida_por: null,
        recebida_em: null,
        created_at: '2026-08-12T10:00:00.000Z',
        data_ocorrencia: null,
        categoria: null,
        contexto: null,
        comprovante_path: 'ueu/nf.pdf',
        comprovante_nome: 'nf.pdf',
        competencia_folha: null,
      },
    ]
    await abrir('Nota Fiscal')
    const tabela = within(await screen.findByRole('table'))
    // O motivo mora atrás do botão desde que a coluna deixou de empilhar
    // rótulo + observação — a tabela da NF é o mesmo `HistoricoSolicitacoes`.
    expect(tabela.getByRole('button', { name: 'Ver motivo' })).toBeInTheDocument()
    expect(tabela.queryByText('Prestação de serviço mensal')).toBeNull()
    expect(tabela.queryByRole('columnheader', { name: 'Folha' })).not.toBeInTheDocument()
    /*
     * A COLUNA CHAMA "Ações", e não mais "Comprovante".
     *
     * A aba da NF passa `comEdicao` sem condição, e o cabeçalho é
     * `comEdicao ? 'Ações' : 'Comprovante'` — ela ganhou o botão Editar ao lado
     * do comprovante. Não depende de papel: é sempre "Ações" aqui. O nome antigo
     * ficou neste teste depois do rename e deixou a suíte vermelha.
     */
    expect(tabela.getByRole('columnheader', { name: 'Ações' })).toBeInTheDocument()
    expect(tabela.getByRole('button', { name: /Editar/ })).toBeInTheDocument()
  })
})

/**
 * O CABEÇALHO QUE ORDENA A TABELA DE NOTAS FISCAIS.
 *
 * É o mesmo `HistoricoSolicitacoes` das Diárias, com a mesma régua por coluna:
 * texto por `localeCompare('pt-BR')`, valor por NÚMERO (senão R$ 1.000 viria
 * antes de R$ 90, já que a tela mostra os dois formatados) e data pelo ISO, que
 * se compara como texto. O que estes testes seguram não é a régua — ela já tem
 * teste próprio em `ordenacao-do-historico.test.ts` — é o fato de esta tabela
 * TER passado a usá-la, e sem arrastar junto o campo de busca.
 */
describe('a tabela de notas fiscais ordena pelo cabeçalho', () => {
  function nf(over: Record<string, unknown> = {}) {
    return {
      id: 'nf1',
      tipo: 'nota_fiscal',
      solicitante_id: 'ueu',
      beneficiario_id: 'ueu',
      equipe: null,
      setor: 'Comercial',
      valor: 5000,
      motivo: 'servico_mensal',
      motivo_outro: null,
      observacao: null,
      status: 'aguardando_aprovacao',
      prazo_em: new Date(Date.now() + 40 * 3600000).toISOString(),
      decidido_por: null,
      decidido_em: null,
      justificativa_decisao: null,
      recebida_por: null,
      recebida_em: null,
      created_at: '2026-08-12T10:00:00.000Z',
      data_ocorrencia: null,
      categoria: null,
      contexto: null,
      comprovante_path: 'ueu/nf.pdf',
      comprovante_nome: 'nf.pdf',
      competencia_folha: null,
      ...over,
    }
  }

  /** A primeira célula de cada linha, na ordem em que a tabela as desenha. */
  function nomes(): string[] {
    const linhas = within(screen.getByRole('table')).getAllByRole('row').slice(1)
    return linhas.map((l) => within(l).getAllByRole('cell')[0].textContent ?? '')
  }

  async function abrirNf() {
    // O CFO vê o histórico inteiro; o colaborador só veria a própria nota, e
    // uma lista de uma linha não prova ordenação nenhuma.
    visao.atual = 'cfo'
    await abrir('Nota Fiscal')
    return within(await screen.findByRole('table'))
  }

  beforeEach(() => {
    dados.solicitacoes = [
      nf({ id: 'a', beneficiario_id: 'ueu', setor: 'Comercial', valor: 900, created_at: '2026-08-12T10:00:00.000Z' }),
      nf({ id: 'b', beneficiario_id: 'u2', setor: 'Operações', valor: 1000, created_at: '2026-06-02T10:00:00.000Z' }),
      nf({ id: 'c', beneficiario_id: 'u3', setor: 'Almoxarifado', valor: 200, created_at: '2026-09-30T10:00:00.000Z' }),
    ]
  })

  it('as seis colunas de dado viram botão; comprovante, não', async () => {
    const tabela = await abrirNf()
    for (const rotulo of ['Colaborador', 'Setor', 'Motivo', 'Valor', 'Data', 'Status']) {
      expect(tabela.getByRole('button', { name: rotulo })).toBeInTheDocument()
    }
    expect(tabela.queryByRole('button', { name: 'Comprovante' })).toBeNull()
  })

  it('mantém a ordem do servidor enquanto ninguém clica', async () => {
    await abrirNf()
    expect(nomes()).toEqual(['Ana Prestadora', 'Zuleica Souza', 'Ângela Reis'])
  })

  it('colaborador e setor saem em ordem alfabética, com acento no lugar certo', async () => {
    // "Ângela" ao lado de "Ana", e não depois de "Zuleica" — é
    // `localeCompare('pt-BR')`, não o `<` de code point.
    const tabela = await abrirNf()
    fireEvent.click(tabela.getByRole('button', { name: 'Colaborador' }))
    expect(nomes()).toEqual(['Ana Prestadora', 'Ângela Reis', 'Zuleica Souza'])

    fireEvent.click(tabela.getByRole('button', { name: 'Setor' }))
    // Almoxarifado, Comercial, Operações.
    expect(nomes()).toEqual(['Ângela Reis', 'Ana Prestadora', 'Zuleica Souza'])
  })

  it('valor compara NÚMERO — R$ 200 antes de R$ 1.000, e o inverso no 2º clique', async () => {
    const tabela = await abrirNf()
    const clicar = () => fireEvent.click(tabela.getByRole('button', { name: 'Valor' }))
    clicar()
    expect(nomes()).toEqual(['Ângela Reis', 'Ana Prestadora', 'Zuleica Souza'])
    clicar()
    expect(nomes()).toEqual(['Zuleica Souza', 'Ana Prestadora', 'Ângela Reis'])
  })

  it('data vai do mais antigo ao mais recente, e o 2º clique inverte', async () => {
    const tabela = await abrirNf()
    const clicar = () => fireEvent.click(tabela.getByRole('button', { name: 'Data' }))
    clicar()
    expect(nomes()).toEqual(['Zuleica Souza', 'Ana Prestadora', 'Ângela Reis'])
    clicar()
    expect(nomes()).toEqual(['Ângela Reis', 'Ana Prestadora', 'Zuleica Souza'])
  })

  it('clicar noutra coluna troca a ordem inteira e recomeça em crescente', async () => {
    const tabela = await abrirNf()
    const valor = () => fireEvent.click(tabela.getByRole('button', { name: 'Valor' }))
    valor()
    valor() // decrescente
    fireEvent.click(tabela.getByRole('button', { name: 'Setor' }))
    expect(tabela.getByRole('columnheader', { name: 'Setor' })).toHaveAttribute(
      'aria-sort',
      'ascending',
    )
    expect(tabela.getByRole('columnheader', { name: 'Valor' })).toHaveAttribute('aria-sort', 'none')
  })

  it('a coluna ordenada se marca no cabeçalho, e já não tinge a coluna', async () => {
    /*
     * `ord-ativa` FICA, `col-ordenada` SAI, e a diferença é o que cada uma faz.
     *
     * A primeira marca QUAL cabeçalho comanda a ordem — informação que o clique
     * ainda produz, e que o `aria-sort` do <th> conta a quem usa leitor de tela.
     * A segunda tingia a coluna inteira, e existia para ligá-la ao campo de
     * busca que aquele cabeçalho alimentava. Esse elo acabou: quem escolhe onde
     * a busca procura é o dropdown da pílula.
     *
     * Sem `data-acento` nenhum, o destaque que resta é neutro — as variáveis de
     * cor estão zeradas em `.fin-sem-cor`, na raiz da aba.
     */
    const tabela = await abrirNf()
    fireEvent.click(tabela.getByRole('button', { name: 'Valor' }))

    const cabecalho = tabela.getByRole('columnheader', { name: 'Valor' })
    expect(cabecalho.className).toContain('ord-ativa')

    // Quarta coluna: não acende mais, e mantém o `.num` — sem ele a coluna de
    // dinheiro perde o alinhamento de dígitos.
    const primeira = tabela.getAllByRole('row')[1]
    const celula = within(primeira).getAllByRole('cell')[3]
    expect(celula.className).not.toContain('col-ordenada')
    expect(celula.className).toContain('num')
    expect(celula).not.toHaveAttribute('data-acento')
  })

  /*
   * A BARRA DE BUSCA, acima da tabela.
   *
   * A mesma do histórico de Diárias — mesmo `.busca-campo`, mesma regra de
   * "procura na coluna que ordena". O que se fixa aqui é o vínculo entre as
   * duas coisas: o cabeçalho clicado troca ONDE se procura E a cor do campo, e
   * é essa cor que diz, sem legenda nenhuma, em que coluna a busca está.
   */
  it('a busca começa procurando por colaborador, sem ninguém escolher nada', async () => {
    await abrirNf()
    expect(screen.getByRole('searchbox')).toHaveAttribute(
      'aria-label',
      'Pesquisar por colaborador',
    )
  })

  it('filtra a tabela pelo que foi digitado', async () => {
    await abrirNf()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zul' } })
    expect(nomes()).toEqual(['Zuleica Souza'])
  })

  it('ignora acento e caixa — "angela" acha "Ângela"', async () => {
    await abrirNf()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ANGELA' } })
    expect(nomes()).toEqual(['Ângela Reis'])
  })

  /** O dropdown de coluna da pílula — quem escolhe onde a busca procura. */
  function seletorDeColuna(): HTMLSelectElement {
    return screen.getByRole('combobox', {
      name: 'Coluna onde pesquisar',
    }) as HTMLSelectElement
  }

  it('a busca passa a valer na coluna escolhida no dropdown', async () => {
    await abrirNf()
    fireEvent.change(seletorDeColuna(), { target: { value: 'setor' } })
    expect(screen.getByRole('searchbox')).toHaveAttribute('aria-label', 'Pesquisar por setor')
    // "zul" é nome, não é setor de ninguém: na coluna nova não acha nada.
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zul' } })
    expect(screen.getByText(/Nada encontrado em setor/)).toBeInTheDocument()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'almox' } })
    expect(nomes()).toEqual(['Ângela Reis'])
  })

  it('o clique no cabeçalho ordena sem mexer na coluna da busca', async () => {
    // O desacoplamento, do lado da NF: ordenar por Valor era o preço de querer
    // procurar em Valor, e não é mais.
    const tabela = await abrirNf()
    fireEvent.click(tabela.getByRole('button', { name: 'Valor' }))
    expect(screen.getByRole('searchbox')).toHaveAttribute(
      'aria-label',
      'Pesquisar por colaborador',
    )
  })

  it('procura o dinheiro COMO A TELA O ESCREVE', async () => {
    // Quem digita está lendo "R$ 1.000,00" — o ponto de milhar incluído. E o
    // espaço do teclado tem que achar o espaço NÃO-QUEBRÁVEL que o
    // `formatarBRL` põe depois do "R$".
    await abrirNf()
    fireEvent.change(seletorDeColuna(), { target: { value: 'valor' } })
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'R$ 1.000' } })
    expect(nomes()).toEqual(['Zuleica Souza'])
  })

  it('a pílula é uma só e não veste cor de coluna nenhuma', async () => {
    // Era um `data-acento` no `.busca-coluna`, que o CSS lia para trocar borda
    // e fundo do campo junto com a cor do cabeçalho. A moldura mudou de nome
    // com a mudança de mecanismo, e não carrega mais atributo de cor.
    const tabela = await abrirNf()
    const pilula = screen.getByRole('searchbox').closest('.busca-pilula')
    expect(pilula).not.toBeNull()
    expect(pilula).not.toHaveAttribute('data-acento')
    fireEvent.click(tabela.getByRole('button', { name: 'Valor' }))
    expect(pilula).not.toHaveAttribute('data-acento')
  })

  it('lista vazia e busca sem resultado dizem coisas diferentes', async () => {
    await abrirNf()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ninguém' } })
    expect(screen.getByText(/Nada encontrado em colaborador/)).toBeInTheDocument()
    expect(screen.queryByText('Nenhum registro.')).toBeNull()
  })
})

/*
 * OS TESTES DA ABA COMISSÃO SAÍRAM COM ELA (0108).
 *
 * Eram três describes — quem alcançava a aba, a importação da planilha
 * (multipart, erros por linha) e o histórico de importações (listar, baixar,
 * desfazer). A tela de importar saiu do portal: comissão passou a ser lançada à
 * mão e aprovada, como sétimo tipo de solicitação.
 *
 * O QUE MEDE A COMISSÃO AGORA está em `comissao-lancada-e-aprovada.test.tsx`: o
 * lançamento, as três opções de aprovação e a entrada na folha. O nome deste
 * arquivo ficou — renomeá-lo moveria 48 casos de nota fiscal que nada têm a ver
 * com a mudança.
 */


describe('anexar arquivo tem cara de botão', () => {
  beforeEach(() => {
    visao.atual = 'financeiro'
    dados.solicitacoes = []
    dados.importacoes = []
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ solicitacao: { id: 'nf1' } })
  })

  it('a nota fiscal se anexa por um botão, e não por texto cinza', async () => {
    await abrir('Nota Fiscal')
    expect(await screen.findByRole('button', { name: /Escolher nota/ })).toBeInTheDocument()
  })

  it('o campo nativo continua existindo, escondido, para o formulário e o leitor de tela', async () => {
    const { container } = render(<FinanceiroPage />)
    fireEvent.click(await screen.findByRole('button', { name: 'Nota Fiscal' }))
    const nativo = container.querySelector<HTMLInputElement>('#nf-arquivo')
    expect(nativo).not.toBeNull()
    expect(nativo!.type).toBe('file')
    expect(nativo!.hidden).toBe(true)
  })

  it('diz que nada foi anexado ainda, em vez de deixar o espaço mudo', async () => {
    await abrir('Nota Fiscal')
    expect(await screen.findByText('Nenhuma nota')).toBeInTheDocument()
  })
})

/**
 * A NOTA FISCAL SAIU DA FILA DE APROVAÇÃO (0077).
 *
 * Ela nunca foi decisão do CFO — é uma cobrança do prestador, e o que a empresa
 * registra sobre ela é se o pagamento saiu. Enquanto entrava na aba Aprovações,
 * a mesa de quem assina mostrava dezenas de linhas que ninguém ia assinar, e a
 * fila deixava de responder "o que falta decidir?".
 *
 * O que estes testes seguram:
 *
 * 1. As duas tabelas da aba Aprovações NÃO listam nota fiscal — nem a fila, nem
 *    o decidido.
 * 2. O status da nota é editável pela própria célula, e as opções são DUAS:
 *    "Aguardando" e "Pago". Aprovar e reprovar não são etapas dela.
 * 3. A mudança é um PATCH e um clique — sem motivo, sem segundo passo.
 * 4. Quem não opera pagamento continua vendo um chip parado.
 */

/**
 * A chamada à rota pedida, entre as que o `apiFetch` recebeu.
 *
 * Existe porque a aba de NF pede `/api/financeiro/minha-nf` ao montar: a
 * primeira chamada nunca é a do teste, e `mock.calls[0]` compararia a rota
 * errada — passando ou falhando por motivo nenhum.
 */
function chamada(rota: string): [string, { method?: string; body?: string }] | undefined {
  return apiFetch.mock.calls.find((c) => c[0] === rota) as
    | [string, { method?: string; body?: string }]
    | undefined
}

/** Nenhuma escrita em solicitações — o `/minha-nf` da montagem não conta. */
function nadaEscrito(): boolean {
  return !apiFetch.mock.calls.some((c) => String(c[0]).startsWith('/api/solicitacoes'))
}

/** A nota fiscal padrão dos testes abaixo — a mesma forma do `nf()` acima. */
function notaFiscal(over: Record<string, unknown> = {}) {
  return {
    id: 'nf1',
    tipo: 'nota_fiscal',
    solicitante_id: 'ueu',
    beneficiario_id: 'ueu',
    equipe: null,
    setor: 'Comercial',
    valor: 5000,
    motivo: 'servico_mensal',
    motivo_outro: null,
    observacao: null,
    status: 'aguardando_aprovacao',
    prazo_em: new Date(Date.now() + 40 * 3600000).toISOString(),
    decidido_por: null,
    decidido_em: null,
    justificativa_decisao: null,
    recebida_por: null,
    recebida_em: null,
    created_at: '2026-08-12T10:00:00.000Z',
    data_ocorrencia: null,
    categoria: null,
    contexto: null,
    comprovante_path: 'ueu/nf.pdf',
    comprovante_nome: 'nf.pdf',
    competencia_folha: null,
    excluida_em: null,
    excluida_por: null,
    ...over,
  }
}

describe('a nota fiscal também entra na aba Histórico (29/10/2026)', () => {
  beforeEach(() => {
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ solicitacao: { id: 'nf1' } })
    dados.solicitacoes = [notaFiscal()]
  })

  it('aparece no histórico, com o status e o valor dela', async () => {
    // Até 29/10/2026 a nota ficava de fora: não é decisão do CFO. Pedido do
    // dono do sistema: o Histórico contabiliza TODAS as tabelas do Financeiro,
    // e a nota entra com o status da aba dela ("Aguardando"), sem sair de lá.
    visao.atual = 'cfo'
    await abrir('Histórico')
    const tabela = within(await screen.findByRole('table'))
    expect(await tabela.findByText('R$ 5.000,00')).toBeInTheDocument()
    expect(tabela.getByText('Aguardando')).toBeInTheDocument()
    expect(screen.queryByText(/Nenhuma solicitação no histórico/)).toBeNull()
  })

  it('mas continua inteira na aba dela', async () => {
    visao.atual = 'cfo'
    await abrir('Nota Fiscal')
    const tabela = within(await screen.findByRole('table'))
    // A linha está lá; o motivo dela se lê pelo botão da coluna.
    fireEvent.click(tabela.getByRole('button', { name: 'Ver motivo' }))
    const modal = within(await screen.findByRole('dialog'))
    expect(modal.getByText('Prestação de serviço mensal')).toBeInTheDocument()
  })
})

describe('o status da nota fiscal: pago ou reprovado, sem a mesa do CFO (05/11/2026)', () => {
  /*
   * A COLUNA DE SITUAÇÃO DA NOTA PERDEU A ETAPA DO CFO, a pedido do dono do
   * sistema: "remova a opção do status de edição do CFO e deixe somente a
   * opção pago e recusado, sendo possível reverter a ação". O chip continua
   * sendo o do fluxo em etapas, com a nota traduzida por `etapasDaNota`:
   * Aguardando pagamento → Pago ou Reprovado, e os dois finais se trocam.
   * Só o Financeiro decide. A régua de verdade é `alterarStatusDaNota`.
   *
   * A pílula ganhou junto os filtros de data, valor e status; o seletor de mês
   * saiu, porque o filtro de data já oferece os meses das linhas.
   */
  beforeEach(() => {
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ solicitacao: { id: 'nf1' } })
    dados.solicitacoes = [notaFiscal()]
    visao.atual = 'financeiro'
  })

  const gatilho = () => screen.queryByRole('button', { name: /^Status de Ana Prestadora/ })

  async function abrirMenuDaNota() {
    await abrir('Nota Fiscal')
    const g = await screen.findByRole('button', { name: /^Status de Ana Prestadora/ })
    fireEvent.click(g)
    return g
  }

  /** O que o menu aberto lista, na ordem — o status atual vem primeiro, com o check. */
  const itensDoMenu = () => screen.getAllByRole('menuitem').map((m) => m.textContent?.trim())

  /** O corpo do PATCH de status da nota, quando ele sair. */
  async function corpoDoPatch() {
    await waitFor(() => expect(chamada('/api/solicitacoes/nf1/status')).toBeDefined())
    const opcoes = chamada('/api/solicitacoes/nf1/status')![1]
    expect(opcoes.method).toBe('PATCH')
    return JSON.parse(opcoes.body!) as Record<string, unknown>
  }

  it('a célula lê "Aguardando pagamento" — não há mais mesa do CFO', async () => {
    await abrir('Nota Fiscal')
    const tabela = within(await screen.findByRole('table'))
    expect(tabela.getByText('Aguardando pagamento')).toBeInTheDocument()
    expect(tabela.queryByText('Aguardando CFO')).toBeNull()
    expect(tabela.queryByText('Aguardando')).toBeNull()
  })

  it('a nota que o CFO aprovou antes da mudança também lê "Aguardando pagamento"', async () => {
    dados.solicitacoes = [notaFiscal({ status: 'aprovada', competencia_folha: '2026-08-01' })]
    await abrir('Nota Fiscal')
    const tabela = within(await screen.findByRole('table'))
    expect(tabela.getByText('Aguardando pagamento')).toBeInTheDocument()
    expect(tabela.queryByText('Pagar')).toBeNull()
  })

  it('a pílula tem data, valor e status — e o status lista só os três estados da nota', async () => {
    await abrir('Nota Fiscal')
    await screen.findByRole('table')
    const p = document.querySelector('.busca-pilula') as HTMLElement
    expect(within(p).getByRole('combobox', { name: /filtrar por data/i })).toBeInTheDocument()
    expect(within(p).getByRole('combobox', { name: /filtrar por status/i })).toBeInTheDocument()
    expect(within(p).getByRole('button', { name: /ordenar por valor/i })).toBeInTheDocument()
    expect(within(p).queryByRole('combobox', { name: 'Filtrar por mês' })).toBeNull()
    const rotulos = within(within(p).getByRole('combobox', { name: /filtrar por status/i }))
      .getAllByRole('option')
      .map((o) => o.textContent)
    expect(rotulos).toEqual(['Qualquer status', 'Aguardando pagamento', 'Pago', 'Reprovado'])
  })

  it('o menu da nota que aguarda oferece "Pago" e "Reprovado" — nem Aprovar, nem Pagar', async () => {
    await abrirMenuDaNota()
    expect(screen.getByRole('menuitem', { name: 'Pago' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'Reprovado' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Aprovar' })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: 'Reprovar' })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: 'Pagar' })).toBeNull()
  })

  it('o Financeiro paga num clique: PATCH com paga, sem motivo e sem etapa no meio', async () => {
    await abrirMenuDaNota()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Pago' }))
    expect(await corpoDoPatch()).toEqual({ status: 'paga' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('reprovar a nota que aguarda pede o motivo, e o PATCH leva reprovada com a justificativa', async () => {
    await abrirMenuDaNota()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Reprovado' }))
    const modal = within(await screen.findByRole('dialog'))
    // Sem motivo não sai nada: quem é negado tem direito a saber por quê.
    fireEvent.click(modal.getByRole('button', { name: /Confirmar reprovação/ }))
    expect(await modal.findByText(/Explique o motivo/)).toBeInTheDocument()
    expect(chamada('/api/solicitacoes/nf1/status')).toBeUndefined()
    fireEvent.change(modal.getByRole('textbox'), { target: { value: 'CNPJ divergente.' } })
    fireEvent.click(modal.getByRole('button', { name: /Confirmar reprovação/ }))
    expect(await corpoDoPatch()).toEqual({ status: 'reprovada', justificativa: 'CNPJ divergente.' })
  })

  it('a paga lê "Pago" e volta a reprovada com um clique', async () => {
    dados.solicitacoes = [notaFiscal({ status: 'paga', competencia_folha: '2026-08-01' })]
    const g = await abrirMenuDaNota()
    expect(g).toHaveTextContent('Pago')
    // O "Pago" do menu é o status ATUAL (abre o menu e não grava nada); a única
    // saída oferecida é o outro lado.
    expect(itensDoMenu()).toEqual(['Pago', 'Reprovado', 'Excluir'])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Reprovado' }))
    expect(await corpoDoPatch()).toEqual({ status: 'reprovada' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('a reprovada lê "Reprovado" e volta a paga com um clique — mesmo sem carimbo do CFO', async () => {
    // No reembolso a reprovada sem `competencia_folha` não volta a paga (faltaria
    // a assinatura do CFO). Na nota a assinatura dele deixou de existir.
    dados.solicitacoes = [notaFiscal({ status: 'reprovada', competencia_folha: null })]
    const g = await abrirMenuDaNota()
    expect(g).toHaveTextContent('Reprovado')
    expect(itensDoMenu()).toEqual(['Reprovado', 'Pago', 'Excluir'])
    fireEvent.click(screen.getByRole('menuitem', { name: 'Pago' }))
    expect(await corpoDoPatch()).toEqual({ status: 'paga' })
  })

  it('o CFO e o C-Level só leem: o menu deles abre só pelo Excluir', async () => {
    const atual: Record<string, string> = {
      aguardando_aprovacao: 'Aguardando pagamento',
      paga: 'Pago',
      reprovada: 'Reprovado',
    }
    for (const status of Object.keys(atual)) {
      for (const quem of ['aprovador_financeiro', 'cfo']) {
        dados.solicitacoes = [notaFiscal({ status })]
        visao.atual = quem
        await abrir('Nota Fiscal')
        const g = await screen.findByRole('button', { name: /^Status de Ana Prestadora/ })
        fireEvent.click(g)
        // Só o status atual (que não grava nada) e o Excluir: nenhuma decisão.
        expect(itensDoMenu()).toEqual([atual[status], 'Excluir'])
        cleanup()
      }
    }
  })

  it('o prestador vê um chip parado — a própria nota ele não decide', async () => {
    visao.atual = 'colaborador'
    await abrir('Nota Fiscal')
    await within(await screen.findByRole('table')).findByText('Aguardando pagamento')
    expect(gatilho()).toBeNull()
  })
})

describe('a máscara de dinheiro no valor da nota', () => {
  /*
   * O CAMPO ERA TEXTO LIVRE, e o envio fazia `Number(valor.replace(',', '.'))`.
   *
   * O placeholder dizia "Ex.: 5.000,00" e esse exemplo NÃO FUNCIONAVA: o
   * `replace` troca só a primeira ocorrência, '5.000,00' virava '5.000.00', o
   * `Number` dava NaN e o prestador lia "Informe o valor da nota." com o valor
   * preenchido na frente dele. Quem escrevia '5.000' — o milhar como se
   * escreve — mandava R$ 5,00 sem erro nenhum.
   *
   * É o mesmo `InputMoeda` da ficha, do convite e do mínimo garantido: uma
   * máscara de dinheiro só no portal. O que entra e sai dele é o decimal
   * canônico ('5000.00'), e o que a pessoa vê é '5.000,00'.
   */
  beforeEach(() => {
    visao.atual = 'colaborador'
    dados.solicitacoes = []
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ solicitacao: { id: 'nf1' } })
  })

  function campo() {
    return screen.getByLabelText(/Valor da NF/) as HTMLInputElement
  }

  /** Digita um caractere por vez, como o prestador digita. */
  function digitar(teclas: string) {
    for (const tecla of teclas) {
      const el = campo()
      fireEvent.change(el, { target: { value: el.value + tecla } })
    }
  }

  /** Preenche o arquivo e manda; devolve o FormData que saiu. */
  async function enviar() {
    fireEvent.change(screen.getByLabelText(/Arquivo da NF/), {
      target: { files: [new File(['x'], 'nf.pdf', { type: 'application/pdf' })] },
    })
    fireEvent.click(screen.getByRole('button', { name: /Enviar nota fiscal/ }))
    return await waitFor(() => {
      const achada = apiFetch.mock.calls.find(([r]) => r === '/api/solicitacoes/notas-fiscais')
      expect(achada).toBeDefined()
      return (achada as [string, { body: FormData }])[1].body
    })
  }

  it('os centavos entram primeiro e cada tecla empurra o número para a esquerda', async () => {
    await abrir('Nota Fiscal')
    await screen.findByLabelText(/Valor da NF/)
    digitar('5')
    expect(campo().value).toBe('0,05')
    digitar('0')
    expect(campo().value).toBe('0,50')
    digitar('0000')
    expect(campo().value).toBe('5.000,00')
  })

  it('o ponto de milhar aparece a partir da quarta casa de real', async () => {
    await abrir('Nota Fiscal')
    await screen.findByLabelText(/Valor da NF/)
    digitar('99999')
    expect(campo().value).toBe('999,99')
    digitar('9')
    expect(campo().value).toBe('9.999,99')
  })

  it('os centavos digitados chegam ao servidor — não só os reais', async () => {
    await abrir('Nota Fiscal')
    await screen.findByLabelText(/Valor da NF/)
    digitar('350050')
    expect(campo().value).toBe('3.500,50')
    expect((await enviar()).get('valor')).toBe('3500.5')
  })

  it('o que sai é o número, e nunca o texto com ponto e vírgula', async () => {
    // O bug que a máscara fecha: '5.000,00' em texto livre era NaN no envio.
    await abrir('Nota Fiscal')
    await screen.findByLabelText(/Valor da NF/)
    digitar('500000')
    expect((await enviar()).get('valor')).toBe('5000')
  })

  it('o campo não aceita letra nem um segundo separador', async () => {
    await abrir('Nota Fiscal')
    await screen.findByLabelText(/Valor da NF/)
    digitar('12a,b.50')
    // Entraram só os quatro dígitos (1, 2, 5, 0); a pontuação é a que a máscara
    // desenha, e não a que a pessoa teclou.
    expect(campo().value).toBe('12,50')
  })

  it('colar "R$ 5.000,00" vale cinco mil, e não cinquenta reais', async () => {
    // Colar de planilha e de e-mail é o caminho normal aqui: o valor a emitir
    // chega por mensagem. Ler o decimal colado como centavos erraria 100×.
    await abrir('Nota Fiscal')
    const el = await screen.findByLabelText(/Valor da NF/)
    fireEvent.paste(el, { clipboardData: { getData: () => 'R$ 5.000,00' } })
    expect(campo().value).toBe('5.000,00')
  })

  it('o valor que a folha sugere já chega mascarado e é editável', async () => {
    apiFetch.mockImplementation((path: string) =>
      path === '/api/financeiro/minha-nf'
        ? Promise.resolve({ competencia: '2026-08-01', valor: 3500.5 })
        : Promise.resolve({ solicitacao: { id: 'nf1' } }),
    )
    await abrir('Nota Fiscal')
    await waitFor(() => expect(campo().value).toBe('3.500,50'))
    // Editável: uma tecla a mais empurra a casa, como em qualquer campo de
    // dinheiro — o número da folha é sugestão, não imposição.
    digitar('0')
    expect(campo().value).toBe('35.005,00')
  })

  it('o campo nasce vazio, e não com 0,00 por cima do placeholder', async () => {
    await abrir('Nota Fiscal')
    expect(await screen.findByLabelText(/Valor da NF/)).toHaveValue('')
  })

  it('campo vazio continua recusando o envio', async () => {
    await abrir('Nota Fiscal')
    await screen.findByLabelText(/Valor da NF/)
    fireEvent.click(screen.getByRole('button', { name: /Enviar nota fiscal/ }))
    expect(await screen.findByText(/Informe o valor da nota/)).toBeInTheDocument()
  })
})

describe('excluir a nota pela célula de status', () => {
  /*
   * A EXCLUSÃO VOLTOU, E SÓ NA NOTA FISCAL — como ITEM DO MENU DE STATUS, não
   * como coluna de lixeira.
   *
   * A coluna saiu das três abas do histórico (o `HistoricoSolicitacoes` é um
   * só) e continua fora de Diárias e Reembolsos — ver o teste gêmeo em
   * `reembolsos-e-diarias.test.tsx`, que cobra o menu da diária SEM o item. Na
   * nota ela voltou porque a nota é a única que não passa por aprovação: o que
   * se faz com uma nota errada não é reprovar, é tirar da lista.
   *
   * A exclusão é LÓGICA no servidor (carimba `excluida_em`; a trilha de
   * `solicitacoes_eventos` tem cascade e trigger que recusa DELETE físico), mas
   * não há como desfazer pela tela — daí a confirmação.
   */
  beforeEach(() => {
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ solicitacao: { id: 'nf1' } })
    dados.solicitacoes = [notaFiscal()]
    visao.atual = 'financeiro'
  })

  /** Abre o menu de status da única linha — o chip do fluxo em etapas. */
  async function abrirMenu() {
    await abrir('Nota Fiscal')
    fireEvent.click(await screen.findByRole('button', { name: /^Status de Ana Prestadora/ }))
  }

  /** O DELETE da nota, se saiu. */
  function deleteDaNota() {
    return apiFetch.mock.calls.find(
      ([rota, opcoes]) =>
        rota === '/api/solicitacoes/nf1' &&
        (opcoes as { method?: string } | undefined)?.method === 'DELETE',
    )
  }

  it('o menu oferece excluir, abaixo do status atual', async () => {
    // O chip é o do fluxo em etapas; desde 05/11/2026 a espera da nota se chama
    // "Aguardando pagamento", e o Excluir vem abaixo das decisões do Financeiro.
    await abrirMenu()
    expect(screen.getByRole('menuitem', { name: /Excluir/i })).toBeEnabled()
    expect(screen.getByRole('menuitem', { name: 'Aguardando pagamento' })).toBeInTheDocument()
  })

  it('o clique no item NÃO exclui — abre a confirmação', async () => {
    // Um item de menu que apaga no clique apaga por engano: o menu abre embaixo
    // do cursor, e a lista de notas é longa.
    await abrirMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: /Excluir/i }))
    expect(await screen.findByRole('dialog', { name: /Excluir registro/i })).toBeInTheDocument()
    expect(deleteDaNota()).toBeUndefined()
  })

  it('a confirmação diz de quem e de quanto é a nota que vai sumir', async () => {
    // "Excluir este registro?" sem nome e sem valor transforma a confirmação em
    // obstáculo: a pessoa confirma sem ler.
    await abrirMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: /Excluir/i }))
    const modal = within(await screen.findByRole('dialog', { name: /Excluir registro/i }))
    expect(modal.getByText(/Ana Prestadora/)).toBeInTheDocument()
    expect(modal.getByText(/5\.000,00/)).toBeInTheDocument()
  })

  it('confirmar manda o DELETE da nota', async () => {
    await abrirMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: /Excluir/i }))
    const modal = within(await screen.findByRole('dialog', { name: /Excluir registro/i }))
    fireEvent.click(modal.getByRole('button', { name: /^Excluir/i }))
    await waitFor(() => expect(deleteDaNota()).toBeDefined())
  })

  it('cancelar não manda nada', async () => {
    await abrirMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: /Excluir/i }))
    const modal = within(await screen.findByRole('dialog', { name: /Excluir registro/i }))
    fireEvent.click(modal.getByRole('button', { name: 'Cancelar' }))
    expect(deleteDaNota()).toBeUndefined()
  })

  it('o CFO e o C-Level também excluem', async () => {
    for (const quem of ['aprovador_financeiro', 'cfo']) {
      visao.atual = quem
      await abrirMenu()
      expect(screen.getByRole('menuitem', { name: /Excluir/i })).toBeEnabled()
      cleanup()
    }
  })

  it('o prestador não exclui a própria nota — nem chega ao menu', async () => {
    visao.atual = 'colaborador'
    await abrir('Nota Fiscal')
    // Na TABELA: o dropdown de status repete o texto como opção.
    await within(await screen.findByRole('table')).findByText('Aguardando pagamento')
    expect(screen.queryByRole('button', { name: /^Status de Ana Prestadora/ })).toBeNull()
    expect(screen.queryByRole('menuitem', { name: /Excluir/i })).toBeNull()
    expect(nadaEscrito()).toBe(true)
  })

  it('erro do servidor fica na confirmação, e a linha não sai da tela', async () => {
    apiFetch.mockImplementation((_rota: string, opcoes?: { method?: string }) =>
      opcoes?.method === 'DELETE'
        ? Promise.reject(new Error('Excluir é do Financeiro, do CFO ou do C-Level.'))
        : Promise.resolve({ solicitacao: { id: 'nf1' } }),
    )
    await abrirMenu()
    fireEvent.click(screen.getByRole('menuitem', { name: /Excluir/i }))
    const dialogo = await screen.findByRole('dialog', { name: /Excluir registro/i })
    fireEvent.click(within(dialogo).getByRole('button', { name: /^Excluir/i }))
    expect(await within(dialogo).findByText(/Excluir é do Financeiro/)).toBeInTheDocument()
    expect(within(await screen.findByRole('table')).getByText('Ana Prestadora')).toBeInTheDocument()
  })
})
