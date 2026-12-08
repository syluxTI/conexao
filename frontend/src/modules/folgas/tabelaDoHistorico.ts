/**
 * A ORDENAÇÃO E OS FILTROS DE COLUNA do histórico de ausências.
 *
 * Fica fora da tela pelo mesmo motivo da folha de pagamentos: "o que é maior"
 * depende da coluna, e a resposta errada é SILENCIOSA — uma tabela mal ordenada
 * continua parecendo uma tabela ordenada.
 *
 * Aqui as armadilhas são duas, e nenhuma delas aparece na célula:
 *
 *   * "Resolvido em" mostra dd/mm/aaaa, mas o campo é `timestamptz`. Comparado
 *     como TEXTO da célula, '01/09/2026' viria antes de '19/07/2026', e o
 *     histórico ficaria em ordem de dia do mês. A comparação é sobre o INSTANTE.
 *   * "Período" mostra 'dd/mm/aaaa – dd/mm/aaaa', às vezes com o turno colado
 *     atrás. Comparar essa string poria dezembro antes de fevereiro. A
 *     comparação é sobre `data_inicio`, o ISO que já vem do banco.
 *
 * TIPO E STATUS NÃO ORDENAM, e isso é desenho, não omissão: ordenar por "Folga,
 * Liberação, Recesso" é a ordem alfabética de três etiquetas e não responde
 * pergunta nenhuma. O que se quer nessas duas colunas é recortar — "me mostre
 * só as recusadas" —, e é o que o clique nelas faz, ciclando o filtro.
 */

import { nomeDoDecisor, type Ausencia, type PerfilResumo, type StatusAusencia, type TipoAusencia } from './lib'
import type { OrdemDe } from '../../shared/lib/ordenacaoDeTabela'

/** Quantas linhas do histórico cabem numa página. */
export const AUSENCIAS_POR_PAGINA = 20

/** As oito colunas da tabela, na ordem em que aparecem. */
export const COLUNAS_DO_HISTORICO = [
  'resolvido',
  'colaborador',
  'tipo',
  'periodo',
  'status',
  'decisor',
  'motivo',
  'resposta',
] as const

export type ColunaDoHistorico = (typeof COLUNAS_DO_HISTORICO)[number]

/** O nome da coluna na tela — cabeçalho e bolha lêem daqui, num lugar só. */
export const ROTULO_DA_COLUNA_DO_HISTORICO: Record<ColunaDoHistorico, string> = {
  resolvido: 'Resolvido em',
  colaborador: 'Colaborador',
  tipo: 'Tipo',
  periodo: 'Período',
  status: 'Status',
  decisor: 'Decidido por',
  motivo: 'Motivo',
  resposta: 'Resposta',
}

/** As colunas cujo clique ORDENA. Tipo e Status ciclam o filtro, e ficam fora. */
export const COLUNAS_ORDENAVEIS_DO_HISTORICO = [
  'resolvido',
  'colaborador',
  'periodo',
  'decisor',
  'motivo',
  'resposta',
] as const

export type ColunaOrdenavelDoHistorico = (typeof COLUNAS_ORDENAVEIS_DO_HISTORICO)[number]

export type OrdemDoHistorico = OrdemDe<ColunaOrdenavelDoHistorico>

/** Esta coluna recorta a lista em vez de reordená-la? */
export function colunaCicla(coluna: ColunaDoHistorico): boolean {
  return coluna === 'tipo' || coluna === 'status'
}

/* ───────────────────────── Os ciclos de Tipo e Status ──────────────────── */

/**
 * A volta do cabeçalho "Tipo".
 *
 * A FALTA ENTRA, embora o colaborador não possa pedir uma: o RH a lança
 * retroativamente (`TIPOS_DO_RH`) e ela aparece no histórico como qualquer
 * outra linha. Fora do ciclo, seria o único tipo da tabela que ninguém
 * conseguiria isolar — e é justamente o que o RH mais procura quando abre esta
 * tela.
 */
export const CICLO_DE_TIPO: TipoAusencia[] = ['recesso', 'liberacao', 'folga', 'falta']

/**
 * A volta do cabeçalho "Status" — o ciclo de vida do pedido, não a alfabética.
 *
 * Herdou o papel do antigo `STATUS_HISTORICO`, que alimentava o select de
 * status antes de a coluna passar a filtrar sozinha. A lista é uma só para os
 * dois não poderem discordar sobre quais desfechos existem.
 */
export const CICLO_DE_STATUS: StatusAusencia[] = ['aprovada', 'recusada', 'cancelada']

/**
 * O próximo valor de um ciclo de cabeçalho.
 *
 * Depois do último, volta a `''` — "todos". Um filtro que só liga é armadilha:
 * quem o ligou sem querer não teria como desfazer no mesmo controle, e o
 * cabeçalho é o único controle que esta coluna tem.
 *
 * Valor fora do ciclo (uma linha legada em `aguardando_rh`, por exemplo)
 * recomeça do primeiro em vez de travar: `indexOf` devolve -1, e -1 + 1 é 0.
 */
function proximoDoCiclo<V extends string>(ciclo: readonly V[], atual: '' | V): '' | V {
  if (atual === '') return ciclo[0]
  const seguinte = ciclo.indexOf(atual) + 1
  return seguinte >= ciclo.length ? '' : ciclo[seguinte]
}

export function proximoTipo(atual: '' | TipoAusencia): '' | TipoAusencia {
  return proximoDoCiclo(CICLO_DE_TIPO, atual)
}

export function proximoStatus(atual: '' | StatusAusencia): '' | StatusAusencia {
  return proximoDoCiclo(CICLO_DE_STATUS, atual)
}

/* ────────────────────────────── A ordenação ────────────────────────────── */

/**
 * O que a ordenação precisa saber além da própria linha.
 *
 * Nome do colaborador e nome de quem decidiu moram em `perfis`/`nomes`, e não
 * na ausência: sem eles, ordenar por "Colaborador" ordenaria por UUID.
 */
export interface ContextoDoHistorico {
  perfis: Record<string, PerfilResumo>
  nomes: Record<string, string | null | undefined>
}

/**
 * O número que a coluna compara, ou `null` quando a célula não mostra número.
 *
 * `periodo` vira `20260720` — o ISO sem os hífens. É o ano-mês-dia inteiro, e
 * por isso dezembro não cai antes de fevereiro; e é aritmética de inteiro, sem
 * `Date`, logo sem fuso para errar.
 *
 * `resolvido` é `Date.parse`, e tem que ser: os dois lados podem chegar com
 * offsets diferentes, e '12:00-03:00' é DEPOIS de '14:00+00:00' mesmo vindo
 * antes na ordem alfabética.
 */
function numeroDaColuna(a: Ausencia, coluna: ColunaOrdenavelDoHistorico): number | null {
  switch (coluna) {
    case 'resolvido':
      return a.decidido_em == null ? null : Date.parse(a.decidido_em)
    case 'periodo':
      return Number(a.data_inicio.replaceAll('-', ''))
    default:
      return null
  }
}

/**
 * O texto que a coluna compara — vazio quando a célula desenharia "—".
 *
 * O vazio importa: é ele que manda a linha para o fim em vez de para o topo,
 * que é onde a string vazia cairia numa comparação crua.
 */
function textoDaColuna(
  a: Ausencia,
  coluna: ColunaOrdenavelDoHistorico,
  ctx: ContextoDoHistorico,
): string {
  switch (coluna) {
    case 'colaborador':
      return ctx.perfis[a.user_id]?.nome ?? ''
    case 'decisor': {
      // `nomeDoDecisor` devolve '—' para o perfil que a RLS esconde. Comparado
      // como texto, o travessão ordenaria junto das letras e espalharia as
      // linhas sem decisor pelo meio da lista.
      const nome = nomeDoDecisor(a, ctx.nomes)
      return nome === '—' ? '' : nome
    }
    case 'motivo':
      return a.motivo ?? ''
    case 'resposta':
      return a.justificativa ?? ''
    default:
      return ''
  }
}

/** A linha responde a esta coluna? Sem resposta, ela vai para o fim. */
function temDado(a: Ausencia, coluna: ColunaOrdenavelDoHistorico, ctx: ContextoDoHistorico): boolean {
  if (coluna === 'resolvido' || coluna === 'periodo') return numeroDaColuna(a, coluna) != null
  return textoDaColuna(a, coluna, ctx) !== ''
}

function compararPreenchidas(
  x: Ausencia,
  y: Ausencia,
  coluna: ColunaOrdenavelDoHistorico,
  ctx: ContextoDoHistorico,
): number {
  if (coluna === 'resolvido' || coluna === 'periodo') {
    return (numeroDaColuna(x, coluna) ?? 0) - (numeroDaColuna(y, coluna) ?? 0)
  }
  // `localeCompare('pt-BR')` para "Ângela" cair ao lado de "Ana" e não depois
  // de "Zuleica", que é onde o `<` de code point a poria.
  return textoDaColuna(x, coluna, ctx).localeCompare(textoDaColuna(y, coluna, ctx), 'pt-BR', {
    sensitivity: 'base',
    numeric: true,
  })
}

/**
 * O histórico ordenado — uma CÓPIA, sempre.
 *
 * Sem ordem escolhida devolve a lista como veio, que é a ordem natural do
 * card: da resolução mais recente para a mais antiga (`historicoDeAusencias`).
 *
 * As linhas sem o dado da coluna vão para o fim nas DUAS direções: se subissem
 * ao topo no decrescente, a inversão pareceria ter engolido as linhas de cima.
 *
 * A estabilidade do `sort` do ES2019 é o que mantém empate na ordem de chegada
 * — duas folgas do mesmo dia não trocam de lugar a cada clique.
 */
export function ordenarHistorico(
  linhas: readonly Ausencia[],
  ordem: OrdemDoHistorico | null,
  ctx: ContextoDoHistorico,
): Ausencia[] {
  if (ordem == null) return [...linhas]
  const sinal = ordem.direcao === 'asc' ? 1 : -1
  return [...linhas].sort((x, y) => {
    const temX = temDado(x, ordem.coluna, ctx)
    const temY = temDado(y, ordem.coluna, ctx)
    if (!temX || !temY) return temX === temY ? 0 : temX ? -1 : 1
    return sinal * compararPreenchidas(x, y, ordem.coluna, ctx)
  })
}

/* ──────────────────────── O motivo resumido na célula ──────────────────── */

/** Quantos caracteres do motivo cabem na célula antes de virar reticências. */
const LIMITE_DO_RESUMO = 60

/**
 * O motivo como a CÉLULA o mostra: curto, de uma linha, com o resto no modal.
 *
 * Sem o corte, a coluna "Motivo" esticava a tabela inteira — um motivo de três
 * frases empurrava "Resposta" para fora da tela, e era preciso rolar para o
 * lado para ler o desfecho de uma ausência.
 *
 * O corte cai ENTRE PALAVRAS. Partir a última ao meio ("Consulta médi…") faz o
 * resumo parecer defeito de renderização em vez de resumo, e o botão ao lado
 * já diz que há mais texto adiante.
 */
export function resumoDoMotivo(motivo: string | null): string {
  const texto = (motivo ?? '').trim()
  if (texto === '') return '—'
  if (texto.length <= LIMITE_DO_RESUMO) return texto
  const corte = texto.slice(0, LIMITE_DO_RESUMO)
  const ultimoEspaco = corte.lastIndexOf(' ')
  // Palavra única mais longa que o limite (um link colado, por exemplo): aí não
  // há espaço onde cortar, e cortar no meio é o único jeito.
  const base = ultimoEspaco > 0 ? corte.slice(0, ultimoEspaco) : corte
  return `${base.trimEnd()}…`
}
