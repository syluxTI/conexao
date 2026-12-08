import { describe, expect, it } from 'vitest'
import {
  construirRelatorioDesligadosHtml,
  totaisDosDesligados,
  type DadosDoRelatorioDeDesligados,
} from '../relatorioDesligados'
import type { Desligamento, Prestador } from '../lib'

/**
 * O RELATÓRIO DOS PRESTADORES DESLIGADOS, para imprimir ou salvar em PDF.
 *
 * A montagem é função pura (HTML em string), pelo mesmo arranjo do relatório do
 * histórico de ausências e do da folha: o que é testável mora aqui; a aba só
 * abre a janela e chama a impressão.
 */

const HOJE = '2026-10-06'

function p(parcial: Partial<Prestador> = {}): Prestador {
  return {
    id: 'u-1',
    nome: 'Bruno Alencar',
    papel: 'colaborador',
    funcao_especifica: null,
    setor: 'Comercial',
    cargo: 'Consultor',
    gestor_id: null,
    data_contrato: '2024-02-01',
    ...parcial,
  }
}

function d(parcial: Partial<Desligamento> = {}): Desligamento {
  return {
    user_id: 'u-1',
    motivo: 'a_pedido_prestador',
    data: '2026-03-10',
    obs: null,
    decidido_por: 'u-rh',
    created_at: '2026-03-10T12:00:00.000Z',
    ...parcial,
  }
}

function dados(over: Partial<DadosDoRelatorioDeDesligados> = {}): DadosDoRelatorioDeDesligados {
  return {
    lista: [p()],
    desligamentos: { 'u-1': d() },
    total: 1,
    busca: '',
    hoje: HOJE,
    ...over,
  }
}

describe('totaisDosDesligados', () => {
  it('conta as saídas por motivo', () => {
    const totais = totaisDosDesligados(
      [p({ id: 'a' }), p({ id: 'b' }), p({ id: 'c' })],
      {
        a: d({ user_id: 'a', motivo: 'a_pedido_prestador' }),
        b: d({ user_id: 'b', motivo: 'a_pedido_empresa' }),
        c: d({ user_id: 'c', motivo: 'pendente' }),
      },
    )
    expect(totais.registros).toBe(3)
    expect(totais.porMotivo.a_pedido_prestador).toBe(1)
    expect(totais.porMotivo.a_pedido_empresa).toBe(1)
    expect(totais.porMotivo.pendente).toBe(1)
  })

  it('não conta quem está na lista sem linha de desligamento', () => {
    const totais = totaisDosDesligados([p({ id: 'a' })], {})
    expect(totais.registros).toBe(1)
    expect(totais.porMotivo.pendente).toBe(0)
  })
})

describe('construirRelatorioDesligadosHtml', () => {
  it('leva nome, cargo, setor, motivo e data de saída de cada linha', () => {
    const html = construirRelatorioDesligadosHtml(dados())
    expect(html).toContain('Bruno Alencar')
    expect(html).toContain('Consultor')
    expect(html).toContain('Comercial')
    expect(html).toContain('A pedido do prestador')
    expect(html).toContain('10/03/2026')
  })

  it('escreve o tempo de casa até a data da SAÍDA, não até hoje', () => {
    const html = construirRelatorioDesligadosHtml(
      dados({
        lista: [p({ data_contrato: '2025-03-10' })],
        desligamentos: { 'u-1': d({ data: '2026-03-10' }) },
      }),
    )
    expect(html).toContain('12 meses')
  })

  it('avisa que o recorte não é a lista inteira quando há busca', () => {
    const html = construirRelatorioDesligadosHtml(dados({ total: 9, busca: 'bruno' }))
    expect(html).toContain('bruno')
    expect(html).toContain('1 de 9')
  })

  it('não promete recorte nenhum quando a busca está vazia', () => {
    const html = construirRelatorioDesligadosHtml(dados())
    expect(html).toContain('Todos os prestadores desligados')
  })

  it('diz "Pendente" no motivo que o RH ainda não levantou', () => {
    const html = construirRelatorioDesligadosHtml(
      dados({ desligamentos: { 'u-1': d({ motivo: 'pendente' }) } }),
    )
    expect(html).toContain('Pendente')
  })

  it('não leva a observação do desligamento', () => {
    // Na prática a `obs` é carimbo de importação repetido em dezenas de linhas
    // ("Importado da planilha de desligados (15/07/2026)"): uma faixa dessas
    // embaixo de cada nome dobrava o PDF para dizer de onde o registro veio.
    const html = construirRelatorioDesligadosHtml(
      dados({
        desligamentos: {
          'u-1': d({ obs: 'Importado da planilha de desligados (15/07/2026)' }),
        },
      }),
    )
    expect(html).not.toContain('Importado da planilha')
    expect(html).not.toContain('Observação')
  })

  it('escapa o que vem do banco em vez de injetar marcação', () => {
    const html = construirRelatorioDesligadosHtml(
      dados({ lista: [p({ nome: '<script>alert(1)</script>' })] }),
    )
    expect(html).not.toContain('<script>alert(1)</script>')
    expect(html).toContain('&lt;script&gt;')
  })

  it('tem a linha de vazio quando o recorte não devolveu ninguém', () => {
    const html = construirRelatorioDesligadosHtml(dados({ lista: [], total: 4, busca: 'zzz' }))
    expect(html).toContain('Nenhum desligado neste recorte.')
  })
})
