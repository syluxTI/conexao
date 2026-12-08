import { describe, expect, it } from 'vitest'
import { CONFIG_PADRAO, linhasDoEspelho, marcacaoImpar, resumoDoMes, saldoDasMarcacoes } from '../lib'
import type { DiaDoEspelho, Espelho, Feriado, MarcacaoDoDia } from '../lib'

const CFG = { horas_semana: CONFIG_PADRAO.horas_semana, dias_trabalho: CONFIG_PADRAO.dias_trabalho }
const JORNADA_DIA = 528
const DEPOIS_DO_MES = '2026-12-31'

function marcacoes(...horas: string[]): MarcacaoDoDia[] {
  return horas.map((hora) => ({ id: `b-${hora}`, hora, origem: 'registro' as const }))
}

function dia(data: string, ...horas: string[]): DiaDoEspelho {
  return { data, marcacoes: marcacoes(...horas), desconsideradas: [], ajustes: [] }
}

function espelhoDe(dias: DiaDoEspelho[], feriados: Feriado[]): Espelho {
  return {
    user_id: 'u1',
    nome: 'Colaboradora CLT',
    cargo: 'Analista',
    clt: true,
    mes: '2026-11',
    hoje: DEPOIS_DO_MES,
    config: { ...CONFIG_PADRAO },
    dias,
    feriados,
  }
}

const FERIADOS: Feriado[] = [
  { data: '2026-11-02', nome: 'Finados' },
  { data: '2026-11-30', nome: 'Feriado' },
]

function novembro(dias: DiaDoEspelho[], feriados: Feriado[] = FERIADOS) {
  return linhasDoEspelho(2026, 10, espelhoDe(dias, feriados))
}

describe('feriado no espelho de ponto', () => {
  it('tira o dia da conta de dias úteis do mês', () => {
    const semFeriado = resumoDoMes(novembro([], []), CFG, DEPOIS_DO_MES)
    const comFeriado = resumoDoMes(novembro([]), CFG, DEPOIS_DO_MES)
    expect(semFeriado.diasUteis).toBe(21)
    expect(comFeriado.diasUteis).toBe(19)
    expect(comFeriado.feriados).toBe(2)
  })

  it('não dá falta no feriado em que ninguém trabalhou', () => {
    const semFeriado = resumoDoMes(novembro([], []), CFG, DEPOIS_DO_MES)
    const comFeriado = resumoDoMes(novembro([]), CFG, DEPOIS_DO_MES)
    expect(semFeriado.faltas).toBe(21)
    expect(comFeriado.faltas).toBe(19)
  })

  it('não cobra a jornada do dia parado por feriado', () => {
    expect(saldoDasMarcacoes([], CFG, '2026-11-30', DEPOIS_DO_MES, 'Feriado')).toBeNull()
    expect(saldoDasMarcacoes([], CFG, '2026-11-30', DEPOIS_DO_MES, null)).toBe(-JORNADA_DIA)
  })

  it('conta inteiro como saldo positivo o que foi trabalhado no feriado', () => {
    const horas = ['08:00', '12:00']
    expect(saldoDasMarcacoes(horas, CFG, '2026-11-02', DEPOIS_DO_MES, 'Finados')).toBe(240)
    expect(saldoDasMarcacoes(horas, CFG, '2026-11-02', DEPOIS_DO_MES, null)).toBe(240 - JORNADA_DIA)
  })

  it('não contagia o dia seguinte, que volta a cobrar a jornada', () => {
    const linhas = novembro([])
    const terca = linhas.find((l) => l.iso === '2026-11-03')
    expect(terca?.feriado).toBeNull()
    expect(saldoDasMarcacoes([], CFG, '2026-11-03', DEPOIS_DO_MES, terca?.feriado)).toBe(-JORNADA_DIA)
  })

  it('feriado em fim de semana não mexe em nada, porque já não era dia útil', () => {
    const domingo: Feriado[] = [{ data: '2026-11-01', nome: 'Feriado de domingo' }]
    const resumo = resumoDoMes(novembro([], domingo), CFG, DEPOIS_DO_MES)
    expect(resumo.diasUteis).toBe(21)
    expect(resumo.feriados).toBe(0)
  })

  it('leva o nome do feriado para a linha do dia, que é o que a tela mostra', () => {
    const linhas = novembro([dia('2026-11-02', '08:00', '12:00')])
    expect(linhas.find((l) => l.iso === '2026-11-02')?.feriado).toBe('Finados')
    expect(linhas.find((l) => l.iso === '2026-11-30')?.feriado).toBe('Feriado')
    expect(linhas.find((l) => l.iso === '2026-11-04')?.feriado).toBeNull()
  })

  it('espelho de função antiga, sem a lista de feriados, não quebra a conta', () => {
    const antigo = { ...espelhoDe([], []) } as Partial<Espelho>
    delete antigo.feriados
    const linhas = linhasDoEspelho(2026, 10, antigo as Espelho)
    expect(linhas.every((l) => l.feriado === null)).toBe(true)
    expect(resumoDoMes(linhas, CFG, DEPOIS_DO_MES).diasUteis).toBe(21)
  })
})

describe('o dia ainda aberto, de quem entrou e não saiu', () => {
  it('mostra o saldo da manhã devendo a tarde, enquanto a saída não vem', () => {
    const horas = ['08:00', '12:04', '13:05']
    expect(saldoDasMarcacoes(horas, CFG, '2026-12-02', '2026-12-02', null)).toBe(-284)
  })

  it('não acusa "sem saída" no dia de hoje, que ainda tem tarde pela frente', () => {
    const horas = ['08:00', '12:04', '13:05']
    expect(marcacaoImpar(horas, '2026-12-02', '2026-12-02')).toBe(false)
    expect(marcacaoImpar(horas, '2026-12-02', '2026-12-03')).toBe(true)
  })

  it('com 44h em 5 dias, a saída que zera esse dia é 17:49', () => {
    const horas = ['08:00', '12:04', '13:05', '17:49']
    expect(saldoDasMarcacoes(horas, CFG, '2026-12-02', DEPOIS_DO_MES, null)).toBe(0)
  })
})
