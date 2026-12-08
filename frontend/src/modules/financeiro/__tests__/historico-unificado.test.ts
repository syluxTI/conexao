import { describe, expect, it } from 'vitest'

import { COLUNAS_DO_HISTORICO, montarHistorico } from '../historicoUnificado'
import type { FontesDoHistorico, RescisaoNoHistorico } from '../historicoUnificado'
import type { Adiantamento } from '../lib'
import type { Premiacao } from '../../../shared/lib/premiacoes'

/**
 * O HISTÓRICO CONTABILIZA TUDO (29/10/2026).
 *
 * Pedido do dono do sistema: todos os itens de todas as tabelas do Financeiro
 * entram na tabela do Histórico, e nenhum sai da tabela onde nasceu por estar
 * lá. Este arquivo prende a régua pura — o que entra, o que NÃO entra duas
 * vezes, e como cada fonte vira a mesma linha.
 */

const NOMES: Record<string, string> = { u1: 'Ana Liderada', u2: 'Bruno Alves', ucfo: 'Paulo CFO' }

function solicitacao(over: Partial<Premiacao> = {}): Premiacao {
  return {
    id: 's1',
    tipo: 'premiacao',
    solicitante_id: 'u2',
    beneficiario_id: 'u1',
    equipe: null,
    setor: 'Comercial',
    valor: 250,
    motivo: 'pix_250',
    motivo_outro: null,
    observacao: null,
    status: 'aguardando_aprovacao',
    prazo_em: '2026-10-30T10:00:00.000Z',
    decidido_por: null,
    decidido_em: null,
    justificativa_decisao: null,
    recebida_por: null,
    recebida_em: null,
    created_at: '2026-10-20T10:00:00.000Z',
    data_ocorrencia: null,
    vencimento_dias: null,
    vencimento_em: null,
    categoria: null,
    contexto: null,
    comprovante_path: null,
    comprovante_nome: null,
    ...over,
  } as Premiacao
}

function adiantamento(over: Partial<Adiantamento> = {}): Adiantamento {
  return {
    id: 'a1',
    user_id: 'u1',
    valor: 900,
    salario_base: 3000,
    percentual: 30,
    motivo: 'saude',
    justificativa: null,
    recebimento_desejado: '2026-10-28',
    status: 'aguardando_cfo',
    aprovado_cro_por: null,
    aprovado_cro_em: null,
    aprovado_cfo_por: null,
    aprovado_cfo_em: null,
    data_pagamento: null,
    competencia_desconto: null,
    justificativa_rh: null,
    decidido_por: null,
    created_at: '2026-10-25T10:00:00.000Z',
    ...over,
  }
}

function rescisao(over: Partial<RescisaoNoHistorico> = {}): RescisaoNoHistorico {
  return {
    user_id: 'u2',
    nome: 'Bruno Alves',
    data_saida: '2026-10-15',
    total: 1200,
    pago: null,
    aprovada: null,
    ...over,
  }
}

function fontes(parcial: Partial<FontesDoHistorico> = {}): FontesDoHistorico {
  return {
    solicitacoes: [],
    adiantamentos: [],
    rescisoes: [],
    nomeDe: (id) => (id != null ? (NOMES[id] ?? '—') : '—'),
    tituloDaSolicitacao: (s) => (s.tipo === 'distrato' ? 'Rescisão' : `Tipo ${s.tipo}`),
    detalheDaSolicitacao: (s) => (s.tipo === 'distrato' ? 'A pedido do prestador' : null),
    comprovanteDaSolicitacao: () => '—',
    ...parcial,
  }
}

describe('o que entra no histórico', () => {
  it('toda solicitação entra, sem recorte por tipo nem por etapa', () => {
    const linhas = montarHistorico(
      fontes({
        solicitacoes: [
          solicitacao({ id: 'nf', tipo: 'nota_fiscal' }),
          solicitacao({ id: 'c', tipo: 'compra', status: 'aguardando_financeiro' }),
          solicitacao({ id: 'r', tipo: 'compra', status: 'reprovada' }),
          solicitacao({ id: 'd', tipo: 'diaria', status: 'aguardando_cro', evento: true }),
        ],
      }),
    )
    expect(linhas.map((l) => l.id)).toEqual([
      'solicitacao:nf',
      'solicitacao:c',
      'solicitacao:r',
      'solicitacao:d',
    ])
  })

  it('todo adiantamento entra, de qualquer status, com título "Adiantamento"', () => {
    const linhas = montarHistorico(
      fontes({
        adiantamentos: [
          adiantamento({ id: 'a1', status: 'aguardando_cfo' }),
          adiantamento({ id: 'a2', status: 'recusado' }),
          adiantamento({ id: 'a3', status: 'paga' }),
        ],
      }),
    )
    expect(linhas).toHaveLength(3)
    expect(new Set(linhas.map((l) => l.titulo))).toEqual(new Set(['Adiantamento']))
    expect(linhas.map((l) => l.status).sort()).toEqual(['Aguardando CFO', 'Pago', 'Reprovado'])
  })

  it('a rescisão ainda sem distrato entra como "Em aberto", com a saída na linha de apoio', () => {
    const [linha] = montarHistorico(fontes({ rescisoes: [rescisao()] }))
    expect(linha.titulo).toBe('Rescisão')
    expect(linha.detalhe).toBe('Saída em 15/10/2026')
    expect(linha.quem).toBe('Bruno Alves')
    expect(linha.valor).toBe(1200)
    expect(linha.status).toBe('Em aberto')
    expect(linha.responsavel).toBe('—')
  })

  it('a rescisão APROVADA não entra pela terceira fonte — o distrato dela já é uma solicitação', () => {
    const linhas = montarHistorico(
      fontes({
        solicitacoes: [solicitacao({ id: 'd1', tipo: 'distrato', beneficiario_id: 'u2' })],
        rescisoes: [rescisao({ aprovada: { distrato_id: 'd1', status: 'aguardando_aprovacao' } })],
      }),
    )
    expect(linhas).toHaveLength(1)
    expect(linhas[0].id).toBe('solicitacao:d1')
    expect(linhas[0].titulo).toBe('Rescisão')
  })

  it('a rescisão paga diz "Paga", com a data e quem deu a baixa', () => {
    const [linha] = montarHistorico(
      fontes({
        rescisoes: [rescisao({ pago: { pago_em: '2026-10-20T12:00:00Z', pago_por: 'ucfo' } })],
      }),
    )
    expect(linha.status).toBe('Paga')
    expect(linha.decididoEm).toBe('2026-10-20T12:00:00Z')
    expect(linha.responsavel).toBe('Paulo CFO')
  })
})

describe('como o adiantamento vira linha', () => {
  it('o motivo vai na linha de apoio quando o banco o entrega, e some quando não', () => {
    const [comMotivo, semMotivo] = montarHistorico(
      fontes({
        adiantamentos: [
          adiantamento({ id: 'a1', motivo: 'saude', created_at: '2026-10-26T10:00:00Z' }),
          adiantamento({ id: 'a2', motivo: null, created_at: '2026-10-25T10:00:00Z' }),
        ],
      }),
    )
    expect(comMotivo.detalhe).toBe('Saúde')
    expect(semMotivo.detalhe).toBeNull()
  })

  it('"decidido em" é o carimbo do CFO, e pago é a data do pagamento', () => {
    const [pago, aprovado, esperando] = montarHistorico(
      fontes({
        adiantamentos: [
          adiantamento({
            id: 'a1',
            status: 'paga',
            data_pagamento: '2026-10-29',
            aprovado_cfo_em: '2026-10-27T10:00:00Z',
            aprovado_cfo_por: 'ucfo',
            created_at: '2026-10-26T10:00:00Z',
          }),
          adiantamento({
            id: 'a2',
            status: 'aprovado_para_pagamento',
            aprovado_cfo_em: '2026-10-27T10:00:00Z',
            aprovado_cfo_por: 'ucfo',
            created_at: '2026-10-25T10:00:00Z',
          }),
          adiantamento({ id: 'a3', created_at: '2026-10-24T10:00:00Z' }),
        ],
      }),
    )
    expect(pago.decididoEm).toBe('2026-10-29')
    expect(aprovado.decididoEm).toBe('2026-10-27T10:00:00Z')
    expect(aprovado.responsavel).toBe('Paulo CFO')
    expect(esperando.decididoEm).toBeNull()
    expect(esperando.responsavel).toBe('—')
  })

  it('o recusado leva a justificativa do RH para a célula de status', () => {
    const [linha] = montarHistorico(
      fontes({
        adiantamentos: [
          adiantamento({ status: 'recusado', decidido_por: 'ucfo', justificativa_rh: 'Fora do limite.' }),
        ],
      }),
    )
    expect(linha.status).toBe('Reprovado')
    expect(linha.justificativa).toBe('Fora do limite.')
    expect(linha.classe).toBe('reprovada')
  })
})

describe('a lista única', () => {
  it('vem do mais recente para o mais antigo, misturando as três fontes', () => {
    const linhas = montarHistorico(
      fontes({
        solicitacoes: [solicitacao({ id: 's', created_at: '2026-10-20T10:00:00Z' })],
        adiantamentos: [adiantamento({ id: 'a', created_at: '2026-10-25T10:00:00Z' })],
        rescisoes: [rescisao({ data_saida: '2026-10-22' })],
      }),
    )
    expect(linhas.map((l) => l.origem)).toEqual(['adiantamento', 'rescisao', 'solicitacao'])
  })

  it('os ids não colidem entre fontes com o mesmo id de origem', () => {
    const linhas = montarHistorico(
      fontes({
        solicitacoes: [solicitacao({ id: 'x' })],
        adiantamentos: [adiantamento({ id: 'x' })],
      }),
    )
    expect(new Set(linhas.map((l) => l.id)).size).toBe(2)
  })

  it('o catálogo tem as sete colunas de sempre, nessa ordem', () => {
    expect(COLUNAS_DO_HISTORICO.map((c) => c.label)).toEqual([
      'Beneficiário',
      'Prêmio',
      'Valor',
      'Decidido em',
      'Responsável',
      'Status',
      'Comprovante',
    ])
  })

  it('a coluna do prêmio é buscável pelo título e pela linha de apoio', () => {
    const [linha] = montarHistorico(fontes({ rescisoes: [rescisao()] }))
    const premio = COLUNAS_DO_HISTORICO.find((c) => c.chave === 'premio')!
    expect(premio.texto(linha)).toBe('Rescisão Saída em 15/10/2026')
  })
})
