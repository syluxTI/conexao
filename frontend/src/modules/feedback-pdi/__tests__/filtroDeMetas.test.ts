import { describe, expect, it } from 'vitest'

import type { Meta, PerfilResumo } from '../lib'
import {
  STATUS_DO_FILTRO,
  chaveDoSetor,
  contarPorStatus,
  filtrarMetas,
  mesDaMeta,
  mesesDasMetas,
  setorDaMeta,
  setoresDasMetas,
} from '../filtroDeMetas'

/**
 * O FILTRO DE SETOR E DE MÊS da listagem da aba Metas.
 *
 * Com quase cem metas no ar, os cinco blocos contavam a empresa inteira de
 * todos os tempos: "35 não alcançadas" não dizia de que área nem de quando. O
 * filtro recorta as duas coisas — e as duas têm regra própria, que é o que
 * estes testes seguram:
 *
 *   · o SETOR de uma meta individual é o da ficha do dono; o da meta de grupo
 *     é o dela;
 *   · o MÊS de uma meta é o do VENCIMENTO — a meta é do mês em que ela tem de
 *     estar entregue —, e só sem vencimento cai no mês da abertura.
 */

function meta(over: Partial<Meta> = {}): Meta {
  return {
    id: 'm1',
    user_id: 'ana',
    setor: null,
    autor_id: 'rh',
    titulo: 'Meta',
    descricao: 'Descrição',
    data_venc: '2026-11-20',
    status: 'andamento',
    observacao: null,
    concluida_em: null,
    baixa_por: null,
    baixa_em: null,
    anexo_path: null,
    anexo_nome: null,
    created_at: '2026-10-05T12:00:00Z',
    ...over,
  }
}

function perfil(id: string, setor: string | null): PerfilResumo {
  return { id, nome: id, setor, papel: 'colaborador', gestor_id: null }
}

const PERFIS: Record<string, PerfilResumo> = {
  ana: perfil('ana', 'Comercial'),
  bia: perfil('bia', 'TI'),
  caio: perfil('caio', null),
}

describe('mesDaMeta', () => {
  it('é o mês do vencimento, e não o da abertura', () => {
    expect(mesDaMeta(meta({ data_venc: '2026-12-01', created_at: '2026-10-05T12:00:00Z' }))).toBe(
      '2026-12',
    )
  })

  it('sem vencimento, cai no mês em que a meta foi aberta', () => {
    expect(mesDaMeta(meta({ data_venc: null, created_at: '2026-10-05T12:00:00Z' }))).toBe('2026-10')
  })

  it('a abertura às 22h do último dia, em Brasília, ainda é daquele mês', () => {
    // 31/10 às 22h em São Paulo é 01/11 01h em UTC: cortar a string do banco
    // jogaria a meta em novembro.
    expect(mesDaMeta(meta({ data_venc: null, created_at: '2026-11-01T01:00:00Z' }))).toBe('2026-10')
  })
})

describe('setorDaMeta', () => {
  it('a meta de grupo é do setor dela', () => {
    expect(setorDaMeta(meta({ user_id: null, setor: 'Marketing' }), PERFIS)).toBe('Marketing')
  })

  it('a meta individual é do setor da ficha do dono', () => {
    expect(setorDaMeta(meta({ user_id: 'bia' }), PERFIS)).toBe('TI')
  })

  it('dono sem setor na ficha, ou fora do alcance, deixa a meta sem setor', () => {
    expect(setorDaMeta(meta({ user_id: 'caio' }), PERFIS)).toBeNull()
    expect(setorDaMeta(meta({ user_id: 'desconhecido' }), PERFIS)).toBeNull()
  })
})

describe('setoresDasMetas', () => {
  it('junta grafias diferentes do mesmo setor numa opção só, em ordem alfabética', () => {
    const opcoes = setoresDasMetas(
      [
        meta({ id: 'a', user_id: 'bia' }),
        meta({ id: 'b', user_id: null, setor: 'comercial ' }),
        meta({ id: 'c', user_id: 'ana' }),
      ],
      PERFIS,
    )
    expect(opcoes.map((o) => o.valor)).toEqual(['comercial', 'ti'])
    expect(opcoes).toHaveLength(2)
  })

  it('não oferece "setor" para a meta cujo dono não tem setor', () => {
    expect(setoresDasMetas([meta({ user_id: 'caio' })], PERFIS)).toEqual([])
  })
})

describe('mesesDasMetas', () => {
  it('oferece só os meses que têm meta, o mais recente primeiro', () => {
    const meses = mesesDasMetas([
      meta({ id: 'a', data_venc: '2026-09-10' }),
      meta({ id: 'b', data_venc: '2026-11-20' }),
      meta({ id: 'c', data_venc: '2026-09-30' }),
    ])
    expect(meses).toEqual(['2026-11', '2026-09'])
  })

  it('um vencimento anos à frente não enche o seletor de meses vazios', () => {
    const meses = mesesDasMetas([
      meta({ id: 'a', data_venc: '2026-11-20' }),
      meta({ id: 'b', data_venc: '2099-12-31' }),
    ])
    expect(meses).toEqual(['2099-12', '2026-11'])
  })
})

describe('filtrarMetas', () => {
  const METAS = [
    meta({ id: 'ana-nov', user_id: 'ana', data_venc: '2026-11-20' }),
    meta({ id: 'ana-dez', user_id: 'ana', data_venc: '2026-12-10' }),
    meta({ id: 'bia-nov', user_id: 'bia', data_venc: '2026-11-05' }),
    meta({ id: 'grupo-com-nov', user_id: null, setor: 'COMERCIAL', data_venc: '2026-11-30' }),
  ]
  const ids = (ms: Meta[]) => ms.map((m) => m.id)

  it('sem setor e sem mês escolhidos, não recorta nada', () => {
    expect(ids(filtrarMetas(METAS, PERFIS, { setor: '', mes: '' }))).toEqual(ids(METAS))
  })

  it('o setor pega a meta individual pela ficha e a de grupo pelo setor dela', () => {
    expect(ids(filtrarMetas(METAS, PERFIS, { setor: 'comercial', mes: '' }))).toEqual([
      'ana-nov',
      'ana-dez',
      'grupo-com-nov',
    ])
  })

  it('o mês e o setor se somam', () => {
    expect(
      ids(filtrarMetas(METAS, PERFIS, { setor: chaveDoSetor('Comercial'), mes: '2026-11' })),
    ).toEqual(['ana-nov', 'grupo-com-nov'])
  })
})

describe('o filtro por status', () => {
  const ONTEM = '2000-01-01'
  const DEPOIS = '2099-12-31'
  const METAS = [
    meta({ id: 'viva', data_venc: DEPOIS }),
    meta({ id: 'vencida', data_venc: ONTEM }),
    meta({ id: 'entregue', status: 'cumprida', data_venc: ONTEM }),
    meta({ id: 'fora-do-prazo', status: 'atrasada' }),
    meta({ id: 'parada', status: 'inconclusa' }),
  ]
  const ids = (ms: Meta[]) => ms.map((m) => m.id)

  it('oferece os cinco desfechos, na ordem e com os nomes de sempre da aba', () => {
    expect(STATUS_DO_FILTRO.map((s) => s.rotulo)).toEqual([
      'Em andamento',
      'Alcançadas',
      'Atrasadas',
      'Inconclusas',
      'Não alcançadas',
    ])
  })

  it('a meta em andamento com o prazo vencido conta como não alcançada', () => {
    // É o status da TELA, e não o gravado: no banco ela continua 'andamento'.
    expect(ids(filtrarMetas(METAS, PERFIS, { setor: '', mes: '', status: 'vencida' }))).toEqual([
      'vencida',
    ])
    expect(ids(filtrarMetas(METAS, PERFIS, { setor: '', mes: '', status: 'andamento' }))).toEqual([
      'viva',
    ])
  })

  it('o desfecho gravado vence a data: a cumprida com prazo passado é alcançada', () => {
    expect(ids(filtrarMetas(METAS, PERFIS, { setor: '', mes: '', status: 'cumprida' }))).toEqual([
      'entregue',
    ])
  })

  it('conta cada desfecho, os zerados inclusive', () => {
    expect(contarPorStatus([meta({ status: 'cumprida' }), meta({ status: 'cumprida' })])).toEqual({
      andamento: 0,
      cumprida: 2,
      atrasada: 0,
      inconclusa: 0,
      vencida: 0,
    })
  })
})
