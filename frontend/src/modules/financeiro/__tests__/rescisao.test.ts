import { describe, expect, it } from 'vitest'
import { calcularRescisao, diasTrabalhadosNoMes, impedimentoDoDistrato } from '../rescisao'
import type { ParcelasDaRescisao } from '../rescisao'
import { formatarData } from '../lib'

/**
 * A CONTA DA RESCISÃO.
 *
 * Ela existe porque o desligado SOME da folha no instante em que o RH grava o
 * desligamento — `computarFolha` filtra por presença de linha em
 * `desligamentos`, sem olhar a data. Quem sai dia 20/09 desaparece da folha de
 * setembro inteira, inclusive dos 19 dias que trabalhou e dos reembolsos já
 * aprovados naquela competência. Esta é a única tela onde esse dinheiro
 * reaparece.
 *
 * Tudo aqui é puro. O backend é quem calcula de verdade (ele tem os dados), e
 * repete estas regras — como o `descontoDeFaltas` já é repetido. Os testes
 * ficam deste lado porque o backend não tem suíte.
 */

/** Salário 3.000 → o dia vale 100,00 (3.000 ÷ 30). */
function partes(over: Partial<ParcelasDaRescisao> = {}): ParcelasDaRescisao {
  return {
    base: 3000,
    diasTrabalhados: 0,
    diasDeFalta: 0,
    creditos: 0,
    adiantamentos: 0,
    ...over,
  }
}

describe('diasTrabalhadosNoMes', () => {
  it('conta do primeiro dia do mês até a saída, inclusive', () => {
    // Sair dia 15 é ter trabalhado 15 dias, e não 14.
    expect(diasTrabalhadosNoMes('2024-01-10', '2026-08-15')).toBe(15)
  })

  it('quem entrou e saiu no mesmo mês recebe só os dias que trabalhou', () => {
    // Entrou dia 10, saiu dia 20: doze dias, não vinte.
    expect(diasTrabalhadosNoMes('2026-08-10', '2026-08-20')).toBe(11)
  })

  it('sair no último dia do mês paga o mês todo', () => {
    expect(diasTrabalhadosNoMes('2024-01-10', '2026-08-31')).toBe(31)
    // Fevereiro tem 28 — e 29 em bissexto.
    expect(diasTrabalhadosNoMes('2024-01-10', '2026-02-28')).toBe(28)
    expect(diasTrabalhadosNoMes('2024-01-10', '2028-02-29')).toBe(29)
  })

  it('sair no dia 1º paga um dia', () => {
    expect(diasTrabalhadosNoMes('2024-01-10', '2026-08-01')).toBe(1)
  })

  it('sem data de admissão, conta o mês desde o dia 1º', () => {
    // Ficha antiga sem `data_contrato`: melhor pagar o mês do que zerar.
    expect(diasTrabalhadosNoMes(null, '2026-08-15')).toBe(15)
  })
})

describe('formatarData com timestamptz', () => {
  /*
   * O DEFEITO QUE A RESCISÃO ENCONTROU. `formatarData` partia a string inteira
   * no '-', e uma coluna `timestamptz` — como o `pago_em` da baixa — saía
   * "20T12:00:00Z/08/2026". Os gêmeos do Cadastro e do Feedback já tinham sido
   * corrigidos com `slice(0, 10)`; este era o último sem.
   */
  it('uma coluna timestamptz sai como data, e não com a hora no meio', () => {
    expect(formatarData('2026-08-20T12:00:00Z')).toBe('20/08/2026')
  })

  it('a coluna date continua como estava', () => {
    expect(formatarData('2026-08-20')).toBe('20/08/2026')
  })
})

describe('calcularRescisao', () => {
  it('o valor do dia é a base ÷ 30, como o desconto de falta', () => {
    // Não é ÷ dias do mês: a convenção da casa mantém o dia igual em fevereiro
    // e em julho, e a rescisão não pode discordar do desconto de falta.
    expect(calcularRescisao(partes({ diasTrabalhados: 1 })).valorDia).toBe(100)
    expect(calcularRescisao(partes({ base: 4500, diasTrabalhados: 1 })).valorDia).toBe(150)
  })

  it('soma dias trabalhados e créditos; desconta adiantamento e falta', () => {
    const r = calcularRescisao(partes({ diasTrabalhados: 15, creditos: 200, adiantamentos: 500 }))
    expect(r.trabalhados).toBe(1500)
    expect(r.creditos).toBe(200)
    expect(r.adiantamentos).toBe(500)
    // 1500 + 200 − 500 = 1200
    expect(r.total).toBe(1200)
  })

  /*
   * O RECESSO NÃO ENTRA. Eu havia posto, e estava errado: na BRL a rescisão
   * paga o que a pessoa trabalhou, e o saldo de recesso não vira dinheiro na
   * saída. O comentário do `vencimentosRecesso` — "saldo de quem não está mais
   * na empresa é assunto de rescisão" — diz que o saldo SAI daquele quadro, e
   * não que ele é pago aqui. Este teste existe para ninguém reintroduzir.
   */
  it('não existe parcela de recesso na conta', () => {
    const r = calcularRescisao(partes({ diasTrabalhados: 15 }))
    expect(Object.keys(r)).not.toContain('recesso')
    expect(r.total).toBe(1500)
  })

  it('a falta do mês da saída desconta', () => {
    const r = calcularRescisao(partes({ diasTrabalhados: 15, diasDeFalta: 2 }))
    expect(r.faltas).toBe(200)
    expect(r.total).toBe(1300)
  })

  /*
   * O TOTAL TEM QUE FECHAR COM AS PARCELAS DA TELA.
   *
   * O `descontoDeFaltas` arredonda uma vez só no fim, e está certo: lá o número
   * do meio não aparece. Aqui cada parcela é EXIBIDA, e quem confere soma o que
   * vê. Se o total viesse da soma dos valores não arredondados, a tela mostraria
   * parcelas que não fecham com o próprio total.
   */
  it('o total é a soma das parcelas exibidas, centavo a centavo', () => {
    // Base 1.000 → dia 33,333…; 7 dias = 233,33, mais 100,00 de crédito.
    const r = calcularRescisao(partes({ base: 1000, diasTrabalhados: 7, creditos: 100 }))
    expect(r.trabalhados).toBe(233.33)
    expect(r.creditos).toBe(100)
    // 233,33 + 100,00 é o que quem confere soma na tela. Somar os dois em JS dá
    // 333.33000000000004 — comparar com isso testaria o ponto flutuante, e não
    // a regra.
    expect(r.total).toBe(333.33)
  })

  it('base zero não vira NaN nem divisão estranha', () => {
    // Ficha sem `valor_mensal` existe. O certo é zero, e a tela avisa.
    const r = calcularRescisao(partes({ base: 0, diasTrabalhados: 15, creditos: 200 }))
    expect(r.valorDia).toBe(0)
    expect(r.trabalhados).toBe(0)
    expect(r.total).toBe(200)
  })

  /*
   * Adiantamento maior que o saldo é caso REAL: alguém adiantou 80% do salário
   * e saiu no dia 5. O total fica negativo, e a tela precisa dizer isso em vez
   * de esconder num zero — quem sai devendo tem de devolver.
   */
  it('total negativo não é escondido: a pessoa saiu devendo', () => {
    const r = calcularRescisao(partes({ diasTrabalhados: 5, adiantamentos: 2000 }))
    expect(r.total).toBe(-1500)
    expect(r.aFavorDaEmpresa).toBe(true)
  })

  it('total positivo não marca a empresa como credora', () => {
    expect(calcularRescisao(partes({ diasTrabalhados: 15 })).aFavorDaEmpresa).toBe(false)
  })
})

/**
 * O QUE IMPEDE A RESCISÃO DE VIRAR DISTRATO.
 *
 * O distrato é uma ORDEM DE PAGAMENTO, e o banco recusa uma de valor zero: a
 * constraint `solicitacoes_distrato_completo` da 0080 exige `valor > 0`. Sem
 * esta regra, aprovar uma conta fechada em R$ 0,00 chegava ao insert e voltava
 * como **500 Erro interno do servidor** — foi o bug relatado, numa saída cuja
 * ficha não tinha valor mensal.
 *
 * A mensagem diz O QUE FAZER, e por isso separa os três casos: base zero é
 * ficha incompleta (tem conserto na tela do Cadastro); total negativo é a
 * pessoa saindo devendo; zero com base é conta que fechou empatada.
 */
describe('impedimentoDoDistrato', () => {
  it('conta com valor a pagar não tem impedimento', () => {
    expect(impedimentoDoDistrato({ total: 1500, base: 3000 })).toBeNull()
  })

  it('base zero manda preencher o valor mensal na ficha', () => {
    // O caso real: prestador sem ficha. `base` 0 → dia 0 → total 0.
    const motivo = impedimentoDoDistrato({ total: 0, base: 0 })
    expect(motivo).toMatch(/valor mensal/i)
    expect(motivo).toMatch(/ficha/i)
  })

  it('total negativo diz que o acerto é a favor da empresa', () => {
    const motivo = impedimentoDoDistrato({ total: -1500, base: 3000 })
    expect(motivo).toMatch(/a favor da empresa/i)
  })

  it('zero com base preenchida é conta empatada, e diz isso', () => {
    // Adiantamento que consumiu exatamente o que havia a receber.
    const motivo = impedimentoDoDistrato({ total: 0, base: 3000 })
    expect(motivo).toMatch(/R\$ 0,00/)
    expect(motivo).not.toMatch(/ficha/i)
  })

  it('um centavo já é pagamento — a régua é a do banco, não um mínimo nosso', () => {
    expect(impedimentoDoDistrato({ total: 0.01, base: 3000 })).toBeNull()
  })
})
