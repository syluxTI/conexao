import { describe, expect, it } from 'vitest'
import { competenciaDoDesconto } from '../lib'

/**
 * EM QUE FOLHA O ADIANTAMENTO É DESCONTADO.
 *
 * Era o mês SEGUINTE ao pagamento. Um adiantamento pago em 26/08 ia descontar
 * na folha de setembro, e a de agosto — a que o RH tem aberta na tela — não
 * mostrava nada. Ninguém escolheu isso: a tela só manda a data de pagamento, e
 * o resto era um padrão do backend que ninguém via.
 *
 * A regra da casa é outra: desconta no mês em que o dinheiro saiu. Quem pediu e
 * recebeu em agosto tem o desconto na folha de agosto.
 *
 * ⚠️ A regra existe em TRÊS lugares: aqui, no `backend/` e na edge function —
 * os testes ficam aqui porque o backend não tem suíte. Mudou uma, mude as
 * outras.
 */
describe('a competência de desconto de um adiantamento', () => {
  it('é o mês do PAGAMENTO, e não o seguinte', () => {
    // O caso que trouxe isto à tona: pago em 26/08/2026.
    expect(competenciaDoDesconto('2026-08-26')).toBe('2026-08-01')
  })

  it('o primeiro e o último dia do mês caem na mesma folha', () => {
    expect(competenciaDoDesconto('2026-08-01')).toBe('2026-08-01')
    expect(competenciaDoDesconto('2026-08-31')).toBe('2026-08-01')
  })

  it('pagamento em dezembro NÃO atravessa o ano', () => {
    // Com a regra antiga, dezembro caía em janeiro do ano seguinte — o desconto
    // pulava de exercício.
    expect(competenciaDoDesconto('2026-12-20')).toBe('2026-12-01')
  })

  it('pagamento em janeiro fica em janeiro', () => {
    expect(competenciaDoDesconto('2026-01-05')).toBe('2026-01-01')
  })

  it('devolve sempre o dia 1º — é o formato que a coluna de competência guarda', () => {
    expect(competenciaDoDesconto('2026-02-29')).toMatch(/^\d{4}-\d{2}-01$/)
  })
})
