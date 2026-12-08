import { describe, expect, it } from 'vitest'
import {
  CAMINHO_DA_NOTA,
  ROTULOS_DA_NOTA,
  ROTULOS_DAS_ACOES_DA_NOTA,
  exigeJustificativaDaNota,
  opcoesDeStatusDaNota,
  opcoesDeFiltroDaNota,
  rotuloDaNota,
  statusAlvoDaNota,
  statusDaNotaNoFluxo,
} from '../../../shared/lib/etapasDaNota'
import type { QuemDecide } from '../etapasDoAdiantamento'

/**
 * A NOTA FISCAL SEM A ETAPA DO CFO (05/11/2026) — pedido do dono do sistema:
 * "remova a opção do status de edição do CFO e deixe somente a opção pago e
 * recusado, sendo possível reverter a ação".
 *
 * O que se prende aqui é a régua do menu: quem decide, o que o menu oferece
 * em cada estado, para que status cada ação volta — e que a volta existe nos
 * dois sentidos.
 */

const CFO: QuemDecide = { papel: 'colaborador', funcao: 'aprovador_financeiro' }
const FINANCEIRO: QuemDecide = { papel: 'colaborador', funcao: 'financeiro' }
const RH: QuemDecide = { papel: 'rh', funcao: null }
const CLEVEL: QuemDecide = { papel: 'cfo', funcao: null }
const CRO: QuemDecide = { papel: 'colaborador', funcao: 'aprovador_cro' }
const PRESTADOR: QuemDecide = { papel: 'colaborador', funcao: null }

describe('o status da nota no vocabulário do adiantamento', () => {
  it('a nota só tem três estados: aguardando pagamento, pago e reprovado', () => {
    expect(statusDaNotaNoFluxo('aguardando_aprovacao')).toBe('aguardando_cfo')
    expect(statusDaNotaNoFluxo('paga')).toBe('paga')
    expect(statusDaNotaNoFluxo('reprovada')).toBe('recusado')
  })

  it('a nota que o CFO já havia aprovado continua aguardando pagamento — não há mais mesa dele', () => {
    expect(statusDaNotaNoFluxo('aprovada')).toBe('aguardando_cfo')
  })

  it('a espera se chama "Aguardando pagamento", e não "Aguardando CFO"', () => {
    expect(rotuloDaNota('aguardando_aprovacao')).toBe('Aguardando pagamento')
    expect(rotuloDaNota('aprovada')).toBe('Aguardando pagamento')
    expect(rotuloDaNota('paga')).toBe('Pago')
    expect(rotuloDaNota('reprovada')).toBe('Reprovado')
    expect(ROTULOS_DA_NOTA.aguardando_cfo).toBe('Aguardando pagamento')
  })

  it('o filtro de status lista o caminho inteiro, sem a etapa do CFO', () => {
    expect(CAMINHO_DA_NOTA).toEqual(['aguardando_cfo', 'paga', 'recusado'])
    expect(opcoesDeFiltroDaNota().map((o) => o.label)).toEqual([
      'Aguardando pagamento',
      'Pago',
      'Reprovado',
    ])
  })
})

describe('o que o menu oferece — só o Financeiro decide, e só entre pago e reprovado', () => {
  it('na nota que aguarda, o Financeiro marca pago ou reprova', () => {
    expect(opcoesDeStatusDaNota({ status: 'aguardando_aprovacao' }, FINANCEIRO)).toEqual([
      'marcar_paga',
      'recusar',
    ])
    // A aprovada pelo CFO antes da mudança é a mesma espera.
    expect(opcoesDeStatusDaNota({ status: 'aprovada' }, FINANCEIRO)).toEqual([
      'marcar_paga',
      'recusar',
    ])
  })

  it('a decisão é reversível: a paga volta a reprovada, e a reprovada volta a paga', () => {
    expect(opcoesDeStatusDaNota({ status: 'paga' }, FINANCEIRO)).toEqual(['marcar_recusado'])
    expect(opcoesDeStatusDaNota({ status: 'reprovada' }, FINANCEIRO)).toEqual(['marcar_paga'])
  })

  it('a reprovada volta a paga MESMO sem o carimbo do CFO — a assinatura dele deixou de existir', () => {
    expect(
      opcoesDeStatusDaNota({ status: 'reprovada', competencia_folha: null }, FINANCEIRO),
    ).toEqual(['marcar_paga'])
  })

  it('o CFO não edita mais o status da nota — nem o C-Level, o CRO ou o prestador', () => {
    for (const status of ['aguardando_aprovacao', 'aprovada', 'paga', 'reprovada']) {
      for (const quem of [CFO, CLEVEL, CRO, PRESTADOR]) {
        expect(opcoesDeStatusDaNota({ status }, quem)).toEqual([])
      }
    }
  })

  it('o RH manda em qualquer status da nota (06/11/2026): os dois outros estados, sempre', () => {
    for (const status of ['aguardando_aprovacao', 'aprovada', 'paga', 'reprovada']) {
      expect(opcoesDeStatusDaNota({ status }, RH)).toHaveLength(2)
    }
  })

  it('as opções do menu se chamam "Pago" e "Reprovado" — o nome do estado em que a nota fica', () => {
    expect(ROTULOS_DAS_ACOES_DA_NOTA.marcar_paga).toBe('Pago')
    expect(ROTULOS_DAS_ACOES_DA_NOTA.recusar).toBe('Reprovado')
    expect(ROTULOS_DAS_ACOES_DA_NOTA.marcar_recusado).toBe('Reprovado')
  })
})

describe('a ação do menu vira o status que o servidor grava', () => {
  it('pago grava paga; reprovar e a volta para reprovado gravam reprovada', () => {
    expect(statusAlvoDaNota('marcar_paga')).toBe('paga')
    expect(statusAlvoDaNota('recusar')).toBe('reprovada')
    expect(statusAlvoDaNota('marcar_recusado')).toBe('reprovada')
  })

  it('"aprovar" nunca grava aprovada: a nota não passa mais pela mesa do CFO', () => {
    expect(statusAlvoDaNota('aprovar')).toBe('paga')
  })

  it('reprovar a nota que aguarda pede justificativa; desfazer um pago é um clique', () => {
    expect(exigeJustificativaDaNota('recusar')).toBe(true)
    expect(exigeJustificativaDaNota('marcar_recusado')).toBe(false)
    expect(exigeJustificativaDaNota('marcar_paga')).toBe(false)
  })
})
