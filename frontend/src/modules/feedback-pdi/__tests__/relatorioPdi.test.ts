import { describe, expect, it } from 'vitest'
import type { PdiCheckin, PdiMeta, PdiPlano } from '../lib'
import { construirRelatorioPdiHtml, montarModeloDoPdi } from '../relatorioPdi'

/**
 * O RELATÓRIO DO CICLO.
 *
 * Ele é lido pelo colaborador na conversa de fechamento e sai impresso para o
 * arquivo do RH. O que se testa aqui é o RECORTE e a HONESTIDADE do documento —
 * separar meta comportamental de técnica, mostrar o marco sem check-in como
 * pendente em vez de escondê-lo, e não deixar texto livre virar HTML.
 */

function plano(parcial: Partial<PdiPlano> = {}): PdiPlano {
  return {
    id: 'p1',
    user_id: 'ana',
    autor_id: 'bia',
    ciclo: '2026.1',
    data_inicio: '2026-03-01',
    etapa: 'execucao',
    cargo: 'Analista de Marketing',
    perfil: 'Executor',
    status: 'ativo',
    comentario_colaborador: null,
    aval_entregas: null,
    aval_desenvolvimento: null,
    aval_recomendacao: null,
    created_at: '2026-03-01T12:00:00Z',
    updated_at: '2026-08-18T12:00:00Z',
    ...parcial,
  }
}

function meta(parcial: Partial<PdiMeta> & Pick<PdiMeta, 'id' | 'descricao'>): PdiMeta {
  return {
    pdi_id: 'p1',
    categoria: 'comportamental',
    ponto_atencao: null,
    trilha: null,
    origem: 'manual',
    status: 'a_iniciar',
    ordem: null,
    ...parcial,
  }
}

function checkin(marco: string, parcial: Partial<PdiCheckin> = {}): PdiCheckin {
  return { id: `c-${marco}`, pdi_id: 'p1', marco, data: null, texto: null, ...parcial }
}

describe('montarModeloDoPdi', () => {
  it('separa as metas comportamentais das técnicas', () => {
    const m = montarModeloDoPdi({
      plano: plano(),
      metas: [
        meta({ id: '1', descricao: 'Conduzir a daily', categoria: 'comportamental' }),
        meta({ id: '2', descricao: 'Dominar Meta Ads', categoria: 'tecnica' }),
        meta({ id: '3', descricao: 'Dar feedback ao par', categoria: 'comportamental' }),
      ],
      checkins: [],
      nome: 'Ana Souza',
    })
    expect(m.comportamentais.map((l) => l.descricao)).toEqual([
      'Conduzir a daily',
      'Dar feedback ao par',
    ])
    expect(m.tecnicas.map((l) => l.descricao)).toEqual(['Dominar Meta Ads'])
  })

  it('respeita a ordem gravada, e não a que veio do banco', () => {
    const m = montarModeloDoPdi({
      plano: plano(),
      metas: [
        meta({ id: '1', descricao: 'Terceira', ordem: 3 }),
        meta({ id: '2', descricao: 'Primeira', ordem: 1 }),
        meta({ id: '3', descricao: 'Segunda', ordem: 2 }),
      ],
      checkins: [],
      nome: 'Ana Souza',
    })
    expect(m.comportamentais.map((l) => l.descricao)).toEqual(['Primeira', 'Segunda', 'Terceira'])
  })

  it('mostra os seis marcos, inclusive os que ninguém preencheu', () => {
    // Marco vazio ESCONDIDO faria o relatório parecer completo com metade do
    // acompanhamento faltando. Pendente é informação, não sujeira.
    const m = montarModeloDoPdi({
      plano: plano(),
      metas: [],
      checkins: [checkin('30 dias', { data: '2026-04-15', texto: 'Evoluiu na condução.' })],
      nome: 'Ana Souza',
    })
    expect(m.checkins).toHaveLength(6)
    const trinta = m.checkins.find((c) => c.marco === '30 dias')
    expect(trinta?.texto).toBe('Evoluiu na condução.')
    expect(trinta?.data).toBe('15/04/2026')
    expect(m.checkins.find((c) => c.marco === '60 dias')?.preenchido).toBe(false)
  })

  it('conta quantos marcos foram efetivamente registrados', () => {
    const m = montarModeloDoPdi({
      plano: plano(),
      metas: [],
      checkins: [
        checkin('Início', { data: '2026-03-01' }),
        checkin('30 dias', { texto: 'Conversamos.' }),
        // Linha existe no banco, mas sem data e sem texto: não é check-in feito.
        checkin('60 dias'),
      ],
      nome: 'Ana Souza',
    })
    expect(m.checkinsFeitos).toBe(2)
  })

  it('preenche o cabeçalho com o que identifica o ciclo', () => {
    const m = montarModeloDoPdi({ plano: plano(), metas: [], checkins: [], nome: 'Ana Souza' })
    expect(m.nome).toBe('Ana Souza')
    expect(m.ciclo).toBe('2026.1')
    expect(m.cargo).toBe('Analista de Marketing')
    expect(m.dataInicio).toBe('01/03/2026')
    expect(m.etapa).toBe('Execução')
    expect(m.status).toBe('Ativo')
  })

  it('escreve travessão no campo que o ciclo antigo não tem', () => {
    // PDI anterior à 0027 não tem etapa nem início. Inventar valor seria pior.
    const m = montarModeloDoPdi({
      plano: plano({ ciclo: null, cargo: null, data_inicio: null, etapa: null, perfil: null }),
      metas: [],
      checkins: [],
      nome: 'Ana Souza',
    })
    expect(m.ciclo).toBe('—')
    expect(m.cargo).toBe('—')
    expect(m.dataInicio).toBe('—')
    expect(m.etapa).toBe('—')
  })

  it('leva a avaliação final e o comentário do colaborador', () => {
    const m = montarModeloDoPdi({
      plano: plano({
        aval_entregas: 'Entregou o previsto.',
        aval_desenvolvimento: 'Evoluiu em comunicação.',
        aval_recomendacao: 'Assumir a squad.',
        comentario_colaborador: 'Gostei do ciclo.',
      }),
      metas: [],
      checkins: [],
      nome: 'Ana Souza',
    })
    expect(m.avaliacao.entregas).toBe('Entregou o previsto.')
    expect(m.avaliacao.desenvolvimento).toBe('Evoluiu em comunicação.')
    expect(m.avaliacao.recomendacao).toBe('Assumir a squad.')
    expect(m.avaliacao.comentario).toBe('Gostei do ciclo.')
  })
})

describe('construirRelatorioPdiHtml', () => {
  const base = {
    plano: plano({ aval_entregas: 'Entregou o previsto.' }),
    metas: [
      meta({ id: '1', descricao: 'Conduzir a daily', trilha: '30_dias', status: 'em_andamento' }),
      meta({ id: '2', descricao: 'Dominar Meta Ads', categoria: 'tecnica' }),
    ],
    checkins: [checkin('30 dias', { data: '2026-04-15', texto: 'Evoluiu.' })],
    nome: 'Ana Souza',
  }

  it('traz o nome, o ciclo e as duas famílias de meta', () => {
    const html = construirRelatorioPdiHtml(montarModeloDoPdi(base))
    expect(html).toContain('Ana Souza')
    expect(html).toContain('2026.1')
    expect(html).toContain('Conduzir a daily')
    expect(html).toContain('Dominar Meta Ads')
    expect(html).toContain('Em andamento')
  })

  it('escapa o texto livre — meta é campo que o líder digita', () => {
    // Sem escape, `<img onerror>` numa descrição viraria script na janela de
    // impressão, que roda com o mesmo `window.opener` desta aba.
    const html = construirRelatorioPdiHtml(
      montarModeloDoPdi({
        ...base,
        metas: [meta({ id: '1', descricao: '<img src=x onerror="alert(1)">' })],
      }),
    )
    expect(html).not.toContain('<img src=x')
    expect(html).toContain('&lt;img src=x')
  })

  it('diz que a seção está vazia em vez de sumir com ela', () => {
    const html = construirRelatorioPdiHtml(
      montarModeloDoPdi({ ...base, metas: [], checkins: [] }),
    )
    expect(html).toMatch(/Nenhuma meta comportamental/i)
    expect(html).toMatch(/Nenhuma meta técnica/i)
  })
})
