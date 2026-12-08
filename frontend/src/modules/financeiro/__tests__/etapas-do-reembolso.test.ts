import { describe, expect, it } from 'vitest'
import {
  comoAdiantamento,
  exigeJustificativa,
  opcoesDeStatusDoReembolso,
  statusAlvo,
  statusNoFluxo,
} from '../etapasDoReembolso'
import type { QuemDecide } from '../etapasDoAdiantamento'

/**
 * O REEMBOLSO NO FLUXO DO ADIANTAMENTO (30/10/2026).
 *
 * O que se prende aqui é a TRADUÇÃO: a máquina de estados é a de
 * `etapasDoAdiantamento`, e tem a própria suíte. Estes testes garantem que o
 * reembolso entra nela com o status certo e com o carimbo do CFO derivado do
 * jeito que o servidor grava — e que a ação do menu volta para o status que o
 * servidor aceita.
 */

const CFO: QuemDecide = { papel: 'colaborador', funcao: 'aprovador_financeiro' }
const FINANCEIRO: QuemDecide = { papel: 'colaborador', funcao: 'financeiro' }
const RH: QuemDecide = { papel: 'rh', funcao: null }
const CLEVEL: QuemDecide = { papel: 'cfo', funcao: null }
const LIDER: QuemDecide = { papel: 'lider', funcao: null }

const linha = (status: string, competencia_folha: string | null = null) => ({
  status,
  competencia_folha,
})

describe('o status do reembolso no vocabulário do adiantamento', () => {
  it('as quatro etapas se traduzem uma a uma', () => {
    expect(statusNoFluxo('aguardando_aprovacao')).toBe('aguardando_cfo')
    expect(statusNoFluxo('aprovada')).toBe('aprovado_para_pagamento')
    expect(statusNoFluxo('paga')).toBe('paga')
    expect(statusNoFluxo('reprovada')).toBe('recusado')
  })

  it('o legado cai na mesa do CFO, e a entrega conferida lê como pago', () => {
    expect(statusNoFluxo('aguardando_cro')).toBe('aguardando_cfo')
    expect(statusNoFluxo('aguardando_financeiro')).toBe('aguardando_cfo')
    expect(statusNoFluxo('recebida')).toBe('paga')
  })
})

describe('o carimbo do CFO é derivado da competência', () => {
  it('aprovada e paga passaram pelo CFO por definição', () => {
    expect(comoAdiantamento(linha('aprovada')).aprovado_cfo_em).not.toBeNull()
    expect(comoAdiantamento(linha('paga')).aprovado_cfo_em).not.toBeNull()
  })

  it('a reprovada só tem o carimbo se ainda carrega a competência', () => {
    // Reprovada pelo CFO: `decidir` não grava competência ao reprovar.
    expect(comoAdiantamento(linha('reprovada', null)).aprovado_cfo_em).toBeNull()
    // Reprovada pelo Financeiro depois do CFO: a competência da aprovação ficou.
    expect(comoAdiantamento(linha('reprovada', '2026-10-01')).aprovado_cfo_em).toBe('2026-10-01')
  })
})

describe('o que o menu oferece — a mesma régua da fila de adiantamentos', () => {
  it('na mesa do CFO, só o CFO aprova ou reprova', () => {
    expect(opcoesDeStatusDoReembolso(linha('aguardando_aprovacao'), CFO)).toEqual([
      'aprovar',
      'recusar',
    ])
    expect(opcoesDeStatusDoReembolso(linha('aguardando_aprovacao'), FINANCEIRO)).toEqual([])
    // O RH manda em qualquer status (06/11/2026): os três outros estados.
    expect(opcoesDeStatusDoReembolso(linha('aguardando_aprovacao'), RH)).toHaveLength(3)
    expect(opcoesDeStatusDoReembolso(linha('aguardando_aprovacao'), CLEVEL)).toEqual([])
    expect(opcoesDeStatusDoReembolso(linha('aguardando_aprovacao'), LIDER)).toEqual([])
  })

  it('em "Pagar", só o Financeiro decide — o CFO perde a linha de vista', () => {
    expect(opcoesDeStatusDoReembolso(linha('aprovada', '2026-10-01'), FINANCEIRO)).toEqual([
      'aprovar',
      'recusar',
    ])
    expect(opcoesDeStatusDoReembolso(linha('aprovada', '2026-10-01'), CFO)).toEqual([])
  })

  it('o Financeiro mexe no fim: a paga volta a reprovada', () => {
    expect(opcoesDeStatusDoReembolso(linha('paga', '2026-10-01'), FINANCEIRO)).toEqual([
      'marcar_recusado',
    ])
    expect(opcoesDeStatusDoReembolso(linha('paga', '2026-10-01'), CFO)).toEqual([])
    expect(opcoesDeStatusDoReembolso(linha('paga', '2026-10-01'), RH)).toHaveLength(3)
  })

  it('a reprovada DEPOIS do CFO volta a paga; a reprovada PELO CFO não', () => {
    // A trava de dinheiro: sem a assinatura do CFO não há o que pagar.
    expect(opcoesDeStatusDoReembolso(linha('reprovada', '2026-10-01'), FINANCEIRO)).toEqual([
      'marcar_paga',
    ])
    expect(opcoesDeStatusDoReembolso(linha('reprovada', null), FINANCEIRO)).toEqual([])
  })
})

describe('a ação do menu vira o status que o servidor grava', () => {
  it('aprovar depende de onde a linha está: aprovada na mesa do CFO, paga na do Financeiro', () => {
    expect(statusAlvo('aprovar', linha('aguardando_aprovacao'))).toBe('aprovada')
    expect(statusAlvo('aprovar', linha('aprovada', '2026-10-01'))).toBe('paga')
  })

  it('reprovar e a correção para reprovado gravam reprovada; a correção para pago grava paga', () => {
    expect(statusAlvo('recusar', linha('aguardando_aprovacao'))).toBe('reprovada')
    expect(statusAlvo('marcar_recusado', linha('paga'))).toBe('reprovada')
    expect(statusAlvo('marcar_paga', linha('reprovada', '2026-10-01'))).toBe('paga')
  })

  it('só a reprovação de etapa pede justificativa — a correção do fim é um clique', () => {
    expect(exigeJustificativa('recusar')).toBe(true)
    expect(exigeJustificativa('marcar_recusado')).toBe(false)
    expect(exigeJustificativa('aprovar')).toBe(false)
    expect(exigeJustificativa('marcar_paga')).toBe(false)
  })
})
