import { describe, expect, it } from 'vitest'
import { ANOS_DO_TOPO, MARCOS, NIVEL_ZERO } from '../conteudo'
import {
  filtrarRanking,
  iniciaisDe,
  montarRanking,
  nivelDeMeses,
  nomeDoNivel,
  percentualDoTopo,
  podioDoRanking,
  tempoPorExtenso,
} from '../ranking'
import type { PessoaDoCronograma } from '../ranking'

const HOJE = '2026-11-17'

function pessoa(parcial: Partial<PessoaDoCronograma> & { id: string }): PessoaDoCronograma {
  return {
    nome: 'Fulano de Tal',
    cargo: 'Analista',
    setor: 'Marketing',
    admissao: null,
    fotoUrl: null,
    ...parcial,
  }
}

describe('o nível de tempo de casa', () => {
  it('só sobe de nível quando o ano fecha', () => {
    expect(nivelDeMeses(11)).toBe(0)
    expect(nivelDeMeses(12)).toBe(1)
    expect(nivelDeMeses(23)).toBe(1)
    expect(nivelDeMeses(24)).toBe(2)
  })

  it('para no décimo ano, que é o topo do programa', () => {
    expect(nivelDeMeses(120)).toBe(ANOS_DO_TOPO)
    expect(nivelDeMeses(300)).toBe(ANOS_DO_TOPO)
  })

  it('chama cada nível pelo verbo do marco da apresentação', () => {
    expect(nomeDoNivel(0)).toBe(NIVEL_ZERO)
    expect(nomeDoNivel(1)).toBe('Iniciar')
    expect(nomeDoNivel(5)).toBe('Legar')
    expect(nomeDoNivel(10)).toBe('Realizar')
    expect(MARCOS).toHaveLength(ANOS_DO_TOPO)
  })

  it('mede o percentual contra os dez anos e nunca passa de 100', () => {
    expect(percentualDoTopo(0)).toBe(0)
    expect(percentualDoTopo(60)).toBe(50)
    expect(percentualDoTopo(120)).toBe(100)
    expect(percentualDoTopo(240)).toBe(100)
  })
})

describe('o tempo por extenso', () => {
  it('escreve ano e mês no singular quando é um só', () => {
    expect(tempoPorExtenso(13)).toBe('1 ano e 1 mês')
  })

  it('omite os meses quando o ano fecha redondo', () => {
    expect(tempoPorExtenso(24)).toBe('2 anos')
  })

  it('diz só os meses de quem ainda não fez um ano', () => {
    expect(tempoPorExtenso(7)).toBe('7 meses')
    expect(tempoPorExtenso(0)).toBe('menos de um mês')
  })
})

describe('as iniciais de quem não tem foto', () => {
  it('junta a primeira letra do primeiro e do último nome', () => {
    expect(iniciaisDe('Ana Paula Ribeiro')).toBe('AR')
  })

  it('devolve uma letra só quando o nome é um só', () => {
    expect(iniciaisDe('Ana')).toBe('A')
  })

  it('não quebra com nome vazio', () => {
    expect(iniciaisDe(null)).toBe('?')
    expect(iniciaisDe('   ')).toBe('?')
  })
})

describe('o ranking do painel de cronograma', () => {
  it('ordena do mais antigo para o mais novo de casa', () => {
    const linhas = montarRanking(
      [
        pessoa({ id: 'b', nome: 'Bruno', admissao: '2022-11-17' }),
        pessoa({ id: 'a', nome: 'Ana', admissao: '2016-01-10' }),
        pessoa({ id: 'c', nome: 'Carla', admissao: '2026-02-01' }),
      ],
      HOJE,
    )
    expect(linhas.map((l) => l.nome)).toEqual(['Ana', 'Bruno', 'Carla'])
    expect(linhas.map((l) => l.posicao)).toEqual([1, 2, 3])
  })

  it('desempata pelo nome, para a ordem não mudar a cada consulta', () => {
    const linhas = montarRanking(
      [
        pessoa({ id: 'z', nome: 'Zuleica', admissao: '2020-03-02' }),
        pessoa({ id: 'd', nome: 'Diego', admissao: '2020-03-02' }),
      ],
      HOJE,
    )
    expect(linhas.map((l) => l.nome)).toEqual(['Diego', 'Zuleica'])
  })

  it('mantém no fim quem está no quadro sem data de contrato, em vez de sumir com a pessoa', () => {
    const linhas = montarRanking(
      [
        pessoa({ id: 's', nome: 'Sem data', admissao: null }),
        pessoa({ id: 'a', nome: 'Ana', admissao: '2024-01-10' }),
      ],
      HOJE,
    )
    expect(linhas).toHaveLength(2)
    expect(linhas[1].nome).toBe('Sem data')
    expect(linhas[1].nivel).toBe(0)
    expect(linhas[1].nomeDoNivel).toBe(NIVEL_ZERO)
  })

  it('trata contrato com data futura como quem ainda não começou', () => {
    const linhas = montarRanking(
      [pessoa({ id: 'f', nome: 'Futuro', admissao: '2027-01-01' })],
      HOJE,
    )
    expect(linhas[0].meses).toBe(0)
    expect(linhas[0].percentual).toBe(0)
  })

  it('troca cargo e área em branco por travessão, e não por string vazia', () => {
    const linhas = montarRanking(
      [pessoa({ id: 'x', nome: 'Xavier', cargo: '  ', setor: null, admissao: '2025-01-01' })],
      HOJE,
    )
    expect(linhas[0].cargo).toBe('—')
    expect(linhas[0].area).toBe('—')
  })
})

describe('o pódio', () => {
  it('leva os três primeiros com tempo de casa medido', () => {
    const linhas = montarRanking(
      [
        pessoa({ id: '1', nome: 'Um', admissao: '2015-01-01' }),
        pessoa({ id: '2', nome: 'Dois', admissao: '2018-01-01' }),
        pessoa({ id: '3', nome: 'Três', admissao: '2020-01-01' }),
        pessoa({ id: '4', nome: 'Quatro', admissao: '2024-01-01' }),
      ],
      HOJE,
    )
    expect(podioDoRanking(linhas).map((l) => l.nome)).toEqual(['Um', 'Dois', 'Três'])
  })

  it('não põe no pódio quem não tem tempo de casa medido', () => {
    const linhas = montarRanking(
      [
        pessoa({ id: 'a', nome: 'Ana', admissao: '2024-01-01' }),
        pessoa({ id: 's', nome: 'Sem data', admissao: null }),
      ],
      HOJE,
    )
    expect(podioDoRanking(linhas)).toHaveLength(1)
  })
})

describe('a busca do painel', () => {
  const linhas = montarRanking(
    [
      pessoa({ id: 'a', nome: 'Ana Souza', cargo: 'Designer', setor: 'Marketing', admissao: '2020-01-01' }),
      pessoa({ id: 'b', nome: 'Bruno Lima', cargo: 'Analista', setor: 'Comercial', admissao: '2023-01-01' }),
    ],
    HOJE,
  )

  it('devolve tudo quando o termo está vazio', () => {
    expect(filtrarRanking(linhas, '   ')).toHaveLength(2)
  })

  it('encontra por área sem diferenciar maiúsculas', () => {
    expect(filtrarRanking(linhas, 'COMERCIAL').map((l) => l.nome)).toEqual(['Bruno Lima'])
  })

  it('encontra pelo nome do nível', () => {
    expect(filtrarRanking(linhas, 'conquistar').map((l) => l.nome)).toEqual(['Bruno Lima'])
  })
})
