/**
 * O REEMBOLSO NO FLUXO DO ADIANTAMENTO (30/10/2026) — pedido do dono do sistema:
 * a coluna de situação da aba Reembolsos ganhou "a exata mesma regra de
 * aprovação e as etapas" da fila de adiantamentos.
 *
 * A máquina de estados é a de `etapasDoAdiantamento`, e NÃO uma cópia dela:
 * este módulo só traduz a linha do reembolso para o vocabulário que aquela
 * máquina já entende, e devolve a tradução de volta para o que o servidor de
 * solicitações grava. Duas máquinas iguais escritas duas vezes divergiriam na
 * primeira mudança de regra — foi o mesmo arranjo da aba Rescisão.
 *
 *   solicitações            adiantamento           o que a célula lê
 *   ─────────────────────   ────────────────────   ─────────────────
 *   aguardando_aprovacao →  aguardando_cfo          "Aguardando CFO"
 *   aprovada             →  aprovado_para_pagamento "Pagar"
 *   paga                 →  paga                    "Pago"
 *   reprovada            →  recusado                "Reprovado"
 *
 * O CARIMBO DO CFO não é coluna do reembolso. No adiantamento é
 * `aprovado_cfo_em`, e é ele que trava a volta da reprovada para paga: só a
 * reprovada DEPOIS do CFO (a do próprio Financeiro) volta. Aqui o carimbo é a
 * `competencia_folha`: `decidir` a grava SÓ ao aprovar, `devolverParaFila` a
 * apaga, e a reprovação da segunda etapa a PRESERVA de propósito (ver
 * `reprovarReembolsoAprovado`, no service). Uma reprovada com competência é,
 * portanto, uma reprovada que o CFO já havia assinado.
 *
 * ⚠️ A REGRA EXISTE EM TRÊS LUGARES: aqui, em `backend/src` e em
 *    `supabase/functions/api` (`alterarStatusDoReembolso`). Os dois últimos é
 *    que gravam; este é o testável. Mudou a regra, mudou nos três.
 *
 * A NOTA FISCAL USA O MESMO MÓDULO (30/10/2026): é o mesmo pedido, para a
 * mesma máquina, e o carimbo é a mesma `competencia_folha` — o service a grava
 * para a nota também. Nada aqui lê o tipo.
 *
 * ⚠️ IMPORTA SÓ O MÓDULO PURO DAS ETAPAS. Nada de tela, nada de serviço: é o
 *    que deixa a suíte exercitar a tradução sem subir nada.
 */

import { opcoesDeStatus } from './etapasDoAdiantamento'
import type { AcaoDeStatus, QuemDecide, StatusAdiantamento } from './etapasDoAdiantamento'

/** O que este módulo precisa saber de um reembolso — e só isso. */
export interface LinhaDeReembolso {
  status: string
  /** O carimbo da aprovação do CFO: `decidir` a grava ao aprovar. */
  competencia_folha: string | null
}

/** Os status que o servidor grava para o reembolso, no fluxo de duas etapas. */
export type StatusDoReembolso = 'aguardando_aprovacao' | 'aprovada' | 'reprovada' | 'paga'

/**
 * O status do reembolso no vocabulário do adiantamento.
 *
 * O LEGADO CAI NA MESA DO CFO: `aguardando_cro` e `aguardando_financeiro` não
 * são do reembolso, mas se uma linha chegar com eles ninguém decidiu nada
 * ainda — e é a mesma leitura que `etapaDe` faz do `solicitado` do
 * adiantamento. `recebida` vira "Pago": a entrega conferida é dinheiro que já
 * saiu, e o fluxo novo não tem mais esse estado.
 */
export function statusNoFluxo(status: string): StatusAdiantamento {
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
 * A linha como a máquina do adiantamento a lê.
 *
 * O carimbo do CFO é derivado, e não lido: aprovada e paga PASSARAM pelo CFO
 * por definição; a reprovada só se ainda carrega a competência (ver o
 * cabeçalho). A `aguardando` não tem carimbo nenhum — e não importa, porque a
 * máquina só o consulta na reprovada.
 */
export function comoAdiantamento(s: LinhaDeReembolso): {
  status: StatusAdiantamento
  aprovado_cfo_em: string | null
} {
  const status = statusNoFluxo(s.status)
  const passouPeloCfo =
    status === 'aprovado_para_pagamento' || status === 'paga' || s.competencia_folha != null
  return { status, aprovado_cfo_em: passouPeloCfo ? (s.competencia_folha ?? 'assinado') : null }
}

/**
 * O que o menu da célula oferece a quem está olhando — a MESMA resposta que a
 * fila de adiantamentos daria para a linha traduzida. Lista vazia é chip de
 * leitura: o RH, o C-Level, o CRO e o líder caem sempre aqui.
 */
export function opcoesDeStatusDoReembolso(s: LinhaDeReembolso, quem: QuemDecide): AcaoDeStatus[] {
  return opcoesDeStatus(comoAdiantamento(s), quem)
}

/**
 * A ação do menu traduzida de volta para o status que o servidor grava.
 *
 * `aprovar` depende de ONDE a linha está: na mesa do CFO aprova para
 * "aprovada"; na do Financeiro, para "paga". As duas `marcar_*` são o
 * Financeiro mexendo no fim, e o destino delas não depende de nada.
 */
export function statusAlvo(acao: AcaoDeStatus, s: LinhaDeReembolso): StatusDoReembolso {
  switch (acao) {
    case 'aprovar':
      return statusNoFluxo(s.status) === 'aguardando_cfo' ? 'aprovada' : 'paga'
    case 'recusar':
    case 'marcar_recusado':
      return 'reprovada'
    case 'marcar_paga':
      return 'paga'
    // As voltas do RH (06/11/2026): para a mesa do CFO e para "Pagar".
    case 'voltar_cfo':
      return 'aguardando_aprovacao'
    case 'voltar_pagar':
      return 'aprovada'
  }
}

/**
 * A reprovação PEDE JUSTIFICATIVA quando é decisão de etapa (`recusar`), e não
 * quando é a correção do fim (`marcar_recusado`) — a mesma assimetria da fila
 * de adiantamentos, e a que o servidor exige em `alterarStatusDoReembolso`.
 */
export function exigeJustificativa(acao: AcaoDeStatus): boolean {
  return acao === 'recusar'
}
