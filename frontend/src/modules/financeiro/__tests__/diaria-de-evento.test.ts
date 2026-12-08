import { describe, expect, it } from 'vitest'

import {
  destinoDaVolta,
  impedimentoDeCargo,
  impedimentoDeEstado,
  impedimentoDoStatus,
} from '../statusDaSolicitacao'
import type { PermissaoDeStatus } from '../statusDaSolicitacao'
import { chegouAMesa, solicitacoesDaVisao } from '../lib'
import { rotuloDoStatus, type Premiacao } from '../../../shared/lib/premiacoes'
import { funcaoNaFolga } from '../../folgas/lib'

/**
 * A DIÁRIA DE EVENTO PASSA PELO CRO ANTES DO CFO (0099).
 *
 *   de evento     → 'aguardando_cro' → (CRO aprova) → 'aguardando_aprovacao' → CFO
 *   não é evento  → 'aguardando_aprovacao' → CFO, como sempre
 *
 * Quem pede marca se é de evento. O CRO é a função `aprovador_cro`, e aprova só
 * a etapa dele; o Financeiro não aprova. Estas regras espelham o servidor — a
 * tela não oferece o que ele recusaria.
 */

const DIARIA: Premiacao = {
  id: 'd1',
  tipo: 'diaria',
  solicitante_id: 'ulider',
  beneficiario_id: 'u1',
  equipe: null,
  setor: 'Comercial',
  valor: 125,
  motivo: 'turbo',
  motivo_outro: null,
  observacao: null,
  status: 'aguardando_aprovacao',
  prazo_em: '2026-10-02T10:00:00.000Z',
  decidido_por: null,
  decidido_em: null,
  justificativa_decisao: null,
  recebida_por: null,
  recebida_em: null,
  created_at: '2026-09-30T10:00:00.000Z',
  data_ocorrencia: '2026-09-28',
  categoria: 'operacao',
  contexto: 'interno_dia_util',
  vencimento_dias: null,
  vencimento_em: null,
  comprovante_path: null,
  comprovante_nome: null,
  competencia_folha: null,
  excluida_em: null,
  excluida_por: null,
}
const DE_EVENTO_NO_CRO: Premiacao = { ...DIARIA, evento: true, status: 'aguardando_cro' }
const DE_EVENTO_NA_MESA: Premiacao = {
  ...DIARIA,
  evento: true,
  status: 'aguardando_aprovacao',
  aprovada_cro_por: 'ucro',
  aprovada_cro_em: '2026-09-30T12:00:00.000Z',
}

const NENHUM = {
  ehAprovador: false,
  ehFinanceiro: false,
  ehCLevel: false,
  ehRh: false,
  ehCro: false,
} as const

const CFO: PermissaoDeStatus = { ...NENHUM, ehAprovador: true, meuId: 'ucfo' }
const FINANCEIRO: PermissaoDeStatus = { ...NENHUM, ehFinanceiro: true, meuId: 'ufin' }
/** O C-Level que também é o CRO: aprovou a etapa dele e tenta a do CFO. */
const CLEVEL_QUE_E_CRO: PermissaoDeStatus = { ...NENHUM, ehCLevel: true, meuId: 'ucro' }

describe('o menu de status e a etapa do CRO', () => {
  it('na etapa do CRO, nenhuma decisão da mesa se aplica', () => {
    expect(impedimentoDeEstado(DE_EVENTO_NO_CRO, 'aprovada')).toBe(
      'Esta diária de evento ainda aguarda a aprovação do CRO.',
    )
    expect(impedimentoDeEstado(DE_EVENTO_NO_CRO, 'reprovada')).not.toBeNull()
    expect(impedimentoDeEstado(DE_EVENTO_NO_CRO, 'recebida')).not.toBeNull()
  })

  it('"voltar para a fila" não a manda à mesa: ela já está na fila, com o CRO', () => {
    expect(impedimentoDeEstado(DE_EVENTO_NO_CRO, 'aguardando_aprovacao')).toBe(
      'Esta diária já está na fila, aguardando o CRO.',
    )
  })

  it('o C-Level que aprovou como CRO não decide a etapa do CFO', () => {
    expect(impedimentoDeCargo(DE_EVENTO_NA_MESA, 'aprovada', CLEVEL_QUE_E_CRO)).toBe(
      'Quem aprovou como CRO não decide a etapa do CFO da mesma diária.',
    )
    expect(impedimentoDeCargo(DE_EVENTO_NA_MESA, 'aprovada', CFO)).toBeNull()
  })

  it('o Financeiro aprova na mesa, com o mesmo acesso do CFO (0101)', () => {
    expect(impedimentoDeCargo(DE_EVENTO_NA_MESA, 'aprovada', FINANCEIRO)).toBeNull()
  })

  /*
   * A ETAPA DO CRO DEIXOU DE SER INTOCÁVEL pelo menu — para quem manda no
   * status da diária (C-Level, RH, CFO, CRO, Financeiro), que agora muda de
   * qualquer estado. As duas regras acima continuam valendo onde interessa: a
   * de ESTADO, consultada direto, não mudou uma linha; e a das duas assinaturas
   * é conflito de interesse, não ordem de estado, então sobrevive ao
   * afrouxamento. É o que estes dois seguram.
   */
  it('pelo menu, a diária na etapa do CRO já pode ir direto para aprovada', () => {
    expect(impedimentoDoStatus(DE_EVENTO_NO_CRO, 'aprovada', CFO)).toBeNull()
    // E a régua de estado, sozinha, continua dizendo o que sempre disse.
    expect(impedimentoDeEstado(DE_EVENTO_NO_CRO, 'aprovada')).toBe(
      'Esta diária de evento ainda aguarda a aprovação do CRO.',
    )
  })

  it('mas quem assinou como CRO continua barrado na etapa do CFO', () => {
    expect(impedimentoDoStatus(DE_EVENTO_NA_MESA, 'aprovada', CLEVEL_QUE_E_CRO)).toBe(
      'Quem aprovou como CRO não decide a etapa do CFO da mesma diária.',
    )
  })
})

describe('os rótulos da diária dizem de quem é a espera', () => {
  it('a etapa do CRO e a mesa do CFO têm nome', () => {
    expect(rotuloDoStatus('aguardando_cro', 'diaria')).toBe('Aguardando aprovação do CRO')
    expect(rotuloDoStatus('aguardando_aprovacao', 'diaria')).toBe('Aguardando aprovação do CFO')
  })

  it('os outros tipos continuam como estavam', () => {
    expect(rotuloDoStatus('aguardando_aprovacao', 'reembolso')).toBe('Aguardando aprovação')
    expect(rotuloDoStatus('aguardando_aprovacao', 'nota_fiscal')).toBe('Aguardando')
  })
})

describe('o que o CRO enxerga', () => {
  it('a visão do CRO vê as diárias que o banco devolve', () => {
    const lista = [
      { id: 'a', solicitante_id: 'ulider', beneficiario_id: 'u1' },
      { id: 'b', solicitante_id: 'ulider', beneficiario_id: 'u2' },
    ]
    expect(solicitacoesDaVisao(lista, 'aprovador_cro', 'ucro', new Set())).toHaveLength(2)
  })

  it('o CRO não decide folga: a função dele não conta na regra das ausências', () => {
    expect(funcaoNaFolga('aprovador_cro')).toBeNull()
    expect(funcaoNaFolga('financeiro')).toBe('financeiro')
    expect(funcaoNaFolga('aprovador_financeiro')).toBe('aprovador_financeiro')
    expect(funcaoNaFolga(null)).toBeNull()
  })
})

describe('a volta para a fila leva à etapa certa', () => {
  /*
   * O ITEM "AGUARDANDO APROVAÇÃO" FAZ DUAS COISAS, e `destinoDaVolta` é quem
   * nomeia qual — ele é o rótulo que o menu mostra.
   *
   * Numa diária que está NA etapa do CRO, escolher esse item a TIRA de lá: o
   * servidor encaminha para `aprovarComoCro` e ela vai à mesa do CFO. Rotular
   * de "do CRO" prometeria que ela fica onde está. Era o caso que faltava, e
   * passou a importar quando a coluna "Aprovação" saiu e este item virou a
   * única porta da etapa.
   */
  it('da etapa do CRO o destino é a MESA DO CFO — o item tira a diária de lá', () => {
    expect(destinoDaVolta(DE_EVENTO_NO_CRO)).toBe('aguardando_aprovacao')
  })

  it('a diária de evento cuja etapa do CRO não terminou volta para o CRO', () => {
    const reprovadaPeloCro: Premiacao = { ...DIARIA, evento: true, status: 'reprovada', aprovada_cro_em: null }
    expect(destinoDaVolta(reprovadaPeloCro)).toBe('aguardando_cro')
  })

  it('a que passou pelo CRO — ou teve a etapa dispensada — volta para a mesa do CFO', () => {
    expect(destinoDaVolta({ ...DE_EVENTO_NA_MESA, status: 'aprovada' })).toBe('aguardando_aprovacao')
    const dispensada: Premiacao = { ...DIARIA, evento: true, status: 'aprovada', aprovada_cro_por: null, aprovada_cro_em: '2026-09-30T10:00:00.000Z' }
    expect(destinoDaVolta(dispensada)).toBe('aguardando_aprovacao')
  })

  it('o resto volta para a mesa, como sempre', () => {
    expect(destinoDaVolta({ ...DIARIA, status: 'reprovada' })).toBe('aguardando_aprovacao')
  })
})

describe('a mesa do CFO só mostra o que chegou a ela', () => {
  it('a diária de evento na etapa do CRO ainda não chegou à mesa', () => {
    expect(chegouAMesa(DE_EVENTO_NO_CRO)).toBe(false)
  })

  it('a que o CRO reprovou nunca chegou — não é decisão da mesa', () => {
    expect(chegouAMesa({ ...DIARIA, evento: true, status: 'reprovada', aprovada_cro_em: null })).toBe(false)
  })

  it('a que passou pelo CRO, ou teve a etapa dispensada, está na mesa', () => {
    expect(chegouAMesa(DE_EVENTO_NA_MESA)).toBe(true)
    const dispensada: Premiacao = { ...DIARIA, evento: true, aprovada_cro_por: null, aprovada_cro_em: '2026-09-30T10:00:00.000Z' }
    expect(chegouAMesa(dispensada)).toBe(true)
  })

  it('a diária comum está na mesa desde que nasce', () => {
    expect(chegouAMesa(DIARIA)).toBe(true)
  })
})
