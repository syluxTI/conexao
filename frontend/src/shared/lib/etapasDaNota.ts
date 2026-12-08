/**
 * A NOTA FISCAL SEM A ETAPA DO CFO (05/11/2026) — pedido do dono do sistema
 * para a aba Notas fiscais do Financeiro: "remova a opção do status de edição
 * do CFO e deixe somente a opção pago e recusado, sendo possível reverter a
 * ação".
 *
 *   Aguardando pagamento ──o Financeiro marca──► Pago
 *            │                                    ▲ │
 *         reprova                                 │ ▼
 *            ▼                                    │
 *        Reprovado ◄──────────────────────────────┘
 *
 * UMA MESA SÓ, a do Financeiro. A nota nunca foi autorização de despesa — é a
 * cobrança do prestador pelo que a folha já fechou —, e a primeira etapa
 * (o CFO aprovar para "Pagar") era uma assinatura sem decisão. Saiu. O que a
 * empresa registra sobre a nota é se o pagamento saiu ou se ela foi recusada,
 * e as duas respostas podem ser trocadas depois: a paga volta a reprovada e a
 * reprovada volta a paga, quantas vezes for preciso.
 *
 * O CHIP CONTINUA SENDO O DO ADIANTAMENTO (`StatusDoAdiantamento`), com o
 * mesmo `MenuDoStatus`: é o gesto que as outras abas já ensinaram. Este
 * módulo só traduz a nota para aquele vocabulário — a espera cai em
 * `aguardando_cfo` e ganha o rótulo "Aguardando pagamento" por cima, como a
 * premiação faz com "Pagar" — e devolve a ação do menu para o status que o
 * servidor grava.
 *
 * O CARIMBO DO CFO (`competencia_folha`) NÃO MANDA MAIS NADA aqui. No
 * reembolso ele é a trava que impede a reprovada pelo CFO de virar paga sem a
 * assinatura dele; na nota a assinatura dele deixou de existir, e a trava com
 * ela. A nota também não entra na folha (`computarFolha` filtra por tipo), então
 * a coluna é só rastro do fluxo antigo.
 *
 * ⚠️ A REGRA EXISTE EM TRÊS LUGARES: aqui, em `backend/src` e em
 *    `supabase/functions/api` (`alterarStatusDaNota`). Os dois últimos é que
 *    gravam; este é o testável. Mudou a regra, mudou nos três.
 *
 * ⚠️ MÓDULO PURO: nada de tela, nada de serviço — só o módulo puro das etapas.
 */

import { STATUS_LABEL, mandaEmQualquerStatus } from './etapasDoAdiantamento'
import type { AcaoDeStatus, QuemDecide, StatusAdiantamento } from './etapasDoAdiantamento'
import type { OpcaoDeFiltro } from './buscaNaColuna'

/** O que este módulo precisa saber de uma nota — e só isso. */
export interface LinhaDeNota {
  status: string
  /** Rastro do fluxo antigo. Aceito para a linha do banco passar inteira; não é lido. */
  competencia_folha?: string | null
}

/** Os status que o servidor grava para a nota. `aprovada` é LEGADO do fluxo com o CFO. */
export type StatusDaNota = 'aguardando_aprovacao' | 'reprovada' | 'paga'

/**
 * O status da nota no vocabulário do adiantamento.
 *
 * `aprovada` CAI NA ESPERA: é a nota que o CFO assinou antes da mudança e que
 * ainda não foi paga — para quem olha hoje, ela está aguardando pagamento como
 * qualquer outra. `recebida` lê como pago, pela mesma razão do reembolso.
 */
export function statusDaNotaNoFluxo(status: string): StatusAdiantamento {
  switch (status) {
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
 * OS NOMES DA NOTA — só o que difere do adiantamento.
 *
 * "Aguardando pagamento", e não "Aguardando CFO": a espera é da mesa do
 * Financeiro, e nomear o CFO num chip que ele não decide faria quem olha
 * procurar uma assinatura que não existe mais. `aprovado_para_pagamento` e
 * `agendado` nunca saem de `statusDaNotaNoFluxo`; entram pelo mesmo motivo
 * da premiação — se um dia saírem, leem o nome certo.
 */
export const ROTULOS_DA_NOTA: Partial<Record<StatusAdiantamento, string>> = {
  aguardando_cfo: 'Aguardando pagamento',
  aguardando_cro: 'Aguardando pagamento',
  solicitado: 'Aguardando pagamento',
  aprovado_para_pagamento: 'Aguardando pagamento',
  agendado: 'Aguardando pagamento',
}

/** O rótulo do chip para um status da nota como o servidor o grava. */
export function rotuloDaNota(status: string): string {
  const noFluxo = statusDaNotaNoFluxo(status)
  return ROTULOS_DA_NOTA[noFluxo] ?? STATUS_LABEL[noFluxo]
}

/**
 * AS OPÇÕES DO MENU PELO NOME DO ESTADO, e não pelo verbo. No adiantamento o
 * menu diz "Aprovar"/"Reprovar" porque há uma etapa sendo decidida; aqui não há
 * etapa — há o estado em que a nota vai ficar, e é esse o pedido: "pago" e
 * "recusado". `aprovar` entra só para o tipo fechar; o menu nunca o oferece.
 */
export const ROTULOS_DAS_ACOES_DA_NOTA: Record<AcaoDeStatus, string> = {
  aprovar: 'Pago',
  marcar_paga: 'Pago',
  recusar: 'Reprovado',
  marcar_recusado: 'Reprovado',
  // A nota não tem mesa do CFO: as duas "voltas" do RH são a mesma, para a fila.
  voltar_cfo: 'Aguardando pagamento',
  voltar_pagar: 'Aguardando pagamento',
}

/**
 * O CAMINHO DA NOTA, na ordem dele — o que o filtro de status oferece. Lido de
 * cima para baixo, é a nota andando; Reprovado é a saída pela outra porta.
 */
export const CAMINHO_DA_NOTA: readonly StatusAdiantamento[] = ['aguardando_cfo', 'paga', 'recusado']

/**
 * AS OPÇÕES DO FILTRO DE STATUS: o caminho inteiro, mesmo o estado que ainda
 * não aconteceu. `valor` e `label` são o rótulo, porque o filtro compara com o
 * texto escrito na célula (ver `textoDoStatus` em `HistoricoSolicitacoes`).
 */
export function opcoesDeFiltroDaNota(): OpcaoDeFiltro[] {
  return CAMINHO_DA_NOTA.map((s) => {
    const label = ROTULOS_DA_NOTA[s] ?? STATUS_LABEL[s]
    return { valor: label, label }
  })
}

/**
 * Esta pessoa decide o status da nota?
 *
 * SÓ A FUNÇÃO `financeiro`. É quem paga, e era quem já mexia no fim do fluxo
 * antigo. O CFO (`aprovador_financeiro`) perdeu a única ação que tinha — a
 * etapa que saiu —, e o papel `cfo` (o C-Level inteiro), o RH, o CRO e o
 * prestador nunca decidiram a nota. Lista vazia é chip de leitura.
 */
export function decideANota(quem: QuemDecide): boolean {
  return quem.funcao === 'financeiro'
}

/**
 * O que o menu do chip oferece a quem está olhando — e só isso.
 *
 * Na espera, as DUAS saídas: pago ou reprovado. Decidida, só o outro lado — é
 * o que faz a decisão reversível sem oferecer o estado em que a nota já está.
 */
export function opcoesDeStatusDaNota(s: LinhaDeNota, quem: QuemDecide): AcaoDeStatus[] {
  /*
   * O RH manda em qualquer status (06/11/2026): os DOIS outros estados da
   * nota, nomeados pelo destino. `voltar_pagar` fica de fora porque a nota
   * não tem a etapa "Pagar" — os três estados dela são fila, pago e reprovado.
   */
  if (mandaEmQualquerStatus(quem)) {
    switch (statusDaNotaNoFluxo(s.status)) {
      case 'paga':
        return ['voltar_cfo', 'marcar_recusado']
      case 'recusado':
        return ['voltar_cfo', 'marcar_paga']
      default:
        return ['marcar_paga', 'marcar_recusado']
    }
  }
  if (!decideANota(quem)) return []
  switch (statusDaNotaNoFluxo(s.status)) {
    case 'paga':
      return ['marcar_recusado']
    case 'recusado':
      return ['marcar_paga']
    default:
      return ['marcar_paga', 'recusar']
  }
}

/**
 * A ação do menu traduzida para o status que o servidor grava.
 *
 * Não depende de onde a linha está: sem etapa intermediária, pago é `paga` e
 * reprovado é `reprovada`, de qualquer origem. `aprovar` grava PAGA, e nunca
 * `aprovada` — gravá-la devolveria a nota à mesa que este módulo tirou.
 */
export function statusAlvoDaNota(acao: AcaoDeStatus): StatusDaNota {
  switch (acao) {
    case 'aprovar':
    case 'marcar_paga':
      return 'paga'
    case 'recusar':
    case 'marcar_recusado':
      return 'reprovada'
    case 'voltar_cfo':
    case 'voltar_pagar':
      return 'aguardando_aprovacao'
  }
}

/**
 * Reprovar a nota que AGUARDA pede justificativa: é a decisão, e quem é negado
 * tem direito a saber por quê — o motivo aparece na coluna de status, que é o
 * que o prestador procura. Desfazer um pago (`marcar_recusado`) é correção,
 * e é um clique — a mesma assimetria do adiantamento e do reembolso.
 */
export function exigeJustificativaDaNota(acao: AcaoDeStatus): boolean {
  return acao === 'recusar'
}
