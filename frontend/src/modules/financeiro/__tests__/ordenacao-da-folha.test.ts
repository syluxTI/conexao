import { describe, expect, it } from 'vitest'
import {
  COLUNAS_DA_FOLHA,
  ROTULO_DA_COLUNA_DA_FOLHA,
  filtrarFolha,
  ordenarFolha,
} from '../ordenacaoDaFolha'
import { proximaOrdem } from '../../../shared/lib/ordenacaoDeTabela'
import type { FolhaLinha } from '../lib'

/**
 * A ORDENAÇÃO DA FOLHA DE PAGAMENTOS.
 *
 * Nove das dez colunas são DINHEIRO, e é aí que mora a armadilha: comparadas
 * como texto — que é o que sai de `formatarBRL` —, R$ 1.000,00 viria antes de
 * R$ 90,00 e ninguém notaria, porque a tabela mostra os dois já formatados. O
 * mesmo tropeço que a ordenação do histórico documenta; aqui ele custaria mais
 * caro, porque é a lista que o RH usa para fechar o mês.
 */

function linha(parcial: Partial<FolhaLinha>): FolhaLinha {
  return {
    user_id: 'u1',
    nome: 'Ana',
    setor: 'Comercial',
    cargo: 'Analista',
    base: 3000,
    minimo: null,
    origem: 'contrato',
    adiantamentos: 0,
    beneficios: 0,
    descontos: 0,
    faltas: { dias: 0, valor: 0, periodos: [] },
    liquido: 3000,
    ajuste: null,
    ...parcial,
  } as FolhaLinha
}

const nomes = (linhas: FolhaLinha[]) => linhas.map((l) => l.nome)

describe('COLUNAS_DA_FOLHA', () => {
  it('toda coluna ordenável tem rótulo — a tela não pode ter cabeçalho vazio', () => {
    for (const coluna of COLUNAS_DA_FOLHA) {
      expect(ROTULO_DA_COLUNA_DA_FOLHA[coluna]).toBeTruthy()
    }
  })

  it('a coluna de ação fica de fora: botão não se ordena', () => {
    expect(COLUNAS_DA_FOLHA).not.toContain('acao')
  })
})

describe('ordenarFolha', () => {
  it('sem ordem escolhida devolve a lista como o servidor mandou', () => {
    const lista = [linha({ nome: 'Zuleica' }), linha({ nome: 'Ana' })]
    expect(nomes(ordenarFolha(lista, null))).toEqual(['Zuleica', 'Ana'])
  })

  it('não remexe a lista original — devolve cópia', () => {
    const lista = [linha({ nome: 'Zuleica' }), linha({ nome: 'Ana' })]
    ordenarFolha(lista, { coluna: 'colaborador', direcao: 'asc' })
    expect(nomes(lista)).toEqual(['Zuleica', 'Ana'])
  })

  it('colaborador sai em ordem alfabética, com acento no lugar certo', () => {
    // "Ângela" ao lado de "Ana", e não depois de "Zuleica" como o `<` de code
    // point faria.
    const lista = [linha({ nome: 'Zuleica' }), linha({ nome: 'Ângela' }), linha({ nome: 'Ana' })]
    expect(nomes(ordenarFolha(lista, { coluna: 'colaborador', direcao: 'asc' }))).toEqual([
      'Ana',
      'Ângela',
      'Zuleica',
    ])
  })

  it('o segundo clique inverte o alfabeto', () => {
    const lista = [linha({ nome: 'Ana' }), linha({ nome: 'Zuleica' })]
    expect(nomes(ordenarFolha(lista, { coluna: 'colaborador', direcao: 'desc' }))).toEqual([
      'Zuleica',
      'Ana',
    ])
  })

  it('líquido compara NÚMERO — R$ 90 é menor que R$ 1.000, não maior', () => {
    const lista = [
      linha({ nome: 'mil', liquido: 1000 }),
      linha({ nome: 'noventa', liquido: 90 }),
      linha({ nome: 'duzentos', liquido: 200 }),
    ]
    expect(nomes(ordenarFolha(lista, { coluna: 'liquido', direcao: 'asc' }))).toEqual([
      'noventa',
      'duzentos',
      'mil',
    ])
  })

  it('base compara número, e o negativo não vai para o fim da fila', () => {
    const lista = [linha({ nome: 'a', base: 10 }), linha({ nome: 'b', base: -50 })]
    expect(nomes(ordenarFolha(lista, { coluna: 'base', direcao: 'asc' }))).toEqual(['b', 'a'])
  })

  it('os lançamentos derivados ordenam pelo total, mesmo vindo como número seco', () => {
    // `adiantamentos` já foi número puro na API e ainda chega assim na janela
    // entre os dois deploys — `lancamento()` existe por isso, e a ordenação
    // tem de atravessar os dois formatos.
    const lista = [
      linha({ nome: 'objeto', adiantamentos: { valor: 500, itens: [] } }),
      linha({ nome: 'numero', adiantamentos: 100 }),
    ]
    expect(nomes(ordenarFolha(lista, { coluna: 'adiantamentos', direcao: 'asc' }))).toEqual([
      'numero',
      'objeto',
    ])
  })

  it('lançamento derivado ausente vale zero, e não quebra a comparação', () => {
    const lista = [linha({ nome: 'com', diarias: { valor: 125, itens: [] } }), linha({ nome: 'sem' })]
    expect(nomes(ordenarFolha(lista, { coluna: 'diarias', direcao: 'asc' }))).toEqual([
      'sem',
      'com',
    ])
  })

  it('quem não tem mínimo garantido vai para o FIM nas duas direções', () => {
    // A célula desenha "—": não é o menor valor, é a ausência de resposta. Se
    // subisse ao topo no decrescente, a inversão pareceria ter engolido linhas.
    const lista = [
      linha({ nome: 'sem', minimo: null }),
      linha({ nome: 'baixo', minimo: 100 }),
      linha({ nome: 'alto', minimo: 900 }),
    ]
    expect(nomes(ordenarFolha(lista, { coluna: 'minimo', direcao: 'asc' }))).toEqual([
      'baixo',
      'alto',
      'sem',
    ])
    expect(nomes(ordenarFolha(lista, { coluna: 'minimo', direcao: 'desc' }))).toEqual([
      'alto',
      'baixo',
      'sem',
    ])
  })

  it('quem está sem salário cadastrado vai para o fim da coluna Base', () => {
    // A base dessa linha é 0, mas a célula não mostra dinheiro: mostra "sem
    // salário cadastrado". Ordená-la como R$ 0,00 poria uma pendência de
    // cadastro no topo da folha como se fosse o menor pagamento do mês.
    const lista = [
      linha({ nome: 'pendente', base: 0, origem: 'sem_salario' }),
      linha({ nome: 'paga', base: 2000 }),
    ]
    expect(nomes(ordenarFolha(lista, { coluna: 'base', direcao: 'asc' }))).toEqual([
      'paga',
      'pendente',
    ])
  })

  it('empate mantém a ordem de chegada — dois salários iguais não se remexem', () => {
    const lista = [
      linha({ nome: 'primeira', liquido: 500 }),
      linha({ nome: 'segunda', liquido: 500 }),
    ]
    expect(nomes(ordenarFolha(lista, { coluna: 'liquido', direcao: 'asc' }))).toEqual([
      'primeira',
      'segunda',
    ])
  })
})

describe('proximaOrdem na folha', () => {
  it('o primeiro clique é crescente e o segundo inverte', () => {
    const um = proximaOrdem(null, 'liquido')
    expect(um).toEqual({ coluna: 'liquido', direcao: 'asc' })
    expect(proximaOrdem(um, 'liquido')).toEqual({ coluna: 'liquido', direcao: 'desc' })
  })

  it('o terceiro clique volta a crescente — não existe estado "sem ordem"', () => {
    const desc = { coluna: 'liquido', direcao: 'desc' } as const
    expect(proximaOrdem(desc, 'liquido')).toEqual({ coluna: 'liquido', direcao: 'asc' })
  })

  it('clicar noutra coluna zera tudo: a ordem é uma só na tabela inteira', () => {
    const desc = { coluna: 'liquido', direcao: 'desc' } as const
    expect(proximaOrdem(desc, 'base')).toEqual({ coluna: 'base', direcao: 'asc' })
  })
})

describe('filtrarFolha', () => {
  const lista = [
    linha({ nome: 'Ana Prado', cargo: 'Analista', liquido: 1250 }),
    linha({ nome: 'Ângela Reis', cargo: 'Gerente', liquido: 90 }),
    linha({ nome: 'Bruno Souza', cargo: 'Estágio', liquido: 125 }),
  ]

  it('busca vazia não filtra — campo em branco não é filtro', () => {
    expect(filtrarFolha(lista, 'colaborador', '   ')).toHaveLength(3)
  })

  it('acha por PEDAÇO, e não só pelo começo do nome', () => {
    expect(nomes(filtrarFolha(lista, 'colaborador', 'sou'))).toEqual(['Bruno Souza'])
  })

  it('ignora acento e caixa: "angela" acha "Ângela"', () => {
    expect(nomes(filtrarFolha(lista, 'colaborador', 'ANGELA'))).toEqual(['Ângela Reis'])
  })

  it('o cargo entra na coluna Colaborador, porque está escrito na célula', () => {
    // A célula mostra "Nome · Cargo". Procurar "analista" e não achar quem a
    // tela chama de Analista seria a tela desmentir a si mesma.
    expect(nomes(filtrarFolha(lista, 'colaborador', 'analista'))).toEqual(['Ana Prado'])
  })

  it('procura o dinheiro COMO A TELA O ESCREVE, não como número cru', () => {
    // Quem digita está lendo "R$ 1.250,00" — com o ponto de milhar. E é por
    // isso que "125" acha os R$ 125,00 do Bruno mas NÃO os R$ 1.250,00 da Ana:
    // o que está escrito ali é "1.250", e a busca é sobre o escrito.
    expect(nomes(filtrarFolha(lista, 'liquido', '1.250'))).toEqual(['Ana Prado'])
    expect(nomes(filtrarFolha(lista, 'liquido', '125'))).toEqual(['Bruno Souza'])
  })

  it('o espaço do teclado acha o espaço não-quebrável do "R$"', () => {
    // `formatarBRL` separa o "R$" do número com espaço NÃO-QUEBRÁVEL. Sem a
    // normalização, buscar "R$ 90" não acharia nada.
    expect(nomes(filtrarFolha(lista, 'liquido', 'R$ 90'))).toEqual(['Ângela Reis'])
  })

  it('a pendência de cadastro se acha pelo que está escrito na célula', () => {
    const comPendencia = [
      linha({ nome: 'Sem Ficha', base: 0, origem: 'sem_salario' }),
      linha({ nome: 'Com Ficha', base: 2000 }),
    ]
    expect(nomes(filtrarFolha(comPendencia, 'base', 'sem sal'))).toEqual(['Sem Ficha'])
  })

  it('a busca e a ordem convivem — filtra primeiro, ordena depois', () => {
    const achadas = filtrarFolha(lista, 'colaborador', 'a')
    expect(nomes(ordenarFolha(achadas, { coluna: 'liquido', direcao: 'asc' }))).toEqual([
      'Ângela Reis',
      'Bruno Souza',
      'Ana Prado',
    ])
  })
})
