import { describe, expect, it } from 'vitest'
import { baseDaCompetencia } from '../lib'

/**
 * DE ONDE SAI O SALÁRIO BASE DA FOLHA.
 *
 * A folha não guarda salário: ela deriva de `fichas.valor_mensal` a cada
 * abertura. Quem tem acordo de mínimo garantido tem uma segunda fonte, e é a
 * relação entre as duas que esta regra decide.
 *
 * O mínimo é um PISO, não um substituto — a tela do Cadastro o chama de "valor
 * mínimo assegurado ao prestador". Antes o código o usava no LUGAR do salário
 * enquanto o acordo valesse: quem tinha salário acima do mínimo recebia o
 * mínimo, e reajustar o contrato no Cadastro não mexia na folha, sem erro nem
 * explicação. Foi assim que o defeito apareceu.
 */

const MG = (over: Partial<Parameters<typeof baseDaCompetencia>[2] & object> = {}) => ({
  valor: 3000,
  valido_ate: null,
  fixo_apos: null,
  ...over,
})

describe('a base da competência', () => {
  it('sem acordo nenhum, a base é o valor mensal da ficha', () => {
    const r = baseDaCompetencia('2026-08-01', 4000, undefined)
    expect(r.base).toBe(4000)
    expect(r.minimo).toBeNull()
    expect(r.origem).toBe('salario')
  })

  it('salário abaixo do mínimo: o mínimo sustenta, que é o que ele existe para fazer', () => {
    const r = baseDaCompetencia('2026-08-01', 2500, MG())
    expect(r.base).toBe(3000)
    expect(r.origem).toBe('minimo')
  })

  it('salário ACIMA do mínimo: paga o salário — mínimo é piso, não teto', () => {
    // O defeito: antes devolvia 3000, e o reajuste do contrato não aparecia.
    const r = baseDaCompetencia('2026-08-01', 4000, MG())
    expect(r.base).toBe(4000)
    expect(r.origem).toBe('salario')
  })

  it('o valor do acordo continua visível mesmo quando o salário vence', () => {
    // A coluna "Mínimo" da folha diz QUAL é o acordo, e não só quando ele pesou.
    expect(baseDaCompetencia('2026-08-01', 4000, MG()).minimo).toBe(3000)
  })

  it('acordo vencido sem valor fixo combinado: volta a valer o salário', () => {
    const r = baseDaCompetencia('2026-08-01', 2500, MG({ valido_ate: '2026-07-01' }))
    expect(r.base).toBe(2500)
    expect(r.origem).toBe('salario')
  })

  it('acordo vencido com fixo combinado: o fixo também é piso, não teto', () => {
    const vencido = { valido_ate: '2026-07-01', fixo_apos: '3200' }
    expect(baseDaCompetencia('2026-08-01', 2500, MG(vencido)).base).toBe(3200)
    expect(baseDaCompetencia('2026-08-01', 4000, MG(vencido)).base).toBe(4000)
  })

  it('o último mês de validade ainda é coberto pelo acordo', () => {
    // `competencia <= valido_ate`: a competência é o dia 1º, e um acordo válido
    // até 01/08 vale a folha de agosto inteira.
    expect(baseDaCompetencia('2026-08-01', 2500, MG({ valido_ate: '2026-08-01' })).base).toBe(3000)
  })

  it("fixo_apos em texto livre não vira NaN na folha", () => {
    // A coluna é `text`: há acordo antigo com 'a combinar' escrito ali.
    const r = baseDaCompetencia('2026-08-01', 2500, MG({ valido_ate: '2026-07-01', fixo_apos: 'a combinar' }))
    expect(r.base).toBe(2500)
    expect(r.origem).toBe('salario')
  })

  it('sem salário na ficha e sem acordo, a base é zero e a folha precisa saber disso', () => {
    const r = baseDaCompetencia('2026-08-01', null, undefined)
    expect(r.base).toBe(0)
    expect(r.origem).toBe('sem_salario')
  })

  it('sem salário na ficha mas COM mínimo, o mínimo sustenta sozinho', () => {
    const r = baseDaCompetencia('2026-08-01', null, MG())
    expect(r.base).toBe(3000)
    expect(r.origem).toBe('minimo')
  })
})
