import { describe, expect, it } from 'vitest'
import { SENHA_MIN, problemaNaTrocaDeSenha } from '../lib'

const ok = { atual: 'senha-antiga', nova: 'senha-nova-1', confirmacao: 'senha-nova-1' }

describe('problemaNaTrocaDeSenha', () => {
  it('sem problema, devolve null', () => {
    expect(problemaNaTrocaDeSenha(ok)).toBeNull()
  })

  it('cobra a senha atual', () => {
    // O backend é quem confere de verdade; aqui é só para não gastar uma ida ao
    // servidor com um campo vazio.
    expect(problemaNaTrocaDeSenha({ ...ok, atual: '' })).toMatch(/senha atual/i)
  })

  it('cobra o tamanho mínimo', () => {
    const curta = 'a'.repeat(SENHA_MIN - 1)
    expect(problemaNaTrocaDeSenha({ ...ok, nova: curta, confirmacao: curta })).toMatch(
      new RegExp(`${SENHA_MIN} caracteres`),
    )
  })

  it('recusa senha só de espaços, mesmo longa', () => {
    const espacos = ' '.repeat(SENHA_MIN + 2)
    expect(problemaNaTrocaDeSenha({ ...ok, nova: espacos, confirmacao: espacos })).toMatch(/espaços/i)
  })

  it('recusa repetir a senha atual', () => {
    // Trocar a senha pela mesma senha passaria no backend sem erro e daria ao
    // usuário a impressão de ter trocado.
    expect(problemaNaTrocaDeSenha({ atual: ok.atual, nova: ok.atual, confirmacao: ok.atual })).toMatch(
      /diferente/i,
    )
  })

  it('cobra que a confirmação bata', () => {
    expect(problemaNaTrocaDeSenha({ ...ok, confirmacao: 'outra-coisa-1' })).toMatch(/confirma/i)
  })

  it('não apara espaços das pontas da senha', () => {
    // ' senha1234' e 'senha1234' são senhas diferentes para o Auth; aparar aqui
    // gravaria uma e mandaria o usuário digitar a outra no login.
    expect(problemaNaTrocaDeSenha({ atual: 'x', nova: ' senha1234', confirmacao: 'senha1234' })).toMatch(
      /confirma/i,
    )
  })
})
