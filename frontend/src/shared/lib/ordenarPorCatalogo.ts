/**
 * A ORDENAÇÃO DERIVADA DO CATÁLOGO — uma lista de colunas, dois usos.
 *
 * O catálogo de colunas nasceu para a busca: cada coluna diz o texto que a
 * célula MOSTRA, e a pílula procura nele. Este módulo usa o mesmo catálogo para
 * ORDENAR, e a razão é aritmética: são 53 tabelas no portal, e duas listas por
 * tabela (uma de busca, outra de ordem) divergiriam na primeira coluna que
 * alguém renomeasse. Uma lista, dois usos, e o cabeçalho nunca oferece ordenar
 * por uma coluna que a busca não conhece.
 *
 * ⚠️ ORDENAR PELO TEXTO DA CÉLULA NÃO É ORDENAR PELO DADO, e é aqui que mora
 *    todo o cuidado deste arquivo.
 *
 *    `localeCompare` com `numeric: true` parece resolver, e não resolve:
 *    "R$ 1.500,00" contra "R$ 900,00" tem os dígitos quebrados pelo ponto de
 *    milhar, e a comparação acaba medindo 1 contra 900 — a tabela ordena o
 *    dinheiro ao contrário, calada. Data no formato brasileiro erra pior:
 *    "01/12/2025" vem antes de "02/01/2026" por texto, mas é dez meses depois.
 *
 *    Por isso o texto passa por `grandezaDoTexto`, que reconhece os DOIS
 *    formatos que o portal produz — `formatarBRL` e `formatarData` — e devolve
 *    número e ISO. É detecção sobre a nossa própria saída, não adivinhação
 *    sobre texto qualquer: só casa o que aquelas duas funções escrevem.
 *
 *    Quando o texto não serve nem assim (coluna que mostra um botão, ou uma
 *    grandeza que a tela não escreve), a coluna declara `ordenarPor` e manda
 *    nela.
 *
 * ⚠️ O TRAVESSÃO É AUSÊNCIA, não um caractere. Os catálogos escrevem '—' onde a
 *    célula desenha '—', porque é o que a busca tem que achar. Para a ordem, '—'
 *    é "esta linha não responde à pergunta", e vai para o FIM nas duas
 *    direções — a mesma regra que `ordenarHistorico` já aplicava. Se subisse ao
 *    topo no decrescente, a inversão pareceria ter engolido as linhas de cima.
 */

import type { OrdemDe } from './ordenacaoDeTabela'

/** O travessão que as células e os catálogos usam no lugar do vazio. */
const VAZIO = '—'

/**
 * `R$ 1.234,56` → `1234.56`, ou `null` se não for dinheiro.
 *
 * O `\s` do meio casa o espaço NÃO-QUEBRÁVEL que `toLocaleString('pt-BR')` põe
 * depois do "R$" — o mesmo tropeço que os testes de `formatarBRL` documentam.
 * Aceita negativo porque desconto existe, e aceita o valor sem milhar.
 */
export function comoDinheiro(texto: string): number | null {
  const m = /^-?R\$\s?(-?[\d.]+,\d{2})$/.exec(texto.trim())
  if (m == null) return null
  const n = Number(m[1].replace(/\./g, '').replace(',', '.'))
  if (!Number.isFinite(n)) return null
  return texto.trim().startsWith('-') ? -n : n
}

/**
 * `31/12/2026` → `2026-12-31`, ou `null` se não for data.
 *
 * Devolve ISO porque ISO com zeros à esquerda se ordena como TEXTO — é o mesmo
 * atalho que `textoDaColuna` do histórico já usava, e evita construir `Date`
 * (que arrastaria fuso para dentro de uma comparação).
 */
export function comoData(texto: string): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto.trim())
  if (m == null) return null
  return `${m[3]}-${m[2]}-${m[1]}`
}

/**
 * A grandeza pela qual aquele texto de célula se ordena.
 *
 * `null` = a linha não tem o dado. Vazio e travessão caem aqui, e é o que os
 * manda para o fim da lista.
 */
export function grandezaDoTexto(texto: string): string | number | null {
  const t = texto.trim()
  if (t === '' || t === VAZIO) return null
  const dinheiro = comoDinheiro(t)
  if (dinheiro != null) return dinheiro
  const data = comoData(t)
  if (data != null) return data
  return t
}

/** O que `ordenarPorCatalogo` precisa saber de uma coluna. */
export interface ColunaOrdenavelDoCatalogo<L> {
  chave: string
  texto: (linha: L) => string
  /**
   * A grandeza de ordenação, quando o texto da célula não serve.
   *
   * `null` = esta linha não tem o dado. Declarar isto é o escape para a coluna
   * cujo texto é um botão, ou cuja ordem natural não é a que a tela escreve —
   * um status, por exemplo, que se lê melhor na ordem do fluxo que na alfabética.
   */
  ordenarPor?: (linha: L) => string | number | null
  /** A coluna não ordena: o cabeçalho dela não vira botão. */
  semOrdem?: boolean
}

/**
 * A grandeza de uma linha naquela coluna — `ordenarPor` manda, o texto responde.
 */
function grandeza<L>(coluna: ColunaOrdenavelDoCatalogo<L>, linha: L): string | number | null {
  if (coluna.ordenarPor != null) return coluna.ordenarPor(linha)
  return grandezaDoTexto(coluna.texto(linha))
}

/**
 * Compara duas grandezas do mesmo tipo.
 *
 * Números pela subtração; texto por `localeCompare('pt-BR')` com
 * `sensitivity: 'base'` (para "Ângela" cair entre "Ana" e "Zuleica", e não
 * depois do Z) e `numeric: true` (para "Sala 2" vir antes de "Sala 10").
 *
 * Tipos diferentes na mesma coluna não deveriam acontecer — a coluna é uma
 * grandeza só. Se acontecer, compara como texto em vez de devolver `NaN`, que
 * faria o `sort` embaralhar a lista inteira sem nenhum aviso na tela.
 */
function comparar(a: string | number, b: string | number): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return String(a).localeCompare(String(b), 'pt-BR', { sensitivity: 'base', numeric: true })
}

/**
 * A lista ordenada — uma CÓPIA, sempre.
 *
 * Sem ordem escolhida devolve a lista como veio, que é a do servidor (quase
 * sempre o mais recente primeiro). É de propósito: em fila de trabalho "mais
 * recente primeiro" é a resposta certa, e ordenar na abertura trocaria a
 * pergunta de 45 telas sem ninguém pedir.
 *
 * Chave desconhecida, coluna `semOrdem` ou catálogo sem ela: devolve a cópia
 * sem mexer. É a mesma régua de `filtrarNaColuna` — a tabela pode perder
 * colunas quando o papel de quem olha muda, e embaralhar por uma chave que
 * sobrou seria pior do que não ordenar.
 *
 * A estabilidade do `sort` do ES2019 é o que mantém o empate na ordem de
 * chegada: três diárias de R$ 125 não se remexem a cada clique.
 */
export function ordenarPorCatalogo<L>(
  linhas: readonly L[],
  colunas: readonly ColunaOrdenavelDoCatalogo<L>[],
  ordem: OrdemDe<string> | null,
): L[] {
  if (ordem == null) return [...linhas]
  const coluna = colunas.find((c) => c.chave === ordem.coluna)
  if (coluna == null || coluna.semOrdem === true) return [...linhas]

  const sinal = ordem.direcao === 'asc' ? 1 : -1
  return [...linhas].sort((la, lb) => {
    const a = grandeza(coluna, la)
    const b = grandeza(coluna, lb)
    /*
     * O VAZIO VAI PARA O FIM NAS DUAS DIREÇÕES, e não multiplica pelo sinal:
     * ele não é "o menor", é "o que não responde à pergunta". Invertido junto,
     * o decrescente abriria com um bloco de travessões e pareceria ter engolido
     * as linhas que estavam no topo.
     */
    if (a == null || b == null) return a === b ? 0 : a == null ? 1 : -1
    return sinal * comparar(a, b)
  })
}
