import { describe, expect, it } from 'vitest'

import type { PdiPlano } from '../lib'
import {
  filtrarPdisPorMes,
  mesCorrente,
  mesDoPdi,
  mesInicialDoHistorico,
  mesesDoHistorico,
  rotuloDoMes,
} from '../mesDoHistorico'

/**
 * O SELETOR DE MÊS do histórico de PDIs.
 *
 * A tabela deixou de ser "os ciclos de quem está selecionado" e passou a ser
 * "os PDIs ao alcance de quem olha" — e aí ela cresce com a empresa. O mês é o
 * corte que a torna legível de novo, e é ele que estes testes seguram.
 */

function plano(id: string, created_at: string, extra: Partial<PdiPlano> = {}): PdiPlano {
  return {
    id,
    user_id: 'ana',
    autor_id: 'bia',
    ciclo: '2026.1',
    data_inicio: '2026-03-01',
    etapa: 'execucao',
    cargo: 'Analista',
    perfil: 'Executor',
    status: 'ativo',
    comentario_colaborador: null,
    aval_entregas: null,
    aval_desenvolvimento: null,
    aval_recomendacao: null,
    created_at,
    updated_at: created_at,
    ...extra,
  }
}

describe('mês de um PDI', () => {
  it('sai da data de registro, e não do início do ciclo', () => {
    // `data_inicio` é NULL em todo PDI anterior à migration 0027; `created_at`
    // nunca é. Cortar por ele é o que impede o ciclo antigo de sumir de todos
    // os meses do seletor.
    const p = plano('p1', '2026-09-04T12:00:00Z', { data_inicio: '2026-03-01' })
    expect(mesDoPdi(p)).toBe('2026-09')
  })

  it('lê o mês sem passar por Date, mesmo em PDI do dia 1º', () => {
    // `new Date('2026-03-01')` é meia-noite UTC e, em fuso negativo, cai em
    // fevereiro. É a cicatriz que a casa inteira evita por `slice`.
    expect(mesDoPdi(plano('p1', '2026-03-01T00:00:00Z'))).toBe('2026-03')
  })
})

describe('meses oferecidos pelo seletor', () => {
  it('vai do PDI mais antigo até hoje, do mais recente para o mais antigo', () => {
    const planos = [plano('p2', '2026-09-01T12:00:00Z'), plano('p1', '2026-07-10T12:00:00Z')]
    expect(mesesDoHistorico(planos, new Date(2026, 8, 8))).toEqual(['2026-09', '2026-08', '2026-07'])
  })

  it('não pula o mês sem PDI nenhum', () => {
    // Agosto não teve PDI. Um seletor que saltasse de julho para setembro se
    // leria como defeito; listado, ele responde "não houve" com todas as letras.
    const planos = [plano('p2', '2026-09-01T12:00:00Z'), plano('p1', '2026-07-10T12:00:00Z')]
    expect(mesesDoHistorico(planos, new Date(2026, 8, 8))).toContain('2026-08')
  })

  it('vira o ano sem inventar mês 13', () => {
    const planos = [plano('p1', '2025-12-10T12:00:00Z')]
    expect(mesesDoHistorico(planos, new Date(2026, 0, 5))).toEqual(['2026-01', '2025-12'])
  })

  it('alcança o PDI registrado à frente do mês corrente', () => {
    // Relógio de máquina adiantado, ou carga de dado com data futura: sem
    // esticar o fim até ele, a linha existiria na tabela e nenhum mês do
    // seletor a alcançaria.
    const planos = [plano('p1', '2026-11-02T12:00:00Z')]
    expect(mesesDoHistorico(planos, new Date(2026, 8, 8))[0]).toBe('2026-11')
  })

  it('não oferece mês nenhum quando não há PDI', () => {
    expect(mesesDoHistorico([], new Date(2026, 8, 8))).toEqual([])
  })
})

describe('filtro por mês', () => {
  it('devolve só os PDIs do mês escolhido', () => {
    const planos = [plano('p2', '2026-09-01T12:00:00Z'), plano('p1', '2026-07-10T12:00:00Z')]
    expect(filtrarPdisPorMes(planos, '2026-09').map((p) => p.id)).toEqual(['p2'])
  })

  it('sem mês escolhido, não filtra nada', () => {
    // '' é o "Todos os meses" do seletor: a ausência de filtro, não um mês.
    const planos = [plano('p2', '2026-09-01T12:00:00Z'), plano('p1', '2026-07-10T12:00:00Z')]
    expect(filtrarPdisPorMes(planos, '')).toHaveLength(2)
  })

  it('preserva a ordem que veio do banco', () => {
    const planos = [plano('p2', '2026-09-20T12:00:00Z'), plano('p1', '2026-09-01T12:00:00Z')]
    expect(filtrarPdisPorMes(planos, '2026-09').map((p) => p.id)).toEqual(['p2', 'p1'])
  })
})

describe('rótulos', () => {
  it('escreve o mês por extenso', () => {
    expect(rotuloDoMes('2026-09')).toBe('Setembro de 2026')
  })

  it('devolve o mês corrente pelo relógio local', () => {
    expect(mesCorrente(new Date(2026, 0, 31))).toBe('2026-01')
  })
})

/*
 * EM QUE MÊS O HISTÓRICO ABRE depende de quanto a pessoa alcança.
 *
 * O corte existe porque a lista do RH e do C-Level é a empresa inteira. A do
 * líder é o time dele: abrir no mês corrente escondia o PDI de todo liderado
 * registrado em outro mês — e o líder lia isso como liderado faltando.
 */
describe('mês em que o histórico abre', () => {
  const hoje = new Date(2026, 8, 8)

  it('o RH e o C-Level abrem no mês corrente — a lista deles é a empresa', () => {
    expect(mesInicialDoHistorico('rh', hoje)).toBe('2026-09')
    expect(mesInicialDoHistorico('cfo', hoje)).toBe('2026-09')
  })

  it('o líder abre em todos os meses — vê o histórico de todos os liderados', () => {
    expect(mesInicialDoHistorico('lider', hoje)).toBe('')
  })

  it('o colaborador abre em todos os meses — a lista dele são os próprios PDIs', () => {
    expect(mesInicialDoHistorico('colaborador', hoje)).toBe('')
  })
})
