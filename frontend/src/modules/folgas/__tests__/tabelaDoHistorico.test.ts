import { describe, expect, it } from 'vitest'
import {
  AUSENCIAS_POR_PAGINA,
  CICLO_DE_STATUS,
  CICLO_DE_TIPO,
  COLUNAS_DO_HISTORICO,
  COLUNAS_ORDENAVEIS_DO_HISTORICO,
  ROTULO_DA_COLUNA_DO_HISTORICO,
  colunaCicla,
  ordenarHistorico,
  proximoStatus,
  proximoTipo,
  resumoDoMotivo,
  type OrdemDoHistorico,
} from '../tabelaDoHistorico'
import type { Ausencia, PerfilResumo } from '../lib'

function a(parcial: Partial<Ausencia> = {}): Ausencia {
  return {
    id: parcial.id ?? 'a-1',
    user_id: 'u-colab',
    tipo: 'folga',
    data_inicio: '2026-07-20',
    data_fim: '2026-07-20',
    periodo: 'dia_todo',
    dias: 1,
    motivo: null,
    status: 'aprovada',
    decidido_por: 'u-lider',
    justificativa: null,
    decidido_em: '2026-07-19T13:00:00+00:00',
    origem: 'colaborador',
    created_at: '2026-07-10T13:00:00+00:00',
    ...parcial,
  }
}

function perfil(id: string, nome: string): PerfilResumo {
  return { id, nome, setor: null, papel: 'colaborador', gestor_id: null }
}

const perfis: Record<string, PerfilResumo> = {
  'u-1': perfil('u-1', 'Bruno'),
  'u-2': perfil('u-2', 'Ândrea'),
  'u-3': perfil('u-3', 'Carlos'),
}

const nomes: Record<string, string | null> = { 'u-lider': 'Ana Beatriz', 'u-rh': 'Dulce' }

const ctx = { perfis, nomes }

function ordem(coluna: OrdemDoHistorico['coluna'], direcao: 'asc' | 'desc'): OrdemDoHistorico {
  return { coluna, direcao }
}

describe('as colunas do histórico', () => {
  it('toda coluna da tabela tem rótulo, para o cabeçalho não nascer mudo', () => {
    for (const coluna of COLUNAS_DO_HISTORICO) {
      expect(ROTULO_DA_COLUNA_DO_HISTORICO[coluna]).toBeTruthy()
    }
  })

  it('tipo e status ciclam o filtro em vez de ordenar — são rótulo, não grandeza', () => {
    expect(colunaCicla('tipo')).toBe(true)
    expect(colunaCicla('status')).toBe(true)
    expect(colunaCicla('colaborador')).toBe(false)
  })

  it('nenhuma coluna que cicla aparece entre as ordenáveis', () => {
    for (const coluna of COLUNAS_ORDENAVEIS_DO_HISTORICO) {
      expect(colunaCicla(coluna)).toBe(false)
    }
  })
})

describe('proximoTipo', () => {
  it('sem filtro, o primeiro clique escolhe o primeiro tipo do ciclo', () => {
    expect(proximoTipo('')).toBe(CICLO_DE_TIPO[0])
  })

  it('cada clique anda um tipo, na ordem do ciclo', () => {
    expect(proximoTipo(CICLO_DE_TIPO[0])).toBe(CICLO_DE_TIPO[1])
    expect(proximoTipo(CICLO_DE_TIPO[1])).toBe(CICLO_DE_TIPO[2])
  })

  it('depois do último tipo volta a "todos" — dá para desligar o filtro clicando', () => {
    expect(proximoTipo(CICLO_DE_TIPO[CICLO_DE_TIPO.length - 1])).toBe('')
  })

  it('a falta entra no ciclo: o RH a lança e ela aparece no histórico', () => {
    expect(CICLO_DE_TIPO).toContain('falta')
  })
})

describe('proximoStatus', () => {
  it('sem filtro, o primeiro clique escolhe aprovada', () => {
    expect(proximoStatus('')).toBe('aprovada')
  })

  it('aprovada → recusada → cancelada, o ciclo de vida do pedido', () => {
    expect(proximoStatus('aprovada')).toBe('recusada')
    expect(proximoStatus('recusada')).toBe('cancelada')
  })

  it('depois da cancelada volta a "todos"', () => {
    expect(proximoStatus('cancelada')).toBe('')
  })

  it('o ciclo é o mesmo trio que o histórico já oferecia no select', () => {
    expect(CICLO_DE_STATUS).toEqual(['aprovada', 'recusada', 'cancelada'])
  })
})

describe('ordenarHistorico', () => {
  it('sem ordem escolhida devolve a lista como veio, e não a mesma referência', () => {
    const lista = [a({ id: '1' }), a({ id: '2' })]
    const saida = ordenarHistorico(lista, null, ctx)
    expect(saida.map((x) => x.id)).toEqual(['1', '2'])
    expect(saida).not.toBe(lista)
  })

  it('ordena colaborador em pt-BR, com acento ao lado da letra e não no fim', () => {
    const lista = [a({ id: 'b', user_id: 'u-1' }), a({ id: 'a', user_id: 'u-2' })]
    expect(ordenarHistorico(lista, ordem('colaborador', 'asc'), ctx).map((x) => x.id)).toEqual([
      'a',
      'b',
    ])
  })

  it('o decrescente de um texto é o crescente de trás para a frente', () => {
    const lista = [a({ id: 'b', user_id: 'u-1' }), a({ id: 'a', user_id: 'u-2' })]
    expect(ordenarHistorico(lista, ordem('colaborador', 'desc'), ctx).map((x) => x.id)).toEqual([
      'b',
      'a',
    ])
  })

  it('"Resolvido em" compara o instante, não o texto da célula', () => {
    // 12:00-03:00 é DEPOIS de 14:00+00:00, mas vem antes na ordem alfabética.
    const lista = [
      a({ id: 'depois', decidido_em: '2026-07-20T12:00:00-03:00' }),
      a({ id: 'antes', decidido_em: '2026-07-20T14:00:00+00:00' }),
    ]
    expect(ordenarHistorico(lista, ordem('resolvido', 'asc'), ctx).map((x) => x.id)).toEqual([
      'antes',
      'depois',
    ])
  })

  it('crescente em data é da mais antiga para a mais recente', () => {
    const lista = [
      a({ id: 'nova', data_inicio: '2026-09-01', data_fim: '2026-09-01' }),
      a({ id: 'velha', data_inicio: '2026-01-05', data_fim: '2026-01-05' }),
    ]
    expect(ordenarHistorico(lista, ordem('periodo', 'asc'), ctx).map((x) => x.id)).toEqual([
      'velha',
      'nova',
    ])
  })

  it('período compara o dia inteiro, e dezembro não cai antes de fevereiro', () => {
    const lista = [
      a({ id: 'dez', data_inicio: '2026-12-01', data_fim: '2026-12-01' }),
      a({ id: 'fev', data_inicio: '2026-02-10', data_fim: '2026-02-10' }),
    ]
    expect(ordenarHistorico(lista, ordem('periodo', 'asc'), ctx).map((x) => x.id)).toEqual([
      'fev',
      'dez',
    ])
  })

  it('a cancelada, sem data de decisão, vai para o fim nas DUAS direções', () => {
    const lista = [
      a({ id: 'cancel', status: 'cancelada', decidido_em: null, decidido_por: null }),
      a({ id: 'velha', decidido_em: '2026-01-01T10:00:00+00:00' }),
      a({ id: 'nova', decidido_em: '2026-09-01T10:00:00+00:00' }),
    ]
    expect(ordenarHistorico(lista, ordem('resolvido', 'asc'), ctx).map((x) => x.id)).toEqual([
      'velha',
      'nova',
      'cancel',
    ])
    expect(ordenarHistorico(lista, ordem('resolvido', 'desc'), ctx).map((x) => x.id)).toEqual([
      'nova',
      'velha',
      'cancel',
    ])
  })

  it('linha sem motivo vai para o fim, e não para o topo como string vazia', () => {
    const lista = [a({ id: 'sem', motivo: null }), a({ id: 'com', motivo: 'Consulta médica' })]
    expect(ordenarHistorico(lista, ordem('motivo', 'asc'), ctx).map((x) => x.id)).toEqual([
      'com',
      'sem',
    ])
  })

  it('ordena por quem decidiu, pelo nome que a tela mostra', () => {
    const lista = [
      a({ id: 'dulce', decidido_por: 'u-rh' }),
      a({ id: 'ana', decidido_por: 'u-lider' }),
    ]
    expect(ordenarHistorico(lista, ordem('decisor', 'asc'), ctx).map((x) => x.id)).toEqual([
      'ana',
      'dulce',
    ])
  })

  it('decisor que a RLS esconde não vira nome vazio no topo: cai no fim', () => {
    const lista = [
      a({ id: 'oculto', decidido_por: 'u-invisivel' }),
      a({ id: 'ana', decidido_por: 'u-lider' }),
    ]
    expect(ordenarHistorico(lista, ordem('decisor', 'asc'), ctx).map((x) => x.id)).toEqual([
      'ana',
      'oculto',
    ])
  })

  it('empate preserva a ordem de chegada — clicar duas vezes não embaralha iguais', () => {
    const lista = [
      a({ id: '1', user_id: 'u-1' }),
      a({ id: '2', user_id: 'u-1' }),
      a({ id: '3', user_id: 'u-1' }),
    ]
    expect(ordenarHistorico(lista, ordem('colaborador', 'asc'), ctx).map((x) => x.id)).toEqual([
      '1',
      '2',
      '3',
    ])
  })

  it('não mexe na lista recebida', () => {
    const lista = [a({ id: 'b', user_id: 'u-1' }), a({ id: 'a', user_id: 'u-2' })]
    ordenarHistorico(lista, ordem('colaborador', 'asc'), ctx)
    expect(lista.map((x) => x.id)).toEqual(['b', 'a'])
  })
})

describe('resumoDoMotivo', () => {
  it('motivo ausente vira travessão, e não botão para abrir o vazio', () => {
    expect(resumoDoMotivo(null)).toBe('—')
  })

  it('motivo curto aparece inteiro na célula', () => {
    expect(resumoDoMotivo('Consulta')).toBe('Consulta')
  })

  it('motivo longo é cortado com reticências, para a coluna não esticar a tabela', () => {
    const longo = 'a'.repeat(200)
    const resumo = resumoDoMotivo(longo)
    expect(resumo.length).toBeLessThan(longo.length)
    expect(resumo.endsWith('…')).toBe(true)
  })

  it('o corte cai entre palavras, sem partir a última ao meio', () => {
    const resumo = resumoDoMotivo(`${'palavra '.repeat(20)}fim`)
    expect(resumo).not.toMatch(/\s…$/)
    expect(resumo.replace('…', '').trim().split(' ').pop()).toBe('palavra')
  })
})

describe('AUSENCIAS_POR_PAGINA', () => {
  it('são 20 linhas por página', () => {
    expect(AUSENCIAS_POR_PAGINA).toBe(20)
  })
})
