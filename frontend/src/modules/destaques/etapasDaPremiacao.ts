/**
 * A PREMIAÇÃO NAS DUAS ETAPAS DO ADIANTAMENTO (04/11/2026) — pedido do dono do
 * sistema para a aba Premiações do Financeiro: clicar no status abre as ações
 * de quem está olhando, e só elas.
 *
 *   Aguardando CFO ──o CFO aprova──► Aguardando pagamento ──o Financeiro aprova──► Pago
 *         │                                   │
 *      reprova                             reprova
 *         ▼                                   ▼
 *     Reprovado                           Reprovado ──o Financeiro aprova──► Pago
 *
 * Depois de decidir, o CFO só lê. O Financeiro assume em "Aguardando pagamento"
 * e, no fim, só ele mexe: a paga volta a reprovada, e a reprovada DELE volta a
 * paga quando ele quiser. A reprovada pelo CFO não volta: sem a assinatura da
 * primeira etapa não há o que pagar.
 *
 * É A TRADUÇÃO DO REEMBOLSO, inteira. O reembolso e a nota fiscal já andam
 * nesta máquina pelo `etapasDoReembolso`, com o mesmo par de colunas (`status`
 * e o carimbo `competencia_folha`, que `decidir` grava ao aprovar — e grava
 * para a premiação também, desde 04/11). Reescrever a tradução aqui seria a
 * terceira cópia de uma regra só; este módulo dá a ela os nomes da premiação e
 * acrescenta o que é SÓ dela: o rótulo "Aguardando pagamento" no lugar de
 * "Pagar", e a lista de opções do filtro de status.
 *
 * ⚠️ A REGRA EXISTE NO SERVIDOR TAMBÉM, em `backend/src` e em
 *    `supabase/functions/api` (`alterarStatusEmEtapas`). Lá é que se grava;
 *    aqui é o testável. Mudou a regra, mudou nos três.
 *
 * ⚠️ MÓDULO PURO: nada de tela, nada de serviço.
 */

import {
  comoAdiantamento,
  exigeJustificativa,
  opcoesDeStatusDoReembolso,
  statusAlvo,
  statusNoFluxo,
} from '../../shared/lib/etapasDoReembolso'
import type { LinhaDeReembolso, StatusDoReembolso } from '../../shared/lib/etapasDoReembolso'
import { STATUS_LABEL } from '../../shared/lib/etapasDoAdiantamento'
import type {
  AcaoDeStatus,
  QuemDecide,
  StatusAdiantamento,
} from '../../shared/lib/etapasDoAdiantamento'
import type { OpcaoDeFiltro } from '../../shared/lib/buscaNaColuna'

/** O que este módulo precisa saber de uma premiação — o mesmo par do reembolso. */
export type LinhaDePremiacao = LinhaDeReembolso

/** Os status que o servidor grava para a premiação, no fluxo de duas etapas. */
export type StatusDaPremiacao = StatusDoReembolso

/**
 * OS NOMES DAS ETAPAS NA PREMIAÇÃO — só o que difere do adiantamento.
 *
 * "Aguardando pagamento", e não "Pagar": é como o pedido nomeou a mesa do
 * Financeiro nesta aba. Passa por cima de `STATUS_LABEL` no chip (`rotulos`) e
 * no texto da coluna, para a busca achar o que a célula mostra.
 */
export const ROTULOS_DA_PREMIACAO: Partial<Record<StatusAdiantamento, string>> = {
  aprovado_para_pagamento: 'Aguardando pagamento',
  agendado: 'Aguardando pagamento',
}

/** O rótulo do chip para um status da premiação como o servidor o grava. */
export function rotuloDaEtapa(status: string): string {
  const noFluxo = statusNoFluxo(status)
  return ROTULOS_DA_PREMIACAO[noFluxo] ?? STATUS_LABEL[noFluxo]
}

/**
 * O CAMINHO DA PREMIAÇÃO, na ordem dele — o que o filtro de status oferece e a
 * ordem pela qual a coluna de status se ordena. Lido de cima para baixo, é o
 * pedido andando; Reprovado é a saída pela outra porta.
 */
export const CAMINHO_DA_PREMIACAO: readonly StatusAdiantamento[] = [
  'aguardando_cfo',
  'aprovado_para_pagamento',
  'paga',
  'recusado',
]

/** A posição de um status (como o servidor o grava) no caminho — para ordenar. */
export function posicaoNoCaminho(status: string): number {
  return CAMINHO_DA_PREMIACAO.indexOf(statusNoFluxo(status))
}

/**
 * O MARCADOR DO STATUS no texto da coluna — `[paga]`, `[recusado]`.
 *
 * O filtro de status compara por PEDAÇO do texto da célula (ver
 * `filtrarPorOpcao`), e um rótulo pode ser pedaço de outro: "Pago" não é, hoje,
 * mas "Aprovada" era pedaço de "Reprovada" no vocabulário anterior, e a regra
 * que protege disso vale a pena manter. Os colchetes fecham a palavra dos dois
 * lados, e a chave é a da máquina, que nunca é pedaço de outra.
 */
export function marcadorDeStatus(status: string): string {
  return `[${statusNoFluxo(status)}]`
}

/**
 * AS OPÇÕES DO FILTRO DE STATUS: o caminho inteiro, mesmo a etapa que ainda
 * não aconteceu — é como quem abre o dropdown aprende o que a relação pode
 * ter. O `valor` é o marcador, não o rótulo (ver `marcadorDeStatus`).
 */
export function opcoesDeStatusDasPremiacoes(): OpcaoDeFiltro[] {
  return CAMINHO_DA_PREMIACAO.map((s) => ({
    valor: `[${s}]`,
    label: ROTULOS_DA_PREMIACAO[s] ?? STATUS_LABEL[s],
  }))
}

/** O que o menu do chip oferece a quem está olhando — lista vazia é chip de leitura. */
export function opcoesDeStatusDaPremiacao(p: LinhaDePremiacao, quem: QuemDecide): AcaoDeStatus[] {
  return opcoesDeStatusDoReembolso(p, quem)
}

/** A ação do menu traduzida para o status que o servidor grava. */
export function statusAlvoDaPremiacao(acao: AcaoDeStatus, p: LinhaDePremiacao): StatusDaPremiacao {
  return statusAlvo(acao, p)
}

export { comoAdiantamento, exigeJustificativa, statusNoFluxo }
