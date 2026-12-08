import { describe, expect, it } from 'vitest'
import { gestoresPossiveis } from '../lib'
import type { Prestador } from '../lib'
import type { Role } from '../../../shared/lib/roles'

/**
 * Quem pode ser apontado como gestor de alguém no Cadastro.
 *
 * A pergunta não é "quem tem papel de líder" — é "quem manda em alguém nesta
 * empresa". O CRO, o CFO e a diretora de RH mandam, e o portal não os oferecia.
 */

function p(id: string, nome: string, papel: Role | null, cargo: string | null = null): Prestador {
  return {
    id,
    nome,
    papel,
    funcao_especifica: null,
    setor: null,
    cargo,
    gestor_id: null,
    data_contrato: null,
  }
}

const EQUIPE = [
  p('ravell', 'Ravell Nava', 'cfo', 'CEO'),
  p('ricky', 'Ricky Araujo', 'cfo'),
  p('dulce', 'Dulce Ribeiro', 'rh'),
  p('marcia', 'Márcia Rejane', 'lider'),
  p('ana', 'Ana Souza', 'colaborador'),
  p('sem', 'Sem Papel', null),
]

describe('gestoresPossiveis', () => {
  it('oferece líder, RH e C-Level — os três mandam em alguém', () => {
    const nomes = gestoresPossiveis(EQUIPE, {}, null).map((g) => g.nome)
    expect(nomes).toEqual(['Dulce Ribeiro', 'Márcia Rejane', 'Ricky Araujo'])
  })

  it('o CEO não é gestor de ninguém — a estrutura para nos diretores', () => {
    const ids = gestoresPossiveis(EQUIPE, {}, null).map((g) => g.id)
    expect(ids).not.toContain('ravell')
  })

  it('a regra é o cargo, não o nome — vale para quem ocupar o posto', () => {
    const outro = [p('x', 'Outra Pessoa', 'cfo', 'CEO e proprietário')]
    expect(gestoresPossiveis(outro, {}, null)).toHaveLength(0)
  })

  it('não oferece colaborador nem quem está sem papel', () => {
    const ids = gestoresPossiveis(EQUIPE, {}, null).map((g) => g.id)
    expect(ids).not.toContain('ana')
    expect(ids).not.toContain('sem')
  })

  it('ordena por nome — a lista é para achar alguém, não para adivinhar', () => {
    const nomes = gestoresPossiveis(EQUIPE, {}, null).map((g) => g.nome)
    expect(nomes).toEqual([...nomes].sort((a, b) => (a ?? '').localeCompare(b ?? '', 'pt-BR')))
  })

  it('não oferece quem foi desligado', () => {
    const ids = gestoresPossiveis(EQUIPE, { marcia: true }, null).map((g) => g.id)
    expect(ids).not.toContain('marcia')
    expect(ids).toContain('ricky')
  })

  it('ninguém é gestor de si mesmo', () => {
    const ids = gestoresPossiveis(EQUIPE, {}, 'ricky').map((g) => g.id)
    expect(ids).not.toContain('ricky')
    expect(ids).toContain('dulce')
  })

  it('em cadastro novo (sem id ainda) a lista sai inteira', () => {
    expect(gestoresPossiveis(EQUIPE, {}, null)).toHaveLength(3)
  })

  it('quem está sem nome não some da lista — aparece pelo que tem', () => {
    const semNome = [...EQUIPE, p('x', '', 'lider')]
    expect(gestoresPossiveis(semNome, {}, null).map((g) => g.id)).toContain('x')
  })
})
