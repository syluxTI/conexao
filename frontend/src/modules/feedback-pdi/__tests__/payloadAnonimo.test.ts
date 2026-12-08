import { describe, expect, it } from 'vitest'
import {
  montarPayloadAnonimo,
  type MetaCrua,
} from '../../../../../backend/src/modules/feedbackPdi/payloadMetas'

/**
 * A promessa do relatório: a análise da IA fala de setor e de número, e quem
 * cumpriu o quê NUNCA sai da empresa.
 *
 * Este teste mora no frontend porque é aqui que a suíte roda (o backend não tem
 * uma), e importa a função do backend pelo caminho relativo — é o único lugar
 * onde o payload é montado. Se alguém acrescentar um campo com nome, id ou
 * e-mail lá, isto fica vermelho.
 */

const HOJE = '2026-08-06'

function meta(parcial: Partial<MetaCrua> = {}): MetaCrua {
  return {
    user_id: '3869c845-595f-445e-aaa4-262e65034a71',
    setor: null,
    titulo: 'Fechar 10 contratos',
    descricao: 'Detalhamento da meta',
    data_venc: '2026-09-01',
    status: 'andamento',
    ...parcial,
  }
}

const SETORES = { '3869c845-595f-445e-aaa4-262e65034a71': 'Comercial' }

describe('montarPayloadAnonimo · o que atravessa a fronteira', () => {
  it('leva só meta, setor, situação e prazo — mais nada', () => {
    const [linha] = montarPayloadAnonimo([meta()], SETORES, HOJE)
    expect(Object.keys(linha).sort()).toEqual(['meta', 'prazo', 'setor', 'situacao'])
  })

  it('não leva o id do dono, nem em campo nenhum', () => {
    const serializado = JSON.stringify(montarPayloadAnonimo([meta()], SETORES, HOJE))
    expect(serializado).not.toContain('3869c845')
    expect(serializado).not.toMatch(/user_id|autor_id/)
  })

  it('resolve o setor sem carregar o dono junto', () => {
    const [linha] = montarPayloadAnonimo([meta()], SETORES, HOJE)
    expect(linha.setor).toBe('Comercial')
  })

  it('quem não tem setor vira "Sem setor", não um id solto', () => {
    const [linha] = montarPayloadAnonimo([meta({ user_id: 'orfa' })], SETORES, HOJE)
    expect(linha.setor).toBe('Sem setor')
  })

  it('a meta DO SETOR (0105) leva o setor dela, sem passar pelo mapa de donos', () => {
    const [linha] = montarPayloadAnonimo(
      [meta({ user_id: null, setor: 'Marketing' })],
      SETORES,
      HOJE,
    )
    expect(linha.setor).toBe('Marketing')
    expect(Object.keys(linha).sort()).toEqual(['meta', 'prazo', 'setor', 'situacao'])
  })

  it('classifica a situação igual à tela: cumprida vence a data', () => {
    const linhas = montarPayloadAnonimo(
      [
        meta({ data_venc: '2026-01-01', status: 'cumprida' }),
        meta({ data_venc: '2026-01-01' }),
        meta({ data_venc: '2026-12-01' }),
      ],
      SETORES,
      HOJE,
    )
    expect(linhas.map((l) => l.situacao)).toEqual(['cumprida', 'vencida', 'andamento'])
  })

  it('meta sem prazo diz isso, em vez de mandar null para a IA ler', () => {
    const [linha] = montarPayloadAnonimo([meta({ data_venc: null })], SETORES, HOJE)
    expect(linha.prazo).toBe('sem prazo')
  })

  it('corta descrição gigante — uma meta não pode dominar a chamada', () => {
    const [linha] = montarPayloadAnonimo(
      [meta({ titulo: null, descricao: 'x'.repeat(5000) })],
      SETORES,
      HOJE,
    )
    expect(linha.meta).toHaveLength(300)
  })
})
