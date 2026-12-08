import { describe, expect, it } from 'vitest'

import {
  RECORTES_DE_DATA,
  filtrarPorOpcao,
  filtrarPorRecorteDeData,
  intervaloDoRecorte,
  mesesDasLinhas,
} from '../buscaNaColuna'
import type { ColunaBuscavel } from '../buscaNaColuna'

/**
 * OS TRÊS FILTROS QUE A PÍLULA DE BUSCA GANHOU — data, área e status.
 *
 * O pedido (26/10/2026): além do dropdown de coluna e do campo, a pílula ganha
 * um recorte de data (dia, semana, mês), um dropdown de área, um de status e
 * uma pastilha de valor que inverte a ordem no duplo clique.
 *
 * ⚠️ A DATA DE REFERÊNCIA É PARÂMETRO, e é o que estes testes mais prendem.
 *    "Hoje", "últimos 7 dias" e "este mês" comparados contra `new Date()` real
 *    dão suíte que passa hoje e falha dia 1º — e falha às 23h59 de qualquer
 *    dia, no CI, sem ninguém ter mexido em nada. O relógio é default do
 *    chamador, nunca da regra.
 *
 * ⚠️ OS FILTROS LEEM O MESMO CATÁLOGO DA BUSCA. Não há um segundo jeito de
 *    arrancar o dado da linha: o recorte de data lê o texto da célula de data
 *    (que é `dd/mm/aaaa`, porque é o que a tela escreve) e os dropdowns leem o
 *    texto da célula de área e de status. Um segundo extrator divergiria do
 *    primeiro na primeira coluna que alguém renomeasse.
 */

describe('intervaloDoRecorte', () => {
  /* 26/10/2026, uma segunda-feira. Construído por componentes locais de
     propósito: `new Date('2026-10-26')` é UTC e volta um dia em fuso negativo. */
  const SEGUNDA = new Date(2026, 9, 26)

  it('o recorte do dia é só o próprio dia, nas duas pontas', () => {
    expect(intervaloDoRecorte('dia', SEGUNDA)).toEqual({ de: '2026-10-26', ate: '2026-10-26' })
  })

  it('a semana são os últimos 7 dias CONTANDO hoje, e não os 7 anteriores a ele', () => {
    // Sete dias é 20 a 26, não 19 a 26: quem pede "últimos 7 dias" conta o de
    // hoje como um deles. Oito linhas na janela seriam uma a mais, calada.
    expect(intervaloDoRecorte('semana', SEGUNDA)).toEqual({ de: '2026-10-20', ate: '2026-10-26' })
  })

  it('o mês é o mês CIVIL da referência, e não os últimos 30 dias', () => {
    /*
     * "Este mês" é outubro inteiro — inclusive os dias de outubro que ainda não
     * chegaram. Nestas tabelas há dinheiro AGENDADO (o adiantamento com data de
     * pagamento, a diária marcada), e um recorte que parasse em hoje esconderia
     * justamente o que a pergunta "o que cai este mês?" quer ver.
     */
    expect(intervaloDoRecorte('mes', SEGUNDA)).toEqual({ de: '2026-10-01', ate: '2026-10-31' })
  })

  it('a semana atravessa a virada do mês pelo calendário, e não por 30 dias fixos', () => {
    /*
     * 03/03/2026 menos 6 dias é 25/02, porque fevereiro de 2026 tem 28 dias —
     * e não 26/02 (que seria subtrair como se todo mês tivesse 30) nem 00/03.
     * O cálculo é do `Date`, que conhece o calendário; qualquer aritmética de
     * dia escrita à mão erra nos doze dias por ano em que o mês vira.
     */
    expect(intervaloDoRecorte('semana', new Date(2026, 2, 3))).toEqual({
      de: '2026-02-25',
      ate: '2026-03-03',
    })
  })

  it('fevereiro de ano bissexto termina em 29', () => {
    // O último dia do mês sai do calendário, não de uma tabela de 30/31.
    expect(intervaloDoRecorte('mes', new Date(2024, 1, 15))).toEqual({
      de: '2024-02-01',
      ate: '2024-02-29',
    })
  })

  it('um mês por extenso ("aaaa-mm") é aquele mês civil inteiro, em qualquer ano', () => {
    /*
     * Pedido de 28/10/2026: além de "este mês", a fila de adiantamentos
     * oferece os meses que estão nas linhas. O recorte vira o mês inteiro, do
     * dia 1º ao último — a referência (hoje) não entra na conta, porque o mês
     * escolhido pode ser qualquer um.
     */
    expect(intervaloDoRecorte('2026-09', SEGUNDA)).toEqual({ de: '2026-09-01', ate: '2026-09-30' })
    expect(intervaloDoRecorte('2024-02', SEGUNDA)).toEqual({ de: '2024-02-01', ate: '2024-02-29' })
  })

  it('os três recortes oferecidos são dia, semana e mês, nessa ordem', () => {
    // Do mais estreito para o mais largo: é como se afrouxa um filtro, e
    // inverter faria a primeira linha da lista ser a que filtra menos.
    expect(RECORTES_DE_DATA.map((r) => r.valor)).toEqual(['dia', 'semana', 'mes'])
  })
})

/* ─────────────────────────── O recorte nas linhas ─────────────────────────── */

interface Lancamento {
  quando: string
  setor: string
  situacao: string
}

const COLUNAS: ColunaBuscavel<Lancamento>[] = [
  { chave: 'data', label: 'Data', texto: (l) => l.quando },
  { chave: 'area', label: 'Área', texto: (l) => l.setor },
  { chave: 'status', label: 'Status', texto: (l) => l.situacao },
]

const HOJE = new Date(2026, 9, 26)

const LISTA: Lancamento[] = [
  { quando: '26/10/2026', setor: 'Marketing', situacao: 'Aprovada' },
  { quando: '22/10/2026', setor: 'Financeiro', situacao: 'Aguardando aprovação' },
  { quando: '02/10/2026', setor: 'Comercial', situacao: 'Reprovada' },
  { quando: '28/09/2026', setor: 'Marketing', situacao: 'Aprovada' },
  { quando: '—', setor: '—', situacao: 'Aprovada' },
]

describe('filtrarPorRecorteDeData', () => {
  it('recorte vazio não filtra nada', () => {
    // Dropdown em "Qualquer data" não é filtro — é o estado de abertura.
    expect(filtrarPorRecorteDeData(LISTA, COLUNAS, 'data', '', HOJE)).toHaveLength(5)
  })

  it('o dia traz só a linha de hoje', () => {
    const achadas = filtrarPorRecorteDeData(LISTA, COLUNAS, 'data', 'dia', HOJE)
    expect(achadas.map((l) => l.quando)).toEqual(['26/10/2026'])
  })

  it('a semana traz os sete dias e deixa o resto do mês fora', () => {
    const achadas = filtrarPorRecorteDeData(LISTA, COLUNAS, 'data', 'semana', HOJE)
    expect(achadas.map((l) => l.quando)).toEqual(['26/10/2026', '22/10/2026'])
  })

  it('o mês traz outubro e deixa setembro fora', () => {
    const achadas = filtrarPorRecorteDeData(LISTA, COLUNAS, 'data', 'mes', HOJE)
    expect(achadas.map((l) => l.quando)).toEqual(['26/10/2026', '22/10/2026', '02/10/2026'])
  })

  it('a linha SEM data fica fora de qualquer recorte', () => {
    /*
     * O travessão é ausência, não uma data antiga: a linha não responde à
     * pergunta "quando?". Mantê-la dentro faria o recorte de "hoje" devolver
     * linhas que não são de hoje — e quem conferiu o dia não teria como saber
     * por quê. É a mesma régua do '—' na ordenação, com a diferença de que ali
     * a linha vai para o fim e aqui ela sai.
     */
    for (const recorte of ['dia', 'semana', 'mes'] as const) {
      expect(filtrarPorRecorteDeData(LISTA, COLUNAS, 'data', recorte, HOJE)).not.toContainEqual(
        LISTA[4],
      )
    }
  })

  it('um mês escolhido traz só as linhas daquele mês, mesmo fora do mês de hoje', () => {
    const achadas = filtrarPorRecorteDeData(LISTA, COLUNAS, 'data', '2026-09', HOJE)
    expect(achadas.map((l) => l.quando)).toEqual(['28/09/2026'])
  })

  it('coluna desconhecida devolve tudo, e não lista vazia', () => {
    // A mesma regra de `filtrarNaColuna`: esconder é o erro caro, porque estas
    // tabelas perdem colunas quando o papel de quem olha muda.
    expect(filtrarPorRecorteDeData(LISTA, COLUNAS, 'nao_existe', 'dia', HOJE)).toHaveLength(5)
  })

  it('não mexe na lista que recebeu', () => {
    const original = [...LISTA]
    filtrarPorRecorteDeData(LISTA, COLUNAS, 'mes', 'mes', HOJE)
    expect(LISTA).toEqual(original)
  })
})

describe('filtrarPorOpcao', () => {
  it('opção vazia não filtra nada', () => {
    expect(filtrarPorOpcao(LISTA, COLUNAS, 'area', '')).toHaveLength(5)
  })

  it('filtra pela área escolhida, ignorando acento e caixa', () => {
    expect(filtrarPorOpcao(LISTA, COLUNAS, 'area', 'marketing')).toHaveLength(2)
    expect(filtrarPorOpcao(LISTA, COLUNAS, 'area', 'MARKETING')).toHaveLength(2)
  })

  it('acha o status dentro de uma célula COMPOSTA', () => {
    /*
     * A célula de status destas tabelas não tem só o status: ela carrega a
     * justificativa da decisão, a data do pagamento, a competência da folha.
     * Comparar por igualdade exata não acharia nada na metade das tabelas —
     * daí a comparação ser por pedaço, igual à da busca por texto.
     */
    const compostas = [
      { quando: '26/10/2026', setor: 'TI', situacao: 'Agendado · 05/10/2026' },
      { quando: '26/10/2026', setor: 'TI', situacao: 'Recusado · Fora da política.' },
    ]
    expect(filtrarPorOpcao(compostas, COLUNAS, 'status', 'Agendado')).toHaveLength(1)
  })

  it('procura SÓ na coluna indicada', () => {
    // "Aprovada" é status, e filtrar a área por ele não pode trazer linha
    // nenhuma — senão o dropdown de área seria uma busca global disfarçada.
    expect(filtrarPorOpcao(LISTA, COLUNAS, 'area', 'Aprovada')).toEqual([])
  })

  it('coluna desconhecida devolve tudo', () => {
    expect(filtrarPorOpcao(LISTA, COLUNAS, 'nao_existe', 'marketing')).toHaveLength(5)
  })
})

/* ──────────────────────── Os meses que estão nas linhas ─────────────────── */

describe('mesesDasLinhas', () => {
  it('lista cada mês presente uma vez só, do mais recente para o mais antigo', () => {
    /*
     * Outubro tem três linhas e aparece uma vez; setembro, uma. O mais recente
     * vem primeiro porque é como a fila se lê — e é o que se procura primeiro.
     */
    expect(mesesDasLinhas(LISTA, COLUNAS, 'data')).toEqual([
      { valor: '2026-10', label: 'Outubro de 2026' },
      { valor: '2026-09', label: 'Setembro de 2026' },
    ])
  })

  it('a linha sem data não vira mês nenhum', () => {
    // O travessão é ausência: não há mês a oferecer para ele.
    const meses = mesesDasLinhas([LISTA[4]], COLUNAS, 'data')
    expect(meses).toEqual([])
  })

  it('coluna desconhecida não oferece mês nenhum', () => {
    // Sem a coluna não há de onde ler a data — e um dropdown de meses
    // inventados filtraria uma tabela que não tem como responder.
    expect(mesesDasLinhas(LISTA, COLUNAS, 'nao_existe')).toEqual([])
  })

  it('meses de anos diferentes ficam em ordem de calendário, não de nome', () => {
    const linhas = [{ quando: '05/01/2026', setor: '', situacao: '' }, { quando: '20/12/2025', setor: '', situacao: '' }, { quando: '10/03/2025', setor: '', situacao: '' }]
    expect(mesesDasLinhas(linhas, COLUNAS, 'data').map((m) => m.valor)).toEqual([
      '2026-01',
      '2025-12',
      '2025-03',
    ])
  })
})
