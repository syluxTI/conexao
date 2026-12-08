/**
 * A ABA "COMPROVANTES DE PAGAMENTO" — o que entra nela, e nada mais.
 *
 * O pedido define a lista por REFERÊNCIA a outra tela: são os pagamentos que
 * estavam na mesa do CFO (hoje dentro da aba Histórico) e que a mesa
 * validou como "aprovar". Então a régua daqui é a MESMA da mesa, com o
 * veredicto a mais — e é por isso que ela mora num arquivo só, e não repetida
 * dentro do componente: duas cópias divergiriam no dia em que alguém
 * acrescentasse um tipo à mesa e esquecesse esta aba, e o sintoma seria um
 * pagamento sem comprovante de que ninguém sentiria falta.
 *
 * O ANEXO NÃO MUDA O STATUS. Comprovar é registrar que o dinheiro saiu, não
 * decidir nada: quem marca a entrega ('recebida') e a baixa ('paga') continua
 * sendo a mesa, pelas rotas de sempre. Se o anexo carimbasse status, o
 * Financeiro ganharia por esta aba uma transição que o `alterarStatus` do
 * backend concede a outras mãos — e sem passar por ele.
 */

import { chegouAMesa } from './lib'
import type { Premiacao, Status } from '../../shared/lib/premiacoes'

/**
 * O ESTADO QUE ENTRA NA FILA: 'aprovada', e só ele.
 *
 * A aba é uma FILA DE TRABALHO, não um arquivo — a pergunta dela é "o que a
 * mesa autorizou e ainda não tem recibo?". 'recebida' (a entrega conferida) e
 * 'paga' (a baixa) são os dois estados em que o pagamento já se encerrou, e
 * mantê-los aqui faria a lista crescer para sempre até deixar de responder
 * aquela pergunta de relance. É o mesmo corte que a mesa do CFO faz com o que
 * ela já assinou.
 *
 * 'reprovada' fica de fora pelo motivo óbvio, e 'aguardando_*' porque nada
 * ainda foi autorizado: comprovante de pagamento que não foi aprovado é
 * dinheiro que saiu sem assinatura, e a aba não pode ser o lugar onde isso
 * passa a caber.
 *
 * ONDE SE CONFERE O RESTO: na coluna "Comprovante" da aba Histórico. Ali está
 * tudo o que passou pela mesa, e cada
 * linha diz "Anexado" ou "Sem comprovante" — é a visão de auditoria, e esta é
 * a de trabalho.
 *
 * O SERVIDOR É MAIS LARGO QUE ISTO, e de propósito: `exigirPagamentoAprovado`
 * aceita os três estados pós-aprovação. Fechar a porta lá transformaria uma
 * mudança de status em PERDA DE CAPACIDADE — quem marcasse 'paga' antes de
 * anexar o recibo não teria mais como anexá-lo por rota nenhuma, e o recibo
 * existe de todo jeito. A tela escolhe a fila; o servidor não apaga o caminho.
 */
export const STATUS_COMPROVAVEIS: readonly Status[] = ['aprovada']

/**
 * Os pagamentos aprovados que esperam (ou já têm) comprovante.
 *
 * Recebe a lista INTEIRA — a mesma que a aba Histórico recebe, sem o recorte
 * de visão —, porque quem alcança esta aba é RH e Financeiro, e os dois leem
 * tudo pela policy da 0056.
 *
 * As duas exclusões são as da mesa, repetidas aqui de propósito e não herdadas
 * por parâmetro:
 *
 *   · NOTA FISCAL nunca foi decisão do CFO. O que a empresa registra sobre ela
 *     é se o pagamento saiu, na própria aba NF, e é lá que isso continua;
 *   · o que PAROU ANTES da mesa (compra recusada na triagem, diária de evento
 *     reprovada pelo CRO) não foi aprovado por mesa nenhuma. `chegouAMesa` é
 *     quem sabe distinguir, porque a diferença entre uma compra barrada na
 *     triagem e uma aprovada depois dela está em `aceita_em`, não no status.
 *
 * A ORDEM É A DE ENTRADA. Quem chama já recebe a lista do banco por
 * `created_at desc` (o mais novo primeiro), e reordenar aqui faria esta função
 * decidir duas coisas — o que entra e em que ordem —, sendo que só a primeira é
 * regra de negócio.
 */
export function pagamentosParaComprovar(solicitacoes: Premiacao[]): Premiacao[] {
  return solicitacoes.filter(
    (s) =>
      s.tipo !== 'nota_fiscal' &&
      chegouAMesa(s) &&
      STATUS_COMPROVAVEIS.includes(s.status),
  )
}
