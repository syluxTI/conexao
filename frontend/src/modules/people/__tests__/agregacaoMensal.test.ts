import { describe, expect, it } from 'vitest'
import {
  agregarPeople,
  type PeopleFontes,
} from '../../../../../backend/src/modules/people/agregacao'

/**
 * O relatório é do MÊS VIGENTE, e o turnover é uma TAXA MENSAL.
 *
 * Antes, admissões, desligamentos e turnover somavam os 18 meses da janela do
 * gráfico — e o turnover dividia TODAS as saídas da história pelo quadro de
 * hoje. Em produção isso deu 93 admissões, 52 desligamentos e 113% de turnover
 * num quadro de 46: número que só cresce e não responde "como foi este mês".
 *
 * A régua agora: o que é FLUXO (entrou, saiu, fechou, respondeu, venceu) conta
 * só o que aconteceu no mês de `hoje`; o que é FOTO (quadro, composição, folha,
 * vagas abertas) continua sendo o estado de hoje, que já é o do mês.
 *
 * O teste mora no frontend porque é aqui que a suíte roda, e importa a
 * agregação do backend pelo caminho relativo — como `payloadAnonimo.test.ts`.
 */

const HOJE = '2026-09-28'

/**
 * A empresa do cenário, ao longo do tempo:
 *
 *   Ana    admitida jan/25, ativa
 *   Bruno  admitido mar/25, ativo
 *   Carla  admitida em 05/09/2026 (no mês), ativa
 *   Gil    admitido em 20/09/2026 (no mês), ativo
 *   Davi   admitido fev/25, saiu em 10/09/2026 (no mês)
 *   Elis   admitida fev/25, saiu em 15/08/2026 (mês passado)
 *   Fábio  admitido mai/25, saiu em 02/03/2026
 *
 * Quadro no fim de agosto: Ana, Bruno e Davi (3). No fim de setembro: Ana,
 * Bruno, Carla e Gil (4). Quadro médio de setembro: 3,5.
 */
function fontes(over: Partial<PeopleFontes> = {}): PeopleFontes {
  const perfil = (id: string, nome: string, dataContrato: string) => ({
    id,
    nome,
    papel: 'colaborador',
    setor: 'Comercial',
    cargo: 'Analista',
    gestor_id: null,
    data_contrato: dataContrato,
  })
  return {
    perfis: [
      perfil('ana', 'Ana', '2025-01-10'),
      perfil('bruno', 'Bruno', '2025-03-01'),
      perfil('carla', 'Carla', '2026-09-05'),
      perfil('gil', 'Gil', '2026-09-20'),
      perfil('davi', 'Davi', '2025-02-01'),
      perfil('elis', 'Elis', '2025-02-01'),
      perfil('fabio', 'Fábio', '2025-05-01'),
    ],
    fichas: [],
    desligamentos: [
      { user_id: 'davi', motivo: 'a_pedido_prestador', data: '2026-09-10' },
      { user_id: 'elis', motivo: 'a_pedido_empresa', data: '2026-08-15' },
      { user_id: 'fabio', motivo: 'a_pedido_empresa', data: '2026-03-02' },
    ],
    vagas: [
      { id: 'v1', cargo: 'SDR', status: 'fechada', etapa: 'proposta', abertura: '2026-09-01', preenchimento: '2026-09-11' },
      { id: 'v2', cargo: 'Closer', status: 'fechada', etapa: 'proposta', abertura: '2026-01-01', preenchimento: '2026-02-01' },
      { id: 'v3', cargo: 'Designer', status: 'aberta', etapa: 'triagem', abertura: '2026-06-01', preenchimento: null },
    ],
    candidaturas: [
      { id: 'c1', vaga_id: 'v3', created_at: '2026-09-03T12:00:00+00:00' },
      { id: 'c2', vaga_id: 'v3', created_at: '2026-06-03T12:00:00+00:00' },
      { id: 'c3', vaga_id: 'v1', created_at: '2026-09-02T12:00:00+00:00' },
    ],
    solides: [],
    testes: [
      { user_id: 'ana', teste: 'perfil', updated_at: '2026-09-05T10:00:00+00:00' },
      { user_id: 'bruno', teste: 'perfil', updated_at: '2026-02-01T10:00:00+00:00' },
      { user_id: 'ana', teste: 'disc', updated_at: '2026-09-05T10:00:00+00:00' },
    ],
    metas: [
      { id: 'm1', user_id: 'ana', status: 'cumprida', data_venc: '2026-09-15' },
      { id: 'm2', user_id: 'bruno', status: 'andamento', data_venc: '2026-09-30' },
      { id: 'm3', user_id: 'ana', status: 'cumprida', data_venc: '2026-05-10' },
      { id: 'm4', user_id: 'bruno', status: 'cumprida', data_venc: '2026-04-10' },
      { id: 'm5', user_id: 'ana', status: 'cumprida', data_venc: null },
    ],
    pdiPlanos: [
      { id: 'p1', user_id: 'ana', status: 'ativo' },
      { id: 'p2', user_id: 'bruno', status: 'encerrado' },
    ],
    pdiMetas: [
      { id: 'pm1', pdi_id: 'p1', status: 'concluida' },
      { id: 'pm2', pdi_id: 'p1', status: 'em_andamento' },
      { id: 'pm3', pdi_id: 'p2', status: 'concluida' },
      { id: 'pm4', pdi_id: 'p2', status: 'concluida' },
    ],
    pesquisas: [
      { id: 'q-set', nome: 'Clima set', status: 'ativa', alvo: 'empresa' },
      { id: 'q-mar', nome: 'Clima mar', status: 'encerrada', alvo: 'empresa' },
    ],
    perguntas: [
      { id: 'enps-set', pesquisa_id: 'q-set', tipo: 'escala', escala_min: 0, escala_max: 10 },
      { id: 'enps-mar', pesquisa_id: 'q-mar', tipo: 'escala', escala_min: 0, escala_max: 10 },
    ],
    respostas: [
      { id: 'r1', pesquisa_id: 'q-set', user_id: 'ana', created_at: '2026-09-10T12:00:00+00:00' },
      { id: 'r2', pesquisa_id: 'q-set', user_id: 'bruno', created_at: '2026-09-12T12:00:00+00:00' },
      { id: 'r3', pesquisa_id: 'q-mar', user_id: 'ana', created_at: '2026-03-01T12:00:00+00:00' },
    ],
    itens: [
      { resposta_id: 'r1', pergunta_id: 'enps-set', valor_num: 10 },
      { resposta_id: 'r2', pergunta_id: 'enps-set', valor_num: 9 },
      { resposta_id: 'r3', pergunta_id: 'enps-mar', valor_num: 0 },
    ],
    ...over,
  }
}

describe('turnover — taxa mensal', () => {
  it('divide as saídas do mês pelo quadro médio do mês', () => {
    // 1 saída (Davi) sobre (3 no início + 4 no fim) / 2 = 3,5 → 28,6%.
    // A conta antiga dava 3 saídas da história ÷ 4 ativos = 75%.
    expect(agregarPeople(fontes(), HOJE).taxaTurn).toBe(28.6)
  })

  it('mês sem quadro nenhum dá zero, e não NaN', () => {
    const m = agregarPeople(fontes({ perfis: [], desligamentos: [] }), HOJE)
    expect(m.taxaTurn).toBe(0)
  })

  it('o gráfico traz a taxa de cada um dos últimos 12 meses', () => {
    const meses = agregarPeople(fontes(), HOJE).turnMonths
    expect(meses).toHaveLength(12)
    expect(meses[0].label).toBe('out/25')
    expect(meses[11]).toMatchObject({ label: 'set/26', v: 28.6, pessoas: ['Davi'] })
    // Agosto: Elis sai de um quadro que foi de 4 (Ana, Bruno, Davi, Elis) a 3.
    expect(meses[10]).toMatchObject({ label: 'ago/26', v: 28.6, pessoas: ['Elis'] })
    // Março: Fábio sai de 5 para 4 → 1 / 4,5.
    expect(meses[5]).toMatchObject({ label: 'mar/26', v: 22.2, pessoas: ['Fábio'] })
    expect(meses[6].v).toBe(0)
  })
})

describe('movimentação do quadro — só o mês vigente', () => {
  it('conta as admissões do mês, e não as da janela de 18 meses', () => {
    expect(agregarPeople(fontes(), HOJE).admPer).toBe(2)
  })

  it('conta os desligamentos do mês, e não os da janela de 18 meses', () => {
    expect(agregarPeople(fontes(), HOJE).exitPer).toBe(1)
  })

  it('a variação do quadro é a do mês: de 3 no início para 4 hoje', () => {
    const m = agregarPeople(fontes(), HOJE)
    expect(m.hc0).toBe(3)
    expect(m.hcN).toBe(4)
    expect(m.dHc).toBe(1)
    expect(m.dHcPct).toBe('+33%')
  })

  it('o quadro ativo continua sendo a foto de hoje', () => {
    expect(agregarPeople(fontes(), HOJE).headcount).toBe(4)
  })

  it('o período é o mês vigente, até hoje', () => {
    expect(agregarPeople(fontes(), HOJE).periodoLabel).toBe('setembro de 2026 (até 28/09)')
  })

  it('a evolução do quadro segue mostrando o histórico mês a mês', () => {
    // É contexto para o número do mês, e cada ponto é o quadro daquele mês —
    // não uma soma. Começa na primeira admissão (jan/25), limitada a 18 meses.
    const serie = agregarPeople(fontes(), HOJE).serie
    expect(serie).toHaveLength(18)
    expect(serie[serie.length - 1]).toEqual({ label: 'set/26', v: 4 })
  })
})

describe('saídas do mês — motivo e tempo de casa', () => {
  it('o motivo de saída olha só quem saiu no mês', () => {
    const m = agregarPeople(fontes(), HOJE)
    expect(m.totalDesligados).toBe(1)
    expect(m.motItems).toEqual([expect.objectContaining({ label: 'A pedido do prestador', value: 1 })])
  })

  it('o tempo de casa na saída olha só quem saiu no mês', () => {
    const faixas = agregarPeople(fontes(), HOJE).faixaItems
    expect(faixas.map((f) => f.value)).toEqual([0, 0, 0, 1])
  })
})

describe('recrutamento — o que fechou e chegou no mês', () => {
  it('conta as vagas fechadas no mês pela data de preenchimento', () => {
    expect(agregarPeople(fontes(), HOJE).vagasFechadas).toBe(1)
  })

  it('o tempo médio de preenchimento é o das vagas fechadas no mês', () => {
    // Só a SDR (01/09 → 11/09). Com a Closer de fevereiro, dava 21 dias.
    expect(agregarPeople(fontes(), HOJE).diasPreenchimento).toBe(10)
  })

  it('conta as candidaturas recebidas no mês', () => {
    const m = agregarPeople(fontes(), HOJE)
    expect(m.candidaturas).toBe(2)
    expect(m.funilItems.map((f) => [f.label, f.value])).toEqual(
      expect.arrayContaining([
        ['Designer', 1],
        ['SDR', 1],
      ]),
    )
  })

  it('as vagas abertas seguem sendo a foto de hoje, abertas quando forem', () => {
    const m = agregarPeople(fontes(), HOJE)
    expect(m.vagasAbertas).toBe(1)
    expect(m.etapaItems).toEqual([expect.objectContaining({ label: 'Triagem', value: 1 })])
  })

  it('cada etapa leva o cargo das vagas abertas nela, em ordem alfabética', () => {
    // É o que o clique na barra abre: a liderança vê "Triagem: 2" e quer saber
    // QUAIS vagas — o mesmo gancho dos gráficos que contam gente, só que aqui a
    // lista é de cargos, não de nomes.
    const m = agregarPeople(
      fontes({
        vagas: [
          { id: 'v3', cargo: 'Designer', status: 'aberta', etapa: 'triagem', abertura: '2026-06-01', preenchimento: null },
          { id: 'v4', cargo: 'Analista de Dados', status: 'aberta', etapa: 'triagem', abertura: '2026-09-01', preenchimento: null },
          { id: 'v5', cargo: 'Closer', status: 'aberta', etapa: 'entrevistas', abertura: '2026-09-10', preenchimento: null },
          { id: 'v6', cargo: 'SDR', status: 'fechada', etapa: 'proposta', abertura: '2026-09-01', preenchimento: '2026-09-11' },
        ],
      }),
      HOJE,
    )
    expect(m.etapaItems.map((e) => [e.label, e.pessoas])).toEqual([
      ['Triagem', ['Analista de Dados', 'Designer']],
      ['Entrevistas', ['Closer']],
    ])
  })
})

describe('desenvolvimento e clima — o mês, não a história', () => {
  it('as metas do mês são as que vencem no mês', () => {
    // m1 (cumprida) e m2 (em andamento) vencem em setembro. As de abril e maio
    // e a sem prazo ficam fora. A conta antiga dava 4 de 5, 80%.
    const m = agregarPeople(fontes(), HOJE)
    expect(m.metasTotal).toBe(2)
    expect(m.metasCumpridas).toBe(1)
    expect(m.metasTaxa).toBe(50)
  })

  it('as metas de PDI são só as dos planos ativos', () => {
    const m = agregarPeople(fontes(), HOJE)
    expect(m.pdiTotal).toBe(2)
    expect(m.pdiConcluidas).toBe(1)
  })

  it('os profilers são os aplicados no mês', () => {
    expect(agregarPeople(fontes(), HOJE).profilers).toBe(1)
  })

  it('respostas, adesão, eNPS e média são só das respostas do mês', () => {
    // Ana e Bruno responderam em setembro (10 e 9): 2 promotores de 2, eNPS
    // +100, média 9,5. O zero de março puxaria o eNPS para +33 e a média
    // para 6,3.
    const m = agregarPeople(fontes(), HOJE)
    expect(m.respostasTotal).toBe(2)
    expect(m.participantes).toBe(2)
    expect(m.adesao).toBe(50)
    expect(m.enps).toBe(100)
    expect(m.mediaEscalas).toBe(9.5)
  })
})
