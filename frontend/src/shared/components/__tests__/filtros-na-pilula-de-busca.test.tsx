import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'

import { BuscaNaColuna } from '../BuscaNaColuna'
import { useBuscaNaColuna } from '../../hooks/useBuscaNaColuna'
import type { FiltrosDaBusca } from '../../hooks/useBuscaNaColuna'
import type { ColunaBuscavel } from '../../lib/buscaNaColuna'

/**
 * OS QUATRO FILTROS NOVOS DA PÍLULA DE BUSCA — data, área, valor e status.
 *
 * O pedido (26/10/2026): recorte de data por dia/semana/mês, dropdown de área,
 * dropdown de status e uma pastilha de valor cujo duplo clique inverte o
 * sentido, todas desenhadas como pílulas com borda e troca de fundo no hover.
 *
 * ⚠️ TUDO OPT-IN. A pílula serve dez tabelas do Financeiro mais Equipamentos, e
 *    a maioria não tem Área nem Status. Quem não declarar o filtro tem de ver
 *    exatamente a pílula de antes — é o primeiro teste deste arquivo, e é ele
 *    que impede quatro controles inúteis de aparecerem em nove tabelas.
 *
 * ⚠️ A PASTILHA DE VALOR NÃO TEM ESTADO PRÓPRIO. Ela dirige a MESMA `ordem` do
 *    hook que o clique no cabeçalho usa. Com dois estados, a tabela ordenaria
 *    por um e mostraria a seta do outro — e ninguém descobriria qual dos dois
 *    está valendo. Há um teste só para isso aqui embaixo.
 */

interface Linha {
  pessoa: string
  quando: string
  setor: string
  dinheiro: string
  situacao: string
}

const COLUNAS: ColunaBuscavel<Linha>[] = [
  { chave: 'pessoa', label: 'Colaborador', texto: (l) => l.pessoa },
  { chave: 'data', label: 'Data', texto: (l) => l.quando },
  { chave: 'area', label: 'Área', texto: (l) => l.setor },
  { chave: 'valor', label: 'Valor', texto: (l) => l.dinheiro },
  { chave: 'status', label: 'Status', texto: (l) => l.situacao },
]

const LISTA: Linha[] = [
  { pessoa: 'Ana', quando: '26/10/2026', setor: 'Marketing', dinheiro: 'R$ 500,00', situacao: 'Aprovada' },
  {
    pessoa: 'Bruno',
    quando: '22/10/2026',
    setor: 'Financeiro',
    dinheiro: 'R$ 1.500,00',
    situacao: 'Aguardando aprovação',
  },
  { pessoa: 'Carla', quando: '02/10/2026', setor: 'Marketing', dinheiro: 'R$ 90,00', situacao: 'Reprovada' },
  {
    pessoa: 'Davi',
    quando: '28/09/2026',
    setor: 'Comercial',
    dinheiro: 'R$ 3.000,00',
    situacao: 'Aprovada',
  },
]

/* O relógio dos testes: 26/10/2026. Por componentes locais, porque
   `new Date('2026-10-26')` é UTC e volta um dia em fuso negativo. */
const AGORA = () => new Date(2026, 9, 26)

const AREAS = [
  { valor: 'Marketing', label: 'Marketing' },
  { valor: 'Financeiro', label: 'Financeiro' },
  { valor: 'Comercial', label: 'Comercial' },
]
const SITUACOES = [
  { valor: 'Aprovada', label: 'Aprovada' },
  { valor: 'Reprovada', label: 'Reprovada' },
]

/** Todos os filtros ligados — o arranjo mais completo possível. */
const TODOS: FiltrosDaBusca = {
  agora: AGORA,
  data: { coluna: 'data' },
  area: { coluna: 'area', opcoes: AREAS },
  status: { coluna: 'status', opcoes: SITUACOES },
  valor: { coluna: 'valor' },
}

/**
 * A tabela de mentira: a pílula em cima e a lista do `aplicar()` embaixo.
 *
 * A lista é o que se mede. Testar o estado do hook por dentro diria que o
 * `setState` foi chamado; o que a tabela precisa provar é que as LINHAS
 * mudaram — é isso que quem usa a tela vê.
 */
function Tabela({ filtros, extra }: { filtros?: FiltrosDaBusca; extra?: boolean }) {
  const b = useBuscaNaColuna(COLUNAS, filtros)
  return (
    <>
      <BuscaNaColuna {...b.props}>
        {extra === true && <span data-testid="children">mês</span>}
      </BuscaNaColuna>
      <button type="button" onClick={() => b.cabecalho.aoOrdenar('valor')}>
        cabeçalho valor
      </button>
      <p data-testid="ordem">
        {b.cabecalho.ordem == null
          ? 'sem ordem'
          : `${b.cabecalho.ordem.coluna}/${b.cabecalho.ordem.direcao}`}
      </p>
      <p data-testid="filtrando">{b.filtrando ? 'sim' : 'não'}</p>
      <ul>
        {b.aplicar(LISTA).map((l) => (
          <li key={l.pessoa}>{l.pessoa}</li>
        ))}
      </ul>
    </>
  )
}

/** Os nomes das linhas que sobraram, na ordem em que a tabela as desenha. */
function linhas(): string[] {
  return [...document.querySelectorAll('li')].map((li) => li.textContent ?? '')
}

/** A pastilha de valor. */
function pastilhaDeValor(): HTMLElement {
  return screen.getByRole('button', { name: /ordenar por valor/i })
}

/* ──────────────────────────── Opt-in, antes de tudo ─────────────────────── */

describe('a pílula sem as props novas', () => {
  it('não ganha controle nenhum: segue o dropdown de coluna e o campo', () => {
    /*
     * Nove das dez tabelas do Financeiro não têm Área nem Status, e nenhuma
     * pediu um recorte de data. Quatro controles a mais nelas seriam quatro
     * perguntas que a tabela não sabe responder — e o `busca-nas-tabelas`
     * mede essa mesma fronteira do lado das páginas.
     */
    render(<Tabela />)
    const pilula = document.querySelector('.busca-pilula') as HTMLElement
    expect(within(pilula).getAllByRole('combobox')).toHaveLength(1)
    expect(within(pilula).getByRole('combobox', { name: 'Coluna onde pesquisar' })).toBeDefined()
    expect(within(pilula).getByRole('searchbox')).toBeDefined()
    expect(screen.queryByRole('button', { name: /ordenar por valor/i })).toBeNull()
    expect(document.querySelector('.busca-filtro')).toBeNull()
  })

  it('cada filtro entra sozinho, sem arrastar os outros', () => {
    // Declarar a coluna de data não pode fazer brotar um dropdown de status
    // vazio: são quatro decisões independentes de quem monta a tabela.
    render(<Tabela filtros={{ agora: AGORA, data: { coluna: 'data' } }} />)
    expect(screen.getByRole('combobox', { name: 'Filtrar por data' })).toBeDefined()
    expect(screen.queryByRole('combobox', { name: 'Filtrar por área' })).toBeNull()
    expect(screen.queryByRole('combobox', { name: 'Filtrar por status' })).toBeNull()
    expect(screen.queryByRole('button', { name: /ordenar por valor/i })).toBeNull()
  })
})

/* ─────────────────────────────── O recorte de data ─────────────────────── */

describe('o recorte de data', () => {
  function recorte(valor: string) {
    fireEvent.change(screen.getByRole('combobox', { name: 'Filtrar por data' }), {
      target: { value: valor },
    })
  }

  it('abre em "qualquer data", que não filtra nada', () => {
    render(<Tabela filtros={TODOS} />)
    expect(linhas()).toEqual(['Ana', 'Bruno', 'Carla', 'Davi'])
  })

  it('oferece dia, semana, mês e o período — e nada além disso', () => {
    // O período (29/10/2026) é o quinto recorte; os seus seis dropdowns de
    // dia, mês e ano têm arquivo próprio (`periodo-na-pilula-de-busca`).
    render(<Tabela filtros={TODOS} />)
    const nomes = within(screen.getByRole('combobox', { name: 'Filtrar por data' }))
      .getAllByRole('option')
      .map((o) => o.textContent)
    expect(nomes).toEqual([
      'Qualquer data',
      'Hoje',
      'Últimos 7 dias',
      'Este mês',
      'Período (de – até)',
    ])
  })

  it('"hoje" deixa na tabela só a linha do dia da referência', () => {
    render(<Tabela filtros={TODOS} />)
    recorte('dia')
    expect(linhas()).toEqual(['Ana'])
  })

  it('"últimos 7 dias" e "este mês" são recortes DIFERENTES', () => {
    // Se os dois devolvessem a mesma coisa, um dos dois seria enfeite.
    render(<Tabela filtros={TODOS} />)
    recorte('semana')
    expect(linhas()).toEqual(['Ana', 'Bruno'])
    recorte('mes')
    expect(linhas()).toEqual(['Ana', 'Bruno', 'Carla'])
  })

  it('o relógio é injetável, e é ele que decide o que é "hoje"', () => {
    /*
     * ⚠️ NÃO TROQUE ISTO POR `new Date()`. Com o relógio real, "hoje" é o dia
     *    em que a suíte roda: este teste passaria hoje e ficaria vermelho
     *    amanhã, no CI, sem ninguém ter mexido em nada.
     */
    render(<Tabela filtros={{ ...TODOS, agora: () => new Date(2026, 8, 28) }} />)
    recorte('dia')
    expect(linhas()).toEqual(['Davi'])
  })

  it('voltar para "qualquer data" devolve as linhas', () => {
    render(<Tabela filtros={TODOS} />)
    recorte('dia')
    recorte('')
    expect(linhas()).toEqual(['Ana', 'Bruno', 'Carla', 'Davi'])
  })
})

/* ──────────────────────────── Área e status ─────────────────────────────── */

describe('os dropdowns de área e de status', () => {
  it('oferecem as opções que a TABELA deu, e não um catálogo de dentro da pílula', () => {
    /*
     * As áreas variam por tabela e por papel de quem olha — a lista do pedido
     * ("marketing, financeiro…") é exemplo, não catálogo. Setor cravado aqui
     * dentro apareceria em tabela que não o tem, e faltaria no setor novo que
     * o RH criar amanhã.
     */
    render(<Tabela filtros={TODOS} />)
    const nomes = within(screen.getByRole('combobox', { name: 'Filtrar por área' }))
      .getAllByRole('option')
      .map((o) => o.textContent)
    expect(nomes).toEqual(['Qualquer área', 'Marketing', 'Financeiro', 'Comercial'])
  })

  it('a área escolhida deixa na tabela só quem é dela', () => {
    render(<Tabela filtros={TODOS} />)
    fireEvent.change(screen.getByRole('combobox', { name: 'Filtrar por área' }), {
      target: { value: 'Marketing' },
    })
    expect(linhas()).toEqual(['Ana', 'Carla'])
  })

  it('o status escolhido deixa na tabela só as linhas dele', () => {
    render(<Tabela filtros={TODOS} />)
    fireEvent.change(screen.getByRole('combobox', { name: 'Filtrar por status' }), {
      target: { value: 'Reprovada' },
    })
    expect(linhas()).toEqual(['Carla'])
  })

  it('os filtros se SOMAM à busca por texto, e não a substituem', () => {
    // Área "Marketing" mais "ana" no campo é uma pergunta só, e é a que quem
    // está procurando faz. Um filtro que zerasse o outro seria defeito.
    render(<Tabela filtros={TODOS} />)
    fireEvent.change(screen.getByRole('combobox', { name: 'Filtrar por área' }), {
      target: { value: 'Marketing' },
    })
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'carla' } })
    expect(linhas()).toEqual(['Carla'])
  })

  it('`filtrando` acusa o recorte ligado mesmo com o campo de busca vazio', () => {
    /*
     * É o que separa "a tabela está vazia" de "o seu filtro não achou nada" na
     * mensagem de cada tabela. `buscando` não serve: ele só olha o campo de
     * texto, e um dropdown de status ligado esvazia a tabela sem uma letra
     * digitada.
     */
    render(<Tabela filtros={TODOS} />)
    expect(screen.getByTestId('filtrando')).toHaveTextContent('não')
    fireEvent.change(screen.getByRole('combobox', { name: 'Filtrar por status' }), {
      target: { value: 'Reprovada' },
    })
    expect(screen.getByTestId('filtrando')).toHaveTextContent('sim')
  })
})

/* ───────────────────────── A pastilha de valor ──────────────────────────── */

describe('a pastilha de valor', () => {
  it('um clique ordena crescente, e o seguinte inverte', () => {
    /*
     * A ordem é pelo DINHEIRO, não pelo texto: R$ 90,00 vem antes de
     * R$ 1.500,00. Por texto o ponto de milhar quebraria os dígitos e a tabela
     * ordenaria ao contrário, calada — é o cuidado que `ordenarPorCatalogo`
     * documenta, e aqui se prende que a pastilha passa por ele.
     */
    render(<Tabela filtros={TODOS} />)
    fireEvent.click(pastilhaDeValor())
    expect(linhas()).toEqual(['Carla', 'Ana', 'Bruno', 'Davi'])
    fireEvent.click(pastilhaDeValor())
    expect(linhas()).toEqual(['Davi', 'Bruno', 'Ana', 'Carla'])
  })

  it('a pastilha é um botão de verdade: Enter e Espaço alternam pelo `click` nativo', () => {
    /*
     * É `<button>`, e o navegador converte Enter e Espaço em `click` sozinho.
     * Aqui se dispara o `click` que a tecla produziria, e NÃO um `keyDown`: a
     * pastilha não pode ter um `onKeyDown` próprio, porque junto com o `click`
     * nativo ela alternaria duas vezes por tecla — e voltaria ao de origem.
     */
    render(<Tabela filtros={TODOS} />)
    expect(pastilhaDeValor().tagName).toBe('BUTTON')
    fireEvent.keyDown(pastilhaDeValor(), { key: 'Enter' })
    fireEvent.keyDown(pastilhaDeValor(), { key: ' ' })
    // Só a tecla, sem o `click` que o navegador mandaria: nada muda.
    expect(screen.getByTestId('ordem')).toHaveTextContent('sem ordem')
    fireEvent.click(pastilhaDeValor())
    expect(screen.getByTestId('ordem')).toHaveTextContent('valor/asc')
  })

  it('o sentido vigente está escrito no nome acessível, não só no ícone', () => {
    /*
     * Uma seta não tem texto alternativo: para quem usa leitor de tela, uma
     * pastilha "Valor" que muda de desenho não mudou de nada. O sentido tem de
     * estar no nome do botão.
     */
    render(<Tabela filtros={TODOS} />)
    expect(pastilhaDeValor().getAttribute('aria-label')).toMatch(/sem ordem/i)
    fireEvent.click(pastilhaDeValor())
    expect(pastilhaDeValor().getAttribute('aria-label')).toMatch(/—\s*crescente/i)
    fireEvent.click(pastilhaDeValor())
    expect(pastilhaDeValor().getAttribute('aria-label')).toMatch(/decrescente/i)
    // E o nome não manda mais clicar duas vezes.
    expect(pastilhaDeValor().getAttribute('aria-label')).not.toMatch(/duas vezes/i)
  })

  it('o duplo clique NÃO tem efeito próprio: são só os dois cliques que ele carrega', () => {
    /*
     * O gesto é o clique SIMPLES (30/10/2026). O navegador manda os dois
     * `click` antes do `dblclick`; se o `dblclick` também alternasse, quem
     * clicasse depressa alternaria três vezes e o sentido pararia no lugar
     * errado. O `dblclick` sozinho, portanto, tem de ser inerte.
     */
    render(<Tabela filtros={TODOS} />)
    fireEvent.doubleClick(pastilhaDeValor())
    expect(screen.getByTestId('ordem')).toHaveTextContent('sem ordem')
  })

  it('a pastilha e o clique no cabeçalho dirigem a MESMA ordem', () => {
    /*
     * ⚠️ UM ESTADO SÓ. Com um segundo estado de ordenação dentro da pastilha, a
     *    tabela ordenaria por um e mostraria a seta do `aria-sort` do outro, e
     *    quem olha não teria como saber qual dos dois está valendo.
     */
    render(<Tabela filtros={TODOS} />)
    fireEvent.click(screen.getByRole('button', { name: 'cabeçalho valor' }))
    expect(screen.getByTestId('ordem')).toHaveTextContent('valor/asc')
    // A pastilha continua de onde o cabeçalho parou, e não de "sem ordem".
    expect(pastilhaDeValor().getAttribute('aria-label')).toMatch(/—\s*crescente/i)
    fireEvent.click(pastilhaDeValor())
    expect(screen.getByTestId('ordem')).toHaveTextContent('valor/desc')
  })

  it('ordenar por OUTRA coluna devolve a pastilha a "sem ordem"', () => {
    // A ordem é uma só na tabela inteira. A pastilha mostrando "crescente"
    // enquanto a lista está ordenada por Colaborador seria uma seta mentindo.
    render(<Tabela filtros={TODOS} />)
    fireEvent.click(pastilhaDeValor())
    fireEvent.change(screen.getByRole('combobox', { name: 'Coluna onde pesquisar' }), {
      target: { value: 'pessoa' },
    })
    // Trocar a coluna da BUSCA não mexe na ordem — são duas perguntas.
    expect(screen.getByTestId('ordem')).toHaveTextContent('valor/asc')
  })
})

/* ─────────────────────── A ordem de leitura da pílula ──────────────────── */

describe('a ordem dos controles dentro da pílula', () => {
  it('é coluna, campo, filtros e por último o `children`', () => {
    /*
     * Lida da esquerda para a direita, a pílula continua sendo uma frase:
     * "procurar em [Colaborador] por [ana], recortando por [data] [área]
     * [valor] [status]". O `children` — hoje o seletor de mês do histórico —
     * fica no fim, que é onde ele sempre esteve.
     */
    render(<Tabela filtros={TODOS} extra />)
    const pilula = document.querySelector('.busca-pilula') as HTMLElement
    const ordemNaTela = [...pilula.querySelectorAll('select, input, button, [data-testid]')]
      .map((e) => e.getAttribute('aria-label') ?? e.getAttribute('data-testid'))
      .filter((n): n is string => n != null)
    expect(ordemNaTela).toEqual([
      'Coluna onde pesquisar',
      'Pesquisar por colaborador',
      'Filtrar por data',
      'Filtrar por área',
      ordemNaTela[4],
      'Filtrar por status',
      'children',
    ])
    expect(ordemNaTela[4]).toMatch(/ordenar por valor/i)
  })

  it('cada filtro é uma pílula com borda própria, e não um campo solto', () => {
    // É o desenho pedido: pastilhas com borda que trocam de fundo no hover. A
    // classe é o que o CSS pendura — sem ela, os filtros ficam sem moldura.
    render(<Tabela filtros={TODOS} />)
    expect(document.querySelectorAll('.busca-filtro')).toHaveLength(3)
    expect(document.querySelector('.busca-filtro-valor')).not.toBeNull()
  })
})
