import { describe, expect, it } from 'vitest'
import {
  competenciaDaLinha,
  competenciasDoHistorico,
  filtrarPorCompetencia,
  rotuloDaCompetencia,
} from '../competenciaDoHistorico'
import type { Premiacao } from '../../../shared/lib/premiacoes'

/**
 * O SELETOR DE MÊS da tabela de Diárias.
 *
 * A pergunta que ele responde é "o que foi lançado em agosto?", e ela só tem
 * uma resposta certa se o mês da linha for lido do MESMO campo que a coluna
 * "Data" mostra — `data_ocorrencia`, com o dia do pedido só como recurso. Ler
 * `created_at` direto poria a diária do dia 31 de julho lançada em 2 de agosto
 * no mês errado, e a tela mostraria 31/07 numa lista que diz "Agosto".
 */

function linha(parcial: Partial<Premiacao>): Premiacao {
  return {
    id: 'x',
    tipo: 'diaria',
    solicitante_id: 's1',
    beneficiario_id: 'b1',
    equipe: null,
    setor: 'Comercial',
    valor: 125,
    motivo: 'evento',
    motivo_outro: null,
    observacao: null,
    status: 'aguardando_aprovacao',
    prazo_em: '2026-08-12T00:00:00Z',
    decidido_por: null,
    decidido_em: null,
    justificativa_decisao: null,
    recebida_por: null,
    recebida_em: null,
    created_at: '2026-08-02T09:00:00Z',
    data_ocorrencia: null,
    categoria: 'producao',
    contexto: 'interno_dia_util',
    comprovante_path: null,
    comprovante_nome: null,
    competencia_folha: null,
    excluida_em: null,
    excluida_por: null,
    ...parcial,
  } as Premiacao
}

describe('competenciaDaLinha', () => {
  it('lê o mês do dia em que a diária OCORREU, não do dia do pedido', () => {
    const s = linha({ data_ocorrencia: '2026-07-31', created_at: '2026-08-02T09:00:00Z' })
    expect(competenciaDaLinha(s)).toBe('2026-07')
  })

  it('sem data de ocorrência, recorre ao dia do pedido — é o que a coluna mostra', () => {
    expect(competenciaDaLinha(linha({ data_ocorrencia: null }))).toBe('2026-08')
  })
})

describe('competenciasDoHistorico', () => {
  const hoje = new Date(2026, 8, 7) // setembro/2026, hora local

  it('vai do mês mais antigo até o mês de hoje, do mais recente para o mais antigo', () => {
    const lista = [
      linha({ id: 'a', data_ocorrencia: '2026-06-10' }),
      linha({ id: 'b', data_ocorrencia: '2026-08-02' }),
    ]
    expect(competenciasDoHistorico(lista, hoje)).toEqual([
      '2026-09',
      '2026-08',
      '2026-07',
      '2026-06',
    ])
  })

  it('não pula mês vazio — buraco na lista pareceria defeito, não ausência de diária', () => {
    const lista = [linha({ id: 'a', data_ocorrencia: '2026-06-10' })]
    expect(competenciasDoHistorico(lista, hoje)).toContain('2026-07')
  })

  it('atravessa a virada do ano sem inventar mês 13', () => {
    const lista = [linha({ id: 'a', data_ocorrencia: '2025-11-20' })]
    const meses = competenciasDoHistorico(lista, new Date(2026, 0, 15))
    expect(meses).toEqual(['2026-01', '2025-12', '2025-11'])
  })

  it('uma diária marcada para o futuro estica a lista até ela', () => {
    const lista = [linha({ id: 'a', data_ocorrencia: '2026-11-03' })]
    expect(competenciasDoHistorico(lista, hoje)[0]).toBe('2026-11')
  })

  it('sem nenhum lançamento não há mês nenhum para escolher', () => {
    expect(competenciasDoHistorico([], hoje)).toEqual([])
  })
})

describe('filtrarPorCompetencia', () => {
  const lista = [
    linha({ id: 'a', data_ocorrencia: '2026-08-02' }),
    linha({ id: 'b', data_ocorrencia: '2026-07-31' }),
  ]

  it('devolve só as linhas do mês escolhido', () => {
    expect(filtrarPorCompetencia(lista, '2026-07').map((s) => s.id)).toEqual(['b'])
  })

  it('sem mês escolhido devolve tudo — o seletor em branco não é filtro', () => {
    expect(filtrarPorCompetencia(lista, '')).toHaveLength(2)
  })
})

describe('rotuloDaCompetencia', () => {
  it('escreve o mês por extenso e o ano, como se lê em voz alta', () => {
    expect(rotuloDaCompetencia('2026-09')).toBe('Setembro de 2026')
    expect(rotuloDaCompetencia('2025-01')).toBe('Janeiro de 2025')
  })
})
