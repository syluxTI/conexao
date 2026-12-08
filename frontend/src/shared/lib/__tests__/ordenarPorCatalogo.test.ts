import { describe, expect, it } from 'vitest'

import {
  comoData,
  comoDinheiro,
  grandezaDoTexto,
  ordenarPorCatalogo,
} from '../ordenarPorCatalogo'
import type { ColunaOrdenavelDoCatalogo } from '../ordenarPorCatalogo'

/**
 * ORDENAR PELO CATÁLOGO — o motor que serve as 53 tabelas do portal.
 *
 * O catálogo de colunas nasceu para a pílula de busca: cada coluna diz o texto
 * que a célula MOSTRA. Este motor usa a mesma lista para ordenar, e é o que
 * torna possível dar cabeçalho ordenável a 53 tabelas sem escrever 53 pares de
 * listas que divergiriam no primeiro rename.
 *
 * ⚠️ O RISCO QUE ESTE ARQUIVO EXISTE PARA PRENDER é ordenar texto achando que se
 *    está ordenando grandeza. `localeCompare` com `numeric: true` parece
 *    resolver dinheiro e não resolve — o ponto de milhar quebra a sequência de
 *    dígitos e a tabela ordena ao contrário, calada. Data brasileira erra pior:
 *    por texto, "01/12/2025" vem antes de "02/01/2026", que é dez meses depois.
 *
 *    Daí `grandezaDoTexto`, que reconhece os dois formatos que o portal PRODUZ
 *    (`formatarBRL` e `formatarData`). É detecção sobre a nossa própria saída,
 *    não adivinhação sobre texto qualquer.
 */

interface Linha {
  nome: string
  valor: number | null
  quando: string | null
}

/** O catálogo mínimo: três colunas, todas tiradas do texto da célula. */
const COLUNAS: ColunaOrdenavelDoCatalogo<Linha>[] = [
  { chave: 'nome', texto: (l) => l.nome },
  {
    chave: 'valor',
    // Como `formatarBRL` escreve: com R$, ponto de milhar e espaço NÃO-QUEBRÁVEL.
    texto: (l) => (l.valor == null ? '—' : `R$ ${l.valor.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`),
  },
  {
    chave: 'quando',
    // Como `formatarData` escreve: dd/mm/aaaa.
    texto: (l) => {
      if (l.quando == null) return '—'
      const [a, m, d] = l.quando.split('-')
      return `${d}/${m}/${a}`
    },
  },
]

const nomes = (ls: Linha[]) => ls.map((l) => l.nome)

describe('comoDinheiro', () => {
  it('lê o que o formatarBRL escreve, com espaço não-quebrável e milhar', () => {
    expect(comoDinheiro('R$ 1.500,00')).toBe(1500)
    expect(comoDinheiro('R$ 900,00')).toBe(900)
    expect(comoDinheiro('R$ 1.234,56')).toBe(1234.56)
  })

  it('lê o negativo, porque desconto existe', () => {
    expect(comoDinheiro('-R$ 250,00')).toBe(-250)
  })

  it('recusa o que não é dinheiro inteiro, e não chuta um número de dentro', () => {
    // O ponto do `^...$`: um texto COMPOSTO ("R$ 300,00 21 dias × R$ 150,00")
    // não é uma grandeza, e tirar o primeiro número dele seria inventar uma
    // ordem que a coluna não tem. Quem tem texto composto declara `ordenarPor`.
    expect(comoDinheiro('R$ 300,00 21 dias')).toBeNull()
    expect(comoDinheiro('Ana Souza')).toBeNull()
    expect(comoDinheiro('—')).toBeNull()
    expect(comoDinheiro('1500')).toBeNull()
  })
})

describe('comoData', () => {
  it('converte dd/mm/aaaa em ISO, que se ordena como texto', () => {
    expect(comoData('31/12/2026')).toBe('2026-12-31')
    expect(comoData('01/02/2025')).toBe('2025-02-01')
  })

  it('recusa o que não é data', () => {
    expect(comoData('2026-12-31')).toBeNull()
    expect(comoData('—')).toBeNull()
    expect(comoData('12/2026')).toBeNull()
  })
})

describe('grandezaDoTexto', () => {
  it('o travessão e o vazio são AUSÊNCIA, não caractere', () => {
    // Os catálogos escrevem '—' onde a célula desenha '—', porque é o que a
    // busca tem que achar. Para a ordem, é "esta linha não responde".
    expect(grandezaDoTexto('—')).toBeNull()
    expect(grandezaDoTexto('')).toBeNull()
    expect(grandezaDoTexto('   ')).toBeNull()
  })

  it('dinheiro vira número e data vira ISO; o resto fica texto', () => {
    expect(grandezaDoTexto('R$ 1.500,00')).toBe(1500)
    expect(grandezaDoTexto('10/08/2026')).toBe('2026-08-10')
    expect(grandezaDoTexto('Almoxarifado')).toBe('Almoxarifado')
  })
})

describe('ordenarPorCatalogo', () => {
  const LISTA: Linha[] = [
    { nome: 'Zuleica', valor: 900, quando: '2026-01-02' },
    { nome: 'Ana', valor: 1500, quando: '2025-12-01' },
    { nome: 'Ângela', valor: 120.5, quando: '2026-08-10' },
  ]

  it('sem ordem escolhida devolve a lista como veio, numa cópia', () => {
    /*
     * A tabela abre na ordem do SERVIDOR — quase sempre o mais recente
     * primeiro, que em fila de trabalho é a resposta certa. Ordenar na abertura
     * trocaria a pergunta de 45 telas sem ninguém pedir.
     *
     * Cópia, e não a mesma referência: devolver o array de entrada deixaria o
     * `sort` de um clique seguinte mutar o estado de quem chamou.
     */
    const r = ordenarPorCatalogo(LISTA, COLUNAS, null)
    expect(nomes(r)).toEqual(['Zuleica', 'Ana', 'Ângela'])
    expect(r).not.toBe(LISTA)
  })

  it('ordena dinheiro COMO NÚMERO, e não pelos dígitos do texto', () => {
    /*
     * O DEFEITO QUE ESTE TESTE PRENDE. Por `localeCompare` com `numeric: true`,
     * "R$ 1.500,00" contra "R$ 900,00" acaba medindo 1 contra 900 — o milhar
     * quebra a sequência de dígitos — e os 1.500 apareceriam como o MENOR
     * valor da tabela. Calado: a coluna ordena, só ordena errado.
     */
    const asc = ordenarPorCatalogo(LISTA, COLUNAS, { coluna: 'valor', direcao: 'asc' })
    expect(nomes(asc)).toEqual(['Ângela', 'Zuleica', 'Ana'])
    const desc = ordenarPorCatalogo(LISTA, COLUNAS, { coluna: 'valor', direcao: 'desc' })
    expect(nomes(desc)).toEqual(['Ana', 'Zuleica', 'Ângela'])
  })

  it('ordena data pelo CALENDÁRIO, e não pelo texto dd/mm/aaaa', () => {
    // Por texto, "01/12/2025" < "02/01/2026" — e é dez meses DEPOIS. O ISO
    // desfaz isso sem construir `Date`, que arrastaria fuso para a comparação.
    const asc = ordenarPorCatalogo(LISTA, COLUNAS, { coluna: 'quando', direcao: 'asc' })
    expect(nomes(asc)).toEqual(['Ana', 'Zuleica', 'Ângela'])
  })

  it('ordena nome em pt-BR: "Ângela" entre "Ana" e "Zuleica"', () => {
    // Pelo `<` de code point o Â cairia depois do Z. É o mesmo cuidado que a
    // ordenação da folha já documentava.
    const asc = ordenarPorCatalogo(LISTA, COLUNAS, { coluna: 'nome', direcao: 'asc' })
    expect(nomes(asc)).toEqual(['Ana', 'Ângela', 'Zuleica'])
  })

  it('a linha sem o dado vai para o FIM nas duas direções', () => {
    /*
     * O vazio não é "o menor", é "o que não responde à pergunta". Invertido
     * junto, o decrescente abriria com um bloco de travessões e pareceria ter
     * engolido as linhas que estavam no topo.
     */
    const comVazio: Linha[] = [...LISTA, { nome: 'Sem valor', valor: null, quando: null }]
    const asc = ordenarPorCatalogo(comVazio, COLUNAS, { coluna: 'valor', direcao: 'asc' })
    const desc = ordenarPorCatalogo(comVazio, COLUNAS, { coluna: 'valor', direcao: 'desc' })
    expect(nomes(asc)[3]).toBe('Sem valor')
    expect(nomes(desc)[3]).toBe('Sem valor')
  })

  it('empate mantém a ordem de chegada', () => {
    // A estabilidade do `sort` do ES2019: três diárias de R$ 125 não se
    // remexem a cada clique.
    const iguais: Linha[] = [
      { nome: 'Primeira', valor: 125, quando: null },
      { nome: 'Segunda', valor: 125, quando: null },
      { nome: 'Terceira', valor: 125, quando: null },
    ]
    const r = ordenarPorCatalogo(iguais, COLUNAS, { coluna: 'valor', direcao: 'asc' })
    expect(nomes(r)).toEqual(['Primeira', 'Segunda', 'Terceira'])
  })

  it('`ordenarPor` manda no texto da célula', () => {
    /*
     * O escape para a coluna de texto COMPOSTO — "R$ 3.000,00 20% de
     * R$ 15.000,00" na gestão de adiantamentos, "Paga 03/10/2026" nas
     * rescisões. A busca precisa das duas informações; a ordem precisa de uma.
     */
    const colunas: ColunaOrdenavelDoCatalogo<Linha>[] = [
      {
        chave: 'composta',
        texto: (l) => `R$ ${l.valor} de um salário de R$ 999.999,00`,
        ordenarPor: (l) => l.valor,
      },
    ]
    const asc = ordenarPorCatalogo(LISTA, colunas, { coluna: 'composta', direcao: 'asc' })
    expect(nomes(asc)).toEqual(['Ângela', 'Zuleica', 'Ana'])
  })

  it('coluna `semOrdem` não reordena nada', () => {
    // Coluna de botão não ordena: embaralharia a lista sem responder pergunta
    // nenhuma. `CabecalhoOrdenavel` nem desenha botão nela — isto é o cinto.
    const colunas: ColunaOrdenavelDoCatalogo<Linha>[] = [
      { chave: 'acao', texto: () => 'Baixar', semOrdem: true },
    ]
    const r = ordenarPorCatalogo(LISTA, colunas, { coluna: 'acao', direcao: 'asc' })
    expect(nomes(r)).toEqual(['Zuleica', 'Ana', 'Ângela'])
  })

  it('chave desconhecida devolve a lista sem mexer', () => {
    /*
     * Mesma régua de `filtrarNaColuna`: a tabela pode perder colunas quando o
     * papel de quem olha muda, e embaralhar por uma chave que sobrou seria pior
     * do que não ordenar.
     */
    const r = ordenarPorCatalogo(LISTA, COLUNAS, { coluna: 'coluna_que_saiu', direcao: 'asc' })
    expect(nomes(r)).toEqual(['Zuleica', 'Ana', 'Ângela'])
  })
})
