import { describe, expect, it } from 'vitest'
import { classificarAdiantamento } from '../lib'

/**
 * QUAL ADIANTAMENTO DESCONTA DESTA FOLHA.
 *
 * É uma decisão de dinheiro com três saídas, e errar em qualquer direção custa:
 * descontar o que ninguém aprovou tira do prestador o que ele não deve;
 * esquecer um agendado deixa a empresa pagar duas vezes o mesmo adiantamento.
 *
 * ⚠️ A regra existe em TRÊS lugares: aqui, no `backend/` e na edge function —
 * os testes ficam aqui porque o backend não tem suíte, como já acontece com
 * `descontoDeFaltas` e `baseDaCompetencia`. Mudou uma, mude as outras.
 */

const AGO = '2026-08-01'

describe('classificar um adiantamento para a folha', () => {
  it('agendado para esta competência: desconta', () => {
    expect(classificarAdiantamento({ status: 'agendado', competencia_desconto: AGO }, AGO)).toBe('desconta')
  })

  it('solicitado: avisa, e NÃO desconta — ninguém decidiu aquilo', () => {
    /*
     * O erro caro na direção contrária. O pedido pode ser recusado; descontar
     * antes da decisão erra a favor da empresa, contra quem pediu.
     */
    expect(classificarAdiantamento({ status: 'solicitado', competencia_desconto: null }, AGO)).toBe('pendente')
  })

  it('solicitado continua pendente mesmo se já tiver competência escrita', () => {
    // O status manda, e não a competência: é a decisão que libera o desconto.
    expect(classificarAdiantamento({ status: 'solicitado', competencia_desconto: AGO }, AGO)).toBe('pendente')
  })

  it('agendado para OUTRO mês não entra nesta folha', () => {
    // O default do agendamento é o mês SEGUINTE ao pagamento: pagar em agosto
    // desconta em setembro. Foi por aqui que veio a dúvida de "cadê o meu".
    expect(classificarAdiantamento({ status: 'agendado', competencia_desconto: '2026-09-01' }, AGO)).toBe('fora')
    expect(classificarAdiantamento({ status: 'agendado', competencia_desconto: '2026-07-01' }, AGO)).toBe('fora')
  })

  it('agendado sem competência não desconta em folha nenhuma', () => {
    // A coluna é nullable no banco; sem ela não há mês a que pertencer, e
    // chutar o mês corrente cobraria de agosto o que pode ser de setembro.
    expect(classificarAdiantamento({ status: 'agendado', competencia_desconto: null }, AGO)).toBe('fora')
  })

  it('recusado não desconta nem avisa', () => {
    expect(classificarAdiantamento({ status: 'recusado', competencia_desconto: AGO }, AGO)).toBe('fora')
  })

  it('status desconhecido cai fora, em vez de virar desconto por engano', () => {
    // Se um status novo nascer amanhã, o padrão seguro é não mexer no dinheiro.
    expect(classificarAdiantamento({ status: 'pago', competencia_desconto: AGO }, AGO)).toBe('fora')
  })
})
