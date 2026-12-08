/**
 * A CONTA DA RESCISÃO.
 *
 * Ela existe porque o desligado SOME da folha no instante em que o RH grava o
 * desligamento: `computarFolha` filtra por presença de linha em `desligamentos`,
 * sem olhar a data. Quem sai dia 20/09 desaparece da folha de setembro inteira
 * — inclusive dos 19 dias que trabalhou e dos reembolsos já aprovados naquela
 * competência. Esta é a única tela onde esse dinheiro reaparece.
 *
 * O QUE ELA PAGA: os dias trabalhados no mês da saída, mais o que ficou em
 * aberto (reembolso e diária aprovados), menos o adiantado e as faltas.
 *
 * O SALDO DE RECESSO NÃO ENTRA. Cheguei a incluí-lo, lendo o comentário do
 * `vencimentosRecesso` — "saldo de quem não está mais na empresa é assunto de
 * rescisão" — como se dissesse que ele é pago aqui. Diz outra coisa: que o
 * saldo sai daquele quadro. Na BRL a rescisão paga o que a pessoa trabalhou.
 *
 * ⚠️ ESTA REGRA EXISTE EM DOIS LUGARES: aqui e no `financeiro.service.ts` do
 * backend (nas duas cópias dele), que é quem calcula de verdade — ele tem os
 * dados. A daqui é a que tem TESTE, porque o backend não tem suíte. É o mesmo
 * arranjo do `descontoDeFaltas`, e vale o mesmo aviso: mudou uma, mude a outra.
 */

import { DIAS_DO_MES_PARA_DESCONTO, diasNaCompetencia } from './lib'

/** Duas casas, arredondadas uma vez. */
function arred2(n: number): number {
  return Math.round(n * 100) / 100
}

/** O primeiro dia do mês de uma data ISO. */
function competenciaDe(iso: string): string {
  return `${iso.slice(0, 7)}-01`
}

/**
 * Os dias trabalhados no mês da saída.
 *
 * Do dia 1º até a data de saída, INCLUSIVE — sair dia 15 é ter trabalhado 15
 * dias, não 14. Quem foi admitido no mesmo mês começa a contar da admissão.
 *
 * Delega ao `diasNaCompetencia`, que já recorta nas bordas do mês e já é
 * testado: passar a admissão de 2024 num mês de 2026 devolve o mês inteiro,
 * porque ele prende o início no dia 1º.
 */
export function diasTrabalhadosNoMes(admissao: string | null, saida: string): number {
  const competencia = competenciaDe(saida)
  return diasNaCompetencia(competencia, admissao ?? competencia, saida)
}

export interface ParcelasDaRescisao {
  /** Mínimo garantido vigente, ou o valor mensal da ficha. Zero se não houver. */
  base: number
  diasTrabalhados: number
  /** Faltas aprovadas dentro do mês da saída. */
  diasDeFalta: number
  /** Reembolsos e diárias aprovados que nenhuma folha vai pagar. */
  creditos: number
  /** Adiantamentos agendados cujo desconto ia para uma folha que não vai fechar. */
  adiantamentos: number
}

export interface RescisaoCalculada {
  valorDia: number
  trabalhados: number
  faltas: number
  creditos: number
  adiantamentos: number
  total: number
  /** Total negativo: a pessoa saiu devendo, e a tela precisa dizer isso. */
  aFavorDaEmpresa: boolean
}

export function calcularRescisao(p: ParcelasDaRescisao): RescisaoCalculada {
  /*
   * BASE ÷ 30, e não ÷ dias do mês. É a convenção já escrita em
   * `DIAS_DO_MES_PARA_DESCONTO`: mantém o valor do dia igual em fevereiro e em
   * julho. Adotar outra aqui faria a rescisão discordar do desconto de falta
   * que a folha aplica — a mesma pessoa, dois valores para o mesmo dia.
   */
  const valorDia = p.base > 0 ? p.base / DIAS_DO_MES_PARA_DESCONTO : 0

  /*
   * CADA PARCELA É ARREDONDADA, e o total é a soma das arredondadas.
   *
   * O `descontoDeFaltas` arredonda uma vez só no fim, e está certo lá: o número
   * do meio não aparece na tela. Aqui cada parcela é EXIBIDA, e quem confere
   * soma o que vê. Se o total viesse dos valores crus, a tela mostraria
   * parcelas que não fecham com o próprio total — e num acerto de contas isso
   * é o bastante para alguém desconfiar do número inteiro.
   */
  const trabalhados = arred2(valorDia * p.diasTrabalhados)
  const faltas = arred2(valorDia * p.diasDeFalta)
  const creditos = arred2(p.creditos)
  const adiantamentos = arred2(p.adiantamentos)

  const total = arred2(trabalhados + creditos - adiantamentos - faltas)

  return {
    valorDia,
    trabalhados,
    faltas,
    creditos,
    adiantamentos,
    total,
    // Não se esconde num zero: quem adiantou 80% do salário e saiu no dia 5 tem
    // de devolver, e o financeiro precisa ver isso na lista.
    aFavorDaEmpresa: total < 0,
  }
}

/**
 * POR QUE ESTA CONTA NÃO PODE VIRAR DISTRATO — ou `null` quando pode.
 *
 * O distrato é uma ORDEM DE PAGAMENTO, e o banco recusa uma de valor zero: a
 * constraint `solicitacoes_distrato_completo` (0080) exige `valor > 0`, com a
 * razão escrita lá — "um distrato sem valor é um valor pedindo assinatura, e o
 * CFO assina no escuro".
 *
 * ESTA FUNÇÃO EXISTE PORQUE AQUELA RECUSA CHEGAVA COMO 500. Aprovar a rescisão
 * de quem não tem ficha (base 0 → total 0) ia até o `insert`, o Postgres o
 * negava pela constraint, e o erro cru subia até o handler genérico: "Erro
 * interno do servidor." numa tela em que nada estava quebrado — faltava um
 * valor, e ninguém tinha como saber.
 *
 * A MENSAGEM DIZ O QUE FAZER, e é por isso que ela separa três casos que o
 * total não distingue sozinho: base zero é ficha incompleta e tem conserto na
 * tela do Cadastro; total negativo é a pessoa saindo devendo, e o caminho não é
 * um distrato; zero com base preenchida é conta que fechou empatada.
 *
 * ⚠️ GÊMEA NO BACKEND, como toda regra deste arquivo: `aprovarRescisao` e
 * `reprovarRescisao` chamam a cópia delas antes de abrir o distrato (nos dois
 * runtimes). A daqui é a que tem teste, e é a que a tela usa para não oferecer
 * o clique que o servidor vai recusar.
 */
export function impedimentoDoDistrato(l: { total: number; base: number }): string | null {
  if (l.total > 0) return null
  if (l.base <= 0) {
    return 'Esta rescisão não tem valor a pagar porque a ficha do prestador está sem valor mensal. Preencha o valor na ficha, em Cadastro, e a conta se refaz sozinha.'
  }
  if (l.total < 0) {
    return 'O acerto desta saída é a favor da EMPRESA: não há pagamento a ordenar, e o distrato só existe para pagar. A devolução é cobrada fora do portal.'
  }
  return 'Esta rescisão fechou em R$ 0,00 — não há pagamento a ordenar. Confira as parcelas: o adiantamento consumiu tudo o que havia a receber.'
}
