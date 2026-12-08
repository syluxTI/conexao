import { describe, expect, it } from 'vitest'
import { solicitacoesDaVisao } from '../lib'

/**
 * CADA TELA MOSTRA O QUE AQUELA TELA DEVE MOSTRAR.
 *
 * Quem tem a função do financeiro recebe do banco TODAS as solicitações — a
 * policy da 0056 concede à pessoa, e está certa. Mas abrir o Financeiro pelo
 * PRÓPRIO PAPEL é abrir a tela do colaborador, e ali só cabem as dela.
 *
 * Não é vazamento de permissão: ela pode mesmo ler aquilo. É vazamento de
 * CONTEXTO — e o banco não tem como evitar, porque ele não sabe o que é acesso adicional.
 */

const EU = 'eu'
const s = (over: Partial<{ id: string; beneficiario_id: string | null; solicitante_id: string }>) => ({
  id: 'x',
  beneficiario_id: 'outro',
  solicitante_id: 'lider',
  ...over,
})

const LIDERADOS = new Set(['ana'])

describe('o que cada visão enxerga da lista', () => {
  const lista = [
    s({ id: 'minha', beneficiario_id: EU }),
    s({ id: 'que-eu-pedi', beneficiario_id: 'outro', solicitante_id: EU }),
    s({ id: 'da-ana', beneficiario_id: 'ana' }),
    s({ id: 'de-estranho', beneficiario_id: 'zeca' }),
  ]

  it('o colaborador vê só as dele, mesmo tendo a função do financeiro', () => {
    const r = solicitacoesDaVisao(lista, 'colaborador', EU, LIDERADOS)
    expect(r.map((x) => x.id)).toEqual(['minha', 'que-eu-pedi'])
  })

  it('a que ele mesmo pediu para outra pessoa continua sendo dele', () => {
    const r = solicitacoesDaVisao(lista, 'colaborador', EU, LIDERADOS)
    expect(r.map((x) => x.id)).toContain('que-eu-pedi')
  })

  it('o líder vê as dele e as de quem ele lidera, e nada além', () => {
    const r = solicitacoesDaVisao(lista, 'lider', EU, LIDERADOS)
    expect(r.map((x) => x.id)).toEqual(['minha', 'que-eu-pedi', 'da-ana'])
  })

  it('a visão do financeiro vê tudo o que o banco devolveu', () => {
    expect(solicitacoesDaVisao(lista, 'financeiro', EU, LIDERADOS)).toHaveLength(4)
  })

  it('RH, C-Level e CFO também', () => {
    for (const v of ['rh', 'cfo', 'aprovador_financeiro']) {
      expect(solicitacoesDaVisao(lista, v, EU, LIDERADOS)).toHaveLength(4)
    }
  })

  it('sem visão nenhuma, recorta ao mínimo em vez de mostrar tudo', () => {
    const r = solicitacoesDaVisao(lista, null, EU, LIDERADOS)
    expect(r.map((x) => x.id)).toEqual(['minha', 'que-eu-pedi'])
  })

  it('premiação de time não tem beneficiário, e não vaza para quem não a pediu', () => {
    const time = [s({ id: 'time', beneficiario_id: null, solicitante_id: 'outra-pessoa' })]
    expect(solicitacoesDaVisao(time, 'colaborador', EU, LIDERADOS)).toHaveLength(0)
    expect(solicitacoesDaVisao(time, 'lider', EU, LIDERADOS)).toHaveLength(0)
  })
})
