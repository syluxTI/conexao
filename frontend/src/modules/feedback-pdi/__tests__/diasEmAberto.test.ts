import { describe, expect, it } from 'vitest'
import { diasEmAberto, formatarDataHora, textoDeDiasEmAberto } from '../lib'
import type { Meta } from '../lib'

/**
 * HÁ QUANTOS DIAS A META ESTÁ ABERTA.
 *
 * A pergunta parece trivial e tem três armadilhas, todas de data:
 *
 *   1. `created_at` e `baixa_em` são timestamptz (instantes, em UTC);
 *      `concluida_em` é `date` (dia puro, sem fuso). Tratar os dois do mesmo
 *      jeito erra um dia em um dos casos, sempre.
 *   2. A conta precisa ser de DIA a DIA. Em milissegundos, a mesma meta daria
 *      contagens diferentes às 9h e às 23h do mesmo dia.
 *   3. Meta fechada antes da 0086 não tem `baixa_em` — só `concluida_em`. Ela
 *      não pode cair no caminho de "ainda aberta" e contar até hoje.
 */

function meta(over: Partial<Meta> = {}): Meta {
  return {
    id: 'm1',
    user_id: 'u1',
    setor: null,
    autor_id: 'a1',
    titulo: null,
    descricao: 'Entregar o relatório',
    data_venc: null,
    status: 'andamento',
    observacao: null,
    concluida_em: null,
    baixa_por: null,
    baixa_em: null,
    anexo_path: null,
    anexo_nome: null,
    created_at: '2026-03-10T12:00:00Z',
    ...over,
  }
}

/** Meio-dia local, para o teste não depender da hora em que roda. */
function dia(ano: number, mes: number, d: number): Date {
  return new Date(ano, mes - 1, d, 12, 0, 0)
}

describe('diasEmAberto', () => {
  it('conta da abertura até hoje enquanto a meta está aberta', () => {
    expect(diasEmAberto(meta(), dia(2026, 3, 20))).toBe(10)
  })

  it('a meta aberta hoje está aberta há zero dias, e não há um', () => {
    expect(diasEmAberto(meta(), dia(2026, 3, 10))).toBe(0)
  })

  it('não depende da HORA em que a tela é aberta', () => {
    const cedo = new Date(2026, 2, 20, 9, 0, 0)
    const tarde = new Date(2026, 2, 20, 23, 59, 0)
    expect(diasEmAberto(meta(), cedo)).toBe(diasEmAberto(meta(), tarde))
  })

  it('para de contar na baixa — o relógio não corre depois que fecharam', () => {
    const fechada = meta({ status: 'cumprida', baixa_em: '2026-03-15T12:00:00Z' })
    expect(diasEmAberto(fechada, dia(2026, 12, 31))).toBe(5)
  })

  it('cai em concluida_em nas metas fechadas antes da 0086, que não têm baixa_em', () => {
    // Sem esta regra elas contariam até hoje e o cartão diria que uma meta
    // entregue em março segue aberta há nove meses.
    const antiga = meta({ status: 'cumprida', concluida_em: '2026-03-13' })
    expect(diasEmAberto(antiga, dia(2026, 12, 31))).toBe(3)
  })

  it('lê a data pura sem o parser de ISO, que a jogaria um dia para trás', () => {
    // '2026-03-11' por `new Date()` é meia-noite UTC = 21h do dia 10 no Brasil,
    // e a meta aberta no dia 10 fecharia com ZERO dia em vez de um.
    const antiga = meta({ created_at: '2026-03-10T12:00:00Z', concluida_em: '2026-03-11' })
    expect(diasEmAberto(antiga)).toBe(1)
  })

  it('nunca devolve negativo, mesmo com relógio de máquina atrasado', () => {
    expect(diasEmAberto(meta(), dia(2026, 3, 1))).toBe(0)
  })
})

describe('textoDeDiasEmAberto', () => {
  it('fala no presente enquanto a meta está aberta', () => {
    expect(textoDeDiasEmAberto(meta(), dia(2026, 3, 20))).toBe('10 dias em aberto')
  })

  it('fala no passado depois da baixa', () => {
    const fechada = meta({ status: 'cumprida', baixa_em: '2026-03-15T12:00:00Z' })
    expect(textoDeDiasEmAberto(fechada, dia(2026, 12, 31))).toBe('Ficou 5 dias aberta')
  })

  it('não escreve "1 dias"', () => {
    const umDia = meta({ created_at: '2026-03-10T12:00:00Z' })
    expect(textoDeDiasEmAberto(umDia, dia(2026, 3, 11))).toBe('1 dia em aberto')
  })

  it('distingue a meta de hoje da que abriu e fechou no mesmo dia', () => {
    expect(textoDeDiasEmAberto(meta(), dia(2026, 3, 10))).toBe('Aberta hoje')
    const relampago = meta({ status: 'cumprida', baixa_em: '2026-03-10T18:00:00Z' })
    expect(textoDeDiasEmAberto(relampago, dia(2026, 3, 10))).toBe(
      'Aberta e fechada no mesmo dia',
    )
  })
})

describe('formatarDataHora', () => {
  it('mostra o instante no fuso de quem olha, com hora', () => {
    // Montado no fuso local para o teste valer em qualquer máquina: o que se
    // mede é o FORMATO e o fato de a hora aparecer, não a conversão de fuso.
    const local = new Date(2026, 6, 24, 9, 32).toISOString()
    expect(formatarDataHora(local)).toBe('24/07/2026 às 09:32')
  })

  it('devolve um traço para valor inválido, em vez de "Invalid Date"', () => {
    expect(formatarDataHora('nada disso')).toBe('—')
  })
})
