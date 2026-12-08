import { describe, expect, it } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'

import { BuscaNaColuna } from '../BuscaNaColuna'
import { useBuscaNaColuna } from '../../hooks/useBuscaNaColuna'
import type { FiltrosDaBusca } from '../../hooks/useBuscaNaColuna'
import type { ColunaBuscavel } from '../../lib/buscaNaColuna'

/**
 * O PERÍODO (DE – ATÉ) NA PÍLULA DE BUSCA (29/10/2026).
 *
 * O dropdown de data ganha a opção "Período (de – até)". Escolhida, a pílula
 * abre DUAS pontas — "de" e "até" — e cada ponta são três dropdowns: dia, mês
 * e ano. Não é um `<input type="date">`: o pedido foi explícito em querer os
 * três seletores, e o `Select` do portal é o mesmo dos outros filtros, com a
 * mesma pastilha e o mesmo hover.
 *
 * ⚠️ OS SEIS DROPDOWNS SÓ EXISTEM COM O PERÍODO ESCOLHIDO. Em "qualquer data",
 *    "hoje" ou num mês por extenso a pílula tem de ser a de antes, sem um
 *    pixel a mais — são onze tabelas usando o mesmo componente.
 *
 * ⚠️ PONTA PELA METADE NÃO RECORTA. Dia e mês sem ano é uma data que ainda
 *    não existe; a tabela continua inteira até a ponta fechar. Recortar no
 *    meio da escolha esvaziaria a lista a cada clique.
 */

interface Linha {
  pessoa: string
  quando: string
}

const COLUNAS: ColunaBuscavel<Linha>[] = [
  { chave: 'pessoa', label: 'Colaborador', texto: (l) => l.pessoa },
  { chave: 'data', label: 'Data', texto: (l) => l.quando },
]

const LISTA: Linha[] = [
  { pessoa: 'Ana', quando: '26/10/2026' },
  { pessoa: 'Bruno', quando: '22/10/2026' },
  { pessoa: 'Carla', quando: '02/10/2026' },
  { pessoa: 'Davi', quando: '28/09/2026' },
]

/* 26/10/2026, por componentes locais — `new Date('2026-10-26')` é UTC. */
const AGORA = () => new Date(2026, 9, 26)

const COM_DATA: FiltrosDaBusca = { agora: AGORA, data: { coluna: 'data' } }

function Tabela({ filtros = COM_DATA }: { filtros?: FiltrosDaBusca }) {
  const b = useBuscaNaColuna(COLUNAS, filtros)
  return (
    <>
      <BuscaNaColuna {...b.props} />
      <p data-testid="filtrando">{b.filtrando ? 'sim' : 'não'}</p>
      <button type="button" onClick={b.limparFiltros}>
        limpar
      </button>
      <ul>
        {b.aplicar(LISTA).map((l) => (
          <li key={l.pessoa}>{l.pessoa}</li>
        ))}
      </ul>
    </>
  )
}

function linhas(): string[] {
  return [...document.querySelectorAll('li')].map((li) => li.textContent ?? '')
}

function recorte(valor: string) {
  fireEvent.change(screen.getByRole('combobox', { name: 'Filtrar por data' }), {
    target: { value: valor },
  })
}

function escolher(nome: string, valor: string) {
  fireEvent.change(screen.getByRole('combobox', { name: nome }), { target: { value: valor } })
}

/** Preenche uma ponta inteira: `ponta` é 'início' ou 'fim'. */
function ponta(qual: 'início' | 'fim', dia: string, mes: string, ano: string) {
  escolher(`Dia de ${qual}`, dia)
  escolher(`Mês de ${qual}`, mes)
  escolher(`Ano de ${qual}`, ano)
}

const SEIS = [
  'Dia de início',
  'Mês de início',
  'Ano de início',
  'Dia de fim',
  'Mês de fim',
  'Ano de fim',
]

describe('a opção de período no dropdown de data', () => {
  it('vem depois dos três recortes do calendário e antes dos meses por extenso', () => {
    render(
      <Tabela
        filtros={{
          ...COM_DATA,
          data: { coluna: 'data', meses: [{ valor: '2026-09', label: 'Setembro de 2026' }] },
        }}
      />,
    )
    const nomes = within(screen.getByRole('combobox', { name: 'Filtrar por data' }))
      .getAllByRole('option')
      .map((o) => o.textContent)
    expect(nomes).toEqual([
      'Qualquer data',
      'Hoje',
      'Últimos 7 dias',
      'Este mês',
      'Período (de – até)',
      'Setembro de 2026',
    ])
  })

  it('sem o período escolhido, nenhum dos seis dropdowns existe', () => {
    render(<Tabela />)
    for (const nome of SEIS) expect(screen.queryByRole('combobox', { name: nome })).toBeNull()
    recorte('dia')
    for (const nome of SEIS) expect(screen.queryByRole('combobox', { name: nome })).toBeNull()
  })

  it('escolhido, abre dia, mês e ano para o início e para o fim, nessa ordem', () => {
    render(<Tabela />)
    recorte('periodo')
    const grupo = screen.getByRole('group', { name: 'Período' })
    const nomes = within(grupo)
      .getAllByRole('combobox')
      .map((c) => c.getAttribute('aria-label'))
    expect(nomes).toEqual(SEIS)
    expect(within(grupo).getByText('de')).toBeInTheDocument()
    expect(within(grupo).getByText('até')).toBeInTheDocument()
  })

  it('o mês é escolhido por extenso, e o ano entre os que fazem sentido para a tabela', () => {
    render(<Tabela />)
    recorte('periodo')
    const meses = within(screen.getByRole('combobox', { name: 'Mês de início' }))
      .getAllByRole('option')
      .map((o) => o.textContent)
    expect(meses).toEqual([
      'Mês',
      'Janeiro',
      'Fevereiro',
      'Março',
      'Abril',
      'Maio',
      'Junho',
      'Julho',
      'Agosto',
      'Setembro',
      'Outubro',
      'Novembro',
      'Dezembro',
    ])
    const anos = within(screen.getByRole('combobox', { name: 'Ano de início' }))
      .getAllByRole('option')
      .map((o) => o.textContent)
    // O relógio diz 2026: o ano que vem (há dinheiro agendado), o atual e
    // alguns para trás, do mais recente para o mais antigo.
    expect(anos.slice(0, 3)).toEqual(['Ano', '2027', '2026'])
    expect(anos).toContain('2021')
  })
})

describe('o recorte por período', () => {
  it('abre sem recortar: escolher "período" ainda não tira linha nenhuma', () => {
    render(<Tabela />)
    recorte('periodo')
    expect(linhas()).toEqual(['Ana', 'Bruno', 'Carla', 'Davi'])
  })

  it('de 02/10/2026 até 22/10/2026 deixa só quem está entre as duas datas, bordas inclusas', () => {
    render(<Tabela />)
    recorte('periodo')
    ponta('início', '2', '10', '2026')
    ponta('fim', '22', '10', '2026')
    expect(linhas()).toEqual(['Bruno', 'Carla'])
  })

  it('só o início recorta dali em diante', () => {
    render(<Tabela />)
    recorte('periodo')
    ponta('início', '20', '10', '2026')
    expect(linhas()).toEqual(['Ana', 'Bruno'])
  })

  it('só o fim recorta até ali', () => {
    render(<Tabela />)
    recorte('periodo')
    ponta('fim', '5', '10', '2026')
    expect(linhas()).toEqual(['Carla', 'Davi'])
  })

  it('ponta pela metade não recorta: dia e mês sem ano deixam a tabela inteira', () => {
    render(<Tabela />)
    recorte('periodo')
    escolher('Dia de início', '20')
    escolher('Mês de início', '10')
    expect(linhas()).toEqual(['Ana', 'Bruno', 'Carla', 'Davi'])
    escolher('Ano de início', '2026')
    expect(linhas()).toEqual(['Ana', 'Bruno'])
  })

  it('trocar para um mês que não tem o dia escolhido apaga o dia e encurta a lista de dias', () => {
    render(<Tabela />)
    recorte('periodo')
    escolher('Dia de início', '31')
    escolher('Mês de início', '2')
    const dia = screen.getByRole('combobox', { name: 'Dia de início' }) as HTMLSelectElement
    expect(dia.value).toBe('')
    // Sem ano, fevereiro ainda pode ser bissexto: 29 dias mais a linha "Dia".
    expect(within(dia).getAllByRole('option')).toHaveLength(30)
    escolher('Ano de início', '2026')
    expect(within(dia).getAllByRole('option')).toHaveLength(29)
  })

  it('`filtrando` acusa o período só quando alguma ponta fechou', () => {
    render(<Tabela />)
    recorte('periodo')
    expect(screen.getByTestId('filtrando').textContent).toBe('sim')
    ponta('início', '20', '10', '2026')
    expect(screen.getByTestId('filtrando').textContent).toBe('sim')
  })

  it('voltar para "qualquer data" fecha as pontas e devolve as linhas', () => {
    render(<Tabela />)
    recorte('periodo')
    ponta('início', '20', '10', '2026')
    recorte('')
    expect(linhas()).toEqual(['Ana', 'Bruno', 'Carla', 'Davi'])
    for (const nome of SEIS) expect(screen.queryByRole('combobox', { name: nome })).toBeNull()
  })

  it('voltar ao período depois de sair dele começa com as pontas vazias', () => {
    render(<Tabela />)
    recorte('periodo')
    ponta('início', '20', '10', '2026')
    recorte('dia')
    recorte('periodo')
    expect(linhas()).toEqual(['Ana', 'Bruno', 'Carla', 'Davi'])
    expect((screen.getByRole('combobox', { name: 'Ano de início' }) as HTMLSelectElement).value).toBe('')
  })

  it('"limpar filtros" apaga o período junto com o resto', () => {
    render(<Tabela />)
    recorte('periodo')
    ponta('início', '20', '10', '2026')
    fireEvent.click(screen.getByRole('button', { name: 'limpar' }))
    expect(linhas()).toEqual(['Ana', 'Bruno', 'Carla', 'Davi'])
    expect(screen.getByTestId('filtrando').textContent).toBe('não')
  })
})
