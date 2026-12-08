import { describe, expect, it } from 'vitest'
import { SETORES_COM_SQUAD, setoresDeSquad } from '../lib'
import type { Squad } from '../lib'

const squad = (setor: string): Squad =>
  ({ id: setor, setor, nome: `Squad ${setor}` }) as Squad

describe('quais setores viram card na aba Squads', () => {
  it('usa a lista do original, que não inclui Diretoria nem Pedagógico', () => {
    expect(SETORES_COM_SQUAD).toEqual([
      'RH', 'Comercial', 'Financeiro', 'TI', 'Consultoria', 'Customer Success', 'Marketing',
    ])
  })

  it('ignora quem está em setor que não tem squad', () => {
    const r = setoresDeSquad(
      [
        { id: 'A', setor: 'Diretoria' },
        { id: 'B', setor: 'Pedagógico' },
      ],
      [],
    )
    expect(r).toEqual([])
  })

  it('conta os integrantes de cada setor da lista', () => {
    const r = setoresDeSquad(
      [
        { id: 'A', setor: 'TI' },
        { id: 'B', setor: 'TI' },
        { id: 'C', setor: 'Diretoria' },
      ],
      [],
    )
    expect(r).toEqual([{ rotulo: 'TI', integrantes: 2, squad: undefined }])
  })

  it('casa o setor sem depender de maiúscula ou espaço', () => {
    const r = setoresDeSquad([{ id: 'A', setor: ' customer success ' }], [])
    expect(r).toHaveLength(1)
    // o rótulo exibido é o da lista, não o que veio digitado na ficha
    expect(r[0].rotulo).toBe('Customer Success')
  })

  it('mostra a squad já criada mesmo se o setor dela sair da lista', () => {
    // Dado que tem dono humano não some da tela por causa de uma constante:
    // sumir sem aviso é como se perde conteúdo que alguém escreveu.
    const r = setoresDeSquad([], [squad('Pedagógico')])
    expect(r.map((x) => x.rotulo)).toEqual(['Pedagógico'])
  })

  it('lista os setores da lista em ordem alfabética', () => {
    const r = setoresDeSquad(
      [
        { id: 'A', setor: 'TI' },
        { id: 'B', setor: 'Comercial' },
        { id: 'C', setor: 'RH' },
      ],
      [],
    )
    expect(r.map((x) => x.rotulo)).toEqual(['Comercial', 'RH', 'TI'])
  })
})
