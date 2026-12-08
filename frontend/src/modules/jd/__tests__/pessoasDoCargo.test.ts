import { describe, expect, it } from 'vitest'
import { cargoCasa, normalizarCargo, pessoasPorArea, pessoasPorCargo } from '../pessoasDoCargo'
import type { JobDescription } from '../lib'
import type { PessoaDoCargo } from '../pessoasDoCargo'

/**
 * O catálogo e a ficha escrevem o mesmo cargo de jeitos diferentes: "SDR —
 * Representante de Desenvolvimento de Vendas" no catálogo, "SDR" na ficha.
 * Estes testes fixam o casamento contra os cargos REAIS do cadastro — é o que
 * distingue um mapa útil de uma lista sempre vazia.
 */

function jd(over: Partial<JobDescription> & { id: string; cargo: string }): JobDescription {
  return {
    dept: 'COMERCIAL',
    missao: null,
    perfil_comp: null,
    perfil_tec: null,
    metas: [],
    escolaridade: [],
    conhecimentos: [],
    dia_a_dia: [],
    anuncio: null,
    ordem: 0,
    criado_por: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...over,
  }
}

function p(id: string, nome: string, cargo: string, setor: string): PessoaDoCargo {
  return { id, nome, cargo, setor }
}

describe('normalizarCargo', () => {
  it('corta o complemento depois do travessão', () => {
    expect(normalizarCargo('SDR — Representante de Desenvolvimento de Vendas')).toBe('sdr')
    expect(normalizarCargo('CEO — Chief Executive Officer')).toBe('ceo')
  })

  it('ignora acento e caixa, que a ficha escreve de qualquer jeito', () => {
    expect(normalizarCargo('Designer Gráfico')).toBe(normalizarCargo('Designer grafico'))
  })

  it('joga fora o parêntese que enumera especialidades', () => {
    expect(normalizarCargo('Consultor (Financeiro, Marketing, Comercial)')).toBe('consultor')
  })

  it('abre as siglas, senão CS nunca encontra Customer Success', () => {
    expect(normalizarCargo('Analista de CS')).toBe('analista de customer success')
    expect(normalizarCargo('Coordenador de TI')).toBe('coordenador de tecnologia da informacao')
  })
})

describe('cargoCasa · contra os cargos reais do cadastro', () => {
  it.each([
    ['SDR — Representante de Desenvolvimento de Vendas', 'SDR'],
    ['Closer — Executivo de Vendas', 'Closer'],
    ['Designer Gráfico', 'Designer grafico'],
    ['Gestor de Tráfego', 'Gestor de tráfego pago'],
    ['Analista de CS', 'Analista de Customer Success'],
    ['Storymaker / Social Media', 'Social Media / Storymaker'],
    ['Desenvolvedor Full Stack', 'Desenvolvedor Full Stack'],
    ['Cobrança', 'Assistente de Cobrança'],
    ['Financeiro', 'Analista Financeiro'],
    ['Diretora de RH — C-Level', 'Diretora de RH'],
    ['Consultor (Financeiro, Marketing)', 'Consultora de RH'],
  ])('%s casa com a ficha "%s"', (catalogo, ficha) => {
    expect(cargoCasa(catalogo, ficha)).toBe(true)
  })

  it.each([
    ['Designer Gráfico', 'Designer Web'],
    ['Gerente Comercial', 'SDR'],
    ['Analista de Dados', 'Analista de Customer Success'],
    ['Coordenador de TI', 'Desenvolvedor Full Stack'],
  ])('%s NÃO casa com "%s"', (catalogo, ficha) => {
    expect(cargoCasa(catalogo, ficha)).toBe(false)
  })

  it('ficha sem cargo não casa com nada', () => {
    expect(cargoCasa('Designer Gráfico', null)).toBe(false)
    expect(cargoCasa('Designer Gráfico', '   ')).toBe(false)
  })
})

describe('pessoasPorCargo', () => {
  const catalogo = [
    jd({ id: 'ti-dev', cargo: 'Desenvolvedor Full Stack', dept: 'TECNOLOGIA DA INFORMAÇÃO (TI)' }),
    jd({ id: 'fin', cargo: 'Financeiro', dept: 'ADMINISTRATIVO E FINANCEIRO' }),
    jd({ id: 'cons', cargo: 'Consultor (Financeiro, Marketing)', dept: 'CONSULTORIA' }),
    jd({ id: 'cons-coord', cargo: 'Coordenador de Consultoria', dept: 'CONSULTORIA' }),
    jd({ id: 'mkt-design', cargo: 'Designer Gráfico', dept: 'MARKETING' }),
  ]

  const time = [
    p('1', 'Luis Henrique', 'Desenvolvedor Full Stack', 'Tecnologia'),
    p('2', 'Victor Hugo', 'Desenvolvedor Full Stack', 'Tecnologia'),
    p('3', 'Thiago Vieira', 'Analista Financeiro', 'Financeiro'),
    p('4', 'Carlos Henrique', 'Consultor Financeiro', 'Consultoria'),
    p('5', 'Márcia Barreira', 'Coordenadora de Consultoria', 'Consultoria'),
    p('6', 'Débora Spindola', 'Designer Gráfico', 'Marketing'),
  ]

  it('o exemplo do pedido: a TI tem o Luis e o Victor', () => {
    const mapa = pessoasPorCargo(catalogo, time)
    expect(mapa['ti-dev'].map((x) => x.nome)).toEqual(['Luis Henrique', 'Victor Hugo'])
  })

  it('o consultor financeiro NÃO cai no cargo "Financeiro" do Administrativo', () => {
    const mapa = pessoasPorCargo(catalogo, time)
    expect(mapa['fin'].map((x) => x.nome)).toEqual(['Thiago Vieira'])
    expect(mapa['cons'].map((x) => x.nome)).toEqual(['Carlos Henrique'])
  })

  it('a coordenadora entra num cargo só — o mais específico dos que casam', () => {
    const mapa = pessoasPorCargo(catalogo, time)
    expect(mapa['cons-coord'].map((x) => x.nome)).toEqual(['Márcia Barreira'])
    expect(mapa['cons'].map((x) => x.nome)).not.toContain('Márcia Barreira')
  })

  it('cargo sem ninguém devolve lista vazia, e não chave ausente', () => {
    const mapa = pessoasPorCargo(
      [...catalogo, jd({ id: 'vago', cargo: 'Designer Web', dept: 'MARKETING' })],
      time,
    )
    expect(mapa['vago']).toEqual([])
  })

  it('cada pessoa aparece no máximo uma vez em todo o mapa', () => {
    const mapa = pessoasPorCargo(catalogo, time)
    const ids = Object.values(mapa).flatMap((xs) => xs.map((x) => x.id))
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('ordena por nome dentro do cargo', () => {
    const mapa = pessoasPorCargo(catalogo, [
      p('9', 'Zelda Souza', 'Desenvolvedor Full Stack', 'Tecnologia'),
      p('8', 'Ana Prado', 'Desenvolvedor Full Stack', 'TI'),
    ])
    expect(mapa['ti-dev'].map((x) => x.nome)).toEqual(['Ana Prado', 'Zelda Souza'])
  })
})

describe('pessoasPorArea', () => {
  const catalogo = [
    jd({ id: 'a', cargo: 'Designer Gráfico', dept: 'MARKETING' }),
    jd({ id: 'b', cargo: 'Copywriter', dept: 'MARKETING' }),
    jd({ id: 'c', cargo: 'Desenvolvedor Full Stack', dept: 'TECNOLOGIA DA INFORMAÇÃO (TI)' }),
  ]

  it('uma faixa por área do catálogo, sem repetir departamento', () => {
    const areas = pessoasPorArea(catalogo, [])
    expect(areas.map((a) => a.dept)).toEqual(['MARKETING', 'TECNOLOGIA DA INFORMAÇÃO (TI)'])
  })

  it('leva TODO MUNDO do setor, mesmo quem tem cargo fora do catálogo', () => {
    const areas = pessoasPorArea(catalogo, [
      p('1', 'Stephany Sa', 'Social Media / Storymaker', 'Marketing'),
      p('2', 'Cícero Filho', 'Filmmaker', 'Marketing'),
      p('3', 'Luis Henrique', 'Desenvolvedor Full Stack', 'TI'),
    ])
    expect(areas[0].pessoas.map((x) => x.nome)).toEqual(['Cícero Filho', 'Stephany Sa'])
    expect(areas[1].pessoas.map((x) => x.nome)).toEqual(['Luis Henrique'])
  })

  it('casa a grafia do setor com a do departamento — TI e Tecnologia são a mesma área', () => {
    const areas = pessoasPorArea(catalogo, [
      p('1', 'Victor Hugo', 'Desenvolvedor Full Stack', 'Tecnologia'),
      p('2', 'Luis Henrique', 'Desenvolvedor Full Stack', 'TI'),
    ])
    expect(areas[1].pessoas).toHaveLength(2)
  })
})
