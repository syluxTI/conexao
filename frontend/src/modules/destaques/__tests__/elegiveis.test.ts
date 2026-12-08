import { describe, expect, it } from 'vitest'
import { pessoasElegiveis } from '../lib'
import type { PerfilResumo, PessoaElegivel } from '../lib'

/**
 * QUEM APARECE NOS SELECTS DE DESTAQUE E PREMIAÇÃO.
 *
 * O bug que trouxe esta função: a policy `profiles_select_own` devolve ao líder
 * só quem tem `gestor_id` apontando para ele. Esse campo é de ficha e não é
 * obrigatório em lugar nenhum — onde estava em branco, o líder abria os dois
 * formulários e não achava NINGUÉM para escolher. Nada ficava vermelho na tela.
 *
 * Quem passou a responder "quem eu posso reconhecer" é o banco, na RPC da 0087
 * (liderados MAIS o próprio setor). O que sobra para esta função é a única
 * decisão que o banco não pode tomar: o que fazer quando a RPC não respondeu.
 */

const EU = 'u1'

const PERFIS: Record<string, PerfilResumo> = {
  u1: { id: 'u1', nome: 'Eu Líder', setor: 'Comercial', gestor_id: null },
  u2: { id: 'u2', nome: 'Ana Liderada', setor: 'Comercial', gestor_id: 'u1' },
  u3: { id: 'u3', nome: 'Bruno de Outra Área', setor: 'Marketing', gestor_id: 'u9' },
}

/** O que a RPC devolveria ao líder: a liderada e a colega de setor sem gestor. */
const DO_BANCO: PessoaElegivel[] = [
  { id: 'u2', nome: 'Ana Liderada', setor: 'Comercial' },
  { id: 'u4', nome: 'Carla do Setor', setor: 'Comercial' },
]

describe('pessoasElegiveis', () => {
  it('entrega o que a RPC respondeu, sem refiltrar por gestor_id', () => {
    const lista = pessoasElegiveis(DO_BANCO, PERFIS, false, EU)
    // Carla não é liderada de ninguém e nem está em `perfis`: quem a autoriza é
    // o setor, e quem sabe disso é o banco. Refiltrar aqui a apagaria de novo.
    expect(lista.map((p) => p.nome)).toEqual(['Ana Liderada', 'Carla do Setor'])
  })

  it('preserva a ordem da RPC, que já vem ordenada pelo banco', () => {
    const forade: PessoaElegivel[] = [
      { id: 'u9', nome: 'Zulmira', setor: 'Comercial' },
      { id: 'u2', nome: 'Ana Liderada', setor: 'Comercial' },
    ]
    expect(pessoasElegiveis(forade, PERFIS, false, EU).map((p) => p.nome)).toEqual([
      'Zulmira',
      'Ana Liderada',
    ])
  })

  it('respeita a lista vazia da RPC — ela é uma resposta, não uma falha', () => {
    // O líder sem ninguém no setor e sem liderados não tem a quem indicar. Cair
    // no filtro antigo aqui inventaria opções que o backend recusaria.
    expect(pessoasElegiveis([], PERFIS, false, EU)).toEqual([])
  })

  it('cai no filtro antigo quando a RPC não respondeu (banco sem a 0087)', () => {
    const lista = pessoasElegiveis(null, PERFIS, false, EU)
    expect(lista.map((p) => p.nome)).toEqual(['Ana Liderada'])
  })

  it('no fallback, o RH escolhe entre todos menos ele mesmo', () => {
    const lista = pessoasElegiveis(null, PERFIS, true, EU)
    expect(lista.map((p) => p.id)).toEqual(['u2', 'u3'])
  })

  it('no fallback, ordena por nome — a tabela profiles não promete ordem', () => {
    const baguncado: Record<string, PerfilResumo> = {
      z: { id: 'z', nome: 'Zulmira', setor: 'Comercial', gestor_id: 'u1' },
      a: { id: 'a', nome: 'Álvaro', setor: 'Comercial', gestor_id: 'u1' },
    }
    expect(pessoasElegiveis(null, baguncado, false, EU).map((p) => p.nome)).toEqual([
      'Álvaro',
      'Zulmira',
    ])
  })
})
