import type { PeopleModelo } from '../lib'

/**
 * Modelo mínimo do relatório, para os testes do módulo.
 *
 * Fica em arquivo próprio (e não num `*.test.ts`) porque dois testes o usam: o
 * do markup dos gráficos e o do modal de nomes. O `include` do vitest só coleta
 * `*.test.*`, então este arquivo não é executado como suíte.
 *
 * Só os campos que as seções tocam têm valor interessante; o resto é zero por
 * ser zero mesmo — um relatório de empresa vazia, onde o que se mede é o
 * desenho, não a conta.
 */
export const LIDERES = ['Ana Prado', 'Bruno Lima', 'Carla Dias']

export function modelo(over: Partial<PeopleModelo> = {}): PeopleModelo {
  return {
    periodoLabel: 'jan/26 a set/26',
    emitidoEm: '23/09/2026',
    hc0: 3,
    hcN: 3,
    dHc: 0,
    dHcPct: '0%',
    admPer: 0,
    exitPer: 0,
    taxaTurn: 0,
    tenAvg: 12,
    serie: [],
    setItems: [],
    perfItems: [],
    perfN: 0,
    genItems: [],
    idadeMedia: null,
    grauItems: [],
    nLideres: 3,
    nLiderados: 0,
    leadItems: [{ label: 'Líderes', value: 3, pessoas: LIDERES }],
    spanLid: 0,
    turnMonths: [],
    totalDesligados: 0,
    motItems: [],
    faixaItems: [],
    folhaTotal: null,
    folhaN: 0,
    folhaSet: [],
    vagasAbertas: 0,
    vagasFechadas: 0,
    candidaturas: 0,
    diasPreenchimento: null,
    etapaItems: [],
    funilItems: [],
    metasTotal: 0,
    metasCumpridas: 0,
    metasTaxa: null,
    pdiTotal: 0,
    pdiConcluidas: 0,
    profilers: 0,
    pesquisasAtivas: 0,
    respostasTotal: 0,
    participantes: 0,
    adesao: 0,
    enps: null,
    mediaEscalas: null,
    ...over,
  }
}
