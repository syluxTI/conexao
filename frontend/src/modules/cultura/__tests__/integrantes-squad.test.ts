import { describe, expect, it } from 'vitest'
import {
  integrantesDaSquad,
  pessoasParaEscolher,
  setoresDeSquad,
  squadsDeCadaPessoa,
} from '../lib'
import type { PessoaOrganograma, Squad } from '../lib'

/**
 * QUEM É DA SQUAD.
 *
 * Até a 0088 a resposta era uma só: todo mundo do setor, pelo Cadastro. Agora o
 * RH pode escolher os integrantes na edição da squad — e a squad sem escolha
 * continua seguindo o setor, como antes. O card, o "Ver squad" e a dica do
 * campo de escolha usam a mesma regra; é ela que estes testes prendem.
 */

const pessoa = (
  id: string,
  setor: string | null,
  nome: string = id,
  cargo: string | null = null,
): PessoaOrganograma => ({ id, nome, cargo, setor })

const squad = (id: string, setor: string, nome = `Squad ${setor}`): Squad =>
  ({ id, setor, nome }) as Squad

// Na ordem do organograma, que já vem por nome.
const EQUIPE = [
  pessoa('ana', 'Comercial', 'Ana Souza', 'Vendedora'),
  pessoa('bia', 'Comercial', 'Bia Lima', 'SDR'),
  pessoa('caio', 'Marketing', 'Caio Dias', 'Designer'),
  pessoa('davi', 'TI', 'Davi Rocha', 'Desenvolvedor'),
]

const ids = (lista: { id: string }[]) => lista.map((p) => p.id)

describe('integrantesDaSquad', () => {
  it('sem escolha do RH, a squad é o setor dela no Cadastro', () => {
    expect(ids(integrantesDaSquad(squad('sq1', 'Comercial'), EQUIPE, undefined))).toEqual([
      'ana',
      'bia',
    ])
  })

  it('casa o setor sem depender de maiúscula ou espaço', () => {
    expect(ids(integrantesDaSquad(squad('sq1', ' comercial '), EQUIPE, undefined))).toEqual([
      'ana',
      'bia',
    ])
  })

  it('com escolha do RH, valem os escolhidos, inclusive de outro setor', () => {
    const r = integrantesDaSquad(squad('sq1', 'Comercial'), EQUIPE, new Set(['ana', 'caio']))
    expect(ids(r)).toEqual(['ana', 'caio'])
  })

  it('escolhido que saiu da empresa não aparece', () => {
    // A lista de pessoas é a equipe ATIVA: quem foi desligado nem chega aqui,
    // mesmo que a linha dele continue gravada na squad.
    const r = integrantesDaSquad(squad('sq1', 'Comercial'), EQUIPE, new Set(['ana', 'desligado']))
    expect(ids(r)).toEqual(['ana'])
  })

  it('lista de escolhidos vazia é o mesmo que não ter escolha', () => {
    const r = integrantesDaSquad(squad('sq1', 'Comercial'), EQUIPE, new Set())
    expect(ids(r)).toEqual(['ana', 'bia'])
  })

  it('setor em branco não junta quem está sem setor', () => {
    // A squad nova começa com o setor vazio no formulário; sem esta guarda, a
    // prévia do "Todo o setor" contaria todo mundo que está sem setor na ficha.
    const semSetor = [pessoa('x', null), pessoa('y', '  ')]
    expect(integrantesDaSquad({ setor: '' }, semSetor, undefined)).toEqual([])
  })
})

describe('setoresDeSquad com integrantes escolhidos', () => {
  it('o card da squad conta os escolhidos, e não o setor inteiro', () => {
    const r = setoresDeSquad(
      EQUIPE,
      [squad('sq1', 'Comercial')],
      new Map([['sq1', new Set(['ana', 'caio', 'davi'])]]),
    )
    expect(r.find((x) => x.rotulo === 'Comercial')?.integrantes).toBe(3)
  })

  it('setor sem squad segue contando quem é do setor', () => {
    const r = setoresDeSquad(
      EQUIPE,
      [squad('sq1', 'Comercial')],
      new Map([['sq1', new Set(['caio'])]]),
    )
    // Caio foi escolhido para a squad do Comercial, mas continua sendo do
    // Marketing no Cadastro — e o card do Marketing, sem squad, conta o setor.
    expect(r.find((x) => x.rotulo === 'Marketing')?.integrantes).toBe(1)
  })

  it('squad de setor fora da lista conta quem é do setor dela', () => {
    // Antes o card mostrava 0: a contagem só olhava os setores da lista, e a
    // squad criada num setor de fora ficava sempre sem ninguém.
    const pedagogico = squad('sq1', 'Pedagógico')
    const r = setoresDeSquad([pessoa('p', 'Pedagógico')], [pedagogico])
    expect(r).toEqual([{ rotulo: 'Pedagógico', integrantes: 1, squad: pedagogico }])
  })
})

describe('squadsDeCadaPessoa', () => {
  const squads = [squad('sq1', 'Comercial', 'Águias'), squad('sq2', 'Marketing', 'Hunters')]

  it('aponta a squad de cada pessoa, pelo setor ou pela escolha do RH', () => {
    const mapa = squadsDeCadaPessoa(squads, EQUIPE, new Map([['sq2', new Set(['caio', 'davi'])]]))
    expect(mapa.get('ana')).toEqual(['Águias'])
    expect(mapa.get('davi')).toEqual(['Hunters'])
  })

  it('quem está em duas squads aparece nas duas', () => {
    const mapa = squadsDeCadaPessoa(squads, EQUIPE, new Map([['sq2', new Set(['ana'])]]))
    expect(mapa.get('ana')).toEqual(['Águias', 'Hunters'])
  })

  it('quem não está em squad nenhuma não aparece no mapa', () => {
    const mapa = squadsDeCadaPessoa(squads, EQUIPE, new Map())
    expect(mapa.has('davi')).toBe(false)
  })
})

describe('pessoasParaEscolher', () => {
  it('põe quem é do setor da squad no topo, sem embaralhar o resto', () => {
    expect(ids(pessoasParaEscolher(EQUIPE, 'Marketing', ''))).toEqual([
      'caio',
      'ana',
      'bia',
      'davi',
    ])
  })

  it('busca por nome, cargo ou setor, sem acento e sem caixa', () => {
    const equipe = [...EQUIPE, pessoa('jose', 'Financeiro', 'José Álvares', 'Analista')]
    expect(ids(pessoasParaEscolher(equipe, '', 'jose'))).toEqual(['jose'])
    expect(ids(pessoasParaEscolher(equipe, '', 'DESIGN'))).toEqual(['caio'])
    expect(ids(pessoasParaEscolher(equipe, '', 'comercial'))).toEqual(['ana', 'bia'])
  })

  it('exige cada palavra digitada, em qualquer ordem', () => {
    // Ninguém lembra se a ficha diz "Ana Souza" ou "Souza, Ana".
    expect(ids(pessoasParaEscolher(EQUIPE, '', 'souza ana'))).toEqual(['ana'])
    expect(ids(pessoasParaEscolher(EQUIPE, '', 'ana ti'))).toEqual([])
  })
})
