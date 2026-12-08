import { describe, expect, it } from 'vitest'
import {
  construirRelatorioHistoricoHtml,
  descricaoDoRecorte,
  totaisDoHistorico,
  type DadosDoRelatorioDoHistorico,
} from '../relatorioHistorico'
import { FILTRO_HISTORICO_VAZIO, type Ausencia, type PerfilResumo } from '../lib'

/**
 * O RELATÓRIO DO HISTÓRICO DE AUSÊNCIAS, para imprimir ou salvar em PDF.
 *
 * A montagem é função pura (HTML em string), pelo mesmo arranjo do relatório
 * da folha e dos de vagas e metas: o que é testável mora aqui; a página só
 * abre a janela e chama a impressão.
 */

const HOJE = '2026-09-03'

function a(parcial: Partial<Ausencia> = {}): Ausencia {
  return {
    id: 'a-1',
    user_id: 'u-1',
    tipo: 'folga',
    data_inicio: '2026-07-20',
    data_fim: '2026-07-20',
    periodo: 'dia_todo',
    dias: 1,
    motivo: null,
    status: 'aprovada',
    decidido_por: 'u-lider',
    justificativa: null,
    decidido_em: '2026-07-19T13:00:00.000Z',
    origem: 'colaborador',
    created_at: '2026-07-10T13:00:00.000Z',
    ...parcial,
  }
}

function perfil(id: string, nome: string): PerfilResumo {
  return { id, nome, setor: 'Comercial', papel: 'colaborador', gestor_id: null }
}

const perfis: Record<string, PerfilResumo> = {
  'u-1': perfil('u-1', 'Bruno Alencar'),
  'u-2': perfil('u-2', 'Ândrea Lima'),
}

const nomes: Record<string, string | null> = { 'u-lider': 'Ana Beatriz', 'u-rh': 'Dulce' }

function dados(over: Partial<DadosDoRelatorioDoHistorico> = {}): DadosDoRelatorioDoHistorico {
  return {
    linhas: [a()],
    perfis,
    nomes,
    total: 1,
    filtro: FILTRO_HISTORICO_VAZIO,
    ordem: null,
    hoje: HOJE,
    ...over,
  }
}

describe('totaisDoHistorico', () => {
  const lista = [
    a({ id: '1', tipo: 'recesso', status: 'aprovada', dias: 10 }),
    a({ id: '2', tipo: 'folga', status: 'aprovada', dias: 1 }),
    a({ id: '3', tipo: 'folga', status: 'recusada', dias: 1 }),
    a({ id: '4', tipo: 'falta', status: 'cancelada', dias: 2 }),
  ]

  it('conta os registros que entraram no relatório', () => {
    expect(totaisDoHistorico(lista).registros).toBe(4)
  })

  it('conta por status', () => {
    const t = totaisDoHistorico(lista)
    expect(t.porStatus.aprovada).toBe(2)
    expect(t.porStatus.recusada).toBe(1)
    expect(t.porStatus.cancelada).toBe(1)
  })

  it('conta por tipo', () => {
    const t = totaisDoHistorico(lista)
    expect(t.porTipo.recesso).toBe(1)
    expect(t.porTipo.folga).toBe(2)
    expect(t.porTipo.falta).toBe(1)
    expect(t.porTipo.liberacao).toBe(0)
  })

  it('só os dias APROVADOS somam: recusada e cancelada não viraram ausência', () => {
    expect(totaisDoHistorico(lista).diasAprovados).toBe(11)
  })

  it('o meio período entra como meio dia, e não arredondado para um', () => {
    expect(totaisDoHistorico([a({ dias: 0.5 })]).diasAprovados).toBe(0.5)
  })

  it('lista vazia devolve zeros, e não um relatório sem rodapé', () => {
    const t = totaisDoHistorico([])
    expect(t.registros).toBe(0)
    expect(t.diasAprovados).toBe(0)
    expect(t.porStatus.aprovada).toBe(0)
  })
})

describe('descricaoDoRecorte', () => {
  it('sem filtro e sem ordem, diz que é o histórico inteiro', () => {
    expect(descricaoDoRecorte(FILTRO_HISTORICO_VAZIO, null, perfis)).toMatch(/todos os registros/i)
  })

  it('nomeia a pessoa filtrada, e não o UUID dela', () => {
    const d = descricaoDoRecorte({ ...FILTRO_HISTORICO_VAZIO, pessoa: 'u-2' }, null, perfis)
    expect(d).toContain('Ândrea Lima')
    expect(d).not.toContain('u-2')
  })

  it('diz o tipo e o status recortados', () => {
    const d = descricaoDoRecorte(
      { pessoa: '', tipo: 'recesso', status: 'recusada' },
      null,
      perfis,
    )
    expect(d).toContain('Recesso')
    expect(d).toContain('Recusada')
  })

  it('diz por qual coluna e em que direção está ordenado', () => {
    const d = descricaoDoRecorte(FILTRO_HISTORICO_VAZIO, { coluna: 'colaborador', direcao: 'asc' }, perfis)
    expect(d).toContain('Colaborador')
    expect(d).toMatch(/crescente/i)
  })

  it('decrescente se anuncia como decrescente', () => {
    const d = descricaoDoRecorte(FILTRO_HISTORICO_VAZIO, { coluna: 'resolvido', direcao: 'desc' }, perfis)
    expect(d).toMatch(/decrescente/i)
  })

  it('pessoa que a RLS esconde não vira UUID solto no cabeçalho do PDF', () => {
    const d = descricaoDoRecorte({ ...FILTRO_HISTORICO_VAZIO, pessoa: 'u-oculto' }, null, perfis)
    expect(d).not.toContain('u-oculto')
  })
})

describe('construirRelatorioHistoricoHtml', () => {
  it('é um documento HTML completo, com charset', () => {
    const html = construirRelatorioHistoricoHtml(dados())
    expect(html.startsWith('<!doctype html>')).toBe(true)
    expect(html).toContain('charset="utf-8"')
  })

  it('leva o nome do portal e a data de geração', () => {
    const html = construirRelatorioHistoricoHtml(dados())
    expect(html).toContain('Conexão RH')
    expect(html).toContain('03/09/2026')
  })

  it('traz cada linha com colaborador, tipo, período e status', () => {
    const html = construirRelatorioHistoricoHtml(dados())
    expect(html).toContain('Bruno Alencar')
    expect(html).toContain('Folga / day-off')
    expect(html).toContain('20/07/2026')
    expect(html).toContain('Aprovada')
  })

  it('mostra o MOTIVO INTEIRO, que é o que a tabela da tela não cabe', () => {
    const longo =
      'Precisei acompanhar minha mãe numa consulta que remarcaram três vezes, e o retorno só saiu para a tarde.'
    const html = construirRelatorioHistoricoHtml(dados({ linhas: [a({ motivo: longo })] }))
    expect(html).toContain(longo)
    expect(html).not.toContain('…')
  })

  it('traz a resposta de quem decidiu junto do motivo', () => {
    const html = construirRelatorioHistoricoHtml(
      dados({ linhas: [a({ status: 'recusada', justificativa: 'Semana de fechamento.' })] }),
    )
    expect(html).toContain('Semana de fechamento.')
  })

  it('não inventa linha de observação em ausência sem motivo nem resposta', () => {
    const html = construirRelatorioHistoricoHtml(dados({ linhas: [a({ motivo: null })] }))
    expect(html).not.toContain('class="obs"')
  })

  it('marca o lançamento retroativo, para não se passar por decisão de líder', () => {
    const html = construirRelatorioHistoricoHtml(dados({ linhas: [a({ origem: 'rh_retroativo' })] }))
    expect(html).toContain('Lançamento do RH')
  })

  it('escapa o texto livre: um motivo com HTML não vira marcação', () => {
    const html = construirRelatorioHistoricoHtml(
      dados({ linhas: [a({ motivo: '<script>alert(1)</script> & "aspas"' })] }),
    )
    expect(html).not.toContain('<script>alert(1)</script>')
    expect(html).toContain('&lt;script&gt;')
    expect(html).toContain('&amp;')
  })

  it('o resumo diz quantos registros e quantos dias aprovados', () => {
    const html = construirRelatorioHistoricoHtml(
      dados({ linhas: [a({ id: '1', dias: 10 }), a({ id: '2', dias: 1 })], total: 2 }),
    )
    expect(html).toContain('11')
  })

  it('relatório FILTRADO avisa que não é o histórico inteiro', () => {
    const html = construirRelatorioHistoricoHtml(
      dados({ filtro: { pessoa: '', tipo: '', status: 'recusada' }, total: 40 }),
    )
    expect(html).toContain('Recusada')
    expect(html).toContain('40')
  })

  it('lista vazia gera um relatório que diz isso, e não uma tabela fantasma', () => {
    const html = construirRelatorioHistoricoHtml(dados({ linhas: [], total: 0 }))
    expect(html).toMatch(/nenhum/i)
  })

  it('o cabeçalho da tabela se repete a cada página impressa', () => {
    const html = construirRelatorioHistoricoHtml(dados())
    expect(html).toContain('table-header-group')
  })

  it('o botão de imprimir não sai no papel', () => {
    const html = construirRelatorioHistoricoHtml(dados())
    expect(html).toContain('window.print()')
    expect(html).toContain('@media print')
    expect(html).toContain('.no-print{display:none}')
  })

  it('nenhuma linha se parte entre duas páginas', () => {
    expect(construirRelatorioHistoricoHtml(dados())).toContain('break-inside')
  })
})

describe('a quebra de página', () => {
  it('cada registro é um <tbody> próprio, para a linha não se separar do motivo', () => {
    const html = construirRelatorioHistoricoHtml(
      dados({
        linhas: [a({ id: '1', motivo: 'Consulta' }), a({ id: '2' }), a({ id: '3', motivo: 'Mudança' })],
        total: 3,
      }),
    )
    expect(html.match(/<tbody class="reg">/g)).toHaveLength(3)
    expect(html).toContain('tbody.reg{break-inside:avoid}')
  })

  it('o CSS do documento não carrega crase — ela fecharia o template literal', () => {
    // Já quebrou uma vez: uma crase num comentário de CSS encerrou a string no
    // meio do <head> e o `${titulo}` seguinte virou template tag.
    expect(construirRelatorioHistoricoHtml(dados())).not.toContain('`')
  })
})
