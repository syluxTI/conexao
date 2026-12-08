/**
 * A COMPOSIÇÃO DO VALOR A EMITIR — de que é feito o número da aba Nota Fiscal.
 *
 * A aba já dizia QUANTO emitir: o líquido do prestador na folha mais recente
 * FECHADA, que `GET /api/financeiro/minha-nf` entrega. O que faltava era DE QUE
 * aquele número é feito — e era a primeira pergunta de quem recebe ("os
 * R$ 8.500 têm a diária da viagem dentro?"). Conferir exigia a aba Pagamentos,
 * que é do RH e do Financeiro; o prestador não a alcança, e nem deveria.
 *
 * ⚠️ AS PÍLULAS TÊM DUAS FONTES, e saber qual é qual é o que não pode se perder.
 *
 *   SALÁRIO vem da FOLHA FECHADA (`minha-nf` → `linha.base`). É dinheiro já
 *   apurado: fechar a folha é o ato que congela o número.
 *
 *   DIÁRIAS e COMISSÃO vêm da FILA DA MESA DO CFO (o que a aba Histórico mostra
 *   ainda sem decisão) — as linhas `aguardando_aprovacao` de quem está olhando, somadas por tipo.
 *   É dinheiro que ainda espera a mesa do CFO.
 *
 *   A assimetria não é descuido: NÃO EXISTE TIPO "SALÁRIO" na fila de
 *   aprovações. Salário não se pede, ele é da folha — e por isso a pílula dele
 *   não acompanhou a troca de fonte. Ver `TIPOS` em `shared/lib/premiacoes.ts`.
 *
 *   O PREÇO DISSO É QUE AS TRÊS PÍLULAS FALAM DE DOIS MOMENTOS. Antes as três
 *   eram parcelas do mesmo líquido; hoje duas delas são de dinheiro que nem
 *   entrou naquele líquido ainda. Quem for somá-las precisa ler isto primeiro.
 *
 * ⚠️ AS PARCELAS NÃO SOMAM O VALOR A EMITIR — e agora menos ainda.
 *   Já não somavam quando as três saíam da folha: o líquido é `base -
 *   adiantamentos - descontos + benefícios + diárias + comissão` (ver
 *   `computarFolha`), e VA, VT, prêmio, desconto de falta e adiantamento ficavam
 *   de fora das pílulas. Com diárias e comissão vindo da fila, a distância é
 *   maior: elas são de outro momento.
 *
 *   É por isso que a tela não escreve "total" nem "=" perto das pílulas, e é a
 *   mesma razão pela qual a folha mostra Benefícios, Reembolsos e Diárias lado
 *   a lado sem somá-las: prometer uma conta que não fecha faz quem confere
 *   procurar erro onde não há, e sem como saber qual parcela está errada.
 *
 *   PELO MESMO MOTIVO A FILA NÃO MEXE no valor pré-preenchido do campo "Valor
 *   da NF": ele continua sendo o líquido de `minha-nf`. Somar ali uma diária
 *   ainda não aprovada faria o prestador faturar dinheiro que a mesa pode negar.
 *
 * ⚠️ A ORDEM É A DO CONTRACHEQUE, não a alfabética: salário primeiro, que é o
 *   que a pessoa procura antes e o que varia menos.
 */

import { formatarBRL } from './lib'

/** Duas casas, arredondadas uma vez. */
function arred2(n: number): number {
  return Math.round(n * 100) / 100
}

/** A resposta de `GET /api/financeiro/minha-nf`, já conferida. */
export interface MinhaNf {
  competencia: string
  /** O líquido a emitir. Sempre > 0 — ver `lerMinhaNf`. */
  valor: number
  /**
   * O salário base da folha fechada. `null` = a API não mandou (janela de
   * deploy) ou mandou algo que não é número a receber. Não é o mesmo que zero:
   * zero é "não há salário registrado", e `null` é "não sei".
   *
   * A rota devolve também `diarias` e `comissao`, e esta interface NÃO as lê de
   * propósito: aquelas duas pílulas passaram a sair da fila de aprovações, e
   * manter o campo aqui seria deixar à mão uma segunda fonte para o mesmo
   * número — que é exatamente como duas telas passam a discordar.
   */
  salario: number | null
}

export type ChaveDaParcela = 'salario' | 'diarias' | 'comissao'

/**
 * As duas parcelas que a fila alimenta — `salario` fica fora por definição.
 *
 * Deriva de `ChaveDaParcela` com `Exclude`, e não é uma lista nova: assim o dia
 * em que uma quarta parcela entrar, o compilador obriga a decidir se ela vem da
 * fila ou da folha, em vez de deixar as duas listas divergirem caladas.
 */
type ChaveDaFila = Exclude<ChaveDaParcela, 'salario'>

export interface ParcelaDaNf {
  chave: ChaveDaParcela
  label: string
  valor: number
  /** O valor já em BRL, como a pílula o escreve. */
  texto: string
}

/**
 * Uma linha da fila da mesa do CFO, com só o que a soma precisa ver.
 *
 * Estrutural, e não `Premiacao`: a `Premiacao` tem trinta campos e nenhum outro
 * importa aqui. `tipo` e `status` ficam `string` porque esta função não manda
 * no catálogo — ela reconhece dois tipos e um status e ignora o resto, que é o
 * que a faz sobreviver a um tipo novo na fila.
 */
export interface LinhaDaFila {
  tipo: string
  status: string
  valor: number | null
  /** Quem RECEBE. Linha de equipe não tem, e por isso não entra em nota de ninguém. */
  beneficiario_id: string | null
}

const LABEL: Record<ChaveDaParcela, string> = {
  salario: 'Salário',
  diarias: 'Diárias',
  comissao: 'Comissão',
}

/**
 * Os tipos da fila que viram pílula, e em qual delas.
 *
 * Os outros cinco (`premiacao`, `reembolso`, `nota_fiscal`, `distrato`,
 * `compra`) ficam fora: reembolso é devolução de gasto e não contraprestação,
 * premiação e compra não são do prestador, a nota fiscal é o documento que esta
 * própria aba emite, e o distrato é da rescisão.
 */
const PARCELA_DO_TIPO: Record<string, ChaveDaFila> = {
  diaria: 'diarias',
  comissao: 'comissao',
}

/**
 * O ÚNICO STATUS QUE CONTA — o que ainda espera a mesa do CFO.
 *
 * `aprovada` e `paga` já viraram folha (a aprovação carimba
 * `competencia_folha`, e `computarFolha` soma por ela): contá-las aqui mostraria
 * duas vezes o mesmo dinheiro, uma na pílula e outra dentro do líquido.
 * `reprovada` não é dinheiro. E `aguardando_cro` / `aguardando_financeiro` são
 * etapas ANTES da mesa do CFO — elas ainda não chegaram à mesa.
 */
const STATUS_NA_FILA = 'aguardando_aprovacao'

/**
 * Quanto de diária e de comissão está aguardando pagamento PARA MIM.
 *
 * Zero, e não `null`, quando não há nada: a fila está na mão do cliente, então
 * "não houve" é resposta sabida — diferente do salário, que depende de uma rota
 * que pode não ter respondido. É essa diferença que faz as duas aparecerem
 * sempre, em R$ 0,00 quando vazias, enquanto o salário não sabido não aparece.
 */
function somarDaFila(
  fila: readonly LinhaDaFila[],
  meuId: string,
): Record<ChaveDaFila, number> {
  const soma = { diarias: 0, comissao: 0 }
  for (const l of fila) {
    if (l.status !== STATUS_NA_FILA) continue
    // A aba Histórico lista a fila INTEIRA, porque é o que a mesa
    // precisa ver. Aqui é a nota de uma pessoa só.
    if (l.beneficiario_id !== meuId) continue
    const chave = PARCELA_DO_TIPO[l.tipo]
    if (chave == null) continue
    // Prêmio sem valor em dinheiro grava `null`; o `+` cru daria NaN e a pílula
    // sumiria. Negativo ali seria desconto, e desconto não é parcela a receber.
    if (typeof l.valor !== 'number' || !Number.isFinite(l.valor) || l.valor < 0) continue
    soma[chave] += l.valor
  }
  // Arredonda UMA vez, no fim: somar centavos em float deixa 200.29999999999998.
  return { diarias: arred2(soma.diarias), comissao: arred2(soma.comissao) }
}

/**
 * Uma parcela que chegou do JSON, ou `null`.
 *
 * Recusa o que não é número a receber: `undefined` da API antiga, string,
 * `NaN`, infinito e negativo. Um negativo aqui seria desconto, e desconto não
 * é parcela desta lista — entra no líquido e fica explicado na folha.
 */
function parcela(bruto: unknown): number | null {
  if (typeof bruto !== 'number' || !Number.isFinite(bruto) || bruto < 0) return null
  return bruto
}

/**
 * Lê a resposta de `minha-nf`, tolerando a API antiga e a folha ainda aberta.
 *
 * Os três casos de `null` são os que a aba já tratava antes das pílulas: sem
 * folha fechada o servidor devolve nulos de propósito (a folha aberta ainda
 * muda, e número que muda depois da nota emitida é retrabalho), e um líquido
 * zerado ou negativo não é valor a emitir.
 */
export function lerMinhaNf(bruto: unknown): MinhaNf | null {
  if (bruto == null || typeof bruto !== 'object') return null
  const r = bruto as Record<string, unknown>
  if (typeof r.valor !== 'number' || !Number.isFinite(r.valor) || r.valor <= 0) return null
  if (typeof r.competencia !== 'string') return null
  return {
    competencia: r.competencia,
    valor: r.valor,
    salario: parcela(r.salario),
  }
}

/**
 * As parcelas que a tela mostra — sem as zeradas e sem as ausentes.
 *
 * `nf` ACEITA `null`, e isso é a mudança que a troca de fonte trouxe: antes,
 * sem folha fechada não havia pílula nenhuma, porque as três saíam dela. A fila
 * de aprovações não espera o fechamento — a diária lançada aguarda pagamento
 * desde o lançamento — então ela rende pílula sozinha, ao lado do aviso de que
 * o valor a emitir sai quando o RH fechar a folha.
 *
 * ZERO VIRA PÍLULA, e esta tela é a EXCEÇÃO da casa nisso — a fila do CFO
 * escreve '—' no prêmio sem valor em dinheiro, e aqui R$ 0,00 aparece.
 *
 * O motivo é o que estas três pílulas respondem: "de que é feito o que eu vou
 * emitir?". Com a linha ausente, "não houve diária neste mês" e "a tela não
 * sabe da diária" ficavam com a mesma cara — nenhuma linha — e quem está
 * conferindo o próprio faturamento precisa distinguir as duas. R$ 0,00 é como
 * se escreve a primeira.
 *
 * `null` CONTINUA SEM PÍLULA, pelo motivo oposto: ali o valor não é sabido, e
 * "Salário R$ 0,00" para quem tem salário seria uma afirmação falsa. Só o
 * salário pode ser `null` — diárias e comissão são sempre número, porque a fila
 * está na mão do cliente. Com a API antiga o salário não vem e sobram as duas.
 */
export function composicaoDaNf(
  nf: MinhaNf | null,
  fila: readonly LinhaDaFila[],
  meuId: string,
): ParcelaDaNf[] {
  const daFila = somarDaFila(fila, meuId)
  const valores: Record<ChaveDaParcela, number | null> = {
    salario: nf?.salario ?? null,
    diarias: daFila.diarias,
    comissao: daFila.comissao,
  }
  const ordem: ChaveDaParcela[] = ['salario', 'diarias', 'comissao']
  return ordem
    .map((chave) => ({ chave, valor: valores[chave] }))
    .filter((p): p is { chave: ChaveDaParcela; valor: number } => p.valor != null)
    .map(({ chave, valor }) => ({
      chave,
      label: LABEL[chave],
      valor,
      texto: formatarBRL(valor),
    }))
}
