import { describe, expect, it } from 'vitest'
import { iniciais, muralVazio, organizarMural } from '../mural'
import type { LinhaDoMural } from '../mural'

/**
 * O MURAL DO MÊS (§2.1 e §2.2).
 *
 * A privacidade é resolvida no banco (`mural_do_mes`, 0068): o ano de
 * nascimento não sai de lá, então não há como esta camada vazar idade. O que
 * estes testes seguram é o que sobra para o lado de cá — a ORDEM em que as
 * pessoas aparecem e os cadastros incompletos que não podem derrubar a tela.
 */

function linha(p: Partial<LinhaDoMural> & Pick<LinhaDoMural, 'tipo' | 'dia'>): LinhaDoMural {
  return {
    user_id: p.user_id ?? `u-${p.nome ?? p.dia}`,
    nome: p.nome ?? 'Fulano',
    cargo: p.cargo ?? 'Analista',
    mes: p.mes ?? 8,
    tem_foto: p.tem_foto ?? false,
    ...p,
  }
}

describe('organizarMural', () => {
  it('separa aniversariantes de quem acabou de chegar', () => {
    const m = organizarMural([
      linha({ tipo: 'aniversario', dia: 12, nome: 'Ana' }),
      linha({ tipo: 'boas_vindas', dia: 3, nome: 'Bruno' }),
    ])
    expect(m.aniversariantes.map((p) => p.nome)).toEqual(['Ana'])
    expect(m.boasVindas.map((p) => p.nome)).toEqual(['Bruno'])
  })

  /*
   * Os nomes aqui estão em ordem alfabética INVERSA à dos dias, de propósito.
   * Com 'Ana' no dia 2 e 'Zeca' no dia 29, ordenar por nome daria o mesmo
   * resultado que ordenar por dia e o teste passaria com a regra errada —
   * foi o que aconteceu na primeira versão deste arquivo.
   */
  it('ordena pelo dia, que é a ordem em que as datas vão acontecer', () => {
    const m = organizarMural([
      linha({ tipo: 'aniversario', dia: 2, nome: 'Zeca' }),
      linha({ tipo: 'aniversario', dia: 29, nome: 'Ana' }),
      linha({ tipo: 'aniversario', dia: 15, nome: 'Bruno' }),
    ])
    expect(m.aniversariantes.map((p) => p.nome)).toEqual(['Zeca', 'Bruno', 'Ana'])
    expect(m.aniversariantes.map((p) => p.dia)).toEqual([2, 15, 29])
  })

  it('usa o nome só para desempatar quem faz aniversário no mesmo dia', () => {
    const m = organizarMural([
      linha({ tipo: 'aniversario', dia: 7, nome: 'Bruno' }),
      linha({ tipo: 'aniversario', dia: 7, nome: 'Ana' }),
    ])
    expect(m.aniversariantes.map((p) => p.nome)).toEqual(['Ana', 'Bruno'])
  })

  it('põe acento no lugar certo da ordenação', () => {
    const m = organizarMural([
      linha({ tipo: 'aniversario', dia: 5, nome: 'Zilda' }),
      linha({ tipo: 'aniversario', dia: 5, nome: 'Ávila' }),
    ])
    expect(m.aniversariantes.map((p) => p.nome)).toEqual(['Ávila', 'Zilda'])
  })

  it('deixa a mesma pessoa nas DUAS listas — quem chegou dia 3 e faz aniversário dia 20 é as duas coisas', () => {
    const m = organizarMural([
      linha({ tipo: 'boas_vindas', dia: 3, nome: 'Ana', user_id: 'u1' }),
      linha({ tipo: 'aniversario', dia: 20, nome: 'Ana', user_id: 'u1' }),
    ])
    expect(m.boasVindas).toHaveLength(1)
    expect(m.aniversariantes).toHaveLength(1)
  })

  it('mostra primeiro nome e último sobrenome, e não o nome completo da ficha', () => {
    const m = organizarMural([
      linha({ tipo: 'aniversario', dia: 9, nome: 'Maria Clara de Souza Lima' }),
      linha({ tipo: 'boas_vindas', dia: 4, nome: 'Carlos Eduardo da Silva Júnior' }),
    ])
    expect(m.aniversariantes[0].nome).toBe('Maria Lima')
    expect(m.boasVindas[0].nome).toBe('Carlos Silva Júnior')
  })

  it('não derruba a tela com ficha sem nome — mostra travessão em vez de sumir com a pessoa', () => {
    const m = organizarMural([linha({ tipo: 'aniversario', dia: 9, nome: null })])
    expect(m.aniversariantes).toHaveLength(1)
    expect(m.aniversariantes[0].nome).toBe('—')
  })

  it('aceita cargo vazio — nem toda ficha tem cargo preenchido', () => {
    const m = organizarMural([linha({ tipo: 'aniversario', dia: 9, cargo: null })])
    expect(m.aniversariantes[0].cargo).toBeNull()
  })

  it('mês sem ninguém devolve as duas listas vazias, e não explode', () => {
    const m = organizarMural([])
    expect(muralVazio(m)).toBe(true)
  })

  it('mês com um aniversariante só já não está vazio', () => {
    expect(muralVazio(organizarMural([linha({ tipo: 'aniversario', dia: 1 })]))).toBe(false)
  })
})

describe('iniciais', () => {
  it('junta a primeira letra do primeiro e do último nome', () => {
    expect(iniciais('Ana Maria Souza')).toBe('AS')
  })

  it('repete a única letra quando só há um nome', () => {
    expect(iniciais('Ana')).toBe('A')
  })

  it('não quebra com nome vazio nem com espaço sobrando', () => {
    expect(iniciais('')).toBe('?')
    expect(iniciais('   Ana   Souza  ')).toBe('AS')
  })
})
