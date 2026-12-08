import { describe, expect, it } from 'vitest'
import { buscarPrestadores, filtrarPrestadores } from '../lib'
import type { Prestador } from '../lib'

/**
 * A BARRA DE BUSCA DA LISTA DE PRESTADORES.
 *
 * Os dois `<select>` que já existiam filtram por GRUPO — todo o Comercial, todos
 * os Consultores. Quem procura uma pessoa não sabe necessariamente em que setor
 * ela está; sabe o nome. Era o que faltava.
 *
 * A regra que amarra o resto: procura-se no que a tabela MOSTRA (nome, cargo,
 * setor). Buscar em campo invisível faz a lista encolher por um motivo que não
 * está na tela.
 */

function p(nome: string, setor: string | null, cargo: string | null): Prestador {
  return {
    id: nome,
    nome,
    setor,
    cargo,
    papel: 'colaborador',
    funcao_especifica: null,
    gestor_id: null,
    data_contrato: null,
  } as Prestador
}

const EQUIPE = [
  p('Ana Souza', 'Pedagógico', 'Analista'),
  p('José Antônio Brandão', 'Comercial', 'Consultor'),
  p('Carla Dias', 'Pedagógico', 'Coordenadora'),
  p('Bruno Alves', 'Tecnologia', 'Desenvolvedor'),
]

const nomes = (lista: Prestador[]) => lista.map((x) => x.nome)

describe('buscarPrestadores', () => {
  it('acha a pessoa pelo nome, ignorando acento e caixa', () => {
    // Quem procura o José digita "jose" — o teclado do celular nem sugere o acento.
    expect(nomes(buscarPrestadores(EQUIPE, 'jose'))).toEqual(['José Antônio Brandão'])
    expect(nomes(buscarPrestadores(EQUIPE, 'BRANDAO'))).toEqual(['José Antônio Brandão'])
  })

  it('acha também por cargo e por setor — as colunas que a tabela mostra', () => {
    expect(nomes(buscarPrestadores(EQUIPE, 'coorden'))).toEqual(['Carla Dias'])
    expect(nomes(buscarPrestadores(EQUIPE, 'pedagogico'))).toEqual(['Ana Souza', 'Carla Dias'])
  })

  it('as palavras podem vir em qualquer ordem', () => {
    // Ninguém lembra se cadastrou "Ana Souza" ou "Souza, Ana".
    expect(nomes(buscarPrestadores(EQUIPE, 'souza ana'))).toEqual(['Ana Souza'])
    // E as palavras podem cair em colunas diferentes: nome + setor.
    expect(nomes(buscarPrestadores(EQUIPE, 'carla pedagogico'))).toEqual(['Carla Dias'])
  })

  it('termo em branco devolve a lista inteira', () => {
    expect(buscarPrestadores(EQUIPE, '')).toHaveLength(4)
    expect(buscarPrestadores(EQUIPE, '   ')).toHaveLength(4)
  })

  it('preserva a ordem que veio, em vez de reordenar por relevância', () => {
    // A lista chega ordenada por nome do banco (`.order('nome')`); reordenar por
    // "quão bem casou" faria a mesma busca devolver ordens diferentes a cada letra.
    expect(nomes(buscarPrestadores(EQUIPE, 'a'))).toEqual([
      'Ana Souza',
      'José Antônio Brandão',
      'Carla Dias',
      'Bruno Alves',
    ])
  })

  it('ficha legada sem cargo nem setor não quebra a busca', () => {
    const legado = [...EQUIPE, p('Elis Regina', null, null)]
    expect(nomes(buscarPrestadores(legado, 'elis'))).toEqual(['Elis Regina'])
    expect(nomes(buscarPrestadores(legado, 'pedagogico'))).toEqual(['Ana Souza', 'Carla Dias'])
  })

  it('busca e filtro de setor se somam, em vez de brigar', () => {
    // A tela compõe os dois. Com o Pedagógico escolhido, procurar "a" não pode
    // trazer de volta quem o select já tirou.
    const doSetor = filtrarPrestadores(EQUIPE, { setor: 'Pedagógico', cargo: '' })
    expect(nomes(buscarPrestadores(doSetor, 'a'))).toEqual(['Ana Souza', 'Carla Dias'])
  })
})
