import { describe, expect, it } from 'vitest'
import {
  EMOJIS,
  PALETA,
  dataPorExtenso,
  diaDaData,
  eventosDoDia,
  intervaloDoMes,
  problemaNoEvento,
  textoSobre,
  type EventoAgenda,
} from '../agenda'
import { MESES_LONGOS } from '../lib'

function evento(parcial: Partial<EventoAgenda> & { data: string }): EventoAgenda {
  return {
    id: parcial.data + (parcial.titulo ?? ''),
    tipo: 'marca',
    titulo: 'Evento',
    cor: '#C0392B',
    emoji: '✦',
    ...parcial,
  }
}

describe('intervaloDoMes', () => {
  it('vai do dia 1 ao último dia do mês', () => {
    expect(intervaloDoMes(2026, 6)).toEqual({ inicio: '2026-07-01', fim: '2026-07-31' })
  })

  it('acerta o mês de 30 dias', () => {
    expect(intervaloDoMes(2026, 10).fim).toBe('2026-11-30')
  })

  it('acerta fevereiro de ano bissexto', () => {
    expect(intervaloDoMes(2028, 1).fim).toBe('2028-02-29')
  })

  it('acerta fevereiro de ano comum', () => {
    expect(intervaloDoMes(2027, 1).fim).toBe('2027-02-28')
  })
})

describe('diaDaData', () => {
  it('lê o dia sem passar por Date, que aplicaria fuso', () => {
    // `new Date('2026-07-01').getDate()` devolve 30 em fuso negativo.
    expect(diaDaData('2026-07-01')).toBe(1)
    expect(diaDaData('2026-12-31')).toBe(31)
  })
})

describe('dataPorExtenso', () => {
  it('escreve o dia sem zero à esquerda e o mês em minúscula', () => {
    expect(dataPorExtenso('2026-08-03', MESES_LONGOS)).toBe('3 de agosto de 2026')
  })

  it('funciona no fim do ano', () => {
    expect(dataPorExtenso('2026-12-31', MESES_LONGOS)).toBe('31 de dezembro de 2026')
  })
})

describe('eventosDoDia', () => {
  const lista = [
    evento({ data: '2026-07-03', titulo: 'Festa Junina' }),
    evento({ data: '2026-07-03', titulo: 'Outro' }),
    evento({ data: '2026-07-10', titulo: 'Turbo' }),
  ]

  it('devolve só os do dia pedido', () => {
    expect(eventosDoDia(lista, '2026-07-03').map((e) => e.titulo)).toEqual([
      'Festa Junina',
      'Outro',
    ])
  })

  it('devolve vazio em dia sem evento', () => {
    expect(eventosDoDia(lista, '2026-07-04')).toEqual([])
  })
})

describe('textoSobre', () => {
  it('usa texto claro em fundo escuro', () => {
    expect(textoSobre('#26356E')).toBe('#fff')
    expect(textoSobre('#C0392B')).toBe('#fff')
  })

  it('usa texto escuro no amarelo do RH Day, que média simples erraria', () => {
    // (230+184+0)/3 = 138 → passaria por "escuro"; a luminância percebida é 190.
    expect(textoSobre('#E6B800')).toBe('#1c2333')
  })

  it('usa texto escuro em fundo claro', () => {
    expect(textoSobre('#FFFFFF')).toBe('#1c2333')
  })

  it('cai em texto claro quando a cor está malformada', () => {
    expect(textoSobre('#abc')).toBe('#fff')
    expect(textoSobre('')).toBe('#fff')
  })
})

describe('paleta e emojis oferecidos', () => {
  it('só tem cores em hex de 6 dígitos — é o que o backend aceita', () => {
    for (const p of PALETA) expect(p.cor).toMatch(/^#[0-9A-Fa-f]{6}$/)
  })

  it('não repete cor na paleta', () => {
    expect(new Set(PALETA.map((p) => p.cor)).size).toBe(PALETA.length)
  })

  it('não repete emoji na lista', () => {
    expect(new Set(EMOJIS).size).toBe(EMOJIS.length)
  })
})

describe('problemaNoEvento', () => {
  const base = { data: '2026-07-03', tipo: 'marca', titulo: 'Festa', cor: '#C0392B' }

  it('aceita um evento completo', () => {
    expect(problemaNoEvento(base)).toBeNull()
  })

  it('exige data no formato do banco', () => {
    expect(problemaNoEvento({ ...base, data: '03/07/2026' })).toMatch(/data/i)
    expect(problemaNoEvento({ ...base, data: '' })).toMatch(/data/i)
  })

  it('exige nome', () => {
    expect(problemaNoEvento({ ...base, titulo: '   ' })).toMatch(/nome/i)
  })

  it('recusa tipo que não existe', () => {
    expect(problemaNoEvento({ ...base, tipo: 'aniversario' })).toMatch(/tipo/i)
  })

  it('recusa cor fora do formato hex', () => {
    expect(problemaNoEvento({ ...base, cor: 'vermelho' })).toMatch(/cor/i)
    expect(problemaNoEvento({ ...base, cor: '#C39' })).toMatch(/cor/i)
  })
})
