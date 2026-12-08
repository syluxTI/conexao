/**
 * AS DUAS ETAPAS DO ADIANTAMENTO (28/10/2026).
 *
 * O pedido nasce na mesa do CFO e termina na do Financeiro, que é quem paga:
 *
 *   aguardando_cfo ──aprova──► aprovado_para_pagamento ──aprova (com a data)──► paga
 *         │                              │
 *      reprova                        reprova
 *         ▼                              ▼
 *      recusado                       recusado ──o Financeiro aprova (com a data)──► paga
 *
 * ERAM TRÊS (0127): o CRO assinava primeiro. Pedido de 28/10/2026 o tirou do
 * fluxo — ele continua LENDO a fila, mas não tem ação nenhuma nela. A coluna
 * `aprovado_cro_*` fica no banco como trilha do que já foi assinado; nada novo
 * a preenche.
 *
 * CADA ETAPA TEM UM DECISOR, e os dois são pessoas diferentes de propósito: é
 * o que faz a segunda assinatura valer alguma coisa. Depois de decidir, o CFO
 * perde a linha de vista: aprovou ou reprovou, o status vira leitura para ele.
 *
 * O FINANCEIRO MEXE NO FIM — por ele, e só por ele (28/10/2026, segundo
 * pedido): a paga volta a reprovada, e a reprovada DEPOIS do CFO volta a paga.
 * A reprovada pelo CFO não: faltaria a assinatura dele, e o caminho de volta
 * dela é `retroceder`, pela rota.
 *
 * O LEGADO `agendado` LÊ "Pagar" E É A MESA DO FINANCEIRO. No fluxo de antes
 * das etapas, "agendar" era a liberação do CFO com a data: a 0130 carimba
 * essas linhas com a assinatura dele, e elas esperam o Financeiro marcar
 * "Pago" como qualquer `aprovado_para_pagamento`. ⚠️ Na FOLHA elas continuam
 * descontando (`classificarNaFolha`): o dinheiro dessas linhas já saiu, e o
 * rótulo novo não muda isso.
 *
 * ⚠️ A REGRA EXISTE EM TRÊS LUGARES: aqui, em `backend/src` e em
 *    `supabase/functions/api`. Os dois últimos é que gravam; este é o testável,
 *    o mesmo arranjo do catálogo de prêmios e do relógio das 48h. Mudou a
 *    regra, mudou nos três.
 *
 * ⚠️ MÓDULO PURO, sem import nenhum. É o que deixa a suíte exercitar a máquina
 *    sem subir tela nem servidor — e o que impede alguém de pendurar aqui uma
 *    consulta ao Supabase.
 */

/** As etapas em que um pedido ESPERA decisão, na ordem em que ele as percorre. */
export const ETAPAS = ['aguardando_cfo', 'aprovado_para_pagamento'] as const
export type Etapa = (typeof ETAPAS)[number]

/**
 * Todo status que a coluna aceita.
 *
 * `aguardando_cro`, `solicitado` e `agendado` são LEGADO, e continuam aqui por
 * motivos diferentes:
 *
 * · `aguardando_cro` (0127) e `solicitado` (antes dela) porque a migration roda
 *   ANTES do deploy das edge functions (`deploy-supabase.yml`), e nessa janela
 *   a função antiga ainda grava o valor velho. Fora do `check`, o Postgres
 *   recusaria a escrita e o pedido morreria na tela de quem está pedindo. A
 *   migration converte as linhas existentes; `etapaDe` lê as que escaparem
 *   pela janela como a mesa do CFO — que é onde todo pedido nasce agora.
 *
 * · `agendado` porque ele carrega `data_pagamento` e `competencia_desconto` — é
 *   dinheiro já liberado, que a folha desconta. Reescrevê-lo como `paga` diria
 *   que um agendamento para o mês que vem já foi pago.
 */
export const STATUS_ADIANTAMENTO = [
  ...ETAPAS,
  'paga',
  'recusado',
  'aguardando_cro',
  'solicitado',
  'agendado',
] as const
export type StatusAdiantamento = (typeof STATUS_ADIANTAMENTO)[number]

/** Quem assina cada etapa. */
export type Decisor = 'cfo' | 'financeiro'

const DECISOR: Record<Etapa, Decisor> = {
  aguardando_cfo: 'cfo',
  aprovado_para_pagamento: 'financeiro',
}

export function decisorDaEtapa(etapa: Etapa): Decisor {
  return DECISOR[etapa]
}

/** O status seguinte quando a etapa é aprovada. A última leva a `paga`. */
export function aposAprovar(etapa: Etapa): Etapa | 'paga' {
  if (etapa === 'aguardando_cfo') return 'aprovado_para_pagamento'
  return 'paga'
}

/**
 * A etapa de um status, ou null se ele não espera decisão.
 *
 * `aguardando_cro` e `solicitado` (legado) são lidos como a mesa do CFO: é o
 * mesmo estado — "ninguém decidiu ainda" —, e devolver null para eles deixaria
 * a linha sem botão em tela nenhuma, parada para sempre.
 */
export function etapaDe(status: string): Etapa | null {
  if (status === 'solicitado' || status === 'aguardando_cro') return 'aguardando_cfo'
  // O legado `agendado` espera o Financeiro marcar "Pago" — ver o cabeçalho.
  if (status === 'agendado') return 'aprovado_para_pagamento'
  return (ETAPAS as readonly string[]).includes(status) ? (status as Etapa) : null
}

/** O que a tela e o servidor sabem de quem está decidindo. */
export interface QuemDecide {
  papel: string
  funcao: string | null
}

/**
 * Esta pessoa pode decidir ESTA etapa?
 *
 * ⚠️ É AQUI QUE AS ETAPAS SE SEPARAM, e não na guarda de rota.
 *
 * A 0101 deu à função `financeiro` todos os acessos do CFO, e um teste de
 * propriedade (`financeiro-com-acesso-do-cfo.test.ts`) exige que TODA guarda de
 * rota aberta a `aprovador_financeiro` abra também a `financeiro`. Separar os
 * dois na rota deixaria aquele teste vermelho e romperia uma regra que vale no
 * portal inteiro; separar aqui mantém as duas coisas de pé — a rota admite os
 * dois decisores, e esta função diz qual etapa é de quem. É o mesmo arranjo do
 * `podeDecidir` das requisições de vaga.
 *
 * Sem isso o Financeiro aprovaria a etapa do CFO e em seguida a própria,
 * levando um pedido de `aguardando_cfo` até `paga` sozinho — que é exatamente o
 * que duas etapas existem para impedir.
 *
 * O PAPEL `cfo` NÃO DECIDE: o decisor da primeira etapa é a FUNÇÃO
 * `aprovador_financeiro`. `cfo` é o papel do C-Level inteiro, e o C-Level
 * inteiro não assina pagamento — a mesma distinção que `types.ts` descreve.
 *
 * O PAPEL `rh` TAMBÉM NÃO, e a função `aprovador_cro` MENOS AINDA (28/10/2026):
 * o CRO saiu do fluxo e não tem ação nenhuma na fila.
 */
export function podeDecidir(etapa: Etapa, quem: QuemDecide): boolean {
  switch (decisorDaEtapa(etapa)) {
    case 'cfo':
      return quem.funcao === 'aprovador_financeiro'
    case 'financeiro':
      return quem.funcao === 'financeiro'
  }
}

/**
 * A etapa de onde a linha foi recusada — para onde `retroceder` a devolve.
 *
 * Sai do CARIMBO do CFO, e não de uma coluna `status_anterior`: o carimbo
 * existe de qualquer forma, para a trilha de quem aprovou o quê, e derivar dele
 * não tem como divergir do que de fato aconteceu. Uma coluna a mais seria um
 * segundo lugar onde a verdade pode estar errada.
 *
 * O carimbo do CRO não entra na conta: a mesa dele não existe mais, e uma
 * linha com ele e sem o do CFO continua esperando o CFO.
 */
export function etapaAntesDaRecusa(a: { aprovado_cfo_em: string | null }): Etapa {
  if (a.aprovado_cfo_em != null) return 'aprovado_para_pagamento'
  return 'aguardando_cfo'
}

/**
 * Pode devolver esta linha à etapa anterior?
 *
 * SÓ A RECUSADA, e por três papéis — RH, CFO e Financeiro. É o arranjo mais
 * permissivo de propósito: quem recusou pode estar de férias, e uma fila que
 * só o autor da recusa destrava fica parada esperando uma pessoa. O CRO saiu
 * da lista com o fluxo (28/10/2026).
 *
 * A PAGA NÃO VOLTA. Retroceder desfaz uma decisão que não tirou dinheiro de
 * lugar nenhum; desfazer um pagamento é outro assunto, e passaria pela folha.
 */
export function podeRetroceder(status: string, quem: QuemDecide): boolean {
  if (status !== 'recusado') return false
  if (quem.papel === 'rh') return true
  return quem.funcao === 'aprovador_financeiro' || quem.funcao === 'financeiro'
}

/**
 * A LINHA, do ponto de vista de quem decide o que o menu oferece.
 *
 * Só o status e o carimbo do CFO: é tudo de que a regra precisa, e manter a
 * assinatura mínima é o que deixa o service passar a linha do banco e a tela
 * passar o `Adiantamento` sem nenhum dos dois ter de se converter.
 */
export interface LinhaDoAdiantamento {
  status: string
  /**
   * ⚠️ OPCIONAL, e não por descuido. Nem toda consulta traz o carimbo — a
   *    lista "Meus adiantamentos" não o seleciona. Carimbo AUSENTE conta como
   *    carimbo VAZIO, que é o lado seguro: sem prova de assinatura do CFO, a
   *    reprovada não volta a ser aprovável.
   */
  aprovado_cfo_em?: string | null
}

/**
 * O que o menu da CÉLULA DE STATUS pode oferecer.
 *
 * `aprovar`/`recusar` são a decisão da etapa, do decisor dela. As duas
 * `marcar_*` são o Financeiro mexendo no FIM — não são apelido das primeiras:
 * não andam etapa, corrigem o fim. Na tela elas se chamam "Aprovar" e
 * "Reprovar" como as outras, porque para quem clica é a mesma decisão; o que
 * muda é a rota.
 */
export type AcaoDeStatus =
  | 'aprovar'
  | 'recusar'
  | 'marcar_paga'
  | 'marcar_recusado'
  /**
   * As duas ações do RH (06/11/2026), nomeadas pelo DESTINO: "voltar" para a
   * mesa do CFO e "voltar" para Pagar. Só `acoesDoRh` as devolve — para quem
   * segue a régua, a volta é o retroceder, uma etapa por vez.
   */
  | 'voltar_cfo'
  | 'voltar_pagar'

/**
 * O Financeiro pode alternar o status FINAL desta linha entre pago e reprovado?
 *
 * Pedido de 28/10/2026: "o financeiro pode mudar o estado do status mesmo após
 * aprovado", e a reprovada "pode mudar para aprovado quando quiser, somente
 * pelo perfil financeiro". Só ele: o CFO perde a linha de vista depois de
 * decidir, e o RH e o C-Level acompanham sem mexer.
 *
 * ⚠️ É UMA TRAVA DE DINHEIRO, e o carimbo do CFO é ela. A linha reprovada
 *    pelo CFO não tem o carimbo dele: promovê-la a `paga` daria o adiantamento
 *    sem a assinatura que a primeira etapa existe para exigir. Só a reprovada
 *    DEPOIS do CFO — a do próprio Financeiro — tem a assinatura de cima já
 *    dada. O caminho de volta da outra é `retroceder`, pela rota. A paga já
 *    passou pelo CFO por definição, então dela sempre se volta.
 */
export function podeAlternarStatusFinal(a: LinhaDoAdiantamento, quem: QuemDecide): boolean {
  if (quem.funcao !== 'financeiro') return false
  if (a.status === 'paga') return true
  if (a.status !== 'recusado') return false
  // Carimbo ausente vira null de propósito: ver `LinhaDoAdiantamento`.
  return etapaAntesDaRecusa({ aprovado_cfo_em: a.aprovado_cfo_em ?? null }) === 'aprovado_para_pagamento'
}

/**
 * O que o menu da célula de Status oferece a quem está olhando — e só isso.
 *
 * LISTA VAZIA É A RESPOSTA MAIS COMUM, e a tela tem de honrá-la: sem opção, a
 * célula continua sendo o chip de leitura, sem botão e sem cursor de clique.
 * Célula clicável que abre menu vazio promete uma decisão que o servidor
 * recusa com 403. O RH, o C-Level e o CRO caem sempre aqui.
 *
 * As duas famílias não se misturam: a linha ou está numa etapa (e aí quem
 * decide é o decisor dela) ou já terminou (e aí quem mexe é o Financeiro, e
 * o menu só oferece o outro lado).
 */
/**
 * O RH MANDA EM QUALQUER STATUS, A QUALQUER MOMENTO — pedido do dono do
 * sistema (06/11/2026), para toda tabela do módulo Financeiro.
 *
 * É a exceção à régua inteira deste arquivo: `podeDecidir` diz de quem é a
 * etapa, `podeAlternarStatusFinal` diz quem mexe no fim, e o RH não é dono de
 * nenhuma — ele entra por aqui, antes das duas. A régua continua valendo para
 * CFO, Financeiro, C-Level e CRO; o que muda é que o RH deixa de ser leitor.
 *
 * Quem grava é o servidor (`definirStatusComoRh` e irmãs), que tem o mesmo
 * desvio: a tela só oferece o que ele aceita.
 */
export function mandaEmQualquerStatus(quem: QuemDecide): boolean {
  return quem.papel === 'rh'
}

/** Cada estado canônico e a ação que LEVA até ele. */
const ACAO_PARA_O_ALVO: ReadonlyArray<readonly [Etapa | 'paga' | 'recusado', AcaoDeStatus]> = [
  ['aguardando_cfo', 'voltar_cfo'],
  ['aprovado_para_pagamento', 'voltar_pagar'],
  ['paga', 'marcar_paga'],
  ['recusado', 'marcar_recusado'],
]

/**
 * O estado canônico da linha: o legado (`solicitado`, `aguardando_cro`,
 * `agendado`) lido como a etapa que ele significa.
 */
function estadoCanonico(status: string): Etapa | 'paga' | 'recusado' {
  return etapaDe(status) ?? (status === 'paga' ? 'paga' : 'recusado')
}

/**
 * As ações do RH: os três OUTROS estados da linha, nomeados pelo destino.
 *
 * "Aprovar" e "Reprovar" ficam de fora de propósito — "aprovar" quer dizer
 * coisas diferentes conforme a etapa, e um menu que oferece todos os destinos
 * de uma vez precisa chamar cada um pelo nome.
 */
export function acoesDoRh(a: LinhaDoAdiantamento): AcaoDeStatus[] {
  const atual = estadoCanonico(a.status)
  return ACAO_PARA_O_ALVO.filter(([alvo]) => alvo !== atual).map(([, acao]) => acao)
}

/** O status em que a linha FICA depois da ação — o que o PATCH manda. */
export function statusAlvoDoAdiantamento(
  acao: AcaoDeStatus,
  a: LinhaDoAdiantamento,
): Etapa | 'paga' | 'recusado' {
  switch (acao) {
    case 'aprovar':
      return aposAprovar(etapaDe(a.status) ?? 'aguardando_cfo')
    case 'recusar':
    case 'marcar_recusado':
      return 'recusado'
    case 'marcar_paga':
      return 'paga'
    case 'voltar_cfo':
      return 'aguardando_cfo'
    case 'voltar_pagar':
      return 'aprovado_para_pagamento'
  }
}

export function opcoesDeStatus(a: LinhaDoAdiantamento, quem: QuemDecide): AcaoDeStatus[] {
  if (mandaEmQualquerStatus(quem)) return acoesDoRh(a)
  const etapa = etapaDe(a.status)
  if (etapa != null) return podeDecidir(etapa, quem) ? ['aprovar', 'recusar'] : []
  if (!podeAlternarStatusFinal(a, quem)) return []
  return a.status === 'paga' ? ['marcar_recusado'] : ['marcar_paga']
}

/**
 * O que a folha faz com este adiantamento na competência que está sendo fechada.
 *
 * - 'desconta': liberado, com a competência de desconto igual à da folha.
 * - 'pendente': ainda numa das etapas. NÃO entra na conta — descontar antes
 *   da decisão erra a favor da empresa —, mas aparece na linha, porque quem
 *   fecha a folha precisa saber que existe.
 * - 'fora': recusado, liberado para outro mês, ou liberado sem competência.
 *
 * ⚠️ STATUS DESCONHECIDO CAI EM 'fora' de propósito: se um estado novo nascer
 *    amanhã, o padrão seguro é não mexer no dinheiro de ninguém. Foi essa
 *    cláusula que impediu a mudança para etapas de virar um bug de dinheiro —
 *    e é por isso que `paga` precisou ENTRAR nesta lista à mão.
 */
export function classificarNaFolha(
  a: { status: string; competencia_desconto: string | null },
  competencia: string,
): 'desconta' | 'pendente' | 'fora' {
  /*
   * ⚠️ `agendado` ANTES de `etapaDe`, e a ordem é a regra. Desde 28/10 ele lê
   *    "Pagar" e é a mesa do Financeiro (`etapaDe` o devolve como etapa) — mas
   *    é dinheiro que JÁ SAIU, de antes das etapas, e a folha continua
   *    descontando. Deixá-lo cair em 'pendente' pararia o desconto de todo
   *    adiantamento antigo, sem erro e sem log.
   */
  if (a.status === 'paga' || a.status === 'agendado') {
    return a.competencia_desconto === competencia ? 'desconta' : 'fora'
  }
  if (etapaDe(a.status) != null) return 'pendente'
  return 'fora'
}

/**
 * O NOME DE CADA ETAPA NA TELA — o vocabulário do pedido de 28/10/2026:
 * "Aguardando CFO", "Pagar", "Pago", "Reprovado".
 *
 * As duas esperas dizem DE QUEM elas são. "Aguardando aprovação" numa fila de
 * duas etapas não diria nada: quem olha quer saber em qual mesa o pedido está
 * parado — a mesma razão que fez a diária de evento nomear a mesa do CFO.
 *
 * ⚠️ `aguardando_cro` e `solicitado` LEEM "Aguardando CFO", de propósito. Os
 *    dois são legado que `etapaDe` trata como a mesa do CFO — é ela que vai
 *    decidir —, e um chip dizendo "Aguardando o CRO" com um menu de Aprovar
 *    para o CFO faria quem olha procurar uma mesa que não existe mais.
 *
 * MORAVA EM `modules/financeiro/lib.ts` até 04/11/2026; veio para cá com a
 * máquina, porque o chip (`shared/components/StatusDoAdiantamento`) precisa
 * dos dois e a aba Premiações os usa de outro módulo. A `lib.ts` reexporta.
 */
export const STATUS_LABEL: Record<StatusAdiantamento, string> = {
  aguardando_cfo: 'Aguardando CFO',
  aprovado_para_pagamento: 'Pagar',
  paga: 'Pago',
  recusado: 'Reprovado',
  aguardando_cro: 'Aguardando CFO',
  solicitado: 'Aguardando CFO',
  // "Pagar" também (28/10/2026): o legado `agendado` é a mesa do Financeiro,
  // que marca "Pago". Na folha ele segue descontando — ver `classificarNaFolha`.
  agendado: 'Pagar',
}

/**
 * Mapeia o status para a variante visual do <Pill> — as cores do pedido de
 * 28/10/2026: Aguardando CFO laranja-amarelado (`rev`), Pagar azul (`info`),
 * Pago verde (`ok`), Reprovado vermelho (`bad`). Lidas na ordem do fluxo, as
 * cores esquentam até o verde — e o legado segue a cor do rótulo que lê.
 */
export const STATUS_PILL: Record<StatusAdiantamento, 'draft' | 'rev' | 'info' | 'ok' | 'bad'> = {
  aguardando_cfo: 'rev',
  aprovado_para_pagamento: 'info',
  paga: 'ok',
  recusado: 'bad',
  aguardando_cro: 'rev',
  solicitado: 'rev',
  agendado: 'info',
}
