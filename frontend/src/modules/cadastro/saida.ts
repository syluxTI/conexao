/**
 * O OFFBOARDING — tipos e as duas contas que a tela faz.
 *
 * O desligamento em si (motivo, data, observação) continua em `desligamentos`
 * e não muda nada aqui. Este arquivo é o PROCESSO depois dele: as etapas de
 * saída, copiadas de um modelo que o RH edita, e os equipamentos a devolver.
 *
 * ⚠️ A ASSIMETRIA QUE VALE A PENA GUARDAR: os dois vocabulários de status
 * terminam diferente. Uma etapa em 'nao_aplica' está FECHADA — foi uma decisão
 * registrada. Um equipamento em 'nao_devolvido' NÃO está: é dívida em aberto,
 * e é exatamente o que o CFO precisa ver antes de assinar o distrato. Por isso
 * `progressoDaSaida` conta 'nao_aplica' como resolvido e `equipamentosEmAberto`
 * NÃO tira 'nao_devolvido' da lista. Ver o cabeçalho da migration 0079.
 */

import type { Status } from '../../shared/lib/premiacoes'

export const STATUS_ITEM_SAIDA = ['pendente', 'concluido', 'nao_aplica'] as const
export type StatusItemSaida = (typeof STATUS_ITEM_SAIDA)[number]

export const STATUS_EQUIPAMENTO = ['em_uso', 'devolvido', 'nao_devolvido'] as const
export type StatusEquipamento = (typeof STATUS_EQUIPAMENTO)[number]

export const RESPONSAVEIS_SAIDA = ['rh', 'lider', 'financeiro', 'ti'] as const
export type ResponsavelSaida = (typeof RESPONSAVEIS_SAIDA)[number]

export const STATUS_ITEM_LABEL: Record<StatusItemSaida, string> = {
  pendente: 'Pendente',
  concluido: 'Concluído',
  nao_aplica: 'Não se aplica',
}

/**
 * 'em_uso' é o mesmo valor do Controle de equipamentos (0109), que lá se lê
 * "Com o colaborador". Aqui, numa saída, o item que está com a pessoa é o que
 * ela tem a devolver — o rótulo muda, o estado não.
 */
export const STATUS_EQUIPAMENTO_LABEL: Record<StatusEquipamento, string> = {
  em_uso: 'A devolver',
  devolvido: 'Devolvido',
  nao_devolvido: 'Não devolvido',
}

export const RESPONSAVEL_LABEL: Record<ResponsavelSaida, string> = {
  rh: 'RH',
  lider: 'Líder',
  financeiro: 'Financeiro',
  ti: 'TI',
}

/** Uma etapa do modelo — a lista que o RH edita, uma vez, para todo mundo. */
export interface ItemModeloSaida {
  id: string
  ordem: number
  titulo: string
  descricao: string | null
  responsavel: ResponsavelSaida | null
  obrigatorio: boolean
  ativo: boolean
  created_at: string
  updated_at: string
}

/**
 * Uma etapa DE UMA SAÍDA. Título, descrição e responsável são CÓPIAS do modelo
 * no instante em que a saída foi aberta — editar o modelo depois não reescreve
 * o que já foi conferido. `modelo_id` é só procedência, e é null na etapa
 * acrescentada à mão.
 */
export interface ItemSaida {
  id: string
  user_id: string
  modelo_id: string | null
  ordem: number
  titulo: string
  descricao: string | null
  responsavel: ResponsavelSaida | null
  obrigatorio: boolean
  status: StatusItemSaida
  observacao: string | null
  concluido_por: string | null
  concluido_em: string | null
  created_at: string
}

/**
 * Um item da pessoa, lido de `equipamentos` (0109) — a mesma tabela do
 * Controle de equipamentos. O que foi entregue na entrada já chega aqui;
 * `entregue_em` null é o item acrescentado só na saída.
 */
export interface EquipamentoSaida {
  id: string
  user_id: string
  descricao: string
  quantidade: number
  numero_serie: string | null
  valor: number | null
  entregue_em: string | null
  status: StatusEquipamento
  observacao: string | null
  devolvido_em: string | null
  estado_devolucao: string | null
  registrado_por: string | null
  created_at: string
}

export interface ProgressoDaSaida {
  /** Etapas que não estão mais pendentes — 'concluido' E 'nao_aplica'. */
  resolvidos: number
  total: number
  /** As obrigatórias que ainda seguram a saída. */
  pendentesObrigatorios: number
  /** Dá para encerrar? Ver o cuidado com o checklist vazio, abaixo. */
  concluida: boolean
}

export function progressoDaSaida(itens: ItemSaida[]): ProgressoDaSaida {
  const resolvidos = itens.filter((i) => i.status !== 'pendente').length
  const pendentesObrigatorios = itens.filter(
    (i) => i.status === 'pendente' && i.obrigatorio,
  ).length

  return {
    resolvidos,
    total: itens.length,
    pendentesObrigatorios,
    /*
     * `total > 0` NÃO é redundante com `pendentesObrigatorios === 0`.
     *
     * Checklist que nunca foi aberto tem zero item e, portanto, zero obrigatória
     * pendente — verdade vazia. Sem a segunda condição, a saída que o RH
     * esqueceu de abrir apareceria na tela como concluída, que é o único caso
     * em que este número mente de um jeito que ninguém confere.
     */
    concluida: itens.length > 0 && pendentesObrigatorios === 0,
  }
}

/**
 * O que ainda está na mão de quem saiu.
 *
 * 'nao_devolvido' FICA na lista de propósito — ver o aviso no topo do arquivo.
 * É o oposto de `progressoDaSaida`, e a diferença é a razão de as duas tabelas
 * existirem separadas.
 */
export function equipamentosEmAberto(equipamentos: EquipamentoSaida[]): EquipamentoSaida[] {
  return equipamentos.filter((e) => e.status !== 'devolvido')
}

export function saidaConcluida(itens: ItemSaida[], equipamentos: EquipamentoSaida[]): boolean {
  return progressoDaSaida(itens).concluida && equipamentosEmAberto(equipamentos).length === 0
}

export function resumoDasEtapas(itens: ItemSaida[]): string {
  if (itens.length === 0) return 'Não aberto'
  const p = progressoDaSaida(itens)
  return p.concluida ? `${p.resolvidos}/${p.total} concluídas` : `${p.resolvidos}/${p.total} etapas`
}

export function resumoDosEquipamentos(equipamentos: EquipamentoSaida[]): string {
  const abertos = equipamentosEmAberto(equipamentos).length
  return abertos === 0 ? 'Nada em aberto' : `${abertos} em aberto`
}

export function textoDosEquipamentos(equipamentos: EquipamentoSaida[]): string {
  const chips = equipamentos.map((e) => `${e.descricao} ×${e.quantidade}`)
  return [resumoDosEquipamentos(equipamentos), ...chips].join(' ')
}

/* ──────────────────────── O distrato, visto da saída ───────────────────── */

/**
 * O vencimento sugerido, em dias corridos.
 *
 * Trinta porque é o acordo usual, e uma constante porque o número aparece em
 * dois lugares (o campo e a frase que explica a data resultante) — dois
 * literais divergiriam na primeira vez que alguém mudasse um só.
 */
export const VENCIMENTO_PADRAO_DIAS = 30

/** O que a aba Saída usa do cálculo de rescisão: o total, para pré-preencher. */
export interface RescisaoResumo {
  user_id: string
  total: number
  /** Total negativo: a pessoa saiu devendo, e a tela precisa dizer isso. */
  a_favor_da_empresa: boolean
}

/** O distrato já aberto de uma saída, do jeito que a aba precisa vê-lo. */
export interface DistratoResumo {
  id: string
  beneficiario_id: string | null
  valor: number | null
  status: Status
  vencimento_dias: number | null
  vencimento_em: string | null
}
