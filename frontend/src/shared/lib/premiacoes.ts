/**
 * Regras de premiação — a aba "Premiações" de Destaques do mês e a fila de
 * aprovação do Financeiro leem daqui.
 *
 * O catálogo e o relógio das 48h existem TAMBÉM no backend
 * (`backend/src/modules/solicitacoes/solicitacoes.service.ts` e a cópia Deno).
 * A duplicação é o arranjo da casa para regra de negócio que precisa de teste:
 * o backend não tem suíte, então a versão testável mora aqui, e é esta que
 * documenta o comportamento. O mesmo vale para `descontoDeFaltas` no Financeiro.
 *
 * A autoridade continua sendo o backend: o valor gravado sai do catálogo DELE,
 * porque o navegador não escolhe quanto vale um prêmio.
 */

/** Os prêmios oferecidos, na ordem em que a tela os lista. */
export const PREMIOS = [
  { chave: 'pix_100', label: 'PIX R$ 100', valor: 100 },
  { chave: 'pix_200', label: 'PIX R$ 200', valor: 200 },
  { chave: 'pix_250', label: 'PIX R$ 250', valor: 250 },
  { chave: 'pix_500', label: 'PIX R$ 500', valor: 500 },
  { chave: 'spa_day', label: 'Spa Day', valor: null },
  { chave: 'voucher_ricco', label: 'Voucher Ricco', valor: null },
  { chave: 'voucher_soho', label: 'Voucher Soho', valor: null },
  { chave: 'outro', label: 'Outro prêmio', valor: null },
] as const

export type ChavePremio = (typeof PREMIOS)[number]['chave']

/**
 * O valor em reais do prêmio, ou null quando ele não se mede assim.
 *
 * `null` não é `0`: zero afirmaria que a empresa gastou nada com um Spa Day.
 */
export function valorDoPremio(chave: string): number | null {
  return PREMIOS.find((p) => p.chave === chave)?.valor ?? null
}

/**
 * O nome do prêmio para exibir. 'outro' mostra o texto que o líder digitou;
 * qualquer outra chave manda no catálogo, mesmo que a linha traga um
 * `motivo_outro` sobrando de uma edição antiga.
 *
 * Chave desconhecida devolve a própria chave — some da tela é pior do que
 * aparecer feio, e é o único aviso de que o catálogo mudou sem migração.
 */
export function nomeDoPremio(chave: string, outro: string | null): string {
  if (chave === 'outro') return outro ?? 'Outro prêmio'
  return PREMIOS.find((p) => p.chave === chave)?.label ?? chave
}

export const STATUS = [
  /**
   * Só da COMPRA (0092, 0122): a espera pela decisão do Financeiro ou do CFO.
   * Desde a 0122 é dali que ela sai decidida — não há etapa na mesa depois.
   */
  'aguardando_financeiro',
  /** Só da DIÁRIA DE EVENTO (0099): a etapa do CRO, antes da mesa do CFO. */
  'aguardando_cro',
  'aguardando_aprovacao',
  'aprovada',
  'reprovada',
  'recebida',
  'paga',
] as const
export type Status = (typeof STATUS)[number]

export const STATUS_LABEL: Record<Status, string> = {
  aguardando_financeiro: 'Aguardando o Financeiro',
  aguardando_cro: 'Aguardando aprovação do CRO',
  aguardando_aprovacao: 'Aguardando aprovação',
  aprovada: 'Aprovada',
  reprovada: 'Reprovada',
  recebida: 'Recebida',
  paga: 'Pago',
}

/**
 * Classe do chip de status. Três reaproveitam a paleta de `.tp` já usada em
 * Folgas; `reprovada` e `paga` são as que precisaram de cor nova (o portal não
 * tinha chip vermelho nem verde-azulado — os de Folgas descrevem tipos, não
 * veredictos).
 */
export const STATUS_CLASSE: Record<Status, string> = {
  // A mesma cor da espera na mesa: para quem pediu, as duas são "ainda não".
  aguardando_financeiro: 'liberacao',
  aguardando_cro: 'liberacao',
  aguardando_aprovacao: 'liberacao',
  aprovada: 'folga',
  reprovada: 'reprovada',
  recebida: 'recesso',
  paga: 'paga',
}

/**
 * O rótulo do status NESTE tipo de solicitação.
 *
 * Existe por causa da nota fiscal, que deixou de passar pela mesa do CFO: ela
 * nasce `aguardando_aprovacao` como todas as outras, mas ninguém a aprova — o
 * Financeiro registra o pagamento e pronto. Chamar isso de "Aguardando
 * aprovação" na tabela prometeria uma etapa que não existe mais, então ali o
 * mesmo valor do banco se lê "Aguardando".
 *
 * É rótulo, e SÓ rótulo: o valor gravado continua sendo um só, e nenhuma
 * decisão de código olha para o texto.
 */
export function rotuloDoStatus(status: Status, tipo?: Tipo): string {
  if (tipo === 'nota_fiscal' && status === 'aguardando_aprovacao') return 'Aguardando'
  // Na diária a mesa tem nome: com a etapa do CRO antes dela (0099), "Aguardando
  // aprovação" não diria de QUEM — e as duas esperas ficariam iguais na tabela.
  if (tipo === 'diaria' && status === 'aguardando_aprovacao') return 'Aguardando aprovação do CFO'
  /*
   * NA COMISSÃO o estado inicial se lê "Em aberto" (0108).
   *
   * É o nome que o pedido dá à primeira das três opções do menu de aprovação, e
   * ele diz mais do que "Aguardando aprovação" numa tabela em que TODAS as
   * linhas nascem aguardando: o que a pessoa procura ali é o que ainda não foi
   * decidido, e "em aberto" é como ela chama isso. Rótulo, e só rótulo — o
   * valor gravado continua sendo `aguardando_aprovacao`.
   */
  if (tipo === 'comissao' && status === 'aguardando_aprovacao') return 'Em aberto'
  return STATUS_LABEL[status]
}

export const TIPOS = [
  'premiacao',
  'reembolso',
  'diaria',
  'nota_fiscal',
  'distrato',
  'compra',
  /**
   * 0108 — a comissão criada À MÃO, que só entra na folha depois de aprovada.
   *
   * NÃO confundir com `comissao_itens`, a planilha importada: aquela cai na
   * folha no instante do upload, sem decisão nenhuma, e continua lá para o
   * histórico. As duas somam na mesma coluna "Comissão" da folha.
   */
  'comissao',
] as const
export type Tipo = (typeof TIPOS)[number]

export const TIPO_LABEL: Record<Tipo, string> = {
  premiacao: 'Premiação',
  reembolso: 'Reembolso',
  diaria: 'Diária',
  nota_fiscal: 'Nota fiscal',
  distrato: 'Distrato',
  compra: 'Compra',
  comissao: 'Comissão',
}

/**
 * AS DUAS MODALIDADES DA COMPRA (migration 0122).
 *
 * 'solicitacao' — o pedido da 0092: o item e a quantidade, sem preço. Quem pede
 *                 não sabe quanto custa, e inventar um número seria pior do que
 *                 não ter nenhum;
 * 'pagamento'   — a compra JÁ FEITA, com o valor e a NOTA FISCAL anexada. Não é
 *                 pedido: é prestação de contas de quem comprou e pagou.
 *
 * As duas nascem na triagem do Financeiro e do CFO: quem decide é quem confere,
 * e um registro que nascesse aprovado seria a pessoa aprovando a própria
 * despesa.
 *
 * A LISTA É A ORDEM DA TELA — o pedido primeiro, porque é o caso comum.
 */
export const MODALIDADES_DE_COMPRA = [
  {
    chave: 'solicitacao',
    label: 'Solicitar compra',
    hint: 'pedir algo que ainda não foi comprado',
  },
  {
    chave: 'pagamento',
    label: 'Anexar pagamento',
    hint: 'já comprei — incluir nota fiscal',
  },
] as const

export type ModalidadeDeCompra = (typeof MODALIDADES_DE_COMPRA)[number]['chave']

/** Como cada modalidade se chama na TABELA, onde não há espaço para a frase. */
export const MODALIDADE_COMPRA_LABEL: Record<ModalidadeDeCompra, string> = {
  solicitacao: 'Solicitação',
  pagamento: 'Pagamento com NF',
}

/**
 * A modalidade de uma compra já gravada, com NULL lido como 'solicitacao'.
 *
 * NULL é a linha anterior à 0122 — e a criada na janela de deploy em que o
 * banco já tinha a coluna e a edge function ainda não a gravava. Lê-la como
 * 'pagamento' faria a tela prometer uma nota fiscal que não existe, e oferecer
 * um botão de baixar que devolveria 404.
 *
 * Par de `modalidadeDaCompra` no service (as duas cópias). Aqui é a versão
 * testável, como o catálogo de prêmios e o relógio das 48h.
 */
export function modalidadeDaCompra(s: { modalidade?: string | null }): ModalidadeDeCompra {
  return s.modalidade === 'pagamento' ? 'pagamento' : 'solicitacao'
}

/** Os quatro tipos de nota fiscal do §6. */
export const TIPOS_NF = [
  { chave: 'servico_mensal', label: 'Prestação de serviço mensal' },
  { chave: 'diaria', label: 'Diária' },
  { chave: 'comissao', label: 'Comissão' },
  { chave: 'demais', label: 'Demais' },
] as const

/**
 * Espelha a tabela `solicitacoes_financeiras` (0056 + 0057).
 *
 * O nome ficou de quando só havia premiação. Mantido porque renomear atinge
 * quatro telas e dois arquivos de teste sem mudar uma linha de comportamento —
 * mas o tipo descreve as TRÊS solicitações, e os campos específicos de cada uma
 * são anuláveis por isso.
 */
export interface Premiacao {
  id: string
  tipo: Tipo
  solicitante_id: string
  beneficiario_id: string | null
  equipe: string | null
  setor: string | null
  valor: number | null
  /** A chave do prêmio. A coluna se chama `motivo` porque é o mesmo slot em todos os tipos. */
  motivo: string
  motivo_outro: string | null
  observacao: string | null
  status: Status
  prazo_em: string
  decidido_por: string | null
  decidido_em: string | null
  justificativa_decisao: string | null
  recebida_por: string | null
  recebida_em: string | null
  created_at: string
  /**
   * O dia do FATO, que não é o dia do pedido. Na diária é o dia trabalhado; no
   * distrato é a data de saída, copiada de `desligamentos` pelo servidor.
   */
  data_ocorrencia: string | null
  /** Distrato: o vencimento em DIAS CORRIDOS contados da saída. */
  vencimento_dias: number | null
  /**
   * Distrato: a data em que o valor vence — coluna GERADA no banco (0080).
   *
   * Não confundir com `prazo_em`, que é o relógio das 48h que o CFO tem para
   * DECIDIR e vale para todos os tipos. Este é quando o dinheiro vence.
   */
  vencimento_em: string | null
  /** Diária: lideranca | producao | limpeza — a linha da tabela de valores. */
  categoria: string | null
  /** Diária: interno_dia_util | externo_ou_fds | viagem. */
  contexto: string | null
  /**
   * Diária de EVENTO (0099) — marcada por quem pediu. Passa pelo CRO
   * ('aguardando_cro') antes da mesa do CFO. Opcional porque só a diária tem.
   */
  evento?: boolean
  meia_diaria?: boolean
  /** Quem aprovou a etapa do CRO, e quando. Quem aprovou aqui não decide a do CFO. */
  aprovada_cro_por?: string | null
  aprovada_cro_em?: string | null
  /** Reembolso: o anexo no bucket privado. O caminho não é URL — ver §6 da ARCHITECTURE. */
  comprovante_path: string | null
  comprovante_nome: string | null
  /**
   * TODOS os anexos (0104) — o reembolso aceita quantos forem.
   *
   * Opcional porque ficha antiga e nota fiscal têm só o par acima; quem lê usa
   * `anexosDoComprovante`, que resolve as duas formas num lugar só.
   */
  comprovantes?: AnexoComprovante[] | null
  /**
   * O COMPROVANTE DE QUE O PAGAMENTO SAIU (0107) — outra coisa, e de outra mão.
   *
   * `comprovantes`, acima, é a DESPESA: a nota que o líder anexa ao PEDIR, e que
   * a mesa lê para decidir. Esta é a EXECUÇÃO: o recibo que o RH ou o Financeiro
   * anexa DEPOIS de aprovado, na aba "Comprovantes de pagamento". Na mesma
   * lista, o botão "Baixar N arquivos" da aba de Reembolsos passaria a entregar
   * o recibo do banco junto com os da despesa.
   *
   * Opcional porque linha antiga não tem a coluna; quem lê usa
   * `anexosDoPagamento`.
   */
  comprovantes_pagamento?: AnexoComprovante[] | null
  /** Em que folha o valor aprovado entra. NULL até a decisão. */
  competencia_folha: string | null
  /** Compra (0092): quantas unidades. O item em si vem em `observacao`. */
  quantidade?: number | null
  /**
   * Compra (0122): 'solicitacao' (o pedido) ou 'pagamento' (a compra já feita,
   * com valor e nota fiscal). Opcional porque só a compra tem — e numa compra
   * NULL se lê 'solicitacao'. Quem lê usa `modalidadeDaCompra`.
   */
  modalidade?: string | null
  /**
   * Compra: quando a triagem decidiu comprar ("Compramos"). NULL enquanto espera
   * decisão — e numa compra RECUSADA, NULL diz que ela parou na triagem. É o que
   * a aba Aprovações usa para não mostrá-la (ver `chegouAMesa`).
   */
  aceita_em?: string | null
  aceita_por?: string | null
  /**
   * EXCLUSÃO LÓGICA — quando e por quem (migration 0077). NULL = viva.
   *
   * A linha não é apagada porque não PODE ser: `solicitacoes_eventos` tem
   * cascade daqui e uma trigger que recusa qualquer DELETE, inclusive do
   * service_role (§15 — "nenhuma alteração relevante deverá apagar o histórico
   * anterior"). Excluída, ela some das leituras pela própria policy da 0056, e
   * a trilha continua de pé para quem precisar auditar quem excluiu o quê.
   */
  excluida_em: string | null
  excluida_por: string | null
}

/**
 * Um anexo já gravado: a key do bucket privado e o nome original de quem enviou.
 * O mesmo par que o service grava — `path` NÃO é URL (§6 da ARCHITECTURE).
 */
export interface AnexoComprovante {
  path: string
  nome: string
}

/**
 * OS ANEXOS DE UMA SOLICITAÇÃO, nas duas formas que o banco guarda.
 *
 * `comprovantes` (0104) é a lista; `comprovante_path`/`comprovante_nome` são o
 * anexo único de antes dela — e seguem sendo os da NOTA FISCAL, que é de um
 * arquivo só. Espelha `anexosDaSolicitacao` do service, e por um motivo que não
 * é simetria: é ESTA função que decide quantos botões a tabela desenha, e a de
 * lá, qual arquivo a signed URL abre. As duas precisam contar a mesma lista, na
 * mesma ordem, senão "Abrir 2" abre o terceiro recibo.
 */
export function anexosDoComprovante(s: Premiacao): AnexoComprovante[] {
  if (Array.isArray(s.comprovantes) && s.comprovantes.length > 0) return s.comprovantes
  if (s.comprovante_path == null) return []
  return [{ path: s.comprovante_path, nome: s.comprovante_nome ?? 'comprovante' }]
}

/**
 * OS COMPROVANTES DO PAGAMENTO (0107) — sempre um array, nunca `undefined`.
 *
 * Gêmea de `anexosDoComprovante`, e SEM o fallback nas colunas antigas: aquelas
 * são da DESPESA, e herdá-las aqui faria todo reembolso aparecer na aba
 * "Comprovantes de pagamento" como já comprovado — com o arquivo errado, e sem
 * ninguém ter anexado nada.
 *
 * Espelha `anexosDoPagamento` do service, e pelo mesmo motivo do par anterior:
 * é ESTA função que decide quantos botões a tabela desenha, e a de lá, qual
 * arquivo a signed URL abre. As duas precisam contar a mesma lista, na mesma
 * ordem, senão "Baixar 2" entrega o terceiro recibo.
 */
export function anexosDoPagamento(s: Premiacao): AnexoComprovante[] {
  return Array.isArray(s.comprovantes_pagamento) ? s.comprovantes_pagamento : []
}

export type SituacaoPrazo = 'no_prazo' | 'vencendo' | 'expirada'

/**
 * Quantas horas antes do fim o pedido passa a ser "vencendo".
 *
 * Um quarto das 48h. O número não vem do pedido — a §16 só diz "solicitação
 * próxima do vencimento" — e é aqui que ele fica, num lugar só, para a tela e o
 * painel Início nunca discordarem sobre o que é urgente.
 */
export const HORAS_DE_ALERTA = 12

/**
 * Em que ponto do prazo de 48h a solicitação está.
 *
 * As duas fronteiras pertencem ao lado mais urgente de propósito: exatamente
 * 12h restantes já é 'vencendo', e o instante exato do prazo já é 'expirada'.
 * Uma faixa neutra na virada só produziria o minuto em que a tela não sabe
 * dizer em que pé está o pedido.
 */
export function situacaoDoPrazo(prazoEm: string, agora: Date = new Date()): SituacaoPrazo {
  const restamMs = new Date(prazoEm).getTime() - agora.getTime()
  if (restamMs <= 0) return 'expirada'
  if (restamMs <= HORAS_DE_ALERTA * 3600000) return 'vencendo'
  return 'no_prazo'
}

/**
 * A contagem do prazo, sempre EM HORAS.
 *
 * O prazo inteiro tem 48h, então dizer "faltam 2 dias" arredondaria para fora a
 * única unidade que interessa a quem precisa assinar hoje. É a razão de esta
 * função existir ao lado de `textoDoPrazo` (em lib.ts), que conta dias porque
 * mede o mês inteiro dos destaques.
 */
export function textoDoPrazoDeDecisao(prazoEm: string, agora: Date = new Date()): string {
  const restamMs = new Date(prazoEm).getTime() - agora.getTime()
  if (restamMs <= 0) {
    const atraso = Math.max(1, Math.floor(-restamMs / 3600000))
    return `atrasada há ${atraso}h`
  }
  const horas = Math.floor(restamMs / 3600000)
  return horas < 1 ? 'falta menos de 1h' : `faltam ${horas}h`
}

/**
 * O relógio vale para esta solicitação?
 *
 * Só enquanto ela espera decisão. Depois de decidida, seguir pintando de
 * vermelho uma premiação que foi aprovada com atraso confundiria "o CFO
 * demorou" com "alguém ainda precisa agir" — e só o segundo é acionável.
 */
export function ehPrazoDeDecisao(status: Status): boolean {
  return status === 'aguardando_aprovacao'
}
