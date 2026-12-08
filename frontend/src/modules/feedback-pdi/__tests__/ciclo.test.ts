import { describe, expect, it } from 'vitest'
import { ETAPAS_PDI, MARCOS_CHECKIN, datasDosMarcos, etapaAlcancada, formatarData} from '../lib'

describe('datasDosMarcos', () => {
  it('deriva os marcos a partir do início do ciclo', () => {
    // Os mesmos números do protótipo: 01/07/2026 → 31/07, 30/08, 29/09, 01/01/2027.
    expect(datasDosMarcos('2026-07-01')).toEqual({
      Início: '2026-07-01',
      '30 dias': '2026-07-31',
      '60 dias': '2026-08-30',
      '90 dias': '2026-09-29',
      '6 meses': '2027-01-01',
      Encerramento: null,
    })
  })

  it('cobre exatamente os seis marcos, nos mesmos nomes da tela', () => {
    // Se alguém renomear um marco em MARCOS_CHECKIN e esquecer daqui, a data
    // some da linha sem erro nenhum.
    expect(Object.keys(datasDosMarcos('2026-01-10'))).toEqual([...MARCOS_CHECKIN])
  })

  it('o encerramento não tem data derivada', () => {
    // No original é "fim do ciclo": depende do encerramento real, não de conta.
    expect(datasDosMarcos('2026-01-10').Encerramento).toBeNull()
  })

  it('sem data de início, nenhum marco tem data', () => {
    const marcos = datasDosMarcos('')
    expect(Object.values(marcos).every((d) => d === null)).toBe(true)
  })

  it('atravessa a virada do ano somando dias', () => {
    expect(datasDosMarcos('2026-12-20')['30 dias']).toBe('2027-01-19')
  })

  it('somando 6 meses, encurta o dia quando o mês de destino é mais curto', () => {
    // 31/08 + 6 meses não existe (31/02). Sem tratar, o Date do JS transborda
    // para março e a régua mostraria uma data depois do fim do ciclo.
    expect(datasDosMarcos('2026-08-31')['6 meses']).toBe('2027-02-28')
  })

  it('respeita o ano bissexto ao encurtar', () => {
    expect(datasDosMarcos('2027-08-31')['6 meses']).toBe('2028-02-29')
  })
})

describe('etapaAlcancada', () => {
  it('as etapas anteriores à atual contam como cumpridas', () => {
    // A régua do original pinta as anteriores de navy e marca a atual.
    expect(etapaAlcancada('diagnostico', 'plano')).toBe('cumprida')
    expect(etapaAlcancada('conversa_1a1', 'plano')).toBe('cumprida')
  })

  it('a etapa atual é a atual, não cumprida', () => {
    expect(etapaAlcancada('plano', 'plano')).toBe('atual')
  })

  it('as seguintes ficam pendentes', () => {
    expect(etapaAlcancada('execucao', 'plano')).toBe('pendente')
    expect(etapaAlcancada('fechamento', 'plano')).toBe('pendente')
  })

  it('sem etapa registrada, nenhuma aparece cumprida', () => {
    // Plano antigo (anterior à 0027) não tem etapa; inventar progresso seria
    // pior do que mostrar a régua zerada.
    for (const etapa of ETAPAS_PDI) {
      expect(etapaAlcancada(etapa, null)).toBe('pendente')
    }
  })
})

describe('formatarData', () => {
  it('exibe uma data ISO no formato brasileiro', () => {
    expect(formatarData('2026-07-20')).toBe('20/07/2026')
  })

  it('aceita timestamp completo, não só a data', () => {
    // `pdi_planos.updated_at` é timestamptz. Partindo a string inteira no '-',
    // o dia virava "20T00:00:00+00:00" e o histórico exibia lixo na tela.
    expect(formatarData('2026-07-20T00:00:00+00:00')).toBe('20/07/2026')
    expect(formatarData('2026-06-30T14:32:11.482Z')).toBe('30/06/2026')
  })
})
