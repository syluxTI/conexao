import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { modelo } from './modeloDeTeste'
import type { AnaliseDesligamento } from '../lib'

/**
 * A SEÇÃO "RESUMO DAS RESPOSTAS" na tela do People Analytics.
 *
 * O ranking em si é testado em `resumoDasRespostas.test.ts`, sobre as funções
 * puras, e a paginação em `PaginasResumo.test.tsx`. O que se cobre aqui é a
 * emenda que nenhum dos dois alcança: o seletor de pergunta ligado aos cartões
 * da seção, e o que acontece com a pergunta escolhida quando o PERÍODO muda
 * debaixo dela — o caso em que a seção ficaria vazia por um filtro que ninguém
 * tocou.
 *
 * "Estar na seção" é estar na PÁGINA ABERTA: só os cartões dela vão ao DOM, e
 * as duas perguntas deste cenário cabem juntas na primeira (são cinco por
 * página). É por isso que as buscas por `role` aqui enxergam as duas.
 */

const { apiFetch, dados } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  dados: { papel: 'rh' as string },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({ role: dados.papel, realRole: dados.papel, funcao: null, session: null }),
}))

const { default: PeoplePage } = await import('../pages/PeoplePage')

/**
 * Duas perguntas, dois meses. A segunda só tem resposta em AGOSTO: é ela que
 * some quando o período encolhe para o mês analisado (setembro).
 */
const DESLIGAMENTOS: AnaliseDesligamento = {
  entrevistasPorMes: { '2026-08': 3, '2026-09': 1 },
  respostas: [
    {
      titulo: 'Principal motivo da saída',
      opcoes: ['Remuneração', 'Liderança'],
      porMes: { '2026-08': { Remuneração: 1, Liderança: 4 }, '2026-09': { Liderança: 1 } },
    },
    {
      titulo: 'O que menos gostou',
      opcoes: ['Sobrecarga', 'Comunicação'],
      porMes: { '2026-08': { Sobrecarga: 3, Comunicação: 2 } },
    },
  ],
  anotacoes: [],
}

/** Abre a página carregada e devolve o escopo da seção do resumo. */
async function abrir() {
  render(<PeoplePage />)
  return within(await screen.findByRole('region', { name: 'Resumo das respostas' }))
}

describe('resumo das respostas no People Analytics', () => {
  beforeEach(() => {
    dados.papel = 'rh'
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({
      modelo: modelo({
        mes: '2026-09',
        mesAtual: true,
        mesesDisponiveis: ['2026-09', '2026-08'],
        desligamentos: DESLIGAMENTOS,
      }),
    })
  })

  it('não desenha mais as pizzas da entrevista, e fica com o período delas', async () => {
    // As pizzas por pergunta saíram da TELA (o ranking diz o mesmo, sem as
    // telas de rolagem) e continuam no PDF. O período era do bloco delas e
    // veio para cá: sem ele não há como escolher os meses do ranking.
    await abrir()
    expect(screen.queryByRole('region', { name: 'Entrevista de desligamento' })).toBeNull()
    expect(screen.getByLabelText('Período da entrevista de desligamento')).toBeInTheDocument()
  })

  it('abre com as perguntas da primeira página juntas, e diz quantas são', async () => {
    const secao = await abrir()
    expect(secao.getByText('2 perguntas · 2 opções por pergunta')).toBeInTheDocument()
    // As duas cabem na mesma página (cinco por página): quem compara a 1 com a
    // 2 lê as duas de uma vez, sem virar cartão nenhum.
    expect(secao.getByRole('heading', { name: '1. Principal motivo da saída' })).toBeInTheDocument()
    expect(secao.getByRole('heading', { name: '2. O que menos gostou' })).toBeInTheDocument()
  })

  it('cabendo tudo numa página, não oferece navegação', async () => {
    const secao = await abrir()
    expect(secao.queryByRole('button', { name: 'Próxima página' })).toBeNull()
    expect(secao.queryByLabelText('Páginas do resumo')).toBeNull()
  })

  it('mostra a ponderação de cada opção dentro da própria pergunta', async () => {
    const secao = await abrir()
    // Sobrecarga: 3 das 5 marcações da pergunta 2.
    expect(secao.getByText('60,0%')).toBeInTheDocument()
    expect(secao.getByText('(3)')).toBeInTheDocument()
  })

  it('isola a pergunta escolhida no seletor', async () => {
    const secao = await abrir()
    fireEvent.change(screen.getByLabelText('Perguntas'), { target: { value: '2' } })
    expect(secao.getByRole('heading', { name: '2. O que menos gostou' })).toBeInTheDocument()
    expect(secao.queryByRole('heading', { name: '1. Principal motivo da saída' })).toBeNull()
    // Isolada, ela é o único cartão: não há segunda página, e é essa mesma
    // escolha que o PDF leva para as roscas.
    expect(secao.queryByRole('button', { name: 'Próxima página' })).toBeNull()
  })

  it('volta a todas as perguntas quando o período escolhido deixa a aberta sem resposta', async () => {
    const secao = await abrir()
    fireEvent.change(screen.getByLabelText('Perguntas'), { target: { value: '2' } })
    expect(secao.queryByRole('heading', { name: '1. Principal motivo da saída' })).toBeNull()

    // Setembro sozinho só tem a pergunta 1 — a 2 sai do ranking, e a seção não
    // pode ficar em branco por causa de uma escolha que o usuário não refez.
    fireEvent.change(screen.getByLabelText('Período da entrevista de desligamento'), {
      target: { value: 'mes' },
    })
    expect(secao.getByRole('heading', { name: '1. Principal motivo da saída' })).toBeInTheDocument()
    expect(secao.queryByRole('heading', { name: '2. O que menos gostou' })).toBeNull()
  })

  it('avisa, em vez de sumir, quando não há nenhuma resposta de escolha', async () => {
    apiFetch.mockResolvedValue({
      modelo: modelo({
        mes: '2026-09',
        mesAtual: true,
        mesesDisponiveis: ['2026-09'],
        desligamentos: { entrevistasPorMes: {}, respostas: [], anotacoes: [] },
      }),
    })
    const secao = await abrir()
    expect(secao.getByText('Nenhuma resposta de escolha no período escolhido.')).toBeInTheDocument()
  })
})

/*
 * O CLIQUE NA OPÇÃO ABRE QUEM A MARCOU.
 *
 * O cartão é HTML pronto (`cartoesDoResumo`); o clique sobe por delegação até
 * a página, que procura a opção no ranking e abre o modal — com o portal atrás
 * desfocado, porque aqui o modal é a leitura e o relatório é só contexto.
 */
describe('quem respondeu, a partir do cartão', () => {
  const NOMINAL: AnaliseDesligamento = {
    ...DESLIGAMENTOS,
    respostas: [
      {
        ...DESLIGAMENTOS.respostas[0],
        pessoasPorMes: {
          '2026-08': [
            { nome: 'Ana Prado', opcoes: ['Liderança'] },
            { nome: 'Bruno Lima', opcoes: ['Liderança'] },
            { nome: 'Carla Dias', opcoes: ['Liderança'] },
            { nome: 'Davi Souza', opcoes: ['Liderança'] },
            { nome: 'Eva Rocha', opcoes: ['Remuneração'] },
          ],
          '2026-09': [{ nome: 'Fábio Nunes', opcoes: ['Liderança'] }],
        },
      },
      {
        ...DESLIGAMENTOS.respostas[1],
        pessoasPorMes: {
          '2026-08': [
            { nome: 'Ana Prado', opcoes: ['Sobrecarga', 'Comunicação'] },
            { nome: 'Bruno Lima', opcoes: ['Sobrecarga'] },
            { nome: 'Carla Dias', opcoes: ['Sobrecarga', 'Comunicação'] },
          ],
        },
      },
    ],
  }

  beforeEach(() => {
    dados.papel = 'rh'
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({
      modelo: modelo({
        mes: '2026-09',
        mesAtual: true,
        mesesDisponiveis: ['2026-09', '2026-08'],
        desligamentos: NOMINAL,
      }),
    })
  })

  it('abre um modal desfocado com quem marcou a opção e a resposta de cada um', async () => {
    const secao = await abrir()
    fireEvent.click(secao.getByText('Comunicação'))

    const dialogo = await screen.findByRole('dialog', { name: 'Comunicação' })
    expect(dialogo).toHaveClass('open')
    expect(dialogo).toHaveClass('desfoque')
    expect(within(dialogo).getByText(/2\. O que menos gostou/)).toBeInTheDocument()
    expect(within(dialogo).getByText(/2 pessoas/)).toBeInTheDocument()

    // Quem marcou — e a resposta INTEIRA: Ana marcou duas, e as duas aparecem.
    const linhas = within(dialogo).getAllByRole('listitem').map((li) => li.textContent)
    expect(linhas).toEqual(['Ana PradoSobrecarga · Comunicação', 'Carla DiasSobrecarga · Comunicação'])
    expect(within(dialogo).queryByText('Bruno Lima')).toBeNull()
  })

  it('a opção respeita o período escolhido no seletor', async () => {
    const secao = await abrir()
    fireEvent.change(screen.getByLabelText('Período da entrevista de desligamento'), {
      target: { value: 'mes' },
    })
    fireEvent.click(secao.getByText('Liderança'))
    const dialogo = await screen.findByRole('dialog', { name: 'Liderança' })
    expect(within(dialogo).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'Fábio NunesLiderança',
    ])
  })
})
