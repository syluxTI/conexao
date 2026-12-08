import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'

/**
 * O CABEÇALHO QUE ORDENA A FOLHA DE PAGAMENTOS.
 *
 * A régua é a da tabela de Diárias, que já ordenava assim — e ser a mesma é
 * metade do ponto: quem usa as duas telas não deveria descobrir que um clique
 * significa coisas diferentes em cada uma.
 *
 * O que estes testes seguram é o COMPORTAMENTO visível: o ciclo de dois
 * estados, a coluna acesa junto com o cabeçalho, a bolha dizendo qual ordem
 * está valendo, e a linha de Totais que NÃO entra na ordenação — ela é rodapé,
 * e vê-la subir para o meio da folha seria o defeito mais caro daqui.
 */

const { visao, apiFetch, folha } = vi.hoisted(() => ({
  visao: { atual: 'rh' as string },
  apiFetch: vi.fn(),
  folha: { atual: null as unknown },
}))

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
vi.mock('../../../shared/services/api', () => ({ apiFetch }))
vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.atual,
    realRole: visao.atual,
    funcao: null,
    session: { user: { id: 'u-rh' } },
  }),
}))

const { default: FinanceiroPage } = await import('../pages/FinanceiroPage')

const VAZIO = { valor: 0, itens: [] }

function linha(over: Record<string, unknown> = {}) {
  return {
    user_id: 'u1',
    nome: 'Anderson Lima',
    setor: 'Comercial',
    cargo: 'Analista',
    base: 5000,
    minimo: null,
    origem: 'salario',
    adiantamentos: VAZIO,
    adiantamentos_pendentes: 0,
    beneficios: 0,
    descontos: 0,
    faltas: { dias: 0, valor: 0, periodos: [] },
    diarias: VAZIO,
    comissoes: VAZIO,
    liquido: 5000,
    ajuste: null,
    ...over,
  }
}

function folhaCom(linhas: Record<string, unknown>[]) {
  return {
    competencia: '2026-08-01',
    status: 'aberta',
    linhas,
    totais: {
      base: 0,
      adiantamentos: 0,
      beneficios: 0,
      descontos: 0,
      faltas: 0,
      diarias: 0,
      comissoes: 0,
      liquido: 0,
    },
  }
}

async function abrirPagamentos() {
  render(<FinanceiroPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Folha de Pagamentos' }))
  return within(await screen.findByRole('table'))
}

/**
 * Os nomes na ordem em que a tabela os desenha, sem a linha de Totais.
 *
 * A célula traz "Nome · Cargo" — o cargo fica ao lado do nome desde sempre. O
 * corte no ' · ' é só para o teste falar de nomes; a ordenação continua sendo
 * sobre `nome`, que é o campo que a comparação lê.
 */
function nomes(): string[] {
  const linhas = within(screen.getByRole('table')).getAllByRole('row').slice(1)
  return linhas
    .map((l) => (within(l).getAllByRole('cell')[0].textContent ?? '').split(' · ')[0])
    .filter((n) => !n.startsWith('Totais'))
}

const TRES = [
  { user_id: 'u1', nome: 'Zuleica Souza', base: 3000, liquido: 900 },
  { user_id: 'u2', nome: 'Ana Prado', base: 9000, liquido: 1000 },
  { user_id: 'u3', nome: 'Ângela Reis', base: 500, liquido: 200 },
]

describe('a folha de pagamentos ordena pelo cabeçalho', () => {
  beforeEach(() => {
    visao.atual = 'rh'
    apiFetch.mockReset()
    folha.atual = folhaCom(TRES.map((l) => linha(l)))
    apiFetch.mockImplementation(() => Promise.resolve(folha.atual))
  })

  it('todas as colunas de dado viram botão — só Ação continua muda', async () => {
    const tabela = await abrirPagamentos()
    for (const rotulo of [
      'Colaborador',
      'Base',
      'Mín. garantido',
      'Adiantamentos',
      'Benefícios',
      'Diárias',
      'Comissão',
      'Descontos',
      'Líquido',
    ]) {
      expect(tabela.getByRole('button', { name: rotulo })).toBeInTheDocument()
    }
    expect(tabela.queryByRole('button', { name: 'Ação' })).toBeNull()
  })

  it('mantém a ordem do servidor enquanto ninguém clica', async () => {
    await abrirPagamentos()
    expect(nomes()).toEqual(['Zuleica Souza', 'Ana Prado', 'Ângela Reis'])
  })

  it('o primeiro clique em Colaborador põe em ordem alfabética', async () => {
    // "Ângela" entre "Ana" e "Zuleica": é `localeCompare('pt-BR')`, não o `<`
    // de code point, que a jogaria para depois do Z.
    const tabela = await abrirPagamentos()
    fireEvent.click(tabela.getByRole('button', { name: 'Colaborador' }))
    expect(nomes()).toEqual(['Ana Prado', 'Ângela Reis', 'Zuleica Souza'])
  })

  it('o segundo clique na mesma coluna inverte', async () => {
    // O botão é rebuscado a cada clique de propósito: ao ganhar a bolha, o
    // `Tooltip` passa a embrulhar os filhos num <span>, e o React remonta o
    // botão dentro dele. Guardar a referência do primeiro render clicaria num
    // nó já solto do documento — o teste passaria a medir nada.
    const tabela = await abrirPagamentos()
    const clicar = () => fireEvent.click(tabela.getByRole('button', { name: 'Colaborador' }))
    clicar()
    clicar()
    expect(nomes()).toEqual(['Zuleica Souza', 'Ângela Reis', 'Ana Prado'])
  })

  it('Líquido compara dinheiro como número — R$ 200 antes de R$ 1.000', async () => {
    const tabela = await abrirPagamentos()
    fireEvent.click(tabela.getByRole('button', { name: 'Líquido' }))
    expect(nomes()).toEqual(['Ângela Reis', 'Zuleica Souza', 'Ana Prado'])
  })

  it('clicar noutra coluna troca a ordem inteira, e recomeça em crescente', async () => {
    const tabela = await abrirPagamentos()
    const clicarColaborador = () =>
      fireEvent.click(tabela.getByRole('button', { name: 'Colaborador' }))
    clicarColaborador()
    clicarColaborador() // decrescente
    fireEvent.click(tabela.getByRole('button', { name: 'Base' }))
    expect(nomes()).toEqual(['Ângela Reis', 'Zuleica Souza', 'Ana Prado'])
    expect(tabela.getByRole('columnheader', { name: 'Base' })).toHaveAttribute(
      'aria-sort',
      'ascending',
    )
    expect(tabela.getByRole('columnheader', { name: 'Colaborador' })).toHaveAttribute(
      'aria-sort',
      'none',
    )
  })

  it('a bolha diz qual ordem está valendo, e some da coluna que não ordena', async () => {
    const tabela = await abrirPagamentos()
    expect(tabela.queryByText('Crescente')).toBeNull()

    const liquido = tabela.getByRole('columnheader', { name: 'Líquido' })
    fireEvent.click(within(liquido).getByRole('button'))
    expect(within(liquido).getByText('Crescente')).toBeInTheDocument()

    fireEvent.click(within(liquido).getByRole('button'))
    expect(within(liquido).getByText('Decrescente')).toBeInTheDocument()
    expect(within(liquido).queryByText('Crescente')).toBeNull()

    const base = tabela.getByRole('columnheader', { name: 'Base' })
    fireEvent.click(within(base).getByRole('button'))
    expect(within(base).getByText('Crescente')).toBeInTheDocument()
    expect(within(liquido).queryByText(/crescente/i)).toBeNull()
  })

  it('a coluna ordenada se marca no cabeçalho, e já não tinge a coluna', async () => {
    /*
     * `ord-ativa` FICA, `col-ordenada` SAI. A primeira diz qual cabeçalho
     * comanda a ordem, e o clique ainda produz essa informação; a segunda
     * tingia a coluna inteira para ligá-la ao campo de busca que aquele
     * cabeçalho alimentava — elo que acabou quando a escolha foi para o
     * dropdown da pílula.
     *
     * AQUI O ACOPLAMENTO DOÍA MAIS do que no histórico, e é o que justifica a
     * mudança: a folha tem nove colunas numéricas, e escolher "procurar em
     * Líquido" reordenava tudo por líquido — exatamente a ordem que quem estava
     * conferindo linha por linha não queria.
     */
    const tabela = await abrirPagamentos()
    fireEvent.click(tabela.getByRole('button', { name: 'Líquido' }))

    const cabecalho = tabela.getByRole('columnheader', { name: 'Líquido' })
    expect(cabecalho.className).toContain('ord-ativa')

    // NONA coluna (índice 8): não acende mais, e continua com o `.num` —
    // comê-lo tiraria o alinhamento dos dígitos.
    //
    // ⚠️ ERA O ÍNDICE 9. A coluna Reembolsos saiu da folha (reembolso é pago
    // por fora), e todo índice à direita dela andou um para a esquerda.
    const primeira = tabela.getAllByRole('row')[1]
    const celula = within(primeira).getAllByRole('cell')[8]
    expect(celula.className).not.toContain('col-ordenada')
    expect(celula.className).toContain('num')
    expect(celula).not.toHaveAttribute('data-acento')
  })

  it('a linha de Totais fica no rodapé, fora da ordenação', async () => {
    // Ela é o fecho da tabela, não uma linha da folha. Ordenada junto, subiria
    // para o meio da lista no primeiro clique.
    const tabela = await abrirPagamentos()
    fireEvent.click(tabela.getByRole('button', { name: 'Colaborador' }))
    const linhas = tabela.getAllByRole('row')
    const ultima = linhas[linhas.length - 1]
    expect(within(ultima).getAllByRole('cell')[0]).toHaveTextContent('Totais')
  })

  it('quem está sem salário cadastrado vai para o fim da coluna Base', async () => {
    folha.atual = folhaCom([
      linha({ user_id: 'u1', nome: 'Sem Ficha', base: 0, origem: 'sem_salario' }),
      linha({ user_id: 'u2', nome: 'Com Ficha', base: 2000 }),
    ])
    const tabela = await abrirPagamentos()
    fireEvent.click(tabela.getByRole('button', { name: 'Base' }))
    expect(nomes()).toEqual(['Com Ficha', 'Sem Ficha'])
  })

  /*
   * A BARRA DE BUSCA, ao lado do campo de mês.
   *
   * É a mesma do histórico de Diárias — mesmo `.busca-campo`, mesma regra de
   * "procura na coluna que ordena". O que se fixa aqui é o vínculo entre as
   * duas coisas: o cabeçalho clicado troca ONDE se procura E a cor do campo, e
   * é essa cor que diz, sem legenda nenhuma, em que coluna a busca está.
   */
  it('a busca começa procurando por colaborador, sem ninguém escolher nada', async () => {
    await abrirPagamentos()
    expect(screen.getByRole('searchbox')).toHaveAttribute(
      'aria-label',
      'Pesquisar por colaborador',
    )
  })

  it('filtra a tabela pelo que foi digitado', async () => {
    await abrirPagamentos()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ana p' } })
    expect(nomes()).toEqual(['Ana Prado'])
  })

  /** O dropdown de coluna da pílula — quem escolhe onde a busca procura. */
  function seletorDeColuna(): HTMLSelectElement {
    return screen.getByRole('combobox', {
      name: 'Coluna onde pesquisar',
    }) as HTMLSelectElement
  }

  it('a busca passa a valer na coluna escolhida no dropdown', async () => {
    await abrirPagamentos()
    fireEvent.change(seletorDeColuna(), { target: { value: 'base' } })
    expect(screen.getByRole('searchbox')).toHaveAttribute('aria-label', 'Pesquisar por base')
    // "ana" é nome, não é valor de Base: na coluna nova ela não acha nada.
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ana' } })
    expect(screen.getByText(/Nada encontrado em base/)).toBeInTheDocument()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '9.000' } })
    expect(nomes()).toEqual(['Ana Prado'])
  })

  it('ordenar por uma coluna não arrasta a busca para ela', async () => {
    /*
     * O CASO QUE MOTIVOU A SEPARAÇÃO, nesta tabela. Quem está conferindo a
     * folha nome por nome e quer achar um valor em Líquido não pode perder a
     * ordem em que estava lendo; e quem ordena por Líquido para ver os maiores
     * não quer que a busca por nome deixe de funcionar.
     */
    const tabela = await abrirPagamentos()
    fireEvent.click(tabela.getByRole('button', { name: 'Líquido' }))
    expect(screen.getByRole('searchbox')).toHaveAttribute(
      'aria-label',
      'Pesquisar por colaborador',
    )
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ana p' } })
    expect(nomes()).toEqual(['Ana Prado'])
  })

  it('o dropdown oferece as onze colunas da folha, com os rótulos do cabeçalho', async () => {
    await abrirPagamentos()
    const rotulos = [...seletorDeColuna().options].map((o) => o.textContent)
    // O mesmo texto do `<th>`: duas grafias para a mesma coluna fariam quem
    // procura duvidar se está no lugar certo.
    expect(rotulos[0]).toBe('Colaborador')
    expect(rotulos).toContain('Líquido')
    expect(rotulos).toContain('Base')
  })

  it('a pílula não veste cor de coluna nenhuma', async () => {
    // Era um `data-acento` no `.busca-campo`, lido pelo CSS para trocar borda e
    // fundo junto com a cor do cabeçalho. A pílula substituiu a moldura e não
    // carrega atributo de cor — nem antes nem depois de ordenar.
    const tabela = await abrirPagamentos()
    const pilula = screen.getByRole('searchbox').closest('.busca-pilula')
    expect(pilula).not.toBeNull()
    expect(pilula).not.toHaveAttribute('data-acento')
    fireEvent.click(tabela.getByRole('button', { name: 'Líquido' }))
    expect(pilula).not.toHaveAttribute('data-acento')
  })

  it('folha vazia e busca sem resultado dizem coisas diferentes', async () => {
    await abrirPagamentos()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ninguém' } })
    expect(screen.getByText(/Nada encontrado em colaborador/)).toBeInTheDocument()
    expect(screen.queryByText(/Nenhum prestador ativo/)).toBeNull()
  })

  it('com busca ativa, a linha de Totais avisa que é da folha inteira', async () => {
    // Os totais vêm do servidor e não são recalculados sobre o que sobrou na
    // tela. Sem o aviso, o número lido sob um filtro seria tomado como o total
    // do que está à vista.
    const tabela = await abrirPagamentos()
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'ana p' } })
    const linhas = tabela.getAllByRole('row')
    const ultima = linhas[linhas.length - 1]
    expect(within(ultima).getAllByRole('cell')[0]).toHaveTextContent('da folha inteira')
  })

  it('sem busca, a linha de Totais não explica nada — não há o que desfazer', async () => {
    const tabela = await abrirPagamentos()
    const linhas = tabela.getAllByRole('row')
    const ultima = linhas[linhas.length - 1]
    expect(within(ultima).getAllByRole('cell')[0]).not.toHaveTextContent('da folha inteira')
  })

  it('o rótulo do cartão do celular não herda o texto da bolha', async () => {
    // O `Table` carimba `data-label` a partir do <th>. Com a bolha dentro dele,
    // o `textContent` cru diria "LíquidoCrescente" ao lado de cada valor.
    const tabela = await abrirPagamentos()
    fireEvent.click(tabela.getByRole('button', { name: 'Líquido' }))
    const primeira = tabela.getAllByRole('row')[1]
    // Índice 8, e não 9: a coluna Reembolsos saiu da folha.
    const celula = within(primeira).getAllByRole('cell')[8]
    expect(celula).toHaveAttribute('data-label', 'Líquido')
  })
})
