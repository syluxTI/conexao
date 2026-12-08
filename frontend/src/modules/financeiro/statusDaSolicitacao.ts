/**
 * QUEM PODE MUDAR O STATUS DE UMA SOLICITAÇÃO, PARA QUAL, E EM QUE TIPO.
 *
 * A régua de verdade está no backend (`solicitacoes.service.ts`: `requireAcesso`
 * nas rotas, `exigirStatus` e `recusarAutoDecisao` no service). Esta cópia
 * existe para a tela não OFERECER o que o servidor vai recusar — um menu com
 * três opções em que duas devolvem 403 ensina a pessoa a ignorar o erro.
 *
 * Por isso os impedimentos falam a mesma língua das mensagens da API: quando a
 * regra do servidor mudar, a frase divergente é o que denuncia a cópia velha.
 *
 * O MENU DEPENDE DO TIPO. A diária tem as três decisões mais a volta para a
 * fila; a NOTA FISCAL saiu da mesa do CFO — ela não é aprovada nem reprovada, e
 * o que resta dela é o pagamento ter sido registrado ou não.
 *
 * NA DIÁRIA, A ORDEM DOS ESTADOS DEIXOU DE VALER para cinco acessos — C-Level,
 * RH, CFO, CRO e Financeiro. É a mudança recente, e `mandaNoStatus` explica por
 * que ela existe e o que continua barrado. Nos outros tipos nada mudou.
 *
 * O MENU TAMBÉM EXCLUI, e só na nota fiscal — ver `ofereceExclusao`. Não é
 * status: é a rota DELETE, no mesmo menu porque é o mesmo gesto ("resolver esta
 * linha") e porque a lixeira em coluna própria saiu da tabela por pedido.
 */

import { TIPO_LABEL } from '../../shared/lib/premiacoes'
import type { Premiacao, Status, Tipo } from '../../shared/lib/premiacoes'

/**
 * As opções que o menu DESENHA, por tipo.
 *
 * Desenha todas, inclusive as que a pessoa não pode: as impossíveis vêm
 * desabilitadas com o motivo à mão. Sumir com a opção faria o menu mudar de
 * tamanho a cada linha e deixaria sem resposta a pergunta "por que não posso?".
 *
 * 'aguardando_aprovacao' entra por último na diária de propósito: é a saída de
 * emergência (o estorno), não uma das decisões, e listá-la junto das outras
 * três a faria parecer um veredicto a mais.
 */
const OPCOES_DA_DIARIA: readonly Status[] = [
  'aprovada',
  'reprovada',
  'recebida',
  'aguardando_aprovacao',
]

/**
 * A nota fiscal tem DOIS estados, e é o desenho novo: ela não passa mais pela
 * fila de aprovação (some da aba Histórico), então "aprovada"
 * e "reprovada" prometeriam uma etapa que não existe. O que se registra nela é
 * se o pagamento saiu.
 */
const OPCOES_DA_NOTA: readonly Status[] = ['aguardando_aprovacao', 'paga']

/**
 * O DISTRATO PRECISA DOS DOIS LADOS — espelho do `STATUS_DO_DISTRATO` do
 * backend, que é quem manda.
 *
 * Ele passa pela mesa do CFO E o dinheiro sai depois, no vencimento combinado:
 * precisa de 'paga', que a diária não tem, e da aprovação, que a nota não tem.
 * 'recebida' fica de fora porque aqui não há entrega para conferir — há
 * dinheiro que sai, e para isso o nome é 'paga'.
 */
const OPCOES_DO_DISTRATO: readonly Status[] = [
  'aprovada',
  'reprovada',
  'paga',
  'aguardando_aprovacao',
]

/**
 * A COMISSÃO TEM TRÊS OPÇÕES, as três do pedido: em aberto, reprovar, aprovar.
 *
 * Espelho do `STATUS_DA_COMISSAO` do backend, que é quem manda. 'recebida' fica
 * de fora porque comissão não se entrega — ela entra na folha e é paga com o
 * salário —, e 'paga' também: quem registra o pagamento é o FECHAMENTO DA
 * FOLHA, não um clique nesta tabela.
 *
 * 'aguardando_aprovacao' vem PRIMEIRO aqui, e não por último como na diária.
 * Lá ele é a saída de emergência (o estorno), listada no fim para não parecer
 * um veredicto a mais; aqui ele é o estado em que a linha NASCE, e abrir o menu
 * numa comissão nova mostrando "Em aberto" no topo é o que diz onde ela está.
 */
const OPCOES_DA_COMISSAO: readonly Status[] = ['aguardando_aprovacao', 'reprovada', 'aprovada']

/**
 * A nota para o RH (06/11/2026): os três estados dela. Para os demais o menu
 * por tipo segue sem "reprovada" — quem reprova a nota pela régua é o
 * Financeiro, pelo chip em etapas (`etapasDaNota`), não por aqui.
 */
const OPCOES_DA_NOTA_DO_RH: readonly Status[] = ['aguardando_aprovacao', 'paga', 'reprovada']

export function opcoesDeStatus(
  tipo: Tipo,
  permissao?: Pick<PermissaoDeStatus, 'ehRh'>,
): readonly Status[] {
  if (tipo === 'nota_fiscal') return permissao?.ehRh ? OPCOES_DA_NOTA_DO_RH : OPCOES_DA_NOTA
  if (tipo === 'distrato') return OPCOES_DO_DISTRATO
  if (tipo === 'comissao') return OPCOES_DA_COMISSAO
  return OPCOES_DA_DIARIA
}

export interface PermissaoDeStatus {
  /** Função `aprovador_financeiro` — o CFO, quem assina. */
  ehAprovador: boolean
  /**
   * Função `financeiro` — quem opera o pagamento e confere a entrega. Assina
   * também: tem os mesmos acessos do CFO (0101).
   */
  ehFinanceiro: boolean
  /**
   * Papel `cfo` — o C-Level.
   *
   * Decide JUNTO com o CFO, e é o que mudou: antes só a função assinava. A
   * distinção entre os dois continua existindo no vocabulário (uma é função
   * específica, o outro é papel) porque ela vale em todo o resto do portal — o
   * que a decisão de pagamento passou a fazer é somar os dois.
   */
  ehCLevel: boolean
  /**
   * Papel `rh`.
   *
   * Não decidia pagamento nenhum — ele fecha folha e lança ajustes. Entrou
   * porque é quem CONSERTA o lançamento errado de uma diária: ver
   * `mandaNoStatus`.
   */
  ehRh: boolean
  /** Função `aprovador_cro` — o CRO (0099), a primeira etapa da diária de evento. */
  ehCro: boolean
  meuId: string
}

/** Quem decide pagamento: o CFO, o Financeiro (0101) e o C-Level. */
function decide({ ehAprovador, ehFinanceiro, ehCLevel }: PermissaoDeStatus): boolean {
  return ehAprovador || ehFinanceiro || ehCLevel
}

/**
 * Quem alcança a tabela para mexer em status: os três acima. Hoje é o mesmo
 * conjunto de `decide`; o Financeiro fica explícito para que tirar dele a
 * assinatura não lhe tire também a operação — o par de `operaPagamento`.
 */
function operaPagamento(permissao: PermissaoDeStatus): boolean {
  return decide(permissao) || permissao.ehFinanceiro
}

/**
 * QUEM OPERA A TABELA DE NOTAS FISCAIS — `operaPagamento` mais o RH e o CRO.
 *
 * CFO, C-Level e Financeiro são os donos originais desta régua; o RH e o CRO
 * entraram por pedido explícito, e com eles a tabela da nota passou a ser de
 * todo acesso financeiro do portal. Quem fica fora é só quem não tem nenhum:
 * líder e colaborador.
 *
 * A nota é onde isso custa menos: é a única solicitação SEM APROVAÇÃO, então
 * não há assinatura para diluir. O que se faz com uma nota errada — valor
 * trocado, duplicidade — é corrigir o status ou tirá-la da lista, e quem
 * atende o prestador que reclama não era quem podia consertar.
 *
 * ESTE CONJUNTO HOJE É O MESMO DE `mandaNoStatus`, e as duas funções continuam
 * separadas de propósito — o mesmo argumento de `operaPagamento` contra
 * `decide`. Uma responde "quem corrige a ordem dos estados da diária", a outra
 * "quem opera a tabela da nota"; tirar um acesso de uma não deve tirá-lo da
 * outra por acidente de terem coincidido.
 *
 * O RECORTE É POR TIPO: só a nota fiscal chama esta função. Diária, reembolso,
 * distrato, comissão e compra seguem em `operaPagamento` para efeito de STATUS.
 */
function operaNotaFiscal(permissao: PermissaoDeStatus): boolean {
  return operaPagamento(permissao) || permissao.ehRh || permissao.ehCro
}

/**
 * QUEM OPERA A TABELA DE DIÁRIAS — a coluna "Ação" (13/10/2026).
 *
 * O pedido nomeou quatro: "o financeiro, CFO, CRO e RH". O C-Level entra junto
 * porque ele ASSINA com o CFO (0101 e o `operaPagamento`) e já muda o status
 * desta mesma linha pelo chip ao lado: deixá-lo corrigir o status e não
 * corrigir a data seria uma porta mais larga que a outra sem razão nenhuma.
 *
 * O LÍDER QUE LANÇOU FICA DE FORA, e é a parte deliberada. Ele abre a diária,
 * então seria o candidato natural a consertar o próprio lançamento — mas o
 * valor dela vira FOLHA, e quem responde pela folha é quem opera a tabela. Erro
 * de lançamento do líder se corrige pedindo a quem opera, como já era antes de
 * existir botão nenhum.
 *
 * TERCEIRA FUNÇÃO COM O MESMO CORPO, e de propósito — é o argumento que
 * `operaNotaFiscal` já faz logo acima. "Quem corrige a ordem dos estados da
 * diária" (`mandaNoStatus`), "quem opera a tabela da nota" e "quem edita a
 * diária" são três perguntas; que as três respondam a mesma lista hoje é
 * coincidência, e fundi-las faria tirar um acesso de uma tirá-lo das outras
 * por acidente.
 */
export function operaDiaria(permissao: PermissaoDeStatus): boolean {
  return operaPagamento(permissao) || permissao.ehRh || permissao.ehCro
}

/**
 * QUEM MANDA NO STATUS DA DIÁRIA — muda de qualquer estado para qualquer outro.
 *
 * C-Level (papel `cfo`), RH, CFO (`aprovador_financeiro`), CRO
 * (`aprovador_cro`) e o Financeiro, que tem os mesmos acessos do CFO (0101).
 *
 * É um AFROUXAMENTO CONSCIENTE, e vale só na diária. A ordem dos estados
 * (`impedimentoDeEstado`) existe para que ninguém reescreva uma decisão por
 * engano — dois cliques, uma aba esquecida aberta. Mas a tabela de diárias é
 * onde um evento grande lança dezenas de linhas de uma vez, e consertar uma
 * delas exigia devolver para a fila e decidir de novo: dois passos e dois
 * eventos no histórico para corrigir um clique. Para estes cinco acessos a
 * correção passou a ser direta.
 *
 * O QUE NÃO AFROUXOU, e não é ordem de estado — é conflito de interesse:
 * ninguém decide a solicitação que abriu ou que recebe, e quem assinou como CRO
 * não assina a etapa do CFO da mesma diária (`impedimentoDeConflito`). O
 * backend continua recusando os dois, então tirá-los daqui só produziria 403.
 *
 * Reembolso e distrato ficam como estavam: o pedido era da tabela de diárias, e
 * cada um dos dois tem a própria razão de ordem. A NOTA FISCAL saiu desta lista
 * depois, por um pedido próprio — ela não passa por aqui porque não tem ordem
 * de estados para afrouxar (são dois estados que alternam), e quem manda nela é
 * `operaNotaFiscal`.
 */
function mandaNoStatus(permissao: PermissaoDeStatus): boolean {
  return operaPagamento(permissao) || permissao.ehRh || permissao.ehCro
}

/**
 * O CONFLITO DE INTERESSE, que nenhum acesso dispensa — par de
 * `recusarAutoDecisao` e da trava das duas assinaturas no backend.
 *
 * Só nas DECISÕES. Devolver para a fila e marcar entrega não assinam nada:
 * barrá-los aqui deixaria quem errou o próprio lançamento sem conserto, e é a
 * mesma separação que o servidor faz (ele chama `recusarAutoDecisao` em
 * `decidir`, não em `devolverParaFila` nem em `marcarRecebida`).
 */
function impedimentoDeConflito(
  solicitacao: Premiacao,
  alvo: Status,
  permissao: PermissaoDeStatus,
): string | null {
  if (alvo !== 'aprovada' && alvo !== 'reprovada') return null
  if (solicitacao.solicitante_id === permissao.meuId) {
    return 'Você não pode decidir uma solicitação que você mesmo abriu.'
  }
  if (solicitacao.beneficiario_id === permissao.meuId) {
    return 'Você não pode decidir uma solicitação em seu próprio nome.'
  }
  if (solicitacao.aprovada_cro_por != null && solicitacao.aprovada_cro_por === permissao.meuId) {
    return 'Quem aprovou como CRO não decide a etapa do CFO da mesma diária.'
  }
  return null
}

/**
 * O que a ORDEM DOS ESTADOS impede — de quem quer que seja.
 *
 * É o par de `exigirStatus` no backend, e não depende de cargo nenhum.
 *
 * VOLTAR PARA A FILA passou a ser possível de qualquer estado. Era proibido de
 * propósito — "desfazer não é decisão" — e virou o estorno pedido: quem faz a
 * volta no backend limpa `decidido_por`, `decidido_em`, a justificativa, a
 * entrega e a competência de folha já carimbada, e registra o evento. Sem
 * limpar, a diária voltaria para a fila carregando a assinatura de uma decisão
 * que já não vale, e continuaria caindo na folha daquela competência.
 *
 * A ENTREGA passou a sair também da fila, e não só de uma diária aprovada:
 * é o que o Financeiro pediu para poder alternar entre "recebido" e "aguardando
 * aprovação" sem depender de uma assinatura no meio. De uma REPROVADA continua
 * não saindo — marcar entrega do que foi negado não é atalho, é contradição.
 */
export function impedimentoDeEstado(solicitacao: Premiacao, alvo: Status): string | null {
  if (solicitacao.status === alvo) return 'Já está neste status.'

  // A diária de evento na etapa do CRO (0099) ainda não chegou à mesa: nada do
  // menu vale para ela — nem "voltar para a fila", que a mandaria à mesa do
  // CFO pulando o CRO. Quem anda com ela é o CRO, pelos botões da etapa.
  if (solicitacao.status === 'aguardando_cro') {
    return alvo === 'aguardando_aprovacao'
      ? 'Esta diária já está na fila, aguardando o CRO.'
      : 'Esta diária de evento ainda aguarda a aprovação do CRO.'
  }

  // A volta para a fila é a saída de emergência: sai de qualquer decisão.
  if (alvo === 'aguardando_aprovacao') return null

  if (solicitacao.tipo === 'nota_fiscal') {
    // Dois estados que se alternam, e o "já está" acima já cobriu o repetido.
    return null
  }

  if (alvo === 'recebida') {
    return solicitacao.status === 'reprovada'
      ? 'Uma diária reprovada não pode ser marcada como recebida.'
      : null
  }
  if (solicitacao.status === 'aguardando_aprovacao') return null
  /*
   * A FRASE DIZ O TIPO. Era "Esta diária já foi decidida." para todo mundo,
   * porque só a diária chegava aqui; com a comissão (0108) na mesma régua, a
   * mensagem mentiria o nome do que a pessoa está olhando — e é justamente a
   * frase que ela lê no `title` da opção desabilitada.
   */
  return `Esta ${TIPO_LABEL[solicitacao.tipo].toLowerCase()} já foi decidida.`
}

/**
 * O que o CARGO impede — a mesma régua das rotas.
 *
 * Separada da ordem dos estados porque as duas respondem perguntas diferentes:
 * uma diz se a transição existe, a outra se QUEM está pedindo pode fazê-la.
 */
export function impedimentoDeCargo(
  solicitacao: Premiacao,
  alvo: Status,
  permissao: PermissaoDeStatus,
): string | null {
  /*
   * A NOTA FISCAL É DOS TRÊS, sem separar quem assina de quem confere.
   *
   * Aquela separação existe porque autorizar uma despesa e dar por entregue são
   * atos diferentes. Aqui não há autorização: a nota já é uma cobrança do
   * prestador, e o que se registra é se ela foi paga. `recusarAutoDecisao`
   * também fica de fora — a nota é do prestador POR DEFINIÇÃO (o service grava
   * `beneficiario_id` a partir do token), e aplicá-la aqui travaria o caso
   * normal em vez de um conflito de interesse.
   */
  if (solicitacao.tipo === 'nota_fiscal') {
    return operaNotaFiscal(permissao)
      ? null
      : 'O pagamento da nota é registrado pelo RH, pelo Financeiro, pelo CFO, pelo C-Level ou pelo CRO.'
  }

  if (alvo === 'recebida') {
    // Conferir não é decidir: `recusarAutoDecisao` não vale aqui, e o
    // Financeiro pode marcar a entrega de uma diária que é dele.
    return permissao.ehFinanceiro ? null : 'A entrega é marcada pelo Financeiro.'
  }

  if (alvo === 'aguardando_aprovacao') {
    /*
     * Desfazer é dos três, e NÃO passa por `recusarAutoDecisao`.
     *
     * Aquela guarda protege a ASSINATURA — impede que quem pede autorize o
     * próprio pedido. Devolver para a fila não autoriza nada: deixa a
     * solicitação exatamente onde ela nasceu, ainda dependendo de outra pessoa.
     * Barrar aqui só faria quem errou o próprio lançamento ficar sem conserto.
     */
    return operaPagamento(permissao)
      ? null
      : 'Devolver para a fila é do Financeiro, do CFO ou do C-Level.'
  }

  if (!decide(permissao)) return 'Só o CFO, o Financeiro e o C-Level aprovam ou reprovam.'
  if (solicitacao.solicitante_id === permissao.meuId) {
    return 'Você não pode decidir uma solicitação que você mesmo abriu.'
  }
  if (solicitacao.beneficiario_id === permissao.meuId) {
    return 'Você não pode decidir uma solicitação em seu próprio nome.'
  }
  // Duas assinaturas são duas pessoas (0099): quem aprovou como CRO não decide a
  // etapa do CFO da mesma diária.
  if (solicitacao.aprovada_cro_por != null && solicitacao.aprovada_cro_por === permissao.meuId) {
    return 'Quem aprovou como CRO não decide a etapa do CFO da mesma diária.'
  }
  return null
}

/**
 * Para onde "aguardando aprovação" leva esta solicitação — espelho do que o
 * `alterarStatus` do servidor faz com esse alvo (0099).
 *
 * São DOIS movimentos no mesmo item de menu, e o rótulo precisa dizer qual:
 *
 *   - a diária JÁ NA ETAPA DO CRO anda para a frente: o servidor chama
 *     `aprovarComoCro`, carimba a assinatura do CRO e a põe na mesa do CFO.
 *     Não é volta nenhuma — é a etapa terminando;
 *   - a diária de evento JÁ DECIDIDA cuja etapa do CRO não terminou volta para
 *     o CRO (ela nunca passou por ele);
 *   - a que já passou pelo CRO (aprovada por ele, ou dispensada por não haver
 *     CRO) e todo o resto voltam para a mesa do CFO.
 *
 * O menu mostra o destino de verdade. Sem a primeira linha, uma diária na etapa
 * do CRO mostraria "Aguardando aprovação do CRO" num item que a tira de lá.
 */
export function destinoDaVolta(solicitacao: Premiacao): Status {
  if (solicitacao.status === 'aguardando_cro') return 'aguardando_aprovacao'
  return solicitacao.tipo === 'diaria' &&
    solicitacao.evento === true &&
    solicitacao.aprovada_cro_em == null
    ? 'aguardando_cro'
    : 'aguardando_aprovacao'
}

/**
 * Por que esta mudança não pode — ou `null` quando pode.
 *
 * Devolve o MOTIVO, e não um booleano, porque a opção continua no menu:
 * escondê-la faria o menu mudar de tamanho a cada linha e deixaria sem resposta
 * a pergunta "por que não posso?". Desabilitada com o motivo à mão, a regra
 * fica visível para quem esbarra nela.
 *
 * O estado vem PRIMEIRO: numa diária já decidida, "já foi decidida" explica
 * mais do que "só o CFO assina" — o cargo só entra quando a transição em si
 * seria possível.
 */
export function impedimentoDoStatus(
  solicitacao: Premiacao,
  alvo: Status,
  permissao: PermissaoDeStatus,
): string | null {
  // Mudança para o status que a linha já tem não é mudança — vale para todo
  // mundo, e é o 409 que o servidor devolve antes de qualquer outra checagem.
  if (solicitacao.status === alvo) return 'Já está neste status.'

  /*
   * O RH MANDA EM QUALQUER STATUS (06/11/2026): nem a régua de estado, nem a
   * de cargo, nem o conflito de interesse — o servidor tem o mesmo desvio
   * (`definirStatusComoRh`). O único "não" que sobra é o repetido, acima.
   */
  if (permissao.ehRh) return null

  /*
   * A DIÁRIA, PARA QUEM MANDA NO STATUS DELA: qualquer estado vira qualquer
   * outro, e o que sobra é o conflito de interesse. Ver `mandaNoStatus` para o
   * porquê deste afrouxamento e para o que ele NÃO afrouxa.
   */
  if (solicitacao.tipo === 'diaria' && mandaNoStatus(permissao)) {
    return impedimentoDeConflito(solicitacao, alvo, permissao)
  }

  return (
    impedimentoDeEstado(solicitacao, alvo) ?? impedimentoDeCargo(solicitacao, alvo, permissao)
  )
}

/* ─────────────────────── A exclusão, no mesmo menu ──────────────────────── */

/**
 * O MENU DE STATUS OFERECE EXCLUIR? Só na nota fiscal.
 *
 * A rota `DELETE /api/solicitacoes/:id` do servidor exclui qualquer tipo; esta
 * régua é de TELA, e escolhe onde o caminho até ela existe.
 *
 * A nota é a única que não passa por aprovação (ela saiu da mesa do CFO): o que
 * se faz com uma nota errada — valor trocado, arquivo errado, nota duplicada —
 * é tirá-la da lista, porque não há "reprovada" para carimbar nela. Diária,
 * reembolso, distrato e comissão têm reprovar e voltar para a fila; um
 * "Excluir" ao lado dessas duas ofereceria apagar onde o certo é decidir, e
 * apagar lançamento decidido é o que a lixeira da tabela saiu daqui para evitar.
 */
export function ofereceExclusao(tipo: Tipo): boolean {
  return tipo === 'nota_fiscal'
}

/**
 * Por que esta nota não pode ser excluída — ou `null` quando pode.
 *
 * Par de `excluirSolicitacao` no backend, inclusive na frase: lá o 403 diz
 * "Excluir é do RH, do Financeiro, do CFO, do C-Level ou do CRO.", e é o que a
 * opção desabilitada mostra no `title`.
 *
 * O RH E O CRO ENTRARAM AQUI (ver `operaNotaFiscal`). No SERVIDOR a exclusão
 * deles não tem
 * recorte de tipo — foi decisão explícita —, mas esta régua de tela continua
 * oferecendo "Excluir" só na nota fiscal, e isso vale para todos os acessos:
 * `ofereceExclusao` é quem decide, e o porquê está lá. A porta do servidor ser
 * mais larga que o menu não é divergência; é o menu não oferecendo apagar onde
 * o certo é decidir.
 *
 * O STATUS NÃO ENTRA. O servidor não o olha para excluir, e a nota já paga é
 * justamente a que mais precisa sair quando foi lançada em duplicidade.
 */
export function impedimentoDaExclusao(
  solicitacao: Premiacao,
  permissao: PermissaoDeStatus,
): string | null {
  if (!ofereceExclusao(solicitacao.tipo)) {
    return `Só a nota fiscal é excluída pela tabela — esta é uma ${TIPO_LABEL[
      solicitacao.tipo
    ].toLowerCase()}.`
  }
  return operaNotaFiscal(permissao)
    ? null
    : 'Excluir é do RH, do Financeiro, do CFO, do C-Level ou do CRO.'
}

export function podeExcluirSolicitacao(
  solicitacao: Premiacao,
  permissao: PermissaoDeStatus,
): boolean {
  return impedimentoDaExclusao(solicitacao, permissao) == null
}

/* ─────────────────────────────── A edição ───────────────────────────────── */

/**
 * A TABELA OFERECE EDITAR? Na nota fiscal (07/10/2026) e na DIÁRIA (13/10/2026).
 *
 * Não é item do menu de status — é um botão em coluna própria, ao lado do
 * Baixar na nota, sozinho na diária, porque o prestador que edita a própria
 * nota não tem menu (ver `HistoricoSolicitacoes`).
 *
 * CADA TIPO TEM A ROTA DELE — `PATCH /notas-fiscais/:id` e `PATCH /diarias/:id`
 * —, e é o que mantém as duas réguas honestas: a nota não tem valor derivado e
 * tem arquivo; a diária tem o valor da tabela do §8 e o caminho do CRO. Uma
 * rota genérica de "editar solicitação" teria de conhecer as duas.
 *
 * OS OUTROS TIPOS CONTINUAM FORA: eles passam pela mesa, e corrigir um pedido
 * já decidido é devolvê-lo para a fila, não reescrevê-lo.
 */
export function ofereceEdicao(tipo: Tipo): boolean {
  return tipo === 'nota_fiscal' || tipo === 'diaria'
}

/**
 * Por que esta linha não pode ser editada — ou `null` quando pode.
 *
 * Par de `editarNotaFiscal` e de `editarDiaria` no backend, inclusive nas
 * frases:
 *
 *   · NOTA — quem enviou edita a própria enquanto ela não está paga; quem opera
 *     a tabela de notas (`operaNotaFiscal`) edita qualquer uma, sempre;
 *   · DIÁRIA — só quem opera a tabela de diárias (`operaDiaria`), em qualquer
 *     situação. Nem quem lançou, nem quem recebe: o valor dela vira folha.
 *
 * O ESTADO NÃO ENTRA NA DIÁRIA, e é o mesmo argumento do Excluir da nota: a já
 * aprovada é justamente a que mais precisa de conserto, porque é a que está
 * somada na folha. O que o estado trava é um campo só — "é de evento" —, e
 * quem o trava é o servidor (`editarDiaria`), porque é o caminho da aprovação
 * que ele muda, não a informação da linha.
 */
export function impedimentoDaEdicao(
  solicitacao: Premiacao,
  permissao: PermissaoDeStatus,
): string | null {
  if (!ofereceEdicao(solicitacao.tipo)) {
    return `Só a nota fiscal e a diária são editadas pela tabela — esta é uma ${TIPO_LABEL[
      solicitacao.tipo
    ].toLowerCase()}.`
  }
  if (solicitacao.tipo === 'diaria') {
    return operaDiaria(permissao)
      ? null
      : 'Editar a diária é do RH, do Financeiro, do CFO, do C-Level ou do CRO.'
  }
  if (operaNotaFiscal(permissao)) return null
  if (solicitacao.beneficiario_id !== permissao.meuId) {
    return 'Editar é de quem enviou a nota, do RH, do Financeiro, do CFO, do C-Level ou do CRO.'
  }
  if (solicitacao.status === 'paga') {
    return 'Esta nota já foi paga: só o RH, o Financeiro, o CFO, o C-Level ou o CRO a editam.'
  }
  return null
}

export function podeEditarSolicitacao(
  solicitacao: Premiacao,
  permissao: PermissaoDeStatus,
): boolean {
  return impedimentoDaEdicao(solicitacao, permissao) == null
}

/**
 * Há ALGUMA mudança possível nesta linha?
 *
 * É o que decide se a célula de status vira menu ou continua um chip parado:
 * uma célula clicável que só abre opções cinzas promete o que não cumpre.
 *
 * A EXCLUSÃO CONTA. Hoje os dois conjuntos coincidem na nota — quem exclui
 * também registra o pagamento —, mas se um dia só a exclusão sobrar para
 * alguém, um chip parado esconderia a única ação que a pessoa tem na linha.
 */
export function podeMexerNoStatus(
  solicitacao: Premiacao,
  permissao: PermissaoDeStatus,
): boolean {
  return (
    opcoesDeStatus(solicitacao.tipo, permissao).some(
      (alvo) => impedimentoDoStatus(solicitacao, alvo, permissao) == null,
    ) || podeExcluirSolicitacao(solicitacao, permissao)
  )
}
