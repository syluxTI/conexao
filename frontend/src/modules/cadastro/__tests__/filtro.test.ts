import { describe, expect, it } from 'vitest'
import { filtrarPrestadores, opcoesDoFiltro, type FiltroPrestadores } from '../lib'
import type { Prestador } from '../lib'

function p(nome: string, setor: string | null, cargo: string | null): Prestador {
  return {
    id: nome,
    nome,
    setor,
    cargo,
    papel: 'colaborador',
    funcao_especifica: null,
    email: `${nome}@brl.dev`,
    gestor_id: null,
    data_contrato: null,
  } as Prestador
}

const EQUIPE = [
  p('Ana', 'Pedagógico', 'Analista'),
  p('Bruno', 'Comercial', 'Consultor'),
  p('Carla', 'Pedagógico', 'Coordenadora'),
  p('Davi', 'Comercial', 'Consultor'),
]

const vazio: FiltroPrestadores = { setor: '', cargo: '' }

describe('opcoesDoFiltro', () => {
  it('lista cada setor uma vez, em ordem alfabética', () => {
    expect(opcoesDoFiltro(EQUIPE, vazio).setores).toEqual(['Comercial', 'Pedagógico'])
  })

  it('sem setor escolhido, oferece os cargos de todo mundo', () => {
    expect(opcoesDoFiltro(EQUIPE, vazio).cargos).toEqual(['Analista', 'Consultor', 'Coordenadora'])
  })

  it('com um setor escolhido, só oferece os cargos daquele setor', () => {
    // Oferecer "Consultor" com o Pedagógico selecionado é oferecer um filtro que
    // só pode dar lista vazia.
    const { cargos } = opcoesDoFiltro(EQUIPE, { setor: 'Pedagógico', cargo: '' })
    expect(cargos).toEqual(['Analista', 'Coordenadora'])
  })

  it('ignora setor e cargo vazios das fichas antigas', () => {
    // Ficha legada sem setor não vira uma opção em branco no topo da lista.
    const { setores, cargos } = opcoesDoFiltro([...EQUIPE, p('Elis', null, ''), p('Fabio', '  ', null)], vazio)
    expect(setores).toEqual(['Comercial', 'Pedagógico'])
    expect(cargos).toEqual(['Analista', 'Consultor', 'Coordenadora'])
  })

  it('agrupa o mesmo setor escrito com caixa ou espaço diferente', () => {
    // Os campos são texto livre desde sempre: 'Comercial', 'comercial' e
    // ' Comercial ' são o mesmo setor para quem usa, e duas opções iguais na
    // lista pareceriam um bug.
    const { setores } = opcoesDoFiltro([...EQUIPE, p('Elis', 'comercial', 'Consultor'), p('Fabio', ' Comercial ', 'Consultor')], vazio)
    expect(setores).toEqual(['Comercial', 'Pedagógico'])
  })
})

describe('filtrarPrestadores', () => {
  it('sem filtro nenhum, devolve a lista inteira e na mesma ordem', () => {
    expect(filtrarPrestadores(EQUIPE, vazio)).toEqual(EQUIPE)
  })

  it('filtra por setor', () => {
    const nomes = filtrarPrestadores(EQUIPE, { setor: 'Pedagógico', cargo: '' }).map((x) => x.nome)
    expect(nomes).toEqual(['Ana', 'Carla'])
  })

  it('filtra por cargo sozinho, sem exigir setor', () => {
    const nomes = filtrarPrestadores(EQUIPE, { setor: '', cargo: 'Consultor' }).map((x) => x.nome)
    expect(nomes).toEqual(['Bruno', 'Davi'])
  })

  it('combina os dois filtros', () => {
    const nomes = filtrarPrestadores(EQUIPE, { setor: 'Comercial', cargo: 'Consultor' }).map((x) => x.nome)
    expect(nomes).toEqual(['Bruno', 'Davi'])
  })

  it('casa o setor ignorando caixa e espaço em volta', () => {
    // Mesmo motivo do agrupamento: a ficha antiga escreveu 'comercial' e a nova
    // 'Comercial'; escolher a opção da lista tem que trazer as duas.
    const equipe = [...EQUIPE, p('Elis', ' comercial ', 'Consultor')]
    const nomes = filtrarPrestadores(equipe, { setor: 'Comercial', cargo: '' }).map((x) => x.nome)
    expect(nomes).toEqual(['Bruno', 'Davi', 'Elis'])
  })

  it('combinação sem ninguém devolve lista vazia, não a lista toda', () => {
    expect(filtrarPrestadores(EQUIPE, { setor: 'Pedagógico', cargo: 'Consultor' })).toEqual([])
  })
})
