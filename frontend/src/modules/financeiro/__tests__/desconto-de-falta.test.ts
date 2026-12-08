import { describe, expect, it } from 'vitest'
import { descontoDeFaltas, diasNaCompetencia } from '../lib'

/**
 * O DESCONTO DA FALTA — a conta que mexe no pagamento de gente.
 *
 * Regra combinada: `base ÷ 30 × dias`. Trinta dias corridos sempre, para o
 * valor do dia não mudar entre fevereiro e julho.
 *
 * Os dois erros que estes testes existem para pegar são silenciosos: um
 * arredondamento na ordem errada, que tira centavos do salário de alguém, e uma
 * falta na virada do mês contada duas vezes ou nenhuma.
 */
describe('descontoDeFaltas', () => {
  it('desconta um dia como base ÷ 30', () => {
    expect(descontoDeFaltas(5000, 1)).toBe(166.67)
  })

  it('dois dias descontam o dobro do valor exato, não o dobro do arredondado', () => {
    // 5000/30 = 166,6667. O certo é 333,33 — arredondar antes daria 333,34.
    expect(descontoDeFaltas(5000, 2)).toBe(333.33)
  })

  it('é proporcional: cinco dias são cinco vezes um dia', () => {
    expect(descontoDeFaltas(3000, 5)).toBe(500)
  })

  it('o mês inteiro zera o pagamento, e não passa disso', () => {
    expect(descontoDeFaltas(5000, 30)).toBe(5000)
  })

  it('sem falta não há desconto', () => {
    expect(descontoDeFaltas(5000, 0)).toBe(0)
  })

  it('não inventa desconto para quem não tem base', () => {
    expect(descontoDeFaltas(0, 3)).toBe(0)
  })
})

describe('diasNaCompetencia', () => {
  it('conta dias corridos dentro do mês', () => {
    expect(diasNaCompetencia('2026-03-01', '2026-03-10', '2026-03-12')).toBe(3)
  })

  it('um dia só conta um', () => {
    expect(diasNaCompetencia('2026-03-01', '2026-03-10', '2026-03-10')).toBe(1)
  })

  /** A falta que atravessa a virada é dividida — cada mês fecha a sua folha. */
  it('reparte a falta que cruza o mês entre as duas competências', () => {
    expect(diasNaCompetencia('2026-09-01', '2026-09-30', '2026-10-02')).toBe(1)
    expect(diasNaCompetencia('2026-10-01', '2026-09-30', '2026-10-02')).toBe(2)
  })

  it('a soma das partes é a falta inteira, sem perder nem repetir dia', () => {
    const setembro = diasNaCompetencia('2026-09-01', '2026-09-28', '2026-10-03')
    const outubro = diasNaCompetencia('2026-10-01', '2026-09-28', '2026-10-03')
    expect(setembro + outubro).toBe(6)
  })

  it('falta de outro mês não entra nesta competência', () => {
    expect(diasNaCompetencia('2026-03-01', '2026-01-05', '2026-01-08')).toBe(0)
    expect(diasNaCompetencia('2026-03-01', '2026-05-05', '2026-05-08')).toBe(0)
  })

  it('pega o último dia do mês, inclusive em fevereiro bissexto', () => {
    expect(diasNaCompetencia('2026-01-01', '2026-01-31', '2026-01-31')).toBe(1)
    expect(diasNaCompetencia('2024-02-01', '2024-02-29', '2024-02-29')).toBe(1)
    // 2026 não é bissexto: o dia 29 não existe, e a falta que o cita para em 28.
    expect(diasNaCompetencia('2026-02-01', '2026-02-01', '2026-03-05')).toBe(28)
  })

  it('o mês inteiro dá o número de dias do mês', () => {
    expect(diasNaCompetencia('2026-04-01', '2026-01-01', '2026-12-31')).toBe(30)
    expect(diasNaCompetencia('2026-07-01', '2026-01-01', '2026-12-31')).toBe(31)
  })
})
