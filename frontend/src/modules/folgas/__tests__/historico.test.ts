import { describe, expect, it } from 'vitest'
import {
  FILTRO_HISTORICO_VAZIO,
  STATUS_LABEL,
  filtrarHistorico,
  formatarDataDecisao,
  histoFiltrando,
  historicoDeAusencias,
  nomeDoDecisor,
  origemDoRegistro,
  pessoasDoHistorico,
  type Ausencia,
} from '../lib'

function a(parcial: Partial<Ausencia> = {}): Ausencia {
  return {
    id: parcial.id ?? `a-${parcial.data_inicio ?? '1'}-${parcial.user_id ?? 'x'}`,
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

describe('historicoDeAusencias', () => {
  it('traz aprovadas, recusadas e canceladas — o card existe para mostrar o desfecho', () => {
    const lista = historicoDeAusencias([
      a({ id: '1', status: 'aprovada' }),
      a({ id: '2', status: 'recusada' }),
      a({ id: '3', status: 'cancelada', decidido_em: null, decidido_por: null }),
    ])
    expect(lista.map((x) => x.id).sort()).toEqual(['1', '2', '3'])
  })

  it('deixa as pendentes para a fila de decisão', () => {
    expect(historicoDeAusencias([a({ id: '1', status: 'pendente' })])).toEqual([])
  })

  it('nenhuma ausência resolvida fica invisível — o que não é pendente aparece', () => {
    // Definido por EXCLUSÃO, não por lista de status: `aguardando_rh` continua
    // no check do banco (0044) e uma linha legada nele não pode sumir da tela.
    const todos = Object.keys(STATUS_LABEL) as Ausencia['status'][]
    const lista = historicoDeAusencias(todos.map((status, i) => a({ id: String(i), status })))
    expect(lista.length).toBe(todos.length - 1) // todos menos 'pendente'
  })

  it('inclui o lançamento retroativo do RH, que nunca passou pela fila', () => {
    const lista = historicoDeAusencias([a({ id: '1', origem: 'rh_retroativo' })])
    expect(lista.length).toBe(1)
  })

  it('ordena da resolução mais recente para a mais antiga', () => {
    const lista = historicoDeAusencias([
      a({ id: 'velha', decidido_em: '2026-07-01T10:00:00+00:00' }),
      a({ id: 'nova', decidido_em: '2026-07-30T10:00:00+00:00' }),
      a({ id: 'meio', decidido_em: '2026-07-15T10:00:00+00:00' }),
    ])
    expect(lista.map((x) => x.id)).toEqual(['nova', 'meio', 'velha'])
  })

  it('a cancelada, que não grava decidido_em, entra pela data do pedido em vez de afundar', () => {
    const lista = historicoDeAusencias([
      a({ id: 'antiga', decidido_em: '2026-07-01T10:00:00+00:00' }),
      a({
        id: 'cancelada-recente',
        status: 'cancelada',
        decidido_em: null,
        decidido_por: null,
        created_at: '2026-07-20T10:00:00+00:00',
      }),
    ])
    expect(lista.map((x) => x.id)).toEqual(['cancelada-recente', 'antiga'])
  })

  it('ordena certo com fusos diferentes, que comparação de texto erraria', () => {
    // 12:00-03:00 é DEPOIS de 14:00+00:00, mas '1' < '2' na ordem alfabética.
    const lista = historicoDeAusencias([
      a({ id: 'antes', decidido_em: '2026-07-20T14:00:00+00:00' }),
      a({ id: 'depois', decidido_em: '2026-07-20T12:00:00-03:00' }),
    ])
    expect(lista.map((x) => x.id)).toEqual(['depois', 'antes'])
  })
})

describe('formatarDataDecisao', () => {
  it('mostra o dia da decisão em dd/mm/aaaa, não o timestamp cru', () => {
    expect(formatarDataDecisao(a({ decidido_em: '2026-07-24T13:05:00+00:00' }))).toBe('24/07/2026')
  })

  it('decisão às 22h de São Paulo continua no mesmo dia', () => {
    // Em UTC isso é 25/07; cortar a string mostraria o dia seguinte.
    expect(formatarDataDecisao(a({ decidido_em: '2026-07-25T01:00:00+00:00' }))).toBe('24/07/2026')
  })

  it('cancelada não tem data de decisão: travessão, e não a data do pedido', () => {
    expect(
      formatarDataDecisao(a({ status: 'cancelada', decidido_em: null, decidido_por: null })),
    ).toBe('—')
  })
})

describe('nomeDoDecisor', () => {
  const nomes = { 'u-lider': 'Ana Beatriz', 'u-rh': 'Dulce' }

  it('mostra o nome de quem decidiu', () => {
    expect(nomeDoDecisor(a({ decidido_por: 'u-lider' }), nomes)).toBe('Ana Beatriz')
  })

  it('não inventa nome quando a RLS esconde o perfil de quem decidiu', () => {
    expect(nomeDoDecisor(a({ decidido_por: 'u-invisivel' }), nomes)).toBe('—')
  })

  it('na cancelada o desfecho é do próprio solicitante, que é quem pode cancelar', () => {
    expect(
      nomeDoDecisor(a({ status: 'cancelada', decidido_por: null, decidido_em: null }), nomes),
    ).toBe('O solicitante')
  })

  it('sem decisor e sem cancelamento, travessão', () => {
    expect(nomeDoDecisor(a({ decidido_por: null }), nomes)).toBe('—')
  })
})

describe('origemDoRegistro', () => {
  it('marca o lançamento do RH, para não se passar por decisão de líder', () => {
    expect(origemDoRegistro(a({ origem: 'rh_retroativo' }))).toMatch(/RH/)
  })

  it('pedido do fluxo normal não ganha marca', () => {
    expect(origemDoRegistro(a({ origem: 'colaborador' }))).toBeNull()
  })
})

describe('pessoasDoHistorico', () => {
  const perfis = {
    'u-1': { id: 'u-1', nome: 'Bruno', setor: null, papel: 'colaborador', gestor_id: null },
    'u-2': { id: 'u-2', nome: 'Ândrea', setor: null, papel: 'colaborador', gestor_id: null },
    'u-3': { id: 'u-3', nome: 'Carlos', setor: null, papel: 'colaborador', gestor_id: null },
  } as never

  it('só oferece quem aparece no histórico — filtro que só dá lista vazia é bug', () => {
    const p = pessoasDoHistorico([a({ user_id: 'u-1' }), a({ user_id: 'u-2' })], perfis)
    expect(p.map((x) => x.id).sort()).toEqual(['u-1', 'u-2'])
  })

  it('ordena por nome em pt-BR, com acento no lugar certo', () => {
    const p = pessoasDoHistorico(
      [a({ id: '1', user_id: 'u-1' }), a({ id: '2', user_id: 'u-2' })],
      perfis,
    )
    expect(p.map((x) => x.nome)).toEqual(['Ândrea', 'Bruno'])
  })

  it('não repete a pessoa que tem várias ausências', () => {
    const p = pessoasDoHistorico(
      [a({ id: '1', user_id: 'u-1' }), a({ id: '2', user_id: 'u-1' })],
      perfis,
    )
    expect(p.length).toBe(1)
  })
})

describe('filtrarHistorico', () => {
  const lista = [
    a({ id: '1', user_id: 'u-1', status: 'aprovada' }),
    a({ id: '2', user_id: 'u-1', status: 'recusada' }),
    a({ id: '3', user_id: 'u-2', status: 'aprovada' }),
  ]

  it('filtro vazio não restringe nada', () => {
    expect(filtrarHistorico(lista, FILTRO_HISTORICO_VAZIO).length).toBe(3)
  })

  it('filtra por pessoa', () => {
    expect(filtrarHistorico(lista, { pessoa: 'u-1', tipo: '', status: '' }).map((x) => x.id)).toEqual([
      '1',
      '2',
    ])
  })

  it('filtra por status', () => {
    expect(filtrarHistorico(lista, { pessoa: '', tipo: '', status: 'aprovada' }).map((x) => x.id)).toEqual([
      '1',
      '3',
    ])
  })

  it('pessoa e status se somam', () => {
    expect(
      filtrarHistorico(lista, { pessoa: 'u-1', tipo: '', status: 'aprovada' }).map((x) => x.id),
    ).toEqual(['1'])
  })

  it('combinação sem resultado devolve vazio, que é resposta e não erro', () => {
    expect(filtrarHistorico(lista, { pessoa: 'u-2', tipo: '', status: 'recusada' })).toEqual([])
  })

  it('filtrar preserva a ordem que veio', () => {
    const ordenada = historicoDeAusencias(lista)
    const filtrada = filtrarHistorico(ordenada, { pessoa: '', tipo: '', status: 'aprovada' })
    expect(filtrada.map((x) => x.id)).toEqual(
      ordenada.filter((x) => x.status === 'aprovada').map((x) => x.id),
    )
  })
})

describe('filtrar por tipo', () => {
  const lista = [
    a({ id: 'r', tipo: 'recesso' }),
    a({ id: 'f', tipo: 'folga' }),
    a({ id: 'l', tipo: 'liberacao' }),
    a({ id: 'x', tipo: 'falta' }),
  ]

  it('recorta pelo tipo escolhido no cabeçalho', () => {
    expect(filtrarHistorico(lista, { pessoa: '', tipo: 'folga', status: '' }).map((x) => x.id)).toEqual(['f'])
  })

  it('a falta também se isola — é o que o RH mais procura nesta tela', () => {
    expect(filtrarHistorico(lista, { pessoa: '', tipo: 'falta', status: '' }).map((x) => x.id)).toEqual(['x'])
  })

  it('tipo vazio não restringe nada', () => {
    expect(filtrarHistorico(lista, { pessoa: '', tipo: '', status: '' }).length).toBe(4)
  })

  it('tipo e status se somam', () => {
    const mista = [
      a({ id: 'ok', tipo: 'folga', status: 'aprovada' }),
      a({ id: 'nao', tipo: 'folga', status: 'recusada' }),
      a({ id: 'outro', tipo: 'recesso', status: 'aprovada' }),
    ]
    expect(
      filtrarHistorico(mista, { pessoa: '', tipo: 'folga', status: 'aprovada' }).map((x) => x.id),
    ).toEqual(['ok'])
  })
})

describe('histoFiltrando', () => {
  it('sem nenhum recorte, a tabela não está filtrando', () => {
    expect(histoFiltrando(FILTRO_HISTORICO_VAZIO)).toBe(false)
  })

  it('o tipo sozinho já conta como recorte — senão o "N de M" mentiria', () => {
    expect(histoFiltrando({ pessoa: '', tipo: 'folga', status: '' })).toBe(true)
  })

  it('a pessoa sozinha conta', () => {
    expect(histoFiltrando({ pessoa: 'u-1', tipo: '', status: '' })).toBe(true)
  })

  it('o status sozinho conta', () => {
    expect(histoFiltrando({ pessoa: '', tipo: '', status: 'cancelada' })).toBe(true)
  })
})
