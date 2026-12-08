/**
 * A COMPRA NAS DUAS ETAPAS DO ADIANTAMENTO (04/11/2026) — pedido do dono do
 * sistema para a tabela de solicitações de compra: clicar no status abre as
 * ações de quem está olhando, e só elas.
 *
 *   Aguardando CFO ──o CFO aprova──► Aguardando pagamento ──o Financeiro aprova──► Pago
 *         │                                   │
 *      reprova                             reprova
 *         ▼                                   ▼
 *     Reprovado                           Reprovado ──o Financeiro aprova──► Pago
 *
 * Depois de decidir, o CFO só lê. O Financeiro assume em "Aguardando pagamento"
 * e, no fim, só ele mexe: a paga volta a reprovada, e a reprovada DELE volta a
 * paga quando quiser. A reprovada pelo CFO não volta: sem a assinatura da
 * primeira etapa não há o que pagar.
 *
 * ERA UMA ETAPA SÓ (0122): "Compramos" e "Recusamos", decididos pelo Financeiro
 * ou pelo CFO na triagem, e a linha aprovada ia direto para o histórico. Agora
 * aprovar na triagem é o passo do CFO, e o pagamento é o passo do Financeiro —
 * a mesma máquina da fila de adiantamentos, de Reembolsos e de Premiações.
 *
 *   solicitações            adiantamento           o que a célula lê
 *   ─────────────────────   ────────────────────   ─────────────────────
 *   aguardando_financeiro → aguardando_cfo          "Aguardando CFO"
 *   aprovada             →  aprovado_para_pagamento "Aguardando pagamento"
 *   paga                 →  paga                    "Pago"
 *   reprovada            →  recusado                "Reprovado"
 *
 * O CARIMBO DO CFO É `aceita_em`: `aceitarCompra` o grava ao aprovar a triagem,
 * `reprovarCompra` (a reprovação do CFO) não o tem, e a reprovação do
 * Financeiro o PRESERVA — é o que deixa só esta última voltar a paga. É o
 * mesmo papel que `competencia_folha` faz no reembolso; a compra não entra na
 * folha e já tinha a própria assinatura.
 *
 * ⚠️ A REGRA EXISTE NO SERVIDOR TAMBÉM, em `backend/src` e em
 *    `supabase/functions/api` (`alterarStatusEmEtapas`, ramo da compra). Lá é
 *    que se grava; aqui é o testável. Mudou a regra, mudou nos três.
 *
 * ⚠️ MÓDULO PURO: importa só a máquina de etapas.
 */

import {
  STATUS_LABEL,
  mandaEmQualquerStatus,
  opcoesDeStatus,
} from '../../shared/lib/etapasDoAdiantamento'
import type {
  AcaoDeStatus,
  QuemDecide,
  StatusAdiantamento,
} from '../../shared/lib/etapasDoAdiantamento'

/** O que este módulo precisa saber de uma compra — e só isso. */
export interface LinhaDeCompraNoFluxo {
  status: string
  /** O carimbo do CFO: `aceitarCompra` o grava ao aprovar a triagem. */
  aceita_em?: string | null
}

/** Os status que o servidor grava para a compra, no fluxo de duas etapas. */
export type StatusDaCompra = 'aguardando_financeiro' | 'aprovada' | 'reprovada' | 'paga'

/**
 * O status da compra no vocabulário do adiantamento.
 *
 * `aguardando_financeiro` é o nome de nascença da triagem (0122) e vira a mesa
 * do CFO; qualquer outro valor desconhecido também — ninguém decidiu nada
 * ainda. `recebida` (legado) lê "Pago", como no reembolso.
 */
export function statusDaCompraNoFluxo(status: string): StatusAdiantamento {
  switch (status) {
    case 'aprovada':
      return 'aprovado_para_pagamento'
    case 'paga':
    case 'recebida':
      return 'paga'
    case 'reprovada':
      return 'recusado'
    default:
      return 'aguardando_cfo'
  }
}

/**
 * OS NOMES DAS ETAPAS NA COMPRA — "Aguardando pagamento", e não "Pagar": é como
 * o pedido nomeou a mesa do Financeiro. Passa por cima de `STATUS_LABEL` no
 * chip e no texto da coluna, para a busca achar o que a célula mostra.
 */
export const ROTULOS_DA_COMPRA: Partial<Record<StatusAdiantamento, string>> = {
  aprovado_para_pagamento: 'Aguardando pagamento',
  agendado: 'Aguardando pagamento',
}

/** O rótulo do chip para um status da compra como o servidor o grava. */
export function rotuloDaEtapaDaCompra(status: string): string {
  const noFluxo = statusDaCompraNoFluxo(status)
  return ROTULOS_DA_COMPRA[noFluxo] ?? STATUS_LABEL[noFluxo]
}

/**
 * A compra como a máquina do adiantamento a lê. O carimbo é derivado: aprovada
 * e paga PASSARAM pelo CFO por definição; a reprovada só se ainda carrega o
 * `aceita_em`.
 */
export function compraComoAdiantamento(c: LinhaDeCompraNoFluxo): {
  status: StatusAdiantamento
  aprovado_cfo_em: string | null
} {
  const status = statusDaCompraNoFluxo(c.status)
  const passouPeloCfo =
    status === 'aprovado_para_pagamento' || status === 'paga' || c.aceita_em != null
  return { status, aprovado_cfo_em: passouPeloCfo ? (c.aceita_em ?? 'assinado') : null }
}

/**
 * O que o menu do chip oferece a quem está olhando — a MESMA resposta que a
 * fila de adiantamentos daria para a linha traduzida. Lista vazia é chip de
 * leitura: o RH, o C-Level, o CRO e quem pediu caem sempre aqui.
 *
 * NINGUÉM DECIDE O PRÓPRIO PEDIDO — a mesma régua do servidor
 * (`recusarAutoDecisao`); aqui só para não mostrar o menu que daria 403.
 */
export function opcoesDeStatusDaCompra(
  c: LinhaDeCompraNoFluxo & { solicitante_id: string },
  quem: QuemDecide & { id: string },
): AcaoDeStatus[] {
  // O conflito de interesse não vale para o RH: ele manda em qualquer status (06/11/2026).
  if (c.solicitante_id === quem.id && !mandaEmQualquerStatus(quem)) return []
  return opcoesDeStatus(compraComoAdiantamento(c), quem)
}

/**
 * A ação do menu traduzida para o status que o servidor grava. `aprovar`
 * depende de ONDE a linha está: na mesa do CFO vai para "aprovada"; na do
 * Financeiro, para "paga".
 */
export function statusAlvoDaCompra(acao: AcaoDeStatus, c: LinhaDeCompraNoFluxo): StatusDaCompra {
  switch (acao) {
    case 'aprovar':
      return statusDaCompraNoFluxo(c.status) === 'aguardando_cfo' ? 'aprovada' : 'paga'
    case 'recusar':
    case 'marcar_recusado':
      return 'reprovada'
    case 'marcar_paga':
      return 'paga'
    // As voltas do RH (06/11/2026): a triagem chama-se `aguardando_financeiro` (0122).
    case 'voltar_cfo':
      return 'aguardando_financeiro'
    case 'voltar_pagar':
      return 'aprovada'
  }
}

/** A reprovação de ETAPA pede justificativa; a correção do fim é um clique. */
export function exigeJustificativaNaCompra(acao: AcaoDeStatus): boolean {
  return acao === 'recusar'
}
