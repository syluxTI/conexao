import { describe, expect, it } from 'vitest'
import { ABAS, abasDaVisao } from '../lib'

/**
 * AS ABAS DO CADASTRO, POR VISÃO.
 *
 * Até a 0132 a função Financeiro via UMA aba (os ativos) e três blocos da
 * ficha, pelas duas RPCs recortadas da 0053. A decisão de produto mudou: o
 * Financeiro passa a enxergar o Cadastro INTEIRO, como o C-Level — todas as
 * abas e a ficha completa, em leitura. O que continua só do RH é escrever:
 * cadastrar, editar, desligar, gerar senha.
 *
 * A tela não é a barreira — quem abre a leitura é a 0132, policy por policy.
 * Esta função existe para a tela oferecer exatamente o que o banco entrega, e
 * o teste prende a régua: Financeiro e C-Level são a MESMA lista de abas.
 */
describe('abasDaVisao', () => {
  it('o financeiro vê todas as abas, menos a de cadastro novo — como o C-Level', () => {
    const doFinanceiro = abasDaVisao('financeiro').map((a) => a.id)
    expect(doFinanceiro).toEqual(abasDaVisao('cfo').map((a) => a.id))
    expect(doFinanceiro).not.toContain('novo')
    for (const aba of ['ativos', 'desligados', 'turnover', 'minimo', 'saida']) {
      expect(doFinanceiro).toContain(aba)
    }
  })

  it('o RH continua com todas as abas, inclusive a de cadastro novo', () => {
    expect(abasDaVisao('rh')).toHaveLength(ABAS.length)
  })

  it('o C-Level tem todas menos a de cadastro novo, como antes', () => {
    const doCfo = abasDaVisao('cfo').map((a) => a.id)
    expect(doCfo).not.toContain('novo')
    expect(doCfo).toHaveLength(ABAS.length - 1)
  })

  it('nenhuma visão fica sem aba nenhuma — a tela sempre tem onde abrir', () => {
    for (const visao of ['rh', 'cfo', 'financeiro'] as const) {
      expect(abasDaVisao(visao).length).toBeGreaterThan(0)
    }
  })
})
