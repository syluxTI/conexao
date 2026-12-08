import { describe, expect, it } from 'vitest'

import {
  corDoIndice,
  montarCalendario,
  resumoDoGrupo,
  resumoDoSetor,
  resumoDoTotal,
} from '../calendarioDeDiarias'
import type { Premiacao } from '../../../shared/lib/premiacoes'

/**
 * O CALENDÁRIO DE DIÁRIAS (29/10/2026) — a regra pura da matriz.
 *
 * Linhas por pessoa agrupadas por setor, colunas por dia agrupadas por evento
 * (o motivo da diária), valor por célula, totais por pessoa, por setor e por
 * evento. O que este arquivo prende é a CONTA: quem entra, quem fica de fora,
 * como os dias se agrupam e o que cada total soma.
 */

const NOMES: Record<string, string> = { u1: 'Ana Liderada', u2: 'Bruno Alves', u3: 'Carla Líder' }
const nomeDe = (id: string) => NOMES[id] ?? '—'

let seq = 0
function diaria(over: Partial<Premiacao>): Premiacao {
  seq += 1
  return {
    id: `d${seq}`,
    tipo: 'diaria',
    solicitante_id: 'u3',
    beneficiario_id: 'u1',
    equipe: null,
    setor: 'Comercial',
    valor: 125,
    motivo: 'sallus',
    motivo_outro: null,
    observacao: null,
    status: 'aprovada',
    prazo_em: '2030-01-01T10:00:00.000Z',
    decidido_por: null,
    decidido_em: null,
    justificativa_decisao: null,
    recebida_por: null,
    recebida_em: null,
    created_at: '2026-08-10T10:00:00.000Z',
    data_ocorrencia: '2026-08-21',
    vencimento_dias: null,
    vencimento_em: null,
    categoria: 'operacao',
    contexto: 'interno_dia_util',
    comprovante_path: null,
    comprovante_nome: null,
    ...over,
  } as Premiacao
}

describe('o que entra no calendário', () => {
  it('a reprovada fica de fora; a pendente entra, marcada', () => {
    const c = montarCalendario(
      [
        diaria({ status: 'aprovada', data_ocorrencia: '2026-08-21' }),
        diaria({ status: 'reprovada', data_ocorrencia: '2026-08-22', valor: 999 }),
        diaria({ status: 'aguardando_cro', data_ocorrencia: '2026-08-23', valor: 250 }),
      ],
      nomeDe,
    )
    expect(c.quantidade).toBe(2)
    expect(c.total).toBe(375)
    expect(c.dias.map((d) => d.data)).toEqual(['2026-08-21', '2026-08-23'])
    const ana = c.setores[0].linhas[0]
    expect(ana.celulas['2026-08-21'].pendente).toBe(false)
    expect(ana.celulas['2026-08-23'].pendente).toBe(true)
  })

  it('só o que é diária: outro tipo na mesma lista não conta', () => {
    const c = montarCalendario([diaria({ tipo: 'reembolso' } as Partial<Premiacao>)], nomeDe)
    expect(c.quantidade).toBe(0)
    expect(c.setores).toHaveLength(0)
  })
})

describe('as colunas — dias agrupados por evento', () => {
  it('dias vizinhos do mesmo motivo formam um grupo, com "dia 1", "dia 2"…', () => {
    const c = montarCalendario(
      [
        diaria({ data_ocorrencia: '2026-08-21', motivo: 'sallus' }),
        diaria({ data_ocorrencia: '2026-08-22', motivo: 'sallus' }),
        diaria({ data_ocorrencia: '2026-08-23', motivo: 'sallus' }),
        diaria({ data_ocorrencia: '2026-08-27', motivo: 'match' }),
        diaria({ data_ocorrencia: '2026-08-28', motivo: 'focus' }),
        diaria({ data_ocorrencia: '2026-08-29', motivo: 'focus' }),
      ],
      nomeDe,
    )
    expect(c.grupos.map((g) => [g.rotulo, g.periodo, g.dias.length])).toEqual([
      ['Salus', '21 a 23/08', 3],
      ['Match', '27/08', 1],
      ['Focus', '28 a 29/08', 2],
    ])
    // 21/08/2026 é uma sexta-feira.
    expect(c.grupos[0].dias.map((d) => d.sub)).toEqual(['sex · dia 1', 'sáb · dia 2', 'dom · dia 3'])
    // Um dia só não precisa de "dia 1".
    expect(c.grupos[1].dias[0].sub).toBe('qui')
    expect(c.dias.map((d) => d.rotulo)).toEqual(['21/08', '22/08', '23/08', '27/08', '28/08', '29/08'])
  })

  it('o dia com dois motivos vai para o motivo de MAIS diárias', () => {
    const c = montarCalendario(
      [
        diaria({ data_ocorrencia: '2026-08-27', motivo: 'match', beneficiario_id: 'u1' }),
        diaria({ data_ocorrencia: '2026-08-27', motivo: 'match', beneficiario_id: 'u2', setor: 'RH' }),
        diaria({ data_ocorrencia: '2026-08-27', motivo: 'jantar', beneficiario_id: 'u3', setor: 'RH' }),
      ],
      nomeDe,
    )
    expect(c.grupos).toHaveLength(1)
    expect(c.grupos[0].rotulo).toBe('Match')
    expect(c.grupos[0].quantidade).toBe(3)
  })

  it('o empate vai para a ordem da tabela oficial de motivos', () => {
    const c = montarCalendario(
      [
        diaria({ data_ocorrencia: '2026-08-27', motivo: 'match', beneficiario_id: 'u1' }),
        diaria({ data_ocorrencia: '2026-08-27', motivo: 'focus', beneficiario_id: 'u2', setor: 'RH' }),
      ],
      nomeDe,
    )
    expect(c.grupos[0].rotulo).toBe('Focus')
  })

  it('o total do grupo soma todas as diárias dos dias dele, de qualquer motivo', () => {
    const c = montarCalendario(
      [
        diaria({ data_ocorrencia: '2026-08-27', motivo: 'match', valor: 125, beneficiario_id: 'u1' }),
        diaria({ data_ocorrencia: '2026-08-27', motivo: 'match', valor: 125, beneficiario_id: 'u2' }),
        diaria({ data_ocorrencia: '2026-08-27', motivo: 'jantar', valor: 300, beneficiario_id: 'u3' }),
      ],
      nomeDe,
    )
    expect(c.grupos[0].total).toBe(550)
    expect(resumoDoGrupo(c.grupos[0])).toBe('3 diárias · qui')
  })
})

describe('as linhas — pessoas agrupadas por setor', () => {
  it('cada pessoa é uma linha, com a função da tabela oficial e o total dela', () => {
    const c = montarCalendario(
      [
        diaria({ beneficiario_id: 'u1', data_ocorrencia: '2026-08-21', valor: 125 }),
        diaria({ beneficiario_id: 'u1', data_ocorrencia: '2026-08-22', valor: 250, observacao: 'Elétrica' }),
        diaria({ beneficiario_id: 'u2', setor: 'RH', categoria: 'lideranca', data_ocorrencia: '2026-08-22', valor: 300 }),
      ],
      nomeDe,
    )
    expect(c.setores.map((s) => s.setor)).toEqual(['Comercial', 'RH'])
    const [comercial, rh] = c.setores
    expect(comercial.linhas.map((l) => [l.nome, l.funcao, l.total, l.quantidade])).toEqual([
      ['Ana Liderada', 'Operação', 375, 2],
    ])
    expect(rh.linhas[0].funcao).toBe('Líderes')
    expect(comercial.linhas[0].celulas['2026-08-22'].observacoes).toEqual(['Elétrica'])
    expect(resumoDoSetor(comercial)).toBe('1 colaborador · 2 diárias')
    expect(comercial.total).toBe(375)
  })

  it('duas diárias da mesma pessoa no mesmo dia viram UMA célula, somada', () => {
    const c = montarCalendario(
      [
        diaria({ data_ocorrencia: '2026-08-21', valor: 125, observacao: 'Manhã' }),
        diaria({ data_ocorrencia: '2026-08-21', valor: 125, observacao: 'Noite' }),
      ],
      nomeDe,
    )
    const celula = c.setores[0].linhas[0].celulas['2026-08-21']
    expect(celula.valor).toBe(250)
    expect(celula.observacoes).toEqual(['Manhã', 'Noite'])
    expect(celula.ids).toHaveLength(2)
  })

  it('as pessoas vêm em ordem alfabética dentro do setor, e os setores também', () => {
    const c = montarCalendario(
      [
        diaria({ beneficiario_id: 'u3', setor: 'RH' }),
        diaria({ beneficiario_id: 'u2', setor: 'RH' }),
        diaria({ beneficiario_id: 'u1', setor: 'Comercial' }),
      ],
      nomeDe,
    )
    expect(c.setores.map((s) => s.setor)).toEqual(['Comercial', 'RH'])
    expect(c.setores[1].linhas.map((l) => l.nome)).toEqual(['Bruno Alves', 'Carla Líder'])
  })
})

describe('o resumo', () => {
  it('conta diárias, colaboradores e setores do mês', () => {
    const c = montarCalendario(
      [
        diaria({ beneficiario_id: 'u1' }),
        diaria({ beneficiario_id: 'u2', setor: 'RH' }),
        diaria({ beneficiario_id: 'u2', setor: 'RH', data_ocorrencia: '2026-08-22' }),
      ],
      nomeDe,
    )
    expect(resumoDoTotal(c)).toBe('3 diárias · 2 colaboradores · 2 setores')
  })

  it('a paleta cicla pelos pares de etiqueta que o tema já tem', () => {
    expect(corDoIndice(0)).toBe('teal')
    expect(corDoIndice(6)).toBe('teal')
    expect(corDoIndice(2)).toBe('roxo')
  })
})
