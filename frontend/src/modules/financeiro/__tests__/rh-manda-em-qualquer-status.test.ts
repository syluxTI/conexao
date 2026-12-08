import { describe, expect, it } from 'vitest'
import {
  acoesDoRh,
  mandaEmQualquerStatus,
  opcoesDeStatus,
  statusAlvoDoAdiantamento,
} from '../../../shared/lib/etapasDoAdiantamento'
import type { AcaoDeStatus } from '../../../shared/lib/etapasDoAdiantamento'
import { opcoesDeStatusDaNota, statusAlvoDaNota } from '../../../shared/lib/etapasDaNota'
import { opcoesDeStatusDoReembolso, statusAlvo } from '../../../shared/lib/etapasDoReembolso'
import { opcoesDeStatusDaCompra, statusAlvoDaCompra } from '../etapasDaCompra'
import {
  impedimentoDoStatus,
  opcoesDeStatus as opcoesDeStatusDaSolicitacao,
} from '../statusDaSolicitacao'
import type { PermissaoDeStatus } from '../statusDaSolicitacao'
import type { Premiacao } from '../../../shared/lib/premiacoes'

/**
 * O RH MANDA EM QUALQUER STATUS, DE QUALQUER TABELA, A QUALQUER MOMENTO —
 * pedido do dono do sistema (06/11/2026), dentro do módulo Financeiro.
 *
 * Até aqui o RH acompanhava a fila de adiantamentos sem menu, não decidia a
 * nota nem o reembolso, e na diária só mudava o status dentro da régua de
 * estados. A régua continua valendo para TODO MUNDO MENOS O RH: para ele, o
 * menu oferece todos os outros estados da linha, e o servidor grava o que ele
 * escolher (`definirStatusComoRh`, nas duas cópias do backend).
 *
 * Estes testes prendem a metade da TELA: o que o menu oferece. A metade do
 * servidor está em `src/test/rh-manda-no-status-nas-duas-pontas.test.ts`.
 */

const RH = { papel: 'rh', funcao: null } as const
const FIN = { papel: 'colaborador', funcao: 'financeiro' } as const
const CFO = { papel: 'colaborador', funcao: 'aprovador_financeiro' } as const
const CLEVEL = { papel: 'cfo', funcao: null } as const

const CARIMBO = '2026-10-01T12:00:00Z'

describe('quem manda em qualquer status', () => {
  it('é o papel RH, e só ele', () => {
    expect(mandaEmQualquerStatus(RH)).toBe(true)
    for (const quem of [FIN, CFO, CLEVEL]) expect(mandaEmQualquerStatus(quem)).toBe(false)
  })
})

describe('a fila de adiantamentos (e a rescisão, que fala a mesma máquina)', () => {
  const TODOS = ['aguardando_cfo', 'aprovado_para_pagamento', 'paga', 'recusado'] as const

  it('o RH recebe menu em TODA etapa, com os três outros estados', () => {
    for (const status of TODOS) {
      const opcoes = opcoesDeStatus({ status, aprovado_cfo_em: CARIMBO }, RH)
      expect(opcoes).toHaveLength(3)
      const alvos = opcoes.map((acao) => statusAlvoDoAdiantamento(acao, { status }))
      expect(alvos).not.toContain(status)
      expect(new Set([...alvos, status])).toEqual(new Set(TODOS))
    }
  })

  it('as ações do RH são nomeadas pelo DESTINO, nunca "aprovar" — que depende de onde se está', () => {
    for (const status of TODOS) {
      expect(acoesDoRh({ status })).not.toContain('aprovar')
      expect(acoesDoRh({ status })).not.toContain('recusar')
    }
  })

  it('o recusado pelo CFO (sem carimbo) também abre para o RH — é ele quem conserta', () => {
    expect(opcoesDeStatus({ status: 'recusado', aprovado_cfo_em: null }, RH)).toHaveLength(3)
  })

  it('o legado lê a etapa certa: "agendado" é "Pagar", e o RH não vê "Pagar" como destino', () => {
    const alvos = opcoesDeStatus({ status: 'agendado' }, RH).map((acao) =>
      statusAlvoDoAdiantamento(acao, { status: 'agendado' }),
    )
    expect(alvos).not.toContain('aprovado_para_pagamento')
  })

  it('os destinos das duas ações novas', () => {
    expect(statusAlvoDoAdiantamento('voltar_cfo', { status: 'paga' })).toBe('aguardando_cfo')
    expect(statusAlvoDoAdiantamento('voltar_pagar', { status: 'paga' })).toBe(
      'aprovado_para_pagamento',
    )
  })

  it('para quem não é RH nada mudou: o CFO decide a primeira etapa, o Financeiro a segunda', () => {
    expect(opcoesDeStatus({ status: 'aguardando_cfo' }, CFO)).toEqual(['aprovar', 'recusar'])
    expect(opcoesDeStatus({ status: 'aguardando_cfo' }, FIN)).toEqual([])
    expect(opcoesDeStatus({ status: 'aprovado_para_pagamento' }, FIN)).toEqual([
      'aprovar',
      'recusar',
    ])
    expect(opcoesDeStatus({ status: 'paga' }, CLEVEL)).toEqual([])
  })
})

describe('a nota fiscal', () => {
  it('o RH alterna entre aguardando, pago e reprovado — os três estados dela', () => {
    const esperado: Record<string, AcaoDeStatus[]> = {
      aguardando_aprovacao: ['marcar_paga', 'marcar_recusado'],
      paga: ['voltar_cfo', 'marcar_recusado'],
      reprovada: ['voltar_cfo', 'marcar_paga'],
    }
    for (const [status, acoes] of Object.entries(esperado)) {
      expect(opcoesDeStatusDaNota({ status }, RH)).toEqual(acoes)
    }
  })

  it('"voltar" na nota é voltar para aguardando pagamento — ela não tem mesa do CFO', () => {
    expect(statusAlvoDaNota('voltar_cfo')).toBe('aguardando_aprovacao')
    expect(statusAlvoDaNota('voltar_pagar')).toBe('aguardando_aprovacao')
  })

  it('o Financeiro continua com o menu de sempre', () => {
    expect(opcoesDeStatusDaNota({ status: 'aguardando_aprovacao' }, FIN)).toEqual([
      'marcar_paga',
      'recusar',
    ])
  })
})

describe('o reembolso, a premiação e a compra', () => {
  it('o RH leva o reembolso a qualquer estado, inclusive de volta à fila', () => {
    const linha = { status: 'paga', competencia_folha: '2026-10-01' }
    const alvos = opcoesDeStatusDoReembolso(linha, RH).map((acao) => statusAlvo(acao, linha))
    expect(new Set(alvos)).toEqual(new Set(['aguardando_aprovacao', 'aprovada', 'reprovada']))
  })

  it('a compra volta para a triagem, e o RH decide até a que ele mesmo pediu', () => {
    const compra = { status: 'paga', aceita_em: CARIMBO, solicitante_id: 'rh1' }
    const quem = { ...RH, id: 'rh1' }
    const alvos = opcoesDeStatusDaCompra(compra, quem).map((acao) => statusAlvoDaCompra(acao, compra))
    expect(new Set(alvos)).toEqual(new Set(['aguardando_financeiro', 'aprovada', 'reprovada']))
  })

  it('quem não é RH continua sem decidir o próprio pedido de compra', () => {
    const compra = { status: 'aguardando_financeiro', aceita_em: null, solicitante_id: 'c1' }
    expect(opcoesDeStatusDaCompra(compra, { ...CFO, id: 'c1' })).toEqual([])
  })
})

describe('a diária, o distrato e a comissão (o menu por tipo)', () => {
  const permissao = (sobre: Partial<PermissaoDeStatus>): PermissaoDeStatus => ({
    ehAprovador: false,
    ehFinanceiro: false,
    ehCLevel: false,
    ehRh: false,
    ehCro: false,
    meuId: 'eu',
    ...sobre,
  })
  const linha = (sobre: Partial<Premiacao>): Premiacao =>
    ({
      id: 's1',
      tipo: 'diaria',
      status: 'reprovada',
      solicitante_id: 'eu',
      beneficiario_id: 'eu',
      aprovada_cro_por: 'eu',
      aprovada_cro_em: CARIMBO,
      evento: false,
      competencia_folha: null,
      ...sobre,
    }) as unknown as Premiacao

  it('o RH não tem impedimento nenhum — nem de estado, nem de cargo, nem de conflito', () => {
    const rh = permissao({ ehRh: true })
    for (const tipo of ['diaria', 'distrato', 'comissao'] as const) {
      for (const alvo of opcoesDeStatusDaSolicitacao(tipo, rh)) {
        const s = linha({ tipo, status: alvo === 'reprovada' ? 'aprovada' : 'reprovada' })
        expect(impedimentoDoStatus(s, alvo, rh)).toBeNull()
      }
    }
  })

  it('o único "não" que sobra para o RH é o status repetido', () => {
    const rh = permissao({ ehRh: true })
    expect(impedimentoDoStatus(linha({ status: 'aprovada' }), 'aprovada', rh)).toMatch(/Já está/)
  })

  it('a nota fiscal ganha "reprovada" no menu por tipo — só para o RH', () => {
    expect(opcoesDeStatusDaSolicitacao('nota_fiscal', permissao({ ehRh: true }))).toContain(
      'reprovada',
    )
    expect(opcoesDeStatusDaSolicitacao('nota_fiscal')).not.toContain('reprovada')
    expect(opcoesDeStatusDaSolicitacao('nota_fiscal', permissao({ ehFinanceiro: true }))).not.toContain(
      'reprovada',
    )
  })

  it('para o C-Level a régua continua: o distrato reprovado não vira aprovado por aqui', () => {
    const clevel = permissao({ ehCLevel: true, meuId: 'outro' })
    expect(
      impedimentoDoStatus(linha({ tipo: 'distrato', status: 'reprovada' }), 'aprovada', clevel),
    ).not.toBeNull()
  })
})
