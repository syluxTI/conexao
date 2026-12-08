/**
 * A ORDENAÇÃO DA FOLHA DE PAGAMENTOS (aba Pagamentos).
 *
 * Fica fora da tela pelo mesmo motivo da ordenação do histórico: "o que é
 * maior" depende da coluna, e a resposta errada é silenciosa.
 *
 * Aqui OITO das nove colunas são dinheiro, e é aí que mora a armadilha. A tabela
 * mostra tudo já passado por `formatarBRL`; comparados como texto, R$ 1.000,00
 * viria antes de R$ 90,00 e a folha pareceria ordenada. Por isso a comparação
 * é sempre sobre o NÚMERO CRU da linha, nunca sobre o que a célula desenha.
 *
 * A única coluna de texto é `colaborador`, e ela compara com
 * `localeCompare('pt-BR')` para "Ângela" cair ao lado de "Ana" e não depois de
 * "Zuleica", que é onde o `<` de code point a poria.
 */

import { formatarBRL, lancamento } from './lib'
import type { FolhaLinha } from './lib'
import { filtrarPorTexto } from '../../shared/lib/ordenacaoDeTabela'
import type { OrdemDe } from '../../shared/lib/ordenacaoDeTabela'

/**
 * As colunas que ordenam — as nove que mostram dado.
 *
 * ⚠️ "Reembolsos" SAIU da folha: reembolso é pago por fora, pelo Comprovante de
 * pagamento. Devolvê-la aqui a faria reaparecer no cabeçalho, no dropdown da
 * busca e no PDF de uma vez — este array é quem desenha os três.
 *
 * "Ação" fica de fora: é o botão de ajustes (e só o RH o vê). Ordenar por ele
 * embaralharia a folha sem responder pergunta nenhuma, que é o mesmo critério
 * pelo qual "Folha" e "Comprovante" ficam de fora no histórico.
 */
export const COLUNAS_DA_FOLHA = [
  'colaborador',
  'base',
  'minimo',
  'adiantamentos',
  'beneficios',
  'diarias',
  'comissoes',
  'descontos',
  'liquido',
] as const

export type ColunaDaFolha = (typeof COLUNAS_DA_FOLHA)[number]

/** O nome da coluna na tela — cabeçalho e bolha lêem daqui, num lugar só. */
export const ROTULO_DA_COLUNA_DA_FOLHA: Record<ColunaDaFolha, string> = {
  colaborador: 'Colaborador',
  base: 'Base',
  minimo: 'Mín. garantido',
  adiantamentos: 'Adiantamentos',
  beneficios: 'Benefícios',
  diarias: 'Diárias',
  comissoes: 'Comissão',
  descontos: 'Descontos',
  liquido: 'Líquido',
}

export type OrdemDaFolha = OrdemDe<ColunaDaFolha>

/**
 * Em que coluna a busca começa procurando.
 *
 * Nome, porque é a pergunta que se faz a uma folha antes de qualquer outra —
 * "quanto o fulano recebe". As outras entram quando alguém escolhe a coluna,
 * clicando no cabeçalho, exatamente como no histórico de Diárias.
 */
export const COLUNA_DE_BUSCA_PADRAO_DA_FOLHA: ColunaDaFolha = 'colaborador'

/**
 * O número que a coluna compara, ou `null` quando a célula não mostra número.
 *
 * Dois casos de `null`, e os dois desenham outra coisa na tela:
 *
 *   * `minimo` sem acordo vigente — a célula escreve "—";
 *   * `base` de quem está SEM SALÁRIO CADASTRADO — a célula escreve "sem
 *     salário cadastrado". O campo vale 0, mas ordená-lo como R$ 0,00 poria uma
 *     pendência de cadastro no topo da folha como se fosse o menor pagamento do
 *     mês. É pendência, não valor.
 *
 * Os lançamentos derivados (adiantamento, diária, comissão) passam
 * por `lancamento()`: o campo já foi número seco na API e ainda chega assim na
 * janela entre o deploy da Netlify e o do Supabase. Ausente vale zero — a
 * célula mostra R$ 0,00, que é dado, e não ausência de dado.
 */
function numeroDaColuna(l: FolhaLinha, coluna: ColunaDaFolha): number | null {
  switch (coluna) {
    case 'base':
      return l.origem === 'sem_salario' ? null : l.base
    case 'minimo':
      return l.minimo
    case 'adiantamentos':
      return lancamento(l.adiantamentos).valor
    case 'diarias':
      return lancamento(l.diarias).valor
    case 'comissoes':
      return lancamento(l.comissoes).valor
    case 'beneficios':
      return l.beneficios
    case 'descontos':
      return l.descontos
    case 'liquido':
      return l.liquido
    case 'colaborador':
      return null
  }
}

/** O texto da única coluna de texto — vazio quando a célula desenharia "—". */
function textoDaColuna(l: FolhaLinha, coluna: ColunaDaFolha): string {
  return coluna === 'colaborador' ? (l.nome ?? '') : ''
}

/** A linha responde a esta coluna? Sem resposta, ela vai para o fim. */
function temDado(l: FolhaLinha, coluna: ColunaDaFolha): boolean {
  if (coluna === 'colaborador') return textoDaColuna(l, coluna) !== ''
  return numeroDaColuna(l, coluna) != null
}

function compararPreenchidas(a: FolhaLinha, b: FolhaLinha, coluna: ColunaDaFolha): number {
  if (coluna === 'colaborador') {
    return textoDaColuna(a, coluna).localeCompare(textoDaColuna(b, coluna), 'pt-BR', {
      sensitivity: 'base',
      numeric: true,
    })
  }
  return (numeroDaColuna(a, coluna) ?? 0) - (numeroDaColuna(b, coluna) ?? 0)
}

/**
 * A folha ordenada — uma CÓPIA, sempre.
 *
 * Sem ordem escolhida devolve a lista como veio do servidor. As linhas sem o
 * dado da coluna vão para o fim nas DUAS direções: se subissem ao topo no
 * decrescente, a inversão pareceria ter engolido as linhas de cima.
 *
 * A estabilidade do `sort` do ES2019 é o que mantém empate na ordem de chegada
 * — dois líquidos iguais não trocam de lugar a cada clique.
 */
export function ordenarFolha(
  linhas: readonly FolhaLinha[],
  ordem: OrdemDaFolha | null,
): FolhaLinha[] {
  if (ordem == null) return [...linhas]
  const sinal = ordem.direcao === 'asc' ? 1 : -1
  return [...linhas].sort((a, b) => {
    const temA = temDado(a, ordem.coluna)
    const temB = temDado(b, ordem.coluna)
    if (!temA || !temB) return temA === temB ? 0 : temA ? -1 : 1
    return sinal * compararPreenchidas(a, b, ordem.coluna)
  })
}

/* ──────────────────────────── A busca da coluna ─────────────────────────── */

/**
 * O texto que a célula MOSTRA — é nele que a busca procura.
 *
 * Difere do que a ORDENAÇÃO compara, e a diferença é o ponto: lá o dinheiro é
 * número (senão R$ 1.000 viria antes de R$ 90); aqui é o texto formatado,
 * porque quem digita está lendo a tela — procura "125" olhando para
 * "R$ 125,00".
 *
 * Duas células mostram mais do que o número, e a busca acompanha as duas:
 *
 *   * COLABORADOR traz "Nome · Cargo". O cargo entra porque está escrito ali;
 *     procurar "analista" na coluna e não achar quem a tela chama de Analista
 *     seria a tela desmentir a si mesma.
 *   * BASE de quem está sem salário cadastrado escreve "sem salário
 *     cadastrado" no lugar do valor — e é assim que se acha a lista de
 *     pendências de cadastro, digitando o que se lê.
 */
export function textoVisivelDaColunaDaFolha(l: FolhaLinha, coluna: ColunaDaFolha): string {
  if (coluna === 'colaborador') {
    return [l.nome ?? '', l.cargo ?? ''].filter((t) => t !== '').join(' · ')
  }
  if (coluna === 'base' && l.origem === 'sem_salario') return 'sem salário cadastrado'
  const numero = numeroDaColuna(l, coluna)
  return numero == null ? '' : formatarBRL(numero)
}

/**
 * As linhas em que a coluna escolhida contém o texto buscado.
 *
 * A regra mora em `filtrarPorTexto`, no shared — a mesma do histórico de
 * Diárias, que é o que faz as duas tabelas responderem igual ao mesmo texto.
 */
export function filtrarFolha(
  linhas: readonly FolhaLinha[],
  coluna: ColunaDaFolha,
  busca: string,
): FolhaLinha[] {
  return filtrarPorTexto(linhas, coluna, busca, textoVisivelDaColunaDaFolha)
}
