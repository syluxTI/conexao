import { describe, expect, it } from 'vitest'
import {
  agruparMetas,
  hojeIso,
  paginar,
  statusDaMeta,
  STATUS_META_LABEL,
  STATUS_META_PILL,
  type Meta,
} from '../lib'

function meta(over: Partial<Meta> = {}): Meta {
  return {
    id: 'm1',
    user_id: 'u1',
    setor: null,
    autor_id: 'a1',
    titulo: null,
    descricao: 'Entregar o relatório',
    data_venc: null,
    status: 'andamento',
    observacao: null,
    concluida_em: null,
    baixa_por: null,
    baixa_em: null,
    anexo_path: null,
    anexo_nome: null,
    created_at: '2026-01-01T00:00:00Z',
    ...over,
  }
}

const ONTEM = '2020-01-01'
const DEPOIS = '2099-12-31'

describe('agruparMetas', () => {
  it('separa em andamento, alcançadas e não alcançadas', () => {
    const emDia = meta({ id: 'a', data_venc: DEPOIS })
    const cumprida = meta({ id: 'b', status: 'cumprida', concluida_em: '2026-02-02' })
    const vencida = meta({ id: 'c', data_venc: ONTEM })

    const grupos = agruparMetas([emDia, cumprida, vencida])

    expect(grupos.andamento.map((m) => m.id)).toEqual(['a'])
    expect(grupos.alcancadas.map((m) => m.id)).toEqual(['b'])
    expect(grupos.naoAlcancadas.map((m) => m.id)).toEqual(['c'])
  })

  it('meta cumprida depois do vencimento conta como alcançada, não como vencida', () => {
    // Entregar atrasado ainda é entregar; o original também dá precedência ao
    // status gravado sobre a data.
    const grupos = agruparMetas([
      meta({ id: 'x', status: 'cumprida', data_venc: ONTEM, concluida_em: '2026-03-03' }),
    ])
    expect(grupos.alcancadas.map((m) => m.id)).toEqual(['x'])
    expect(grupos.naoAlcancadas).toHaveLength(0)
  })

  it('meta sem data de vencimento nunca vence', () => {
    const grupos = agruparMetas([meta({ id: 'y', data_venc: null })])
    expect(grupos.andamento.map((m) => m.id)).toEqual(['y'])
    expect(grupos.naoAlcancadas).toHaveLength(0)
  })

  it('meta que vence hoje ainda está em andamento', () => {
    // O dia do vencimento é do colaborador — só vira atraso a partir do dia
    // seguinte.
    const grupos = agruparMetas([meta({ id: 'z', data_venc: hojeIso() })])
    expect(grupos.andamento.map((m) => m.id)).toEqual(['z'])
  })

  it('preserva a ordem de entrada dentro de cada grupo', () => {
    // A lista já vem ordenada por data de criação do banco; reordenar aqui
    // embaralharia sem motivo.
    const grupos = agruparMetas([
      meta({ id: '1', data_venc: DEPOIS }),
      meta({ id: '2', data_venc: DEPOIS }),
      meta({ id: '3', data_venc: DEPOIS }),
    ])
    expect(grupos.andamento.map((m) => m.id)).toEqual(['1', '2', '3'])
  })
})

describe('agruparMetas — desfechos gravados', () => {
  it('meta marcada atrasada vai para o bloco de atrasadas, não para o de vencidas', () => {
    // `atrasada` é desfecho ESCOLHIDO pelo líder; `vencida` é derivado da data.
    // Sem esta distinção a entrega fora do prazo sumia no bolo das não alcançadas.
    const grupos = agruparMetas([meta({ id: 'a', status: 'atrasada', data_venc: ONTEM })])
    expect(grupos.atrasadas.map((m) => m.id)).toEqual(['a'])
    expect(grupos.naoAlcancadas).toHaveLength(0)
  })

  it('meta marcada inconclusa vai para o bloco de inconclusas', () => {
    const grupos = agruparMetas([meta({ id: 'b', status: 'inconclusa', data_venc: ONTEM })])
    expect(grupos.inconclusas.map((m) => m.id)).toEqual(['b'])
    expect(grupos.naoAlcancadas).toHaveLength(0)
  })

  it('desfecho gravado vence a data mesmo antes do vencimento', () => {
    // Fechar a meta como inconclusa antes do prazo é decisão do líder — a data
    // futura não devolve a meta para "em andamento".
    const grupos = agruparMetas([meta({ id: 'c', status: 'inconclusa', data_venc: DEPOIS })])
    expect(grupos.inconclusas.map((m) => m.id)).toEqual(['c'])
    expect(grupos.andamento).toHaveLength(0)
  })

  it('lista vazia devolve os cinco grupos vazios', () => {
    expect(agruparMetas([])).toEqual({
      andamento: [],
      alcancadas: [],
      naoAlcancadas: [],
      atrasadas: [],
      inconclusas: [],
    })
  })
})

describe('statusDaMeta', () => {
  it('devolve o desfecho gravado quando ele não é andamento', () => {
    expect(statusDaMeta(meta({ status: 'atrasada' }))).toBe('atrasada')
    expect(statusDaMeta(meta({ status: 'inconclusa' }))).toBe('inconclusa')
  })

  it('rotula e colore os cinco status exibidos', () => {
    // A tela mostra cinco situações; faltar uma no mapa vira `undefined` no
    // cartão, sem erro de tipo em runtime.
    for (const s of ['andamento', 'cumprida', 'vencida', 'atrasada', 'inconclusa'] as const) {
      expect(STATUS_META_LABEL[s]).toBeTruthy()
      expect(STATUS_META_PILL[s]).toBeTruthy()
    }
  })
})

describe('paginar', () => {
  const itens = ['a', 'b', 'c', 'd', 'e', 'f', 'g']

  it('devolve a fatia da página pedida', () => {
    expect(paginar(itens, 2, 3).itens).toEqual(['d', 'e', 'f'])
  })

  it('conta as páginas arredondando para cima', () => {
    expect(paginar(itens, 1, 3).totalPaginas).toBe(3)
  })

  it('traz de volta para a última página quando a lista encolhe', () => {
    // O bloco esvazia ao concluir metas: sem o ajuste, quem estava na página 3
    // ficava olhando para uma lista vazia sem entender por quê.
    const r = paginar(['a', 'b'], 3, 3)
    expect(r.pagina).toBe(1)
    expect(r.itens).toEqual(['a', 'b'])
  })

  it('lista vazia tem uma página, não zero', () => {
    // Zero páginas imprimiria "Página 1 de 0" no rodapé.
    expect(paginar([], 1, 3)).toEqual({ itens: [], pagina: 1, totalPaginas: 1 })
  })
})
