import { describe, expect, it } from 'vitest'
import { barsV } from '../charts'
import { montarSecoesHtml } from '../lib'
import { modelo } from './modeloDeTeste'

/**
 * O texto do relatório precisa dizer a régua nova: os números são do MÊS
 * VIGENTE e o turnover é taxa MENSAL. A conta mora no backend (ver
 * `agregacaoMensal.test.ts`); aqui se mede que a tela não continua chamando de
 * "no período" e de "acumulado" um número que deixou de ser.
 */

describe('os indicadores se apresentam como do mês', () => {
  it('o turnover sai como taxa mensal, com uma casa', () => {
    const html = montarSecoesHtml(modelo({ taxaTurn: 28.6 }))
    expect(html).toContain('<b>28,6%</b><span>Turnover mensal</span>')
  })

  /*
   * A VARIAÇÃO DO QUADRO SAIU DO RELATÓRIO (24/10/2026), e com ela o KPI
   * "Colaboradores ativos" que trazia o `+1 no mês` — o campo `headcount` nem
   * existe mais no `PeopleModelo`. Quem conta a evolução agora é o callout
   * "Evolução do quadro" (começou o mês com X, está com Y) mais o gráfico de
   * área, e o que este teste guarda é o que sobrou: os dois KPIs que ainda
   * precisam dizer de que RÉGUA falam, que é o mês vigente.
   */
  it('admissões e desligamentos dizem "no mês"', () => {
    const html = montarSecoesHtml(modelo({ admPer: 2, exitPer: 1 }))
    expect(html).toContain('<b>2</b><span>Admissões no mês</span>')
    expect(html).toContain('<b>1</b><span>Desligamentos no mês</span>')
  })

  it('não sobra "no período" nem "acumulado" em lugar nenhum', () => {
    const html = montarSecoesHtml(modelo())
    expect(html).not.toContain('no período')
    expect(html).not.toMatch(/acumulad/)
  })
})

describe('o gráfico de turnover', () => {
  it('mostra a taxa do mês na coluna, em %', () => {
    const svg = barsV([{ label: 'set/26', v: 28.6 }], 'pct')
    expect(svg).toContain('>28,6%</text>')
  })

  it('é o gráfico de turnover mensal, e não mais a contagem de saídas', () => {
    const html = montarSecoesHtml(
      modelo({ turnMonths: [{ label: 'set/26', v: 28.6, pessoas: ['Davi'] }] }),
    )
    expect(html).toContain('<h3>Turnover mensal</h3>')
    expect(html).toContain('>28,6%</text>')
  })
})
