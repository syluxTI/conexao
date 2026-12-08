/**
 * Quem pode decidir uma solicitação de ausência.
 *
 * ESTA É A REGRA, e ela vale em três lugares: o `podeDecidir` do backend (que é
 * a barreira de verdade), o gate dos botões na tela de Folgas e a fila do painel
 * Início. Antes a condição estava escrita por extenso nos três — e o comentário
 * do próprio `app/inicio/lib.ts` já avisava que eram três cópias. Cópia que
 * diverge não avisa: a metade frouxa é a que vale.
 *
 * Espelhado em `backend/src/modules/folgas/decisao.ts` e em
 * `supabase/functions/api/modules/folgas/decisao.ts`, como `documento.ts`.
 *
 * A REGRA:
 *   a GESTÃO E O FINANCEIRO  → decidem QUALQUER pedido que não seja o próprio:
 *                              líder, RH, C-Level e as duas funções do
 *                              financeiro (ver `decideQualquerPedido`);
 *   quem não é nada disso    → decide só o pedido de quem ele GERENCIA, que é o
 *                              caso do colaborador apontado como `gestor_id` de
 *                              alguém;
 *   o próprio pedido         → ninguém, nunca;
 *   o pedido do RH           → não espera decisão: NASCE APROVADO (ver
 *                              `nasceAprovada`).
 *
 * O QUE SAIU DAQUI — E QUE FIQUE REGISTRADO QUE FOI ESCOLHA, NÃO DESCUIDO.
 *
 * Até aqui a decisão era ROTEADA pelo `profiles.gestor_id`: o pedido de um
 * colaborador ia ao gestor dele e a mais ninguém; o RH só entrava quando não
 * havia gestor apontado, ou quando o pedido era de liderança. Isso não era
 * acaso — as migrations 0044 e 0045 estreitaram a leitura de propósito, com o
 * argumento de que "o escopo de quem VÊ tem de ser o mesmo de quem DECIDE", e
 * este arquivo dizia que o RH aparecia por FALTA de quem decidisse: "não é o RH
 * aprovando por padrão, que é justamente o que saiu".
 *
 * Voltou, por pedido explícito: a empresa quer líder, RH, C-Level e financeiro
 * agindo em qualquer linha da tabela de aprovações. O roteamento por gestor
 * deixa de ser uma BARREIRA e vira uma INFORMAÇÃO — quem é o responsável
 * natural pelo pedido continua na tela, na coluna Responsável
 * (`fluxoDaAusencia`) e em `comQuemEsta`, mas não impede mais ninguém.
 *
 * O que NÃO foi alargado junto, de propósito: o saldo de recesso e o quadro de
 * vencimentos seguem no escopo antigo (ver `ehMesaFinanceira` e o uso dela em
 * `folgas.service.ts`). Foi pedido o poder de decidir, e só ele.
 */

export type PapelDecisao = 'colaborador' | 'lider' | 'rh' | 'cfo'

/**
 * As FUNÇÕES ESPECÍFICAS que pesam na decisão — o mesmo vocabulário de
 * `profiles.funcao_especifica`, repetido aqui porque este arquivo não importa
 * nada (é o que permite as três cópias serem byte a byte iguais).
 */
export type FuncaoDecisao = 'financeiro' | 'aprovador_financeiro'

export interface ContextoDecisao {
  /** Papel de quem está tentando decidir. `null` = perfil ainda não carregado. */
  meuPapel: PapelDecisao | null
  /**
   * Função específica de quem está tentando decidir, ou `null`.
   *
   * Campo OBRIGATÓRIO, e não opcional, de propósito: os quatro pontos que
   * montam este contexto (dois backends, a tela de Folgas e a fila do Início)
   * têm de dizer explicitamente que função estão passando. Opcional, quem
   * esquecesse de preenchê-lo receberia um `undefined` silencioso — a metade
   * frouxa que este arquivo existe para não deixar acontecer.
   */
  minhaFuncao: FuncaoDecisao | null
  /** Papel do dono da solicitação. */
  papelDono: PapelDecisao
  /** O `gestor_id` do dono aponta para mim? */
  souGestorDoDono: boolean
  /** O dono tem gestor apontado? Hoje só alimenta o rótulo do responsável. */
  donoTemGestor: boolean
  ehMeuProprioPedido: boolean
}

/**
 * A MESA FINANCEIRA: C-Level e as duas funções do financeiro.
 *
 * Existe SEPARADA de `decideQualquerPedido` porque não governa só a decisão: é
 * ela que abre o SALDO de recesso e o quadro de vencimentos em
 * `folgas.service.ts`, e esses seguem fechados para o líder. Fundir as duas
 * daria à liderança inteira a data de contrato e o saldo de recesso da empresa
 * toda — que ninguém pediu. Este parágrafo existe para isso não acontecer por
 * descuido no dia em que alguém achar as duas listas parecidas demais.
 *
 *   `cfo` (PAPEL)                    — o C-Level.
 *   `aprovador_financeiro` (FUNÇÃO)  — o CFO, quem assina pagamento.
 *   `financeiro` (FUNÇÃO)            — quem opera a folha.
 *
 * As duas últimas são FUNÇÃO e não papel, então a pessoa continua sendo
 * colaborador para todo o resto do portal — inclusive para os pedidos DELA, que
 * seguem com o responsável natural. Acesso adicional só abre; não substitui.
 *
 * A lista é escrita item a item, e não `minhaFuncao != null`, para que uma
 * terceira função criada amanhã NÃO herde a mesa sem ninguém ter decidido isso.
 */
export function ehMesaFinanceira(
  meuPapel: PapelDecisao | null,
  minhaFuncao: FuncaoDecisao | null,
): boolean {
  return (
    meuPapel === 'cfo' ||
    minhaFuncao === 'financeiro' ||
    minhaFuncao === 'aprovador_financeiro'
  )
}

/**
 * Quem age em QUALQUER pedido da tabela de aprovações: a gestão inteira mais o
 * financeiro.
 *
 * `lider` e `rh` entram aqui pelo pedido descrito no topo do arquivo. O líder é
 * a linha que mais muda: deixou de estar preso aos liderados dele e passa a
 * aprovar a folga de qualquer setor.
 *
 * Fica de fora o colaborador sem função — inclusive o que é gestor de alguém,
 * que continua alcançando os liderados dele pelo caminho de baixo em
 * `podeDecidirAusencia`.
 */
export function decideQualquerPedido(
  meuPapel: PapelDecisao | null,
  minhaFuncao: FuncaoDecisao | null,
): boolean {
  return meuPapel === 'lider' || meuPapel === 'rh' || ehMesaFinanceira(meuPapel, minhaFuncao)
}

/**
 * Quem alcança a ABA "Aprovações" (a tabela e o histórico).
 *
 * Hoje devolve o mesmo conjunto de `decideQualquerPedido`, e continua sendo
 * função própria porque a PERGUNTA é outra: esta é "cabe uma aba na minha
 * tela?", aquela é "este pedido é meu para decidir?". As duas já divergiram —
 * enquanto o líder decidia só os liderados, a aba tinha de aparecer para ele de
 * qualquer jeito — e podem divergir de novo.
 */
export function vePainelDeAprovacoes(
  meuPapel: PapelDecisao | null,
  minhaFuncao: FuncaoDecisao | null,
): boolean {
  return decideQualquerPedido(meuPapel, minhaFuncao)
}

export function podeDecidirAusencia(c: ContextoDecisao): boolean {
  // Vale para todos, sem exceção: quem pede não homologa o próprio pedido. Esta
  // linha vem ANTES de tudo de propósito — é a única barreira que sobrou depois
  // que a gestão passou a decidir qualquer pedido.
  if (c.ehMeuProprioPedido) return false
  if (c.meuPapel == null) return false

  if (decideQualquerPedido(c.meuPapel, c.minhaFuncao)) return true

  // Sobrou o colaborador sem função. Ele ainda decide o pedido de quem ele
  // gerencia: alguém pode ser apontado em `gestor_id` sem ter papel de líder no
  // portal, e tirar isso deixaria esses pedidos sem o decisor natural.
  return c.papelDono === 'colaborador' && c.donoTemGestor && c.souGestorDoDono
}

/**
 * O pedido já NASCE APROVADO? Só o de quem é do RH.
 *
 * Pedido explícito da empresa: o RH não espera ninguém para tirar a própria
 * folga. Não é exceção à barreira do próprio pedido em `podeDecidirAusencia` —
 * ninguém DECIDE o que pediu; para o RH, simplesmente não sobra decisão.
 *
 * Recebe o PAPEL, e não a função: o financeiro de função continua colaborador
 * para os pedidos dele (ver `ehMesaFinanceira`). E o papel é o REAL — o backend
 * não sabe da prévia "Ver como", e o pedido é de quem está logado.
 */
export function nasceAprovada(meuPapel: PapelDecisao | null): boolean {
  return meuPapel === 'rh'
}

/** O recorte da ausência que decide se o dono ainda pode cancelá-la. */
export interface AusenciaCancelavel {
  user_id: string
  status: string
  origem: string
  decidido_por: string | null
}

/**
 * O dono ainda pode cancelar o pedido?
 *
 *   pendente                  → sim: ninguém decidiu ainda;
 *   aprovado na criação       → sim: é o pedido do RH (`nasceAprovada`), e
 *                               `decidido_por` é o próprio dono. Não há decisão
 *                               de outra pessoa a desfazer — e sem isto o
 *                               pedido do RH ficaria sem volta;
 *   aprovado por OUTRA pessoa → não: cancelar desfaria a decisão dela;
 *   lançamento retroativo     → não aqui: tem remoção própria;
 *   recusado ou cancelado     → não.
 *
 * `decidido_por` igual ao dono só acontece na criação: `podeDecidirAusencia`
 * barra decidir o próprio pedido. É isso que o torna marca suficiente.
 */
export function podeCancelarAusencia(a: AusenciaCancelavel, meuId: string): boolean {
  if (a.user_id !== meuId) return false
  if (a.status === 'pendente') return true
  return a.status === 'aprovada' && a.origem === 'colaborador' && a.decidido_por === meuId
}

/**
 * Frase curta do RESPONSÁVEL pelo pedido — a coluna de ação da tabela e a
 * mensagem de 403 do backend.
 *
 * Deixou de ser "quem PODE decidir" e passou a ser "de quem este pedido é por
 * padrão". A distinção é o resumo da mudança: o responsável natural não mudou,
 * só deixou de ser exclusivo.
 */
export function comQuemEsta(c: Omit<ContextoDecisao, 'meuPapel' | 'minhaFuncao' | 'ehMeuProprioPedido'>): string {
  if (c.papelDono !== 'colaborador') return 'Com o RH'
  return c.donoTemGestor ? 'Com o gestor' : 'Com o RH'
}
