import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { StatusDoAdiantamento } from '../../../shared/components/StatusDoAdiantamento'
import { DicaAoClicar } from '../../../shared/components/DicaAoClicar'
import {
  ROTULOS_DA_COMPRA,
  exigeJustificativaNaCompra,
  opcoesDeStatusDaCompra,
  rotuloDaEtapaDaCompra,
  statusAlvoDaCompra,
  statusDaCompraNoFluxo,
} from '../etapasDaCompra'
import type { StatusDaCompra } from '../etapasDaCompra'
import type { ReactNode, TdHTMLAttributes } from 'react'
import {
  CalendarClock,
  Check,
  ClipboardCheck,
  Download,
  ShoppingCart,
  ListChecks,
  Paperclip,
  Plus,
  FileText,
  Receipt,

  Send,
  Trash2,
  UserMinus,
  Wallet,
} from 'lucide-react'
import {
  Block,
  BuscaNaColuna,
  EsqueletoDeTabela,
  Button,
  CabecalhoOrdenavel,
  CampoArquivo,
  CampoArquivos,
  Field,
  InputMoeda,
  Modal,
  PageHead,
  Pill,
  RestrictedBadge,
  Select,
  SmallButton,
  LINHAS_ANTES_DE_ROLAR,
  Table,
  Tag,
  ThOrdenavel,
  Toast,
} from '../../../shared/components'
import { useDocumentTitle } from '../../../shared/hooks'
import { useMeuTime } from '../../../shared/hooks/useMeuTime'
import { supabase } from '../../../shared/services/supabaseClient'
import { apiFetch } from '../../../shared/services/api'
import { rotuloDoColaborador } from '../../../shared/lib/pessoas'
import { useAuth } from '../../auth/useAuth'
import { PainelDestaques } from '../../destaques'
import { construirRelatorioFolhaHtml } from '../relatorioFolha'
import { LancarPorPlanilha } from '../components/LancarPorPlanilha'
import { impedimentoDoDistrato } from '../rescisao'
import { colunasDoHistorico } from '../ordenacaoDoHistorico'
import {
  exigeJustificativa,
  opcoesDeStatusDoReembolso,
  statusAlvo,
  statusNoFluxo,
} from '../etapasDoReembolso'
import type { StatusDoReembolso } from '../etapasDoReembolso'
import {
  ROTULOS_DAS_ACOES_DA_NOTA,
  ROTULOS_DA_NOTA,
  exigeJustificativaDaNota,
  opcoesDeFiltroDaNota,
  opcoesDeStatusDaNota,
  statusAlvoDaNota,
  statusDaNotaNoFluxo,
} from '../../../shared/lib/etapasDaNota'
import { STATUS_COMPROVAVEIS, pagamentosParaComprovar } from '../comprovantesDePagamento'
import {
  COLUNAS_DAS_RESCISOES,
  COLUNAS_DOS_MEUS_ADIANTAMENTOS,
  colunasDaGestaoDeSolicitacoes,
  colunasDasComissoes,
  colunasDasCompras,
  colunasDosComprovantes,
} from '../buscaNaTabela'
import { COLUNAS_DO_HISTORICO, montarHistorico } from '../historicoUnificado'
import { useBuscaNaColuna } from '../../../shared/hooks/useBuscaNaColuna'
import { composicaoDaNf, lerMinhaNf } from '../composicaoDaNf'
import type { LinhaDaFila, MinhaNf, ParcelaDaNf } from '../composicaoDaNf'
import {
  competenciaDaLinha,
  competenciasDoHistorico,
  filtrarPorCompetencia,
  rotuloDaCompetencia,
} from '../competenciaDoHistorico'
import {
  corDoIndice,
  montarCalendario,
  resumoDoGrupo,
  resumoDoSetor,
  resumoDoTotal,
} from '../calendarioDeDiarias'
import {
  COLUNAS_DA_FOLHA,
  COLUNA_DE_BUSCA_PADRAO_DA_FOLHA,
  ROTULO_DA_COLUNA_DA_FOLHA,
  filtrarFolha,
  ordenarFolha,
} from '../ordenacaoDaFolha'
import type { ColunaDaFolha, OrdemDaFolha } from '../ordenacaoDaFolha'
import { proximaOrdem as proximaOrdemDeTabela } from '../../../shared/lib/ordenacaoDeTabela'
import { mesesDasLinhas } from '../../../shared/lib/buscaNaColuna'
import { isFuncao } from '../../../shared/lib/roles'
import { alcancaModulo } from '../../../shared/lib/modules'
import { PainelDeAba } from '../../../shared/components/PainelDeAba'
import {
  impedimentoDaExclusao,
  impedimentoDoStatus,
  ofereceExclusao,
  opcoesDeStatus,
  operaDiaria,
  destinoDaVolta,
  podeEditarSolicitacao,
  podeMexerNoStatus,
} from '../statusDaSolicitacao'
import type { PermissaoDeStatus } from '../statusDaSolicitacao'
import {
  MODALIDADES_DE_COMPRA,
  MODALIDADE_COMPRA_LABEL,
  STATUS_CLASSE,
  modalidadeDaCompra,
  // Aliás porque este módulo já tem um `STATUS_LABEL`, o dos adiantamentos.
  // Os dois vocabulários de status são diferentes e não devem se misturar.
  STATUS_LABEL as STATUS_LABEL_PREMIACAO,
  TIPO_LABEL,
  anexosDoComprovante,
  anexosDoPagamento,
  nomeDoPremio,
  rotuloDoStatus,
  situacaoDoPrazo,
} from '../../../shared/lib/premiacoes'
import { TIPOS_NF } from '../../../shared/lib/premiacoes'
import { baixarAnexos } from '../../../shared/lib/baixarAnexos'
import type {
  ModalidadeDeCompra,
  Premiacao,
  Status as StatusPremiacao,
} from '../../../shared/lib/premiacoes'
import {
  CONTEXTOS_DIARIA,
  LOCAIS_DIARIA,
  MOTIVOS_DIARIA,
  MOTIVOS_REEMBOLSO,
  categoriaDoSetor,
  contextoDaDiaria,
  ehEvento,
  ehEventoDentroDaBrl,
  exigeObservacao,
  opcoesDeMotivoDaDiaria,
  rotuloDaCategoria,
  rotuloDoMotivo,
  valorDaDiaria,
  valorDoPeriodo,
} from '../../../shared/lib/diarias'
import type { LocalDiaria, Opcao } from '../../../shared/lib/diarias'
import { SeletorDePeriodo } from '../../../shared/components/SeletorDePeriodo'
import {
  MOTIVO_LABEL,
  STATUS_LABEL,
  STATUS_PILL,
  diaDaSemanaCurto,
  formatarBRL,
  formatarData,
  formatarPercentual,
  mesAtual,
  LIMITE_SUGERIDO_PCT,
  acimaDoLimiteSugerido,
  abertoPeloRh,
  opcoesDeStatusDoFluxo,
  proximasQuartas,
  lancamento,
  origensVisiveis,
  rotuloCompetencia,
  rotuloDosDiasDeFalta,
  valorDoDiaDeFalta,
  chegouAMesa,
  solicitacoesDaVisao,
} from '../lib'
/*
 * `podeRetroceder` NÃO É IMPORTADO AQUI DESDE 26/10/2026, e isso é de propósito.
 *
 * O botão "Retroceder" saiu da tela junto com a coluna "Ação". A regra e a rota
 * `POST /adiantamentos/:id/retroceder` continuam inteiras nos dois services —
 * tirar rota é revogar capacidade, e ninguém pediu isso. O que saiu foi a porta
 * nesta tabela. Se ela voltar, o lugar é o menu da célula de Status.
 */
import {
  type AcaoDeStatus,
  aposAprovar,
  etapaDe,
  // Aliás porque `statusDaSolicitacao` já exporta um `opcoesDeStatus`, o das
  // premiações. Os dois vocabulários de status não devem se misturar — o mesmo
  // cuidado que o `STATUS_LABEL_PREMIACAO` acima registra.
  opcoesDeStatus as opcoesDeStatusDoAdiantamento,
  mandaEmQualquerStatus,
  statusAlvoDoAdiantamento,
} from '../etapasDoAdiantamento'
import type { QuemDecide, StatusAdiantamento } from '../etapasDoAdiantamento'
import type {
  Adiantamento,
  FolhaLinha,
  FolhaResposta,
  LancamentoDerivado,
  MotivoAdiantamento,
  PerfilResumo,
} from '../lib'

type Segmento =
  | 'adiantamento'
  | 'rescisoes'
  | 'pagamentos'
  | 'aprovacoes'
  | 'comprovantes'
  | 'reembolsos'
  | 'comissoes'
  | 'diarias'
  | 'nf'
  | 'compras'
  | 'premiacoes'

/**
 * Módulo Financeiro: adiantamentos (todos), folha de pagamentos (RH/C-Level) e
 * a fila de aprovação do CFO.
 */
export default function FinanceiroPage() {
  useDocumentTitle('Financeiro')
  const { role, realRole, funcao, viewAsRole, session } = useAuth()
  const meuId = session?.user.id ?? ''

  /**
   * A FUNÇÃO ESPECÍFICA VALE AQUI SEM QUERY STRING NENHUMA.
   *
   * O CFO, o Financeiro e o CRO abriam este módulo e não achavam as abas deles.
   * Duas regras certas abriam o buraco juntas:
   *
   *   1. `resolverVisao` resolve a visão pelo PAPEL quando o módulo é visível
   *      ao papel — e o Financeiro é `roles: ALL`. A visão de um CFO cujo papel
   *      é `colaborador` sai como 'colaborador'. A regra existe para o acesso
   *      não FECHAR a porta do papel (o contracheque dele), e nisso está certa;
   *   2. esta página derivava TODAS as permissões dessa visão, e a sidebar
   *      deixou de escrever `?acesso=` quando a seção "Acesso adicional" saiu.
   *
   * Sobrava um caminho só: os cartões de pendência do Início, que escrevem a
   * query por conta própria. Quem não tivesse pendência naquele dia não tinha
   * porta — e a tela mostrava a verdade do PAPEL, não a da pessoa.
   *
   * A seção VOLTOU, mas só com o Cadastro — e a soma fica: o item do papel,
   * "Financeiro", é a porta da folha, e quem entra por ele não pode perder as
   * abas da própria função.
   *
   * A soma abaixo é o princípio que `resolverVisao` declara, aplicado do lado
   * da CAPACIDADE: acesso só ABRE porta. A visão continua sendo a do papel (o
   * contracheque segue lá) e as permissões somam a função REAL. Nada se concede
   * aqui que o servidor não conceda — `requireAcesso` e o RLS são a barreira, e
   * os dois sempre leram `funcao_especifica`.
   *
   * EM PRÉVIA A FUNÇÃO REAL NÃO ENTRA. A prévia existe para o RH ver o que a
   * OUTRA pessoa vê; somar a função de quem confere faria a ferramenta mentir
   * justamente sobre o que ela existe para conferir.
   */
  const funcaoEmVigor = viewAsRole == null ? funcao : null
  const ehRh = role === 'rh'
  const ehFinanceiro = role === 'financeiro' || funcaoEmVigor === 'financeiro'
  /**
   * Quem ASSINA na mesa: o CFO e o Financeiro, que tem os mesmos acessos dele
   * (0101). A barreira de verdade está no `requireAcesso` das duas rotas de
   * decisão. Aqui só se esconde o botão que o servidor recusaria.
   */
  const ehAprovador =
    role === 'aprovador_financeiro' || funcaoEmVigor === 'aprovador_financeiro' || ehFinanceiro
  /**
   * A função CRO (0099): aprova a PRIMEIRA etapa da diária de evento, antes da
   * mesa do CFO. É o único trabalho desse acesso, e por isso a tela abre nas
   * Diárias.
   */
  const ehCro = role === 'aprovador_cro' || funcaoEmVigor === 'aprovador_cro'
  /**
   * O C-LEVEL, que passou a DECIDIR pagamento junto com o CFO.
   *
   * É o pedido do Financeiro, e muda uma regra que valia desde a 0056: a §9
   * dizia que toda solicitação passa pelo CFO, e só a função assinava. Agora o
   * papel assina também. A distinção entre os dois continua existindo em todo o
   * resto do portal — uma é função específica, o outro é papel —; o que a
   * decisão de pagamento faz é somar os dois.
   */
  const ehCLevel = role === 'cfo'
  /**
   * `ehRh` fica de fora de propósito: é ele que abre fechar folha e o modal de
   * ajustes. (Agendar e recusar adiantamento saíram desta lista: passaram a ser
   * do RH e do CFO — ver `podeDecidir`.) A função específica entra aqui, e por isso
   * herda inteiro o modo somente-leitura que o C-Level já usa — o
   * `<Tag>Somente leitura</Tag>`, as colunas de Ação escondidas, os `colSpan`
   * ajustados. Nada disso precisou ser escrito de novo.
   */
  const vePagamentos = role === 'rh' || role === 'cfo' || ehFinanceiro
  /**
   * A fila de adiantamentos: quem LÊ é mais gente do que quem DECIDE.
   *
   * Flag PRÓPRIA, e não `vePagamentos || ehAprovador`: o `vePagamentos` também
   * abre a aba "Pagamentos" (a folha), e o `/api/financeiro/folha` não aceita
   * `aprovador_financeiro`. Somar ali daria ao CFO uma aba que não carrega.
   */
  const veFilaDeAdiantamento = vePagamentos || ehAprovador || ehCro
  /**
   * Quem VÊ A COLUNA MOTIVO: os quatro que participam da fila — RH, CRO, CFO e
   * Financeiro. O recorte é o mesmo da `adiantamentos_da_gestao()` (0127): quem
   * decide alguma etapa precisa saber do que se trata; o C-Level (papel `cfo`)
   * contabiliza o valor e não precisa saber por quê.
   *
   * NÃO É MAIS "quem decide" (0127). Decidir virou coisa de ETAPA, e quem diz
   * de quem é cada uma é o `podeDecidir` — por linha, dentro do bloco. A
   * JUSTIFICATIVA do prestador continua fora disto: o banco a entrega nula para
   * todo mundo menos o RH, e a tela só desenha o que recebeu.
   */
  const veMotivoDoAdiantamento = ehRh || ehAprovador || ehCro
  /**
   * QUEM ESTÁ DECIDINDO, para o bloco da fila saber de quem é cada etapa.
   *
   * `funcaoEmVigor`, e não `funcao`: ver-como-outro-papel zera a função, e sem
   * isso o RH espiando a tela do C-Level veria botão que o C-Level não tem.
   *
   * ⚠️ MAS A FUNÇÃO SENDO VISTA CONTA (28/10/2026). "Ver como CFO" entrega
   *    `role = 'aprovador_financeiro'` e função nenhuma, e com a função zerada
   *    o chip da etapa do CFO não abria na prévia — o dono do sistema testava o
   *    fluxo por ela e concluía que o status não era clicável. A prévia existe
   *    para mostrar o que a OUTRA pessoa vê, e o que o CFO vê é o menu dele. É
   *    a mesma soma que `ehAprovador` e `ehCro` já fazem com o `role`.
   */
  const quemDecide: QuemDecide = {
    papel: role ?? '',
    funcao: funcaoEmVigor ?? (isFuncao(role) ? role : null),
  }
  /**
   * Quem LÊ a fila é mais gente do que quem decide: a §10 dá ao financeiro a
   * relação de todas as aprovações de pagamento, e o RH precisa dela para
   * marcar o prêmio como recebido.
   */
  const veAprovacoes = vePagamentos || ehAprovador
  /**
   * A comissão é do FINANCEIRO — o §5 diz "somente usuários com permissão de
   * Financeiro". O RH fica de fora, e é incomum neste portal: quem apura
   * comissão é quem paga, não quem cuida de pessoas. O C-Level entra porque a
   * folha inteira já é dele.
   */
  /**
   * A RESCISÃO é dos quatro que respondem pelo custo da saída.
   *
   * Mais gente do que a folha alcança: lá o CFO fica de fora de propósito
   * (`vePagamentos`), porque a folha não é assunto dele. Aqui é — a saída de
   * alguém é despesa que passa pela mesa dele.
   */
  const veRescisoes = vePagamentos || ehAprovador
  /*
   * QUEM DECIDE A RESCISÃO não é mais uma flag desta página (30/10/2026): é
   * pergunta de LINHA, respondida por `opcoesDeStatus` com o `quemDecide` acima
   * — o mesmo arranjo da fila de adiantamentos. O CFO (função
   * `aprovador_financeiro`) assina a primeira etapa, o Financeiro paga a
   * segunda e mexe no fim; o RH e o C-Level leem. A guarda das rotas continua
   * sendo a barreira de verdade.
   *
   * A BAIXA ANTIGA não tem mais tela: o botão "Marcar paga" saiu com a coluna
   * "Ação". A rota `/pagar` segue de pé — o que não existe é quem a chame.
   */

  /**
   * QUEM VÊ A ABA PREMIAÇÕES (28/10/2026) — ela veio de Folgas & recessos, e o
   * gate veio junto: é o do módulo `destaques` no registro central, o MESMO
   * `roles`/`funcoes` que guardava a rota `/destaques` e depois a aba em
   * Folgas. Líder, RH, C-Level e as duas funções do financeiro.
   *
   * Não dá para herdar o gate desta tela: o Financeiro é `roles: ALL`, e pedir
   * premiação é de quem lidera ou gere. Sem este `if`, todo colaborador veria
   * o formulário — e o backend recusaria o pedido só depois de ele estar
   * inteiro preenchido. O CRO alcança esta tela pela função e fica de fora
   * daqui pelo mesmo registro: ele decide diária, não assina premiação.
   *
   * `role` é a VISÃO (a prévia do RH troca-a de propósito) e `funcao` é a
   * função real; `alcancaModulo` olha as duas porque aqui o papel alcança a
   * tela primeiro e quem tem função entra como 'colaborador'.
   */
  const vePremiacoes = alcancaModulo('destaques', role, funcao)

  /**
   * A ABA "COMPROVANTES DE PAGAMENTO" (0107) é do RH, DO FINANCEIRO, DO CFO E
   * DO C-LEVEL.
   *
   * NASCEU MAIS ESTREITA, e a volta atrás é consciente. O recorte original era
   * só RH + Financeiro, com o argumento de que quem ASSINA o pagamento não é
   * quem guarda o recibo dele — a mesa autoriza, o Financeiro paga e arquiva, e
   * o RH acompanha. Aquela separação continua existindo de fato; o que mudou é
   * que ela deixou de ser o recorte pedido, e os dois acessos que decidem
   * pagamento passaram a ver e a anexar o recibo.
   *
   * "CFO" SÃO OS DOIS NOMES que este módulo usa, e os dois entraram: a função
   * `aprovador_financeiro` (`ehAprovador`) e o papel `cfo` (`ehCLevel`).
   *
   * A FLAG CONTINUA PRÓPRIA, em vez de virar `vePagamentos` ou `veAprovacoes`.
   * As listas hoje coincidem quase todas, e é justamente por isso: herdar de
   * outra flag faria um acesso novo em Aprovações aparecer aqui calado, e quem
   * revisasse esta aba não veria de onde ele veio. `ehFinanceiro` fica escrito
   * mesmo já cabendo em `ehAprovador` — o mesmo argumento de `operaPagamento`
   * contra `decide`: tirar a assinatura do Financeiro não deve lhe tirar junto
   * o arquivo que ele guarda.
   *
   * QUEM SEGUE FORA: CRO, líder e colaborador — nenhum decide nem opera
   * pagamento. A barreira de verdade está nas duas rotas, em `requireAcesso`,
   * nos dois verbos. Aqui só se esconde a aba que o servidor recusaria.
   */
  const veComprovantesDePagamento = ehRh || ehFinanceiro || ehAprovador || ehCLevel

  /**
   * QUEM ALCANÇA A PÁGINA "COMISSÃO" (0108) — os quatro que operam a folha.
   *
   * Era `ehFinanceiro || role === 'cfo'`, a régua da aba de IMPORTAR PLANILHA,
   * que saiu do portal: o §5 dizia "somente usuários com permissão de
   * Financeiro poderão fazer upload", e o C-Level entrava porque a folha é
   * dele. A página nova não importa nada — ela LANÇA e APROVA comissão —, e por
   * isso a régua passou a ser a da folha: RH, C-Level e as duas funções do
   * financeiro, a mesma lista de `POST /api/solicitacoes/comissoes` e de
   * `GET /api/financeiro/rescisoes`.
   *
   * Não é de qualquer autenticado, ao contrário da compra e da nota fiscal: ali
   * a pessoa pede algo PARA SI; aqui se lança o valor de OUTRA pessoa.
   */
  const veComissao = ehRh || role === 'cfo' || ehAprovador
  /**
   * Quem ABRE reembolso e diária é a liderança — o mesmo `requireRole` das duas
   * rotas. O colaborador não pede o próprio reembolso: quem responde pela
   * despesa é quem autorizou o gasto. Ele lê os dele na mesma aba, e é para
   * isso que a aba aparece para todo mundo.
   */
  const podeSolicitar = role === 'lider' || role === 'rh' || role === 'cfo'
  /**
   * Quem pode ser o PRÓPRIO beneficiário de reembolso e diária.
   *
   * A regra geral é que ninguém abre a própria despesa: quem responde por ela é
   * quem autorizou o gasto, e é o líder que lança a do liderado. O RH é a
   * exceção por falta de alternativa — acima dele não há quem lance a dele, e
   * sem isso a pessoa não recebe o que gastou do próprio bolso. O conflito não
   * se abre porque quem ASSINA continua sendo outro: a aprovação é do CFO.
   *
   * Vale só aqui. Premiação para si mesmo segue proibida nos três lugares que a
   * barram (a aba de Destaques, `autorizarPessoa` no backend e o gêmeo em
   * `supabase/functions/api/`): prêmio que a pessoa se dá é prêmio sem quem
   * reconheça, e nenhuma falta de alternativa justifica isso.
   */
  const podeSerSiMesmo = role === 'rh'

  /*
   * NA DIÁRIA o líder também entra na própria lista: ele trabalha no evento
   * como todo mundo, e a tabela oficial tem coluna própria para líderes. O
   * conflito não se abre porque quem ASSINA continua sendo o CFO. O reembolso
   * fica como está — para si mesmo, só o RH, que não tem ninguém acima.
   */
  const podeSerSiMesmoNaDiaria = podeSerSiMesmo || role === 'lider'

  const [segmento, setSegmento] = useState<Segmento>(() =>
    role === 'aprovador_cro' ? 'diarias' : 'adiantamento',
  )
  const [adiantamentos, setAdiantamentos] = useState<Adiantamento[]>([])
  const [solicitacoes, setSolicitacoes] = useState<Premiacao[]>([])
  /**
   * A PRIMEIRA leitura ainda está em voo — e ela alimenta TODAS as abas.
   *
   * As listas nascem `[]`, e `[]` é o que as tabelas desenham como "Nenhuma
   * solicitação." Numa tela de dinheiro essa frase é pior que em qualquer
   * outra: "Nenhum pagamento aguardando aprovação" lido meio segundo antes da
   * fila chegar é a resposta errada para a pergunta mais cara da mesa.
   *
   * Vale só para a primeira: as recargas depois de cada decisão acontecem com
   * a tabela na tela, e trocá-la por esqueleto faria a fila piscar a cada
   * aprovação.
   */
  const [carregando, setCarregando] = useState(true)
  /** A lista da gestão (RH e C-level), já sem motivo para quem não é RH. */
  const [daGestao, setDaGestao] = useState<Adiantamento[]>([])
  const [perfis, setPerfis] = useState<Record<string, PerfilResumo>>({})
  /**
   * Quem já foi desligado, por id. Fica SEPARADO de `perfis` de propósito:
   * `perfis` é o mapa de NOMES, e o histórico precisa dele inteiro — a despesa
   * de quem saiu em julho aconteceu e tem que continuar com nome próprio na
   * tabela, não virar "—". Este mapa serve só para tirar a pessoa dos
   * `<select>` de reembolso e diária, que são decisão futura.
   */
  const [desligados, setDesligados] = useState<Record<string, true>>({})
  /**
   * A LISTA RECORTADA PELA VISÃO — e não pelo que a pessoa é.
   *
   * O banco devolve tudo a quem tem a função (policy da 0056, que concede à
   * PESSOA e está certa). Mas abrir esta tela pelo próprio papel é abrir a tela
   * do colaborador, e ali só cabem as dele. O recorte é feito uma vez, aqui, e
   * não em cada aba: reembolso, diária e nota fiscal saem todos deste mesmo
   * array, e três filtros separados divergiriam no dia em que alguém mexesse
   * num só.
   *
   * A aba Histórico não perde nada com isto: ela só é alcançada por RH,
   * C-Level, Financeiro e CFO — visões que recebem a lista inteira.
   */
  // O time do líder: o gestor direto de `perfis` MAIS a squad que ele lidera e
  // os colaboradores do setor dele (`meu_time()`, 0098/0102) — a mesma régua da
  // policy e do servidor.
  const meuTime = useMeuTime()
  const liderados = useMemo(
    () =>
      new Set([
        ...Object.values(perfis)
          .filter((p) => p.gestor_id === meuId)
          .map((p) => p.id),
        ...meuTime,
      ]),
    [perfis, meuId, meuTime],
  )
  /**
   * O RECORTE DA LISTA acompanha a função, pelo mesmo motivo das abas acima.
   *
   * Sem isto o conserto ficaria pela metade e de um jeito pior que o bug: o CFO
   * acharia a aba Histórico e ela abriria VAZIA — `solicitacoesDaVisao` com a
   * visão 'colaborador' entrega só o que é dele. Uma fila vazia parece "não há
   * nada para decidir", que é uma resposta errada e crível.
   */
  const visaoDaLista = funcaoEmVigor ?? role
  const visiveis = useMemo(
    () => solicitacoesDaVisao(solicitacoes, visaoDaLista, meuId, liderados),
    [solicitacoes, visaoDaLista, meuId, liderados],
  )

  /**
   * O QUE ESTÁ NA MESA DO CFO — a tabela da aba Histórico (o que espera decisão
   * e o decidido), e as pílulas de Diárias e Comissão da aba Nota Fiscal.
   *
   * A NOTA FISCAL NÃO PASSA POR AQUI — nem na fila, nem no decidido.
   *
   * Ela nunca foi decisão do CFO: é uma cobrança do prestador, e o que a empresa
   * registra sobre ela é se o pagamento saiu (aguardando ↔ pago, na própria aba
   * NF). Enquanto entrava nesta lista, a mesa de quem assina mostrava dezenas de
   * linhas que ninguém ia assinar, e a fila deixava de responder "o que falta
   * decidir?".
   *
   * O CORTE É AQUI, E NÃO DENTRO DAS ABAS, porque é a mesma exclusão para três
   * leituras agora: dois filtros separados divergiriam no dia em que alguém
   * mexesse num só — e com as pílulas da NF lendo a mesma fila, divergir
   * significaria a aba do prestador e a mesa do CFO mostrando diárias
   * diferentes do mesmo mês.
   *
   * `solicitacoes`, e não `visiveis`: o Histórico é alcançado por quem lê a
   * lista inteira pela policy, e passar o recorte abriria a fila vazia para o
   * CFO. O recorte por pessoa que as pílulas da NF precisam é feito dentro de
   * `composicaoDaNf`, por `beneficiario_id`.
   */
  const naMesaDoCfo = useMemo(
    () => solicitacoes.filter((s) => s.tipo !== 'nota_fiscal' && chegouAMesa(s)),
    [solicitacoes],
  )

  /**
   * QUEM ESTÁ OLHANDO, num objeto só — a régua que a célula de status e o botão
   * de excluir consultam.
   *
   * Montado aqui, e não em cada aba: Diárias e Notas fiscais precisam da mesma
   * régua, e dois literais separados divergiriam no dia em que alguém
   * acrescentasse um acesso a um deles. Quem decide o que cada acesso pode
   * fazer, e em que tipo, é `statusDaSolicitacao` — este objeto só diz quem é.
   */
  /*
   * `ehRh` e `ehCro` entram aqui, e é a mudança: os dois não decidiam pagamento
   * nenhum. Na tabela de DIÁRIAS eles mandam no status — qualquer estado vira
   * qualquer outro —, porque é quem conserta o lançamento errado de um evento
   * que despejou dezenas de linhas. `mandaNoStatus` em `statusDaSolicitacao`
   * tem o porquê e, mais importante, o que isso NÃO afrouxa.
   *
   * Nos outros tipos nada muda: a régua antiga é que responde, e lá o RH e o
   * CRO continuam de fora.
   */
  /**
   * DE ONDE SAEM OS NOMES — e a escolha é pela identidade REAL, nunca pela visão.
   *
   * Era um bug, e dos quietos: a fonte era escolhida pelas flags de visão. Quem
   * responde pelos nomes, porém, é o banco, e o banco só conhece o papel e a
   * função REAIS — `AcessoProvider` troca o `role` e não toca em `realRole` nem
   * em `funcao`, de propósito.
   *
   * O resultado era a prévia "Ver como → CRO" abrindo a aba Diárias com a
   * coluna "Colaborador" inteira em "—": a tela via a visão 'aprovador_cro' e
   * pedia à `pessoas_das_diarias()`, que abre com
   * `current_funcao() = 'aprovador_cro'` — falso para o RH. Lista vazia, HTTP
   * 200, nenhum erro para mostrar.
   *
   * A ordem é a de quem ALCANÇA MAIS:
   *
   *   1. papel `rh`/`cfo` leem `profiles` INTEIRA pela policy (0044) — a fonte
   *      mais completa, e a única que inclui os desligados, de que o histórico
   *      precisa para não perder o nome de quem já saiu;
   *   2. função `financeiro` → `prestadores_do_financeiro()` (0053);
   *   3. função `aprovador_cro` → `pessoas_das_diarias()` (0099), a única porta
   *      que responde ao CRO: a policy de `profiles` não conhece função
   *      específica, e não vai conhecer — ela protege `gestor_id` e as colunas
   *      da senha provisória;
   *   4. o resto (líder, colaborador) lê `profiles`, que a policy recorta no
   *      gestor e no próprio dono.
   */
  const fonteDosNomes =
    realRole === 'rh' || realRole === 'cfo'
      ? 'profiles'
      : funcao === 'financeiro'
        ? 'prestadores_do_financeiro'
        : funcao === 'aprovador_cro'
          ? 'pessoas_das_diarias'
          : 'profiles'

  const permissaoDeStatus = useMemo<PermissaoDeStatus>(
    () => ({ ehAprovador, ehFinanceiro, ehCLevel, ehRh, ehCro, meuId }),
    [ehAprovador, ehFinanceiro, ehCLevel, ehRh, ehCro, meuId],
  )

  const [toastMsg, setToastMsg] = useState('')
  const toastTimer = useRef<number | undefined>(undefined)

  const avisar = useCallback((msg: string) => {
    setToastMsg(msg)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMsg(''), 3200)
  }, [])

  /**
   * Duas leituras, de propósito.
   *
   * A TABELA devolve o que o RLS libera ao dono — o próprio pedido, com motivo.
   * A FUNÇÃO `adiantamentos_da_gestao()` (0046) devolve a lista da gestão, e é
   * ela que apaga motivo e justificativa para quem não é RH. O C-level lê o
   * valor a contabilizar sem ler por que a pessoa pediu, e isso acontece no
   * banco: um erro de tela não tem como vazar o campo.
   */
  const recarregar = useCallback(async () => {
    const [
      { data: dataAdiantamentos },
      { data: dataGestao },
      { data: dataPerfis },
      { data: dataSolicitacoes },
      { data: dataDesligados },
    ] = await Promise.all([
      supabase.from('adiantamentos').select('*').order('created_at', { ascending: false }),
      supabase.rpc('adiantamentos_da_gestao'),
      // O mapa de NOMES — ver `fonteDosNomes`, que é quem escolhe a porta.
      fonteDosNomes === 'prestadores_do_financeiro' || fonteDosNomes === 'pessoas_das_diarias'
        ? supabase.rpc(fonteDosNomes)
        : supabase.from('profiles').select('id, nome, setor, cargo, gestor_id, fora_da_folha'),
      // Sem `.eq('tipo', …)`: a fila do CFO é de TODAS as solicitações, e as
      // fases seguintes acrescentam reembolso, diária, NF e distrato à mesma
      // tabela. Filtrar por 'premiacao' aqui viraria uma linha esquecida que
      // faz o tipo novo não aparecer para ninguém.
      supabase
        .from('solicitacoes_financeiras')
        .select('*')
        .order('created_at', { ascending: false }),
      /*
       * Quem saiu não pode receber reembolso nem diária nova. Vem da RPC, e não
       * da tabela: a policy de `desligamentos` (0004) libera só RH/C-Level e o
       * próprio dono, porque ali moram motivo e observação da saída — o LÍDER,
       * que é justamente quem abre as duas solicitações, lia zero linhas e
       * continuava vendo os desligados no seletor. `desligados_ids` (0049)
       * devolve só os ids, que é tudo o que a tela precisa saber.
       *
       * A `prestadores_do_financeiro()` já corta os desligados sozinha, mas ela
       * só responde a quem tem a função específica — e nenhum dos papéis que
       * abre solicitação (líder, RH, CFO) passa por ela.
       */
      supabase.rpc('desligados_ids'),
    ])
    setAdiantamentos((dataAdiantamentos ?? []) as Adiantamento[])
    setDaGestao((dataGestao ?? []) as Adiantamento[])
    setSolicitacoes((dataSolicitacoes ?? []) as Premiacao[])
    const mapa: Record<string, PerfilResumo> = {}
    for (const p of (dataPerfis ?? []) as PerfilResumo[]) mapa[p.id] = p
    setPerfis(mapa)
    const saidos: Record<string, true> = {}
    for (const d of (dataDesligados ?? []) as { user_id: string }[]) saidos[d.user_id] = true
    setDesligados(saidos)
  }, [fonteDosNomes])

  useEffect(() => {
    void recarregar().finally(() => setCarregando(false))
    return () => window.clearTimeout(toastTimer.current)
  }, [recarregar])

  const minhas = adiantamentos.filter((a) => a.user_id === meuId)

  return (
    /*
     * `fin-sem-cor` APAGA A COR DAS TABELAS DESTA ABA, e só desta.
     *
     * Duas famílias saem: o acento por coluna (`--acento`, que pintava o
     * cabeçalho clicado e a coluna inteira) e os chips de status, que ficam
     * monocromáticos — o veredicto se lê no texto.
     *
     * A classe fica NA RAIZ, e a remoção é por CSS escopado, porque
     * `ThOrdenavel`, as variáveis de acento e os chips `.tp` são compartilhados
     * com Folgas e Destaques, onde a cor continua valendo. Apagar na origem
     * mudaria duas telas que ninguém pediu para mudar.
     */
    <div className="wrap fin-sem-cor">
      <PageHead
        title="Financeiro"
        subtitle="Adiantamentos e folha de pagamentos. Dados confidenciais: cada prestador vê apenas os próprios pedidos; a folha é restrita ao RH e C-Level."
      />

      <div className="ftabs">
        <button
          type="button"
          className={`gtab ${segmento === 'adiantamento' ? 'active' : ''}`.trim()}
          onClick={() => setSegmento('adiantamento')}
        >
          Adiantamento
        </button>
        {/*
          ADIANTAMENTO, RESCISÃO, REEMBOLSO E COMISSÕES SÃO QUATRO ABAS (06/10/2026).
          Eram duas, cada uma com um switch que trocava a página inteira — e a
          segunda página ficava escondida atrás de um controle que nem todo
          mundo achava. Rescisão e Comissões só aparecem para quem as alcança.
        */}
        {veRescisoes && (
          <button
            type="button"
            className={`gtab ${segmento === 'rescisoes' ? 'active' : ''}`.trim()}
            onClick={() => setSegmento('rescisoes')}
          >
            Rescisão
          </button>
        )}
        {vePagamentos && (
          <button
            type="button"
            className={`gtab ${segmento === 'pagamentos' ? 'active' : ''}`.trim()}
            onClick={() => setSegmento('pagamentos')}
          >
            Folha de Pagamentos
          </button>
        )}
        {/* Reembolsos e diárias são de TODO MUNDO: o colaborador vê os dele, e
            o RLS já garante que veja só isso. Esconder a aba de quem tem
            registro para ler o obrigaria a perguntar ao líder. */}
        <button
          type="button"
          className={`gtab ${segmento === 'reembolsos' ? 'active' : ''}`.trim()}
          onClick={() => setSegmento('reembolsos')}
        >
          Reembolso
        </button>
        {/* Comissão é lançamento de TERCEIRO: só quem opera a folha — a mesma
            lista da rota `POST /api/solicitacoes/comissoes`. */}
        {veComissao && (
          <button
            type="button"
            className={`gtab ${segmento === 'comissoes' ? 'active' : ''}`.trim()}
            onClick={() => setSegmento('comissoes')}
          >
            Comissões
          </button>
        )}
        <button
          type="button"
          className={`gtab ${segmento === 'diarias' ? 'active' : ''}`.trim()}
          onClick={() => setSegmento('diarias')}
        >
          Diárias
        </button>
        {/* A NF é de todo mundo: cada prestador manda a própria. */}
        <button
          type="button"
          className={`gtab ${segmento === 'nf' ? 'active' : ''}`.trim()}
          onClick={() => setSegmento('nf')}
        >
          Nota Fiscal
        </button>
        {/* A compra é de todo mundo: qualquer funcionário pede, e vê as dele. */}
        <button
          type="button"
          className={`gtab ${segmento === 'compras' ? 'active' : ''}`.trim()}
          onClick={() => setSegmento('compras')}
        >
          Solicitações
        </button>
        {/* Premiação é pedido de dinheiro: nasce aqui, passa pela mesa do CFO
            e aparece no Histórico ao lado. Veio de Folgas em 28/10/2026 — ver
            `vePremiacoes`. */}
        {vePremiacoes && (
          <button
            type="button"
            className={`gtab ${segmento === 'premiacoes' ? 'active' : ''}`.trim()}
            onClick={() => setSegmento('premiacoes')}
          >
            Premiações
          </button>
        )}
        {veAprovacoes && (
          <button
            type="button"
            className={`gtab ${segmento === 'aprovacoes' ? 'active' : ''}`.trim()}
            onClick={() => setSegmento('aprovacoes')}
          >
            Histórico
          </button>
        )}
        {veComprovantesDePagamento && (
          <button
            type="button"
            className={`gtab ${segmento === 'comprovantes' ? 'active' : ''}`.trim()}
            onClick={() => setSegmento('comprovantes')}
          >
            Comprovantes de pagamento
          </button>
        )}
      </div>

      {segmento === 'adiantamento' && (
        <>
          <BlocoSolicitar
            ehRh={ehRh}
            perfis={perfis}
            desligados={desligados}
            recarregar={recarregar}
            avisar={avisar}
          />
          {/*
            O RH NÃO VÊ "MEUS ADIANTAMENTOS", e o bloco de PEDIR continua ali.
            A diferença entre os dois é o ponto: ele também é colaborador e pede
            como qualquer outro; o que não precisa é da SEGUNDA lista — os
            pedidos dele já aparecem na fila que ele mesmo despacha, logo
            abaixo, e no meio do caminho essa lista empurrava o trabalho de
            verdade para baixo da dobra.

            É de TELA, e não de dado: a rota e a RLS seguem entregando os
            adiantamentos dele como antes.
          */}
          {!ehRh && <BlocoMeus minhas={minhas} carregando={carregando} />}
          {veFilaDeAdiantamento && (
            <BlocoGestao
              veMotivo={veMotivoDoAdiantamento}
              quem={quemDecide}
              carregando={carregando}
              adiantamentos={daGestao}
              perfis={perfis}
              recarregar={recarregar}
              avisar={avisar}
            />
          )}
        </>
      )}
      {/* `veRescisoes` de novo aqui, e não só no botão: é a segunda tranca. A
          barreira de verdade é o `requireAcesso` das rotas de rescisão. */}
      {segmento === 'rescisoes' && veRescisoes && (
        <AbaRescisoes
          /* Papel e função de quem olha: é o que diz, linha a linha, de quem é
             a etapa — o MESMO `quemDecide` da fila de adiantamentos, porque é
             o mesmo fluxo. A barreira real é o `requireAcesso` das rotas. */
          quem={quemDecide}
          /* A decisão abre um DISTRATO, que é linha de `solicitacoes_financeiras`
             — a lista que a aba Histórico lê. Sem isto, a rescisão saía daqui e
             só aparecia lá depois de um F5. */
          recarregar={recarregar}
          avisar={avisar}
        />
      )}
      {segmento === 'pagamentos' && vePagamentos && <AbaPagamentos ehRh={ehRh} avisar={avisar} />}
      {segmento === 'reembolsos' && (
        <AbaReembolsos
          meuId={meuId}
          carregando={carregando}
          podeSolicitar={podeSolicitar}
          solicitacoes={visiveis.filter((s) => s.tipo === 'reembolso')}
          perfis={perfis}
          desligados={desligados}
          podeSerSiMesmo={podeSerSiMesmo}
          quem={quemDecide}
          recarregar={recarregar}
          avisar={avisar}
        />
      )}
      {segmento === 'comissoes' && veComissao && (
        <PaginaDeComissao
          carregando={carregando}
          /* A lista INTEIRA, e não `visiveis`: quem alcança esta aba é quem
             opera a folha, e os quatro leem todas as solicitações pela policy
             da 0056. O recorte de visão faria a tabela abrir vazia para quem
             tem todo o direito a ela — o mesmo bug que `visaoDaLista` documenta. */
          solicitacoes={solicitacoes.filter((s) => s.tipo === 'comissao')}
          perfis={perfis}
          desligados={desligados}
          permissaoDeStatus={permissaoDeStatus}
          recarregar={recarregar}
          avisar={avisar}
        />
      )}
      {segmento === 'diarias' && (
        <AbaDiarias
          meuId={meuId}
          carregando={carregando}
          podeSolicitar={podeSolicitar}
          solicitacoes={visiveis.filter((s) => s.tipo === 'diaria')}
          perfis={perfis}
          desligados={desligados}
          podeSerSiMesmo={podeSerSiMesmoNaDiaria}
          permissaoDeStatus={permissaoDeStatus}
          recarregar={recarregar}
          avisar={avisar}
        />
      )}
      {segmento === 'nf' && (
        <AbaNotaFiscal
          meuId={meuId}
          carregando={carregando}
          solicitacoes={visiveis.filter((s) => s.tipo === 'nota_fiscal')}
          /* A fila da mesa do CFO, de onde saem as pílulas de Diárias e
             Comissão. A MESMA lista que a aba Histórico mostra
             — ver `naMesaDoCfo`. Quem recorta por pessoa é `composicaoDaNf`. */
          fila={naMesaDoCfo}
          perfis={perfis}
          permissaoDeStatus={permissaoDeStatus}
          quem={quemDecide}
          recarregar={recarregar}
          avisar={avisar}
        />
      )}
      {segmento === 'compras' && (
        <AbaCompras
          meuId={meuId}
          carregando={carregando}
          /* QUEM DECIDE A COMPRA (0122): o Financeiro e o CFO — os dois nomes
             que este módulo usa para o CFO (a função `aprovador_financeiro`, que
             `ehAprovador` carrega, e o papel `cfo`, que é `ehCLevel`). O RH fica
             de fora: quem cuida de pessoas não decide a compra de uma cadeira.
             A barreira real é o `requireAcesso` das duas rotas. */
          podeDecidir={ehAprovador || ehCLevel}
          quem={quemDecide}
          solicitacoes={visiveis.filter((s) => s.tipo === 'compra')}
          perfis={perfis}
          recarregar={recarregar}
          avisar={avisar}
        />
      )}
      {segmento === 'aprovacoes' && veAprovacoes && (
        <AbaHistorico
          carregando={carregando}
          /* TODAS as solicitações, e não `naMesaDoCfo` (29/10/2026): o Histórico
             contabiliza tudo o que está nas tabelas do Financeiro — a nota
             fiscal e a compra em triagem incluídas. O corte da mesa continua
             valendo só para as pílulas de Diárias e Comissão da aba Nota
             Fiscal, que é quem ainda lê `naMesaDoCfo`. */
          solicitacoes={solicitacoes}
          /* A MESMA lista da fila de adiantamentos: motivo e justificativa já
             vêm recortados do banco para quem não é RH. */
          adiantamentos={daGestao}
          perfis={perfis}
        />
      )}
      {/*
        O PAINEL DE PREMIAÇÕES É O DO MÓDULO `destaques`, com a moldura daqui.
        Montado SÓ depois da primeira visita e escondido dali em diante
        (`PainelDeAba`), e não `segmento === 'premiacoes' && …` como as outras
        abas: o formulário de premiação tem motivo, valor e justificativa, e
        uma passada pela aba Reembolso não pode apagar o que já foi escrito.
        As quatro consultas do painel saem na primeira visita, não ao abrir o
        Financeiro.
      */}
      {vePremiacoes && (
        <PainelDeAba ativa={segmento} aba="premiacoes">
          <PainelDestaques aba="premiacoes" />
        </PainelDeAba>
      )}

      {segmento === 'comprovantes' && veComprovantesDePagamento && (
        <AbaComprovantesPagamento
          carregando={carregando}
          /*
           * A LISTA INTEIRA, como em Aprovações — e não `visiveis`.
           *
           * `solicitacoesDaVisao` recorta pelo que a PESSOA pediu ou recebeu, e
           * esta aba é alcançada só por RH e Financeiro, visões que leem tudo
           * pela policy da 0056. Passar o recorte faria a aba abrir vazia para
           * quem tem todo o direito a ela — o mesmo bug que `visaoDaLista`
           * documenta lá em cima.
           *
           * Quem corta o que entra é `pagamentosParaComprovar`, dentro da aba:
           * a mesma régua da mesa, com o veredicto a mais.
           */
          solicitacoes={solicitacoes}
          perfis={perfis}
          recarregar={recarregar}
          avisar={avisar}
        />
      )}

      <Toast show={toastMsg !== ''}>{toastMsg}</Toast>
    </div>
  )
}

/* ───────────────────────── Solicitar adiantamento ──────────────────────── */

// Sem `meuId`: o bloco deixou de ler a ficha do solicitante, e manter a prop
// convidaria a reintroduzir a leitura do salário aqui.
/**
 * O PEDIDO DE EMERGÊNCIA DO RH (0128).
 *
 * Para o RH, o mesmo bloco ganha duas liberdades: a PESSOA (qualquer uma ativa,
 * ele incluso) e a DATA (qualquer uma — hoje, ou passada quando o dinheiro já
 * saiu). As quartas-feiras com 48h de antecedência continuam sendo a regra de
 * quem pede para si. As três etapas não mudam: emergência muda quem abre, não
 * quem assina.
 *
 * Os campos do RH são OUTROS, e não os do colaborador destravados: a lista de
 * quartas não comporta "amanhã", e esconder o seletor de pessoa atrás de uma
 * chave deixaria o RH abrir em nome próprio sem perceber.
 */
function BlocoSolicitar({
  ehRh,
  perfis,
  desligados,
  recarregar,
  avisar,
}: {
  ehRh: boolean
  perfis: Record<string, PerfilResumo>
  /** Ids de quem foi desligado — sai do seletor: não há folha para descontar. */
  desligados: Record<string, true>
  recarregar: () => Promise<void>
  avisar: (msg: string) => void
}) {
  /** Em nome de quem — só o RH escolhe. Vazio = o próprio colaborador logado. */
  const [quemRecebe, setQuemRecebe] = useState('')
  const [valor, setValor] = useState('')
  const [motivo, setMotivo] = useState<MotivoAdiantamento | ''>('')
  const [justificativa, setJustificativa] = useState('')
  /** Contexto livre e opcional (0131). Nunca barra o envio; vazio vai `null`. */
  const [motivacao, setMotivacao] = useState('')
  const [recebimento, setRecebimento] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  /**
   * SANFONA, FECHADA POR PADRÃO (05/11/2026) — pedido do dono do sistema.
   *
   * A aba Adiantamento é a que abre, e este formulário ocupava a primeira
   * dobra para todo mundo — inclusive para quem entra só para olhar a fila ou
   * os próprios pedidos. Fechado, o card é uma linha com o título; quem quer
   * pedir clica e o formulário desce.
   *
   * O estado mora AQUI, com o do formulário, e não na página: trocar de aba
   * remonta o bloco e zera os campos de todo jeito, e um card que voltasse
   * aberto sobre um formulário vazio prometeria um rascunho que não existe.
   */
  const [aberto, setAberto] = useState(false)

  const quartas = useMemo(() => proximasQuartas(), [])

  /*
   * Quem o RH pode escolher: gente ATIVA e NA FOLHA. O corte dos desligados é
   * aqui, e não em `perfis`, pelo motivo do reembolso: o mapa de nomes segue
   * inteiro para o histórico. E o servidor recusa de novo — este é só o atalho.
   *
   * `fora_da_folha` (0100) é a conta de TI que administra o portal: tem perfil,
   * tem papel, não tem desligamento — e aparecia aqui como alguém a quem pagar
   * (02/11/2026). Adiantamento é desconto em folha; quem não tem folha não entra.
   * `!== true`, e não `!p.fora_da_folha`: coluna ausente mantém a pessoa, como
   * em `computarFolha`.
   */
  const pessoas = useMemo(
    () =>
      ehRh
        ? Object.values(perfis)
            .filter((p) => !desligados[p.id] && p.fora_da_folha !== true)
            .sort((a, b) => (a.nome ?? '').localeCompare(b.nome ?? ''))
        : [],
    [ehRh, perfis, desligados],
  )

  // Esta tela NÃO lê `fichas.valor_mensal`. O salário base era exibido aqui em
  // três lugares — o próprio valor, o limite de 30% (que é o salário ÷ 3,33) e
  // o percentual do pedido (valor ÷ percentual × 100). Qualquer um deles
  // entrega o salário a quem passar por trás. Quem precisa do número é o RH,
  // no bloco dele, atrás de acesso restrito; o backend calcula tudo sozinho a
  // partir da ficha, sem passar pelo navegador de quem pede.
  // `valor` já é o decimal canônico do `InputMoeda` ('3500.50') — nada de
  // trocar vírgula por ponto aqui. Vazio dá 0 e cai na validação abaixo.
  const valorNum = Number(valor)

  async function enviar() {
    setErro('')
    if (ehRh && !quemRecebe) {
      setErro('Escolha quem vai receber o adiantamento.')
      return
    }
    if (!Number.isFinite(valorNum) || valorNum <= 0) {
      setErro('Informe o valor do adiantamento.')
      return
    }
    if (!motivo) {
      setErro('Escolha o motivo do adiantamento.')
      return
    }
    if (motivo === 'outro' && !justificativa.trim()) {
      setErro('Descreva a justificativa quando o motivo for "Outro".')
      return
    }
    if (!recebimento) {
      setErro('Escolha a data de recebimento desejada.')
      return
    }
    setEnviando(true)
    try {
      const { adiantamento } = await apiFetch<{
        adiantamento: { percentual: number | null; user_id?: string }
      }>('/api/financeiro/adiantamentos', {
        method: 'POST',
        body: JSON.stringify({
          valor: valorNum,
          motivo,
          justificativa: justificativa.trim() || null,
          motivacao: motivacao.trim() || null,
          recebimento_desejado: recebimento,
          // Só o RH manda: sem o campo, o servidor usa quem está logado.
          ...(ehRh ? { user_id: quemRecebe } : {}),
        }),
      })
      setQuemRecebe('')
      setValor('')
      setMotivo('')
      setJustificativa('')
      setMotivacao('')
      setRecebimento('')
      await recarregar()
      /*
       * A JANELA DE DEPLOY. A Netlify e a edge function sobem separadas, e a
       * função de antes da 0128 ignora `user_id` em silêncio: grava o pedido em
       * nome de quem está logado e responde 201. Sem esta conferência o RH leria
       * "enviado" sobre um pedido no nome DELE.
       */
      if (ehRh && adiantamento?.user_id != null && adiantamento.user_id !== quemRecebe) {
        setErro(
          'O servidor ainda não conhece o pedido de emergência e registrou este adiantamento em SEU nome. Recuse-o na fila abaixo e tente de novo em alguns minutos.',
        )
        return
      }
      // O percentual é do servidor e fica só nesta decisão — nunca vai à tela.
      avisar(
        ehRh
          ? `Adiantamento de ${perfis[quemRecebe]?.nome ?? 'colaborador'} aberto; segue para o CRO.`
          : acimaDoLimiteSugerido(adiantamento?.percentual)
            ? `Solicitação enviada. Ela ficou acima do limite sugerido de ${LIMITE_SUGERIDO_PCT}%; o RH vai avaliar.`
            : 'Solicitação de adiantamento enviada ao RH.',
      )
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível enviar a solicitação.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Block
      number={<Plus size={15} />}
      title="Solicitar adiantamento"
      subtitle="O pedido passa pelo CRO, pelo CFO e pelo Financeiro, nessa ordem"
      /* `<Tag>` é `<span>`: cabe dentro do cabeçalho-botão da sanfona. */
      headerRight={ehRh ? <Tag>Emergência · RH</Tag> : <Tag>Visão do colaborador</Tag>}
      recolhivel
      aberto={aberto}
      aoAlternar={() => setAberto((v) => !v)}
    >
      <div className="grid">
        {ehRh && (
          <Field label="Colaborador" required htmlFor="adiant-pessoa" hint="· qualquer pessoa ativa">
            <Select
              id="adiant-pessoa"
              value={quemRecebe}
              onChange={setQuemRecebe}
              placeholder="Selecione…"
              opcoes={pessoas.map((p) => ({ valor: p.id, label: rotuloDoColaborador(p) }))}
            />
          </Field>
        )}
        {/* O MESMO `InputMoeda` da ficha, da compra e da NF — uma máscara de
            dinheiro só no portal. Era `type="number"`: aceitava o ponto como
            decimal, não separava milhar e deixava '350050' ambíguo na tela de
            quem confere. O 'R$' sai do próprio componente, e é por isso que o
            rótulo não repete o símbolo. */}
        <Field label="Valor solicitado" required htmlFor="adiant-valor">
          <InputMoeda id="adiant-valor" valor={valor} placeholder="0,00" aoMudar={setValor} />
        </Field>
        <Field label="Motivo" required>
          <Select
            value={motivo}
            onChange={(v) => setMotivo(v as MotivoAdiantamento | '')}
            placeholder="— Escolha o motivo —"
            opcoes={(Object.keys(MOTIVO_LABEL) as MotivoAdiantamento[]).map((m) => ({
              valor: m,
              label: MOTIVO_LABEL[m],
            }))}
          />
        </Field>
        {ehRh ? (
          <Field
            label="Recebimento desejado"
            required
            htmlFor="adiant-data"
            hint="· emergência: qualquer data"
          >
            <input
              id="adiant-data"
              type="date"
              value={recebimento}
              onChange={(e) => setRecebimento(e.target.value)}
            />
          </Field>
        ) : (
          <Field label="Recebimento desejado" required hint="· pagamentos às quartas-feiras">
            <Select
              value={recebimento}
              onChange={setRecebimento}
              placeholder="— Escolha a quarta-feira —"
              opcoes={quartas.map((q) => ({ valor: q, label: formatarData(q) }))}
            />
          </Field>
        )}
        {/* A MOTIVAÇÃO (0131) não é a "Justificativa" logo abaixo. Aquela dá
            nome a uma categoria que a lista não tem, e por isso só aparece — e
            é obrigatória — no "Outro". Esta fica sempre à vista e nunca trava
            o envio: é o espaço para quem pede contar o contexto, se quiser. Só
            o RH a lê na fila; CRO, CFO e Financeiro decidem pela categoria. */}
        <Field label="Motivação" htmlFor="adiant-motivacao" hint="· opcional" className="full">
          <textarea
            id="adiant-motivacao"
            rows={3}
            placeholder="Se quiser, conte o contexto do pedido…"
            value={motivacao}
            onChange={(e) => setMotivacao(e.target.value)}
          />
        </Field>
      </div>

      {motivo === 'outro' && (
        <div className="f full" style={{ marginTop: 16 }}>
          <label>
            Justificativa <span className="req">*</span>
          </label>
          <textarea
            rows={3}
            placeholder="Descreva o motivo do adiantamento…"
            value={justificativa}
            onChange={(e) => setJustificativa(e.target.value)}
          />
        </div>
      )}

      <p className="flow-note" style={{ marginTop: 12 }}>
        {ehRh
          ? `O limite sugerido é de ${LIMITE_SUGERIDO_PCT}% do salário base de quem recebe. A fila mostra o pedido como aberto pelo RH, e ele é descontado na folha dessa pessoa.`
          : `O limite sugerido é de ${LIMITE_SUGERIDO_PCT}% do seu salário base por pedido. Acima disso o pedido continua valendo, e o RH avalia caso a caso.`}
      </p>
      {erro && <p className="login-err">{erro}</p>}

      <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end' }}>
        <Button variant="pri" onClick={() => void enviar()} disabled={enviando}>
          <Send size={16} /> {enviando ? 'Enviando…' : 'Solicitar'}
        </Button>
      </div>
    </Block>
  )
}

/* ─────────────────────────── Meus adiantamentos ────────────────────────── */

function BlocoMeus({ minhas, carregando }: { minhas: Adiantamento[]; carregando: boolean }) {
  const b = useBuscaNaColuna(COLUNAS_DOS_MEUS_ADIANTAMENTOS)
  const linhas = b.aplicar(minhas)
  return (
    <Block
      number={<ListChecks size={15} />}
      title="Meus adiantamentos"
      subtitle="Acompanhe o status e a resposta do RH"
      className="mt-4"
    >
      <BuscaNaColuna {...b.props} />
      <Table rolar={linhas.length > LINHAS_ANTES_DE_ROLAR}>
        {/* `th-ordenavel` é o que faz o cabeçalho continuar sendo cabeçalho no
            celular, em vez de virar a primeira linha do cartão. */}
        <thead className="th-ordenavel">
          <CabecalhoOrdenavel {...b.cabecalho} />
        </thead>
        <tbody>
          {carregando && (
            <EsqueletoDeTabela colunas={6} linhas={3} rotulo="Carregando os seus pedidos…" />
          )}
          {!carregando && linhas.length === 0 && (
            <tr>
              <td colSpan={6} style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}>
                {/* "NADA ENCONTRADO" NÃO É "NÃO SOLICITEI NADA". Diante de um
                    filtro, a segunda frase faria parecer que os pedidos
                    sumiram — e a coluna onde se procurou entra na frase porque
                    é ela que explica por que a linha visível não casou. */}
                {b.buscando
                  ? `Nada encontrado em ${b.rotuloDaColuna} para “${b.busca.trim()}”.`
                  : 'Você ainda não solicitou nenhum adiantamento.'}
              </td>
            </tr>
          )}
          {linhas.map((a) => (
            <tr key={a.id}>
              <td className="num">{formatarBRL(a.valor)}</td>
              <td>
                {a.motivo != null ? MOTIVO_LABEL[a.motivo] : '—'}
                {/* Um pedido que a pessoa não fez não pode aparecer na lista
                    dela como se tivesse feito (0128). */}
                {abertoPeloRh(a) && (
                  <div style={{ fontSize: 11, color: 'var(--biz)' }}>Aberto pelo RH</div>
                )}
              </td>
              <td className="num">{formatarData(a.recebimento_desejado)}</td>
              <td>
                <Pill variant={STATUS_PILL[a.status]}>{STATUS_LABEL[a.status]}</Pill>
              </td>
              <td className="num">{formatarData(a.data_pagamento)}</td>
              <td>{a.status === 'recusado' ? (a.justificativa_rh ?? '—') : '—'}</td>
            </tr>
          ))}
        </tbody>
      </Table>
      <p className="priv-note">
        Adiantamentos agendados são descontados na folha da competência definida pelo RH (por padrão,
        o mês seguinte ao pagamento).
      </p>
    </Block>
  )
}

/* ────────── Adiantamentos solicitados (RH, CFO e Financeiro decidem) ────────── */

/**
 * A lista de adiantamentos para a gestão.
 *
 * QUEM DECIDE são o RH, o CFO (`aprovador_financeiro`) e o Financeiro, que tem
 * os mesmos acessos do CFO (0101); o C-Level só contabiliza, e por isso não
 * recebe motivo nem coluna de ação.
 *
 * TRÊS ETAPAS, UMA FILA (0127). O pedido passa pelo CRO, pelo CFO e pelo
 * Financeiro, e o que cada linha oferece depende de DUAS coisas: em que etapa
 * ela está e quem está olhando. Por isso `decide` deixou de ser uma prop
 * booleana: quem responde isso é o `opcoesDeStatus`, linha por linha. O que
 * sobrou de prop é `veMotivo`, que só evita desenhar coluna vazia — o `motivo`
 * já chega nulo do banco para quem não decide (0046, alargada pela 0070, 0101
 * e 0127).
 *
 * A DECISÃO MORA NO CHIP DE STATUS (26/10/2026) — pedido do dono do sistema. A
 * coluna "Ação" saiu, e com ela os botões Aprovar/Recusar/Retroceder: clicar no
 * status abre as opções de quem está olhando, e só elas. É o mesmo movimento
 * que já tirou a "Ação" das Rescisões, do Histórico de decisões e das Diárias —
 * aquela coluna misturava ler a conta com mexer nela, e era a única que mudava
 * de largura conforme quem olhava.
 *
 * A BARREIRA REAL É O SERVIDOR. `podeDecidirEtapa`, nos dois services, recusa a
 * etapa que não é de quem pediu, e `definirStatusFinalDoAdiantamento` recusa a
 * alternância que furaria as três assinaturas; aqui só se esconde o menu que
 * levaria 403.
 *
 * SÓ ADIANTAMENTO (25/10/2026). A lista juntava reembolso e diária, e isso se
 * desfez: a aba se chama Adiantamento, e os outros dois têm aba própria com o
 * fluxo de decisão de cada um. Misturados, dois terços das linhas chegavam aqui
 * sem ação nenhuma e custavam três colunas — tipo, motivo e ação — que só o
 * adiantamento preenchia. Com o tipo fora, saíram também os filtros de tipo e
 * de período: o primeiro não tem mais o que recortar, e sobrou a pílula de
 * busca, que abre no Colaborador — a pergunta que esta fila responde é "cadê o
 * pedido do Matheus".
 */
function BlocoGestao({
  veMotivo,
  quem,
  adiantamentos,
  perfis,
  carregando,
  recarregar,
  avisar,
}: {
  /** Só para não desenhar a coluna Motivo vazia: o banco já a recorta. */
  veMotivo: boolean
  /** Papel e função de quem olha — é o que diz de quem é cada etapa. */
  quem: QuemDecide
  carregando: boolean
  adiantamentos: Adiantamento[]
  perfis: Record<string, PerfilResumo>
  recarregar: () => Promise<void>
  avisar: (msg: string) => void
}) {
  // É fila de trabalho: o que chegou agora é o que se decide agora.
  const todas = useMemo(
    () => [...adiantamentos].sort((x, y) => y.created_at.localeCompare(x.created_at)),
    [adiantamentos],
  )
  /*
   * O catálogo da busca MUDA COM `veMotivo`, como o `<thead>` muda: sem ele não há
   * coluna Motivo na tabela, e oferecê-la no dropdown deixaria procurar num
   * texto que não está na tela. `useMemo` porque o array novo a cada render
   * remontaria o `useMemo` de dentro do hook a cada tecla digitada.
   */
  const colunasDaBusca = useMemo(
    () =>
      colunasDaGestaoDeSolicitacoes({
        decide: veMotivo,
        nomeDe: (id) => perfis[id]?.nome ?? '—',
        setorDe: (id) => perfis[id]?.setor ?? '—',
      }),
    [veMotivo, perfis],
  )
  /*
   * AS ÁREAS SAEM DAS LINHAS, e não de uma lista de setores.
   *
   * O RH cria setor novo sem avisar ninguém, e catálogo cravado aqui ficaria
   * velho no dia seguinte: ofereceria setor que ninguém mais tem e esconderia
   * o que acabou de nascer. Derivando da fila, o dropdown só mostra área que
   * de fato está na tela — filtro que esvazia a tabela é filtro que mente.
   *
   * `setorDe` é o MESMO acessor do catálogo da busca (`colunasDaGestaoDeSolicitacoes`),
   * de propósito: duas formas de ler o setor dariam opção que não casa com o
   * texto da célula, e o recorte não acharia nada.
   */
  const areasDaFila = useMemo(() => {
    const vistos = new Set<string>()
    for (const a of adiantamentos) {
      const setor = perfis[a.user_id]?.setor
      if (setor != null && setor !== '') vistos.add(setor)
    }
    return [...vistos].sort((x, y) => x.localeCompare(y, 'pt-BR'))
  }, [adiantamentos, perfis])
  /*
   * O STATUS OFERECE O FLUXO INTEIRO, na ordem dele (28/10/2026): Aguardando
   * CFO → Pagar → Pago → Reprovado, mais o legado que estiver de fato na fila.
   * A regra mora em `opcoesDeStatusDoFluxo` (lib), porque a aba Rescisão fala
   * o mesmo vocabulário e o dropdown dela tem de contar a mesma história.
   */
  const statusDaFila = useMemo(
    () => opcoesDeStatusDoFluxo(adiantamentos.map((a) => a.status)),
    [adiantamentos],
  )
  /*
   * OS QUATRO FILTROS DESTA FILA (26/10/2026), ao lado da busca por nome.
   *
   * Cada um responde uma pergunta que a busca no Colaborador não responde: o
   * que chegou esta semana, o que é do Marketing, o que está esperando o CFO,
   * qual é o maior valor. É por isso que eles entram AQUI e não nas outras nove
   * tabelas — lá eles ofereceriam pergunta que a tabela não sabe responder.
   *
   * ⚠️ O STATUS É O DO ADIANTAMENTO (`STATUS_LABEL`), e não o das solicitações.
   *    A aba é de um tipo só desde 25/10; oferecer "Aguardando aprovação" ou
   *    "Recebida", que são de reembolso e diária, daria filtro que zera a
   *    tabela sem explicar por quê. Desde 28/10 ele lista o fluxo inteiro
   *    (ver `statusDaFila`), e não só o que está na fila.
   *
   * ⚠️ O `valor` NÃO GUARDA ORDEM. A pastilha dirige a mesma `ordem` do
   *    `CabecalhoOrdenavel` — ver o ⚠️ de `FiltrosDaBusca`.
   */
  /*
   * OS MESES TAMBÉM SAEM DAS LINHAS (28/10/2026). "Hoje / últimos 7 dias / este
   * mês" não alcançam o pedido de dois meses atrás, e um intervalo fixo
   * ("últimos 12 meses") ofereceria mês sem pedido — filtro que zera a tabela.
   * Lê a MESMA coluna `solicitado` do catálogo que o recorte usa, então o mês
   * oferecido é sempre o que a célula mostra.
   */
  const mesesDaFila = useMemo(
    () => mesesDasLinhas(todas, colunasDaBusca, 'solicitado'),
    [todas, colunasDaBusca],
  )
  const b = useBuscaNaColuna(colunasDaBusca, {
    data: { coluna: 'solicitado', meses: mesesDaFila },
    area: {
      coluna: 'area',
      opcoes: areasDaFila.map((setor) => ({ valor: setor, label: setor })),
    },
    status: {
      coluna: 'status',
      opcoes: statusDaFila,
    },
    valor: { coluna: 'valor' },
  })
  const lista = b.aplicar(todas)
  /* `filtrando`, e não `buscando`: a contagem do cabeçalho ("1 de 2") tem de
     acompanhar os quatro filtros, não só o texto digitado. Presa ao `buscando`,
     ela diria "2 adiantamentos" com uma linha na tela depois de filtrar por
     área — e quem olha concluiria que a tela perdeu uma linha. */
  const filtrando = b.filtrando
  /*
   * QUEM PARTICIPA DA FILA vê a coluna Motivo — os mesmos quatro (RH, CRO, CFO,
   * Financeiro). O C-Level (papel `cfo`) fica fora: contabiliza o valor, e não
   * há nada que ele possa clicar aqui.
   *
   * ERA O RECORTE DE DUAS COLUNAS — Motivo e Ação. A de Ação não existe mais, e
   * quem decide o quê passou a ser pergunta de LINHA (`opcoesDeStatus`), não de
   * tabela: o menu do chip aparece só onde há decisão a tomar.
   */
  const participaDaFila = veMotivo
  /* Colaborador, Área, Solicitado em, Valor, Status — mais Motivo para quem
     participa. ⚠️ O colSpan tem que acompanhar o `<thead>`: a coluna Ação saiu,
     e com ela o sétimo lugar, senão a linha de "nenhum adiantamento" estica a
     tabela além da última coluna. */
  const colunas = participaDaFila ? 6 : 5
  /**
   * A linha que vai virar `paga`, e POR QUAL PORTA.
   *
   * ⚠️ As duas portas pedem a MESMA data, e é por isso que o alvo carrega a
   *    porta em vez de haver dois modais: `aprovar` é a última etapa do
   *    Financeiro; `comoStatusFinal` é o RH corrigindo uma recusada de volta
   *    para paga. Sem a data não há competência, e sem competência a folha
   *    libera o adiantamento e NUNCA o desconta — sem erro e sem log.
   */
  const [pagarAlvo, setPagarAlvo] = useState<{
    linha: Adiantamento
    comoStatusFinal: boolean
  } | null>(null)
  const [dataPagamento, setDataPagamento] = useState('')
  const [recusaAlvo, setRecusaAlvo] = useState<Adiantamento | null>(null)
  const [justificativaRh, setJustificativaRh] = useState('')
  const [erro, setErro] = useState('')
  const [agindo, setAgindo] = useState(false)

  function fecharModais() {
    setPagarAlvo(null)
    setDataPagamento('')
    setRecusaAlvo(null)
    setJustificativaRh('')
    setErro('')
  }

  /**
   * As duas primeiras etapas aprovam EM UM CLIQUE, sem modal: não há nada para
   * digitar. A última abre o modal, porque ela precisa da DATA DE PAGAMENTO —
   * é dela que sai a competência do desconto, e sem competência a folha não
   * desconta o adiantamento do salário.
   */
  async function aprovarEtapa(a: Adiantamento) {
    if (aposAprovar(etapaDe(a.status) ?? 'aguardando_cfo') === 'paga') {
      setPagarAlvo({ linha: a, comoStatusFinal: false })
      return
    }
    setErro('')
    setAgindo(true)
    try {
      await apiFetch(`/api/financeiro/adiantamentos/${a.id}/aprovar`, { method: 'POST' })
      avisar('Adiantamento aprovado; seguiu para a etapa seguinte.')
      await recarregar()
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível aprovar o adiantamento.')
    } finally {
      setAgindo(false)
    }
  }

  /**
   * Libera o dinheiro, e o pagamento TEM DATA.
   *
   * ⚠️ AS DUAS PORTAS PASSAM AQUI, e a diferença é só a rota: a última etapa do
   *    Financeiro (`/aprovar`) e a correção do RH de recusada para paga
   *    (`PATCH /status`). O que não muda é a DATA: é dela que sai a competência
   *    do desconto, e `paga` sem competência é adiantamento que sai da conta da
   *    empresa e nunca volta do salário de ninguém — sem erro e sem log.
   */
  async function confirmarPagamento() {
    if (!pagarAlvo) return
    if (!dataPagamento) {
      setErro('Informe a data de pagamento.')
      return
    }
    setErro('')
    setAgindo(true)
    try {
      await apiFetch(
        `/api/financeiro/adiantamentos/${pagarAlvo.linha.id}/${pagarAlvo.comoStatusFinal ? 'status' : 'aprovar'}`,
        pagarAlvo.comoStatusFinal
          ? {
              method: 'PATCH',
              body: JSON.stringify({ status: 'paga', data_pagamento: dataPagamento }),
            }
          : { method: 'POST', body: JSON.stringify({ data_pagamento: dataPagamento }) },
      )
      fecharModais()
      avisar('Adiantamento aprovado para pagamento.')
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível aprovar o adiantamento.')
    } finally {
      setAgindo(false)
    }
  }

  /**
   * O FINANCEIRO MEXE NO FIM (28/10/2026): "pode mudar o estado do status mesmo
   * após aprovado", e a reprovada por ele "pode mudar para aprovado quando
   * quiser".
   *
   * ⚠️ VIRAR `paga` NÃO GRAVA DAQUI: cai no modal da data, porque liberar
   *    dinheiro exige competência de desconto — a mesma data que a etapa dele
   *    pede. Quem confere que a reprovação foi dele (pelo carimbo do CFO) é o
   *    service.
   *
   * VIRAR `recusado` É UM CLIQUE, sem justificativa: é a mesma régua da
   * `CelulaDeStatus` das Diárias. Aqui a mudança é CORREÇÃO do fim, não a
   * decisão de reprovar — essa acontece na etapa, com justificativa. E manda
   * só o status: quem APAGA `data_pagamento` e `competencia_desconto` é o
   * service, na mesma escrita — senão a folha seguiria descontando um
   * adiantamento reprovado.
   */
  /**
   * O status pelo `PATCH /status`. Para o Financeiro é só o FIM (pago ↔
   * reprovado); para o RH, que manda em qualquer status (06/11/2026), é
   * qualquer etapa — o servidor tem o desvio correspondente.
   */
  async function alternarStatusFinal(
    a: Adiantamento,
    status: ReturnType<typeof statusAlvoDoAdiantamento>,
  ) {
    if (status === 'paga') {
      setPagarAlvo({ linha: a, comoStatusFinal: true })
      return
    }
    setErro('')
    setAgindo(true)
    try {
      await apiFetch(`/api/financeiro/adiantamentos/${a.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      })
      avisar(
        status === 'recusado'
          ? 'Adiantamento reprovado; o desconto saiu da folha.'
          : status === 'aguardando_cfo'
            ? 'Adiantamento devolvido à mesa do CFO.'
            : 'Adiantamento devolvido a "Pagar".',
      )
      await recarregar()
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível mudar o status do adiantamento.')
    } finally {
      setAgindo(false)
    }
  }

  async function confirmarRecusa() {
    if (!recusaAlvo) return
    if (!justificativaRh.trim()) {
      setErro('Informe a justificativa da recusa.')
      return
    }
    setErro('')
    setAgindo(true)
    try {
      await apiFetch(`/api/financeiro/adiantamentos/${recusaAlvo.id}/recusar`, {
        method: 'POST',
        body: JSON.stringify({ justificativa_rh: justificativaRh.trim() }),
      })
      fecharModais()
      avisar('Adiantamento recusado.')
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível recusar o adiantamento.')
    } finally {
      setAgindo(false)
    }
  }

  return (
    <>
      <Block
        number={<ClipboardCheck size={15} />}
        title="Solicitações"
        subtitle={
          participaDaFila
            ? 'Os adiantamentos pedidos pelo time, em três etapas: CRO, CFO e Financeiro.'
            : 'Somente leitura, para contabilizar na folha'
        }
        headerRight={
          <>
            {/* A lista é de um tipo só, então a pílula pode dizer de QUE tipo
                ela é — e no singular quando é um, que "1 solicitações" não é. */}
            <Tag>
              {filtrando
                ? `${lista.length} de ${todas.length}`
                : `${todas.length} ${todas.length === 1 ? 'adiantamento' : 'adiantamentos'}`}
            </Tag>
            {participaDaFila ? (
              <RestrictedBadge>Acesso restrito ao RH, ao CRO, ao CFO e ao Financeiro</RestrictedBadge>
            ) : (
              <Tag>Somente leitura</Tag>
            )}
          </>
        }
        className="mt-4"
      >
        {/*
          SEM BARRA DE FILTROS. Eram três campos — tipo, de, até — e os três
          saíram com a lista unificada: o de tipo porque não há mais tipo que
          recortar, e os de período porque a fila tem o tamanho de uma semana de
          trabalho, onde rolar é mais rápido do que preencher duas datas. O
          "Limpar filtro" foi com eles: o `type="search"` da pílula já tem o X
          nativo, e um botão para zerar um único campo é mais ruído do que ajuda.

          Sobrou a pílula, que abre no Colaborador — o recorte que esta fila
          realmente pede é por pessoa.

          E ela é SEM O SELETOR DE COLUNA (`colunaFixa`, 26/10/2026): com uma
          pergunta só a responder, o dropdown oferecia procurar texto em
          Solicitado em, Valor e Status — e quem o abrisse sairia dele com a
          busca presa numa coluna que não ajuda. O catálogo continua inteiro no
          `<thead>`, então ordenar por valor segue valendo. A aba Rescisão
          seguiu o mesmo caminho em 30/10/2026.
        */}
        <BuscaNaColuna {...b.props} colunaFixa />
        <Table rolar={lista.length > LINHAS_ANTES_DE_ROLAR}>
          {/* SEM `extras`: todas as colunas são DADO, e as seis ordenam.
              A sétima era "Ação", e saiu — a decisão foi para o chip de Status,
              que já é uma das seis. A coluna Motivo continua entrando pelo
              CATÁLOGO, que a recorta por `veMotivo`. */}
          <thead className="th-ordenavel">
            <CabecalhoOrdenavel {...b.cabecalho} />
          </thead>
          <tbody>
            {carregando && (
              <EsqueletoDeTabela colunas={colunas} rotulo="Carregando os adiantamentos…" />
            )}
            {!carregando && lista.length === 0 && (
              <tr>
                <td colSpan={colunas} style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}>
                  {/* "NADA ENCONTRADO" NÃO É "NINGUÉM PEDIU": diante de uma
                      busca, a segunda frase faria parecer que a fila esvaziou. */}
                  {filtrando
                    ? 'Nenhum adiantamento com esse texto.'
                    : 'Nenhum adiantamento solicitado.'}
                </td>
              </tr>
            )}
            {lista.map((a) => {
              const perfil = perfis[a.user_id]
              return (
                <tr key={a.id}>
                  <td>
                    {perfil?.nome ?? '—'}
                    {/* O PEDIDO DE EMERGÊNCIA (0128) avisa quem assina que não
                        veio da própria pessoa — e traz a data desejada, que esta
                        fila não mostra: num pedido comum ela é sempre uma quarta
                        com 48h de folga; neste, é o motivo da pressa. */}
                    {abertoPeloRh(a) && (
                      <div style={{ fontSize: 11, color: 'var(--biz)' }}>
                        Aberto pelo RH · para {formatarData(a.recebimento_desejado)}
                      </div>
                    )}
                  </td>
                  <td>{perfil?.setor ?? '—'}</td>
                  <td className="num">{formatarData(a.created_at)}</td>
                  {/* Salário e percentual entram AQUI, e não em colunas
                      próprias: são a mesma informação do valor, lida junto —
                      "1.500 de um salário de 15.000" é o que se olha para
                      decidir. */}
                  <td className="num">
                    {formatarBRL(a.valor)}
                    {a.salario_base != null && (
                      <div style={{ fontSize: 11, color: 'var(--biz)' }}>
                        {formatarPercentual(a.percentual)} de {formatarBRL(a.salario_base)}
                      </div>
                    )}
                  </td>
                  {veMotivo && (
                    <td title={a.justificativa ?? undefined}>
                      {a.motivo != null ? MOTIVO_LABEL[a.motivo] : '—'}
                      {/* A motivação (0131) chega preenchida só para o RH: o
                          banco a recorta para os demais, e aqui ela só não é
                          desenhada quando vem nula. */}
                      {a.motivacao && (
                        <div style={{ fontSize: 11, color: 'var(--biz)' }} title={a.motivacao}>
                          {a.motivacao}
                        </div>
                      )}
                    </td>
                  )}
                  <td>
                    {/*
                      O CHIP É A PORTA DA DECISÃO, e o que ele oferece depende
                      de duas coisas: em que etapa a linha está e quem está
                      olhando. O CFO abre menu na primeira etapa e lê chip
                      solto depois de decidir; o Financeiro abre na segunda e
                      na reprovada por ele mesmo; o RH, o C-Level e o CRO, em
                      nenhuma (28/10/2026). Quem recusa de verdade é o
                      servidor; aqui só se esconde o que levaria 403.
                    */}
                    <StatusDoAdiantamento
                      status={a.status}
                      nome={perfil?.nome ?? '—'}
                      opcoes={opcoesDeStatusDoAdiantamento(a, quem)}
                      rotularPeloAlvo={mandaEmQualquerStatus(quem)}
                      disabled={agindo}
                      aoEscolher={(acao) => {
                        if (acao === 'aprovar') return void aprovarEtapa(a)
                        if (acao === 'recusar') return setRecusaAlvo(a)
                        // ⚠️ `marcar_paga` NÃO grava daqui: ele abre o modal da
                        //    data, porque liberar dinheiro exige competência.
                        return void alternarStatusFinal(a, statusAlvoDoAdiantamento(acao, a))
                      }}
                    />
                    {/* A data de pagamento junto do status, e não em coluna
                        própria: ela só existe depois de a última etapa aprovar, e
                        é a mesma informação — "pago QUANDO". */}
                    {a.data_pagamento != null && (
                      <div style={{ fontSize: 11, color: 'var(--biz)' }}>
                        {formatarData(a.data_pagamento)}
                      </div>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </Table>
        <p className="priv-note">
          {participaDaFila
            ? 'Clique no status para decidir a etapa que é sua. Só a última etapa libera o dinheiro, e o desconto entra por padrão na folha do mês seguinte à data de pagamento. Enquanto o pedido estiver em alguma etapa, ele aparece na folha como pendência e não desconta.'
            : 'O motivo do pedido não aparece aqui: para contabilizar basta o valor e a competência.'}
        </p>
      </Block>

      {/*
        O MODAL DE QUEM LIBERA O DINHEIRO — e ele é UM para as DUAS portas que
        levam a `paga`: a última etapa do Financeiro e a correção do RH de
        recusada para paga. As duas pedem a MESMA data, e `pagarAlvo` carrega
        qual delas chamou.

        As duas primeiras etapas aprovam em um clique: não há campo nenhum, e um
        modal de confirmação vazio só acrescentaria um clique por etapa.
      */}
      <Modal
        open={pagarAlvo != null}
        title="Aprovar para pagamento"
        subtitle={`${perfis[pagarAlvo?.linha.user_id ?? '']?.nome ?? '—'} · ${formatarBRL(pagarAlvo?.linha.valor ?? null)} — o desconto cai na folha do mês seguinte ao pagamento.`}
        onClose={fecharModais}
      >
        {/* `htmlFor`/`id`: sem eles o <label> não aponta para o input, e no
            leitor de tela o campo chega sem nome. O `Field` não envolve os
            filhos, então não há associação implícita para salvar. */}
        <Field label="Data de pagamento" htmlFor="agendar-data" required>
          <input
            id="agendar-data"
            type="date"
            value={dataPagamento}
            onChange={(e) => setDataPagamento(e.target.value)}
          />
        </Field>
        {/* A DATA NÃO É BUROCRACIA: é dela que sai a competência do desconto, e
            sem competência a folha paga o adiantamento e nunca o desconta. */}
        <p className="flow-note" style={{ marginTop: 10 }}>
          A competência do desconto sai desta data — é o que faz a folha descontar
          o adiantamento do salário.
        </p>
        {erro && pagarAlvo != null && (
          <p className="login-err" style={{ marginTop: 12 }}>
            {erro}
          </p>
        )}
        <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <Button variant="sec" onClick={fecharModais}>
            Cancelar
          </Button>
          <Button variant="pri" disabled={agindo} onClick={() => void confirmarPagamento()}>
            Confirmar pagamento
          </Button>
        </div>
      </Modal>

      {/* Modal de recusa */}
      <Modal
        open={recusaAlvo != null}
        title="Recusar adiantamento"
        subtitle="A justificativa aparece para o colaborador na coluna “Resposta do RH”."
        onClose={fecharModais}
      >
        <Field label="Justificativa da recusa" htmlFor="recusa-justificativa" required>
          <textarea
            id="recusa-justificativa"
            rows={4}
            placeholder="Explique ao colaborador o motivo da recusa…"
            value={justificativaRh}
            onChange={(e) => setJustificativaRh(e.target.value)}
          />
        </Field>
        {erro && recusaAlvo != null && (
          <p className="login-err" style={{ marginTop: 12 }}>
            {erro}
          </p>
        )}
        <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <Button variant="sec" onClick={fecharModais}>
            Cancelar
          </Button>
          <Button variant="pri" disabled={agindo} onClick={() => void confirmarRecusa()}>
            Confirmar recusa
          </Button>
        </div>
      </Modal>
    </>
  )
}

/* ──────────────────────────── Rescisões (aba Rescisão) ─────────────────────── */

/**
 * O STATUS DA RESCISÃO — o vocabulário do adiantamento, DE PROPÓSITO
 * (30/10/2026). Pedido do dono do sistema: cada rescisão ganha exatamente a
 * mesma regra de aprovação e as mesmas etapas da fila de adiantamentos. Falar
 * a mesma língua é o que deixa esta aba reaproveitar `etapasDoAdiantamento.ts`
 * sem uma linha de tradução.
 *
 * O servidor o deriva do DISTRATO, que é a memória da rescisão (ela é
 * calculada; o distrato é a linha que fica):
 *
 *   sem distrato, ou distrato `aguardando_aprovacao`  → aguardando_cfo
 *   distrato `aprovada`                               → aprovado_para_pagamento
 *   distrato `paga`, ou baixa antiga (`pago`)          → paga
 *   distrato `reprovada`                              → recusado
 */
type StatusDaRescisao = 'aguardando_cfo' | 'aprovado_para_pagamento' | 'paga' | 'recusado'

/** Uma linha da resposta de `GET /api/financeiro/rescisoes`. */
interface RescisaoLinha {
  user_id: string
  nome: string | null
  cargo: string | null
  setor: string | null
  data_contrato: string | null
  data_saida: string
  base: number
  valor_dia: number
  dias_trabalhados: number
  dias_falta: number
  trabalhados: number
  faltas: number
  creditos: LancamentoDerivado
  adiantamentos: LancamentoDerivado
  total: number
  a_favor_da_empresa: boolean
  pendentes: number
  pago: { total: number; pago_em: string; pago_por: string | null } | null
  /**
   * Preenchido quando esta saída já virou DISTRATO — a ordem de pagamento que
   * o CFO assina e o Financeiro paga.
   *
   * Vem derivado do servidor, não de uma coluna: é a existência de um distrato
   * vivo para a saída. Excluir o distrato devolve a rescisão a "Aguardando
   * CFO", que é o que ela volta a ser.
   */
  aprovada: { distrato_id: string; status: string } | null
  /** Derivado pela tabela acima. É o que o chip mostra e o que decide o menu. */
  status: StatusDaRescisao
  /**
   * O carimbo do CFO sobre o distrato, ou null. Sai da TRILHA de eventos, e é
   * o que separa a reprovada pelo CFO da reprovada pelo Financeiro — só a
   * segunda volta a ser paga (`podeAlternarStatusFinal`), porque só ela já tem
   * a assinatura de cima.
   */
  aprovado_cfo_em: string | null
  /** Quando foi paga: a baixa antiga ou o `recebida_em` do distrato pago. */
  data_pagamento: string | null
}

/**
 * A ORDEM DE PAGAMENTO DE QUEM SAIU.
 *
 * Existe porque o desligado SOME da folha no instante em que o RH grava o
 * desligamento — o filtro de `computarFolha` é por presença de linha, não por
 * data. Quem sai dia 15 desaparece da folha do mês inteiro: dos 15 dias que
 * trabalhou, dos reembolsos já aprovados e do desconto do adiantamento
 * agendado. Esta é a única tela onde esse dinheiro reaparece.
 *
 * A lista é DERIVADA a cada abertura, como a folha. Aprovar um reembolso depois
 * do desligamento muda o total sozinho; corrigir a data de saída refaz a conta.
 *
 * O FLUXO É O DO ADIANTAMENTO (30/10/2026): o CFO assina a primeira etapa em
 * um clique, o Financeiro paga a segunda com a data, e o Financeiro mexe no
 * fim — a paga volta a reprovada, a reprovada POR ELE volta a paga. O RH e o
 * C-Level leem. Quem responde "o que esta pessoa pode fazer com esta linha" é
 * o `opcoesDeStatus` do módulo puro, linha a linha; a barreira de verdade é o
 * service, nas duas cópias.
 */
function AbaRescisoes({
  quem,
  recarregar,
  avisar,
}: {
  /** Papel e função de quem olha — é o que diz, linha a linha, de quem é a etapa. */
  quem: QuemDecide
  /**
   * A LISTA DE SOLICITAÇÕES DA PÁGINA, relida depois de cada decisão.
   *
   * Toda decisão daqui escreve no DISTRATO — abre um, ou muda o status dele.
   * Esse distrato é uma linha de `solicitacoes_financeiras`, que a página
   * carrega uma vez na montagem e a aba Histórico lê: sem a releitura, o que
   * mudou aqui só apareceria lá depois de um F5.
   *
   * O `carregar()` local continua existindo e faz a outra metade — ele é quem
   * troca o chip DAQUI.
   */
  recarregar: () => Promise<void>
  avisar: (msg: string) => void
}) {
  const [linhas, setLinhas] = useState<RescisaoLinha[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  /**
   * A linha que vai virar `paga`, e POR QUAL PORTA — o mesmo arranjo da fila
   * de adiantamentos: `aprovar` é a última etapa do Financeiro
   * (`POST /aprovar`); `comoStatusFinal` é ele devolvendo a reprovada a paga
   * (`PATCH /status`). As duas pedem a MESMA data, e é por isso que há um modal
   * só — a data é o que o distrato guarda como `recebida_em`.
   */
  const [pagarAlvo, setPagarAlvo] = useState<{
    linha: RescisaoLinha
    comoStatusFinal: boolean
  } | null>(null)
  const [dataPagamento, setDataPagamento] = useState('')
  /**
   * A linha que espera CONFIRMAÇÃO DE REPROVAÇÃO.
   *
   * Estado separado do `pagarAlvo`: os dois modais fazem perguntas diferentes
   * e chamam rotas diferentes, e dois `null` independentes tornam impossível o
   * estado em que as duas perguntas estão abertas.
   */
  const [aReprovar, setAReprovar] = useState<RescisaoLinha | null>(null)
  const [agindo, setAgindo] = useState(false)
  /** O erro fica NO MODAL que o causou: só um está aberto por vez. */
  const [erroDoModal, setErroDoModal] = useState('')

  const carregar = useCallback(async () => {
    setCarregando(true)
    setErro('')
    try {
      const r = await apiFetch<{ rescisoes: RescisaoLinha[] }>('/api/financeiro/rescisoes')
      setLinhas(r.rescisoes)
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar as rescisões.')
    } finally {
      setCarregando(false)
    }
  }, [])

  useEffect(() => {
    void carregar()
  }, [carregar])

  function fecharModais() {
    setPagarAlvo(null)
    setDataPagamento('')
    setAReprovar(null)
    setErroDoModal('')
  }

  /**
   * As DUAS listas: a daqui, que troca o chip, e a da página, que ganha (ou
   * muda) o distrato no Histórico. Em paralelo porque são leituras
   * independentes, e a aba não precisa esperar uma para começar a outra.
   */
  async function reler() {
    await Promise.all([carregar(), recarregar()])
  }

  /**
   * A ETAPA DO CFO APROVA EM UM CLIQUE, sem modal: não há nada para digitar, e
   * é assim na fila de adiantamentos. A ÚLTIMA etapa abre o modal da data —
   * pagar tem data, e sem ela o servidor recusa com 400.
   */
  async function aprovarEtapa(l: RescisaoLinha) {
    if (aposAprovar(etapaDe(l.status) ?? 'aguardando_cfo') === 'paga') {
      setPagarAlvo({ linha: l, comoStatusFinal: false })
      return
    }
    setAgindo(true)
    try {
      await apiFetch(`/api/financeiro/rescisoes/${l.user_id}/aprovar`, { method: 'POST' })
      avisar(`Rescisão de ${l.nome ?? ''} aprovada — segue para o Financeiro pagar.`)
      await reler()
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível aprovar a rescisão.')
    } finally {
      setAgindo(false)
    }
  }

  /**
   * Paga, e o pagamento TEM DATA. As duas portas passam aqui, e a diferença é
   * só a rota (ver `pagarAlvo`).
   */
  async function confirmarPagamento() {
    if (pagarAlvo == null) return
    if (!dataPagamento) {
      setErroDoModal('Informe a data de pagamento.')
      return
    }
    setErroDoModal('')
    setAgindo(true)
    try {
      const { linha, comoStatusFinal } = pagarAlvo
      await apiFetch(
        `/api/financeiro/rescisoes/${linha.user_id}/${comoStatusFinal ? 'status' : 'aprovar'}`,
        comoStatusFinal
          ? {
              method: 'PATCH',
              body: JSON.stringify({ status: 'paga', data_pagamento: dataPagamento }),
            }
          : { method: 'POST', body: JSON.stringify({ data_pagamento: dataPagamento }) },
      )
      const nome = linha.nome ?? ''
      fecharModais()
      avisar(`Rescisão de ${nome} paga.`)
      await reler()
    } catch (e) {
      setErroDoModal(e instanceof Error ? e.message : 'Não foi possível registrar o pagamento.')
    } finally {
      setAgindo(false)
    }
  }

  /**
   * O FINANCEIRO DEVOLVE A PAGA A REPROVADA em um clique, sem justificativa: é
   * correção do fim, não a decisão de reprovar — essa acontece na etapa, com
   * confirmação. Quem apaga `recebida_em` do distrato é o service, na mesma
   * escrita.
   */
  /**
   * O status pelo `PATCH /status`, sem data: reprovar, e — para o RH, que manda
   * em qualquer status (06/11/2026) — as voltas para a mesa do CFO e para
   * "Pagar". "Pago" pede a data e sai pelo modal.
   */
  async function definirStatus(
    l: RescisaoLinha,
    status: Exclude<ReturnType<typeof statusAlvoDoAdiantamento>, 'paga'>,
  ) {
    setAgindo(true)
    try {
      await apiFetch(`/api/financeiro/rescisoes/${l.user_id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      })
      avisar(
        status === 'recusado'
          ? `Rescisão de ${l.nome ?? ''} reprovada.`
          : status === 'aguardando_cfo'
            ? `Rescisão de ${l.nome ?? ''} devolvida à mesa do CFO.`
            : `Rescisão de ${l.nome ?? ''} devolvida a "Pagar".`,
      )
      await reler()
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível mudar o status da rescisão.')
    } finally {
      setAgindo(false)
    }
  }

  /**
   * REPROVAR A ETAPA pergunta antes: pela tela não há "desfazer" para a
   * reprovação do CFO (o índice `solicitacoes_distrato_unico` da 0080 deixa UM
   * distrato por saída, e voltar exige excluí-lo), e um menu que gravasse no
   * clique tornaria a reprovação de uma rescisão um acidente de um pixel.
   */
  async function confirmarReprovacao() {
    if (aReprovar == null) return
    setErroDoModal('')
    setAgindo(true)
    try {
      await apiFetch(`/api/financeiro/rescisoes/${aReprovar.user_id}/reprovar`, { method: 'POST' })
      const nome = aReprovar.nome ?? ''
      fecharModais()
      avisar(`Rescisão de ${nome} reprovada — está na aba Histórico.`)
      await reler()
    } catch (e) {
      setErroDoModal(e instanceof Error ? e.message : 'Não foi possível reprovar a rescisão.')
    } finally {
      setAgindo(false)
    }
  }

  /*
   * OS TRÊS FILTROS DESTA LISTA (30/10/2026), ao lado da busca — os mesmos da
   * fila de adiantamentos, menos o de área, que esta tabela não tem como
   * coluna.
   *
   * A DATA É A DE SAÍDA, porque é a fila: quem saiu por último é quem está no
   * topo. Os meses saem das LINHAS, pela mesma coluna que o recorte usa, para o
   * dropdown nunca oferecer um mês sem saída.
   *
   * O STATUS LISTA O FLUXO INTEIRO na ordem dele, pela mesma regra da fila de
   * adiantamentos (`opcoesDeStatusDoFluxo`): é a mesma máquina de estados, e o
   * dropdown tem de contar a mesma história nas duas abas.
   */
  const mesesDeSaida = useMemo(
    () => mesesDasLinhas(linhas, COLUNAS_DAS_RESCISOES, 'saida'),
    [linhas],
  )
  const statusDaLista = useMemo(
    () => opcoesDeStatusDoFluxo(linhas.map((l) => l.status)),
    [linhas],
  )
  const b = useBuscaNaColuna(COLUNAS_DAS_RESCISOES, {
    data: { coluna: 'saida', meses: mesesDeSaida },
    valor: { coluna: 'total' },
    status: { coluna: 'status', opcoes: statusDaLista },
  })
  /*
   * A LISTA É A DE TODOS OS DESLIGADOS — em etapa, pagos e reprovados. Pedido
   * do dono do sistema (29/10/2026): nenhum item sai da tabela onde nasceu por
   * estar no Histórico.
   */
  const exibidas = b.aplicar(linhas)
  /* EM ABERTO = em alguma etapa: esperando o CFO ou esperando o Financeiro.
     A paga e a reprovada já encerraram. */
  const emAberto = linhas.filter((l) => etapaDe(l.status) != null).length

  return (
    <Block
      number={<UserMinus size={15} />}
      title="Rescisões"
      subtitle="O que a empresa ainda deve a quem saiu: o mês trabalhado e o que ficou em aberto"
      headerRight={
        <>
          {/* `filtrando`, e não `buscando`: a contagem tem de acompanhar os
              três filtros, não só o texto digitado — senão filtrar por status
              diria "2 em aberto" com uma linha na tela. */}
          <Tag>{b.filtrando ? `${exibidas.length} de ${linhas.length}` : `${emAberto} em aberto`}</Tag>
          <RestrictedBadge>Acesso restrito ao RH, C-Level e Financeiro</RestrictedBadge>
        </>
      }
      className="mt-4 bloco-rescisoes"
    >
      {/*
        SEM O SELETOR DE COLUNA (`colunaFixa`, 30/10/2026). Pedido do dono do
        sistema: a busca desta aba é pelo NOME do prestador, e só. O dropdown
        oferecia cargo, entrada, saída, valor e status a quem só queria
        digitar "Carla" — e quem o abrisse sairia com a busca presa numa coluna
        que não ajuda. A coluna fixa é a primeira do catálogo, Prestador, e a
        legenda da pílula passa a dizer isso. O catálogo continua inteiro no
        `<thead>`, então ordenar por qualquer das seis segue valendo; os três
        filtros (saída, status, valor) ficam onde estavam.
      */}
      <BuscaNaColuna {...b.props} colunaFixa />
      <Table rolar={exibidas.length > LINHAS_ANTES_DE_ROLAR}>
        {/*
          SEIS COLUNAS PARA TODO MUNDO. A sétima era "Ação", com o botão de dar
          baixa, e só o Financeiro a via — a única coluna da tabela que mudava
          de largura conforme quem estava olhando. O que se mexe aqui é o
          STATUS, pela própria célula, como na fila de adiantamentos.

          Por isso não há `extras`: as seis são dado, e as seis ordenam.
        */}
        <thead className="th-ordenavel">
          <CabecalhoOrdenavel {...b.cabecalho} />
        </thead>
        <tbody>
          {carregando && <EsqueletoDeTabela colunas={6} rotulo="Carregando as rescisões…" />}
          {!carregando && exibidas.length === 0 && (
            <tr>
              <td colSpan={6} style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}>
                {/* "NADA COM ESSES FILTROS" NÃO É "NINGUÉM FOI DESLIGADO": diante
                    de um filtro, a segunda frase mandaria procurar no banco. */}
                {b.buscando
                  ? `Nada encontrado em ${b.rotuloDaColuna} para “${b.busca.trim()}”.`
                  : b.filtrando
                    ? 'Nenhuma rescisão com esses filtros.'
                    : 'Nenhum prestador desligado.'}
              </td>
            </tr>
          )}
          {exibidas.map((l) => {
            /*
             * DUAS LINHAS SÃO SÓ LEITURA por mais que o fluxo diga que não:
             *
             *   · a BAIXA PELA ROTA ANTIGA (`pago` sem distrato) — lê "Pago",
             *     mas não há distrato para reprovar, e o servidor recusa
             *     com 409;
             *   · a conta que NÃO PODE VIRAR DISTRATO (`impedimentoDoDistrato`)
             *     enquanto não há distrato — o banco recusa valor zero (0080).
             *     A razão vai escrita sob o chip, onde quem olha a lê sem
             *     precisar clicar.
             *
             * No resto, quem responde é o `opcoesDeStatus` do módulo puro: o
             * CFO abre menu em "Aguardando CFO" e lê chip solto depois; o
             * Financeiro abre em "Pagar", na paga e na reprovada por ele mesmo;
             * o RH e o C-Level, em nenhuma.
             */
            const baixaAntiga = l.pago != null && l.aprovada == null
            const impedimento =
              l.aprovada == null && !baixaAntiga ? impedimentoDoDistrato(l) : null
            const opcoes =
              baixaAntiga || impedimento != null
                ? []
                : opcoesDeStatusDoAdiantamento(
                    { status: l.status, aprovado_cfo_em: l.aprovado_cfo_em },
                    quem,
                  )
            return (
              <tr key={`${l.user_id}:${l.data_saida}`}>
                <td>{l.nome ?? '—'}</td>
                <td>{l.cargo ?? '—'}</td>
                <td className="num">{formatarData(l.data_contrato)}</td>
                <td className="num">{formatarData(l.data_saida)}</td>
                <td className="num">
                  <b>{formatarBRL(l.total)}</b>
                  {/* AS PARCELAS ABERTAS NA PRÓPRIA LINHA. Um total de rescisão
                      que não se abre é um número que ninguém assina — e o §14 já
                      resolveu isso assim na folha, sem segunda tela. */}
                  <div className="resc-parcelas">
                    {l.dias_trabalhados} dias × {formatarBRL(l.valor_dia)}
                    {l.creditos.valor > 0 && ` · +${formatarBRL(l.creditos.valor)} em aberto`}
                    {l.adiantamentos.valor > 0 && ` · −${formatarBRL(l.adiantamentos.valor)} adiantado`}
                    {l.dias_falta > 0 && ` · −${l.dias_falta} dias de falta`}
                  </div>
                  {l.a_favor_da_empresa && (
                    <div style={{ fontSize: 11, color: 'var(--red)', fontWeight: 600 }}>
                      Saiu devendo — valor a devolver
                    </div>
                  )}
                </td>
                <td>
                  <StatusDoAdiantamento
                    status={l.status}
                    nome={l.nome ?? '—'}
                    opcoes={opcoes}
                    rotularPeloAlvo={mandaEmQualquerStatus(quem)}
                    disabled={agindo}
                    aoEscolher={(acao) => {
                      if (acao === 'aprovar') return void aprovarEtapa(l)
                      if (acao === 'recusar') return setAReprovar(l)
                      const alvo = statusAlvoDoAdiantamento(acao, l)
                      // "Pago" NÃO grava daqui: abre o modal da data.
                      if (alvo === 'paga') {
                        return setPagarAlvo({ linha: l, comoStatusFinal: true })
                      }
                      return void definirStatus(l, alvo)
                    }}
                  />
                  {/* A data de pagamento junto do status, e não em coluna
                      própria: é a mesma informação — "pago QUANDO". */}
                  {l.data_pagamento != null && (
                    <div style={{ fontSize: 11, color: 'var(--biz)' }}>
                      {formatarData(l.data_pagamento)}
                    </div>
                  )}
                  {l.aprovada != null && (
                    <div style={{ fontSize: 11, color: 'var(--biz)' }}>Distrato na aba Histórico</div>
                  )}
                  {impedimento != null && (
                    <div style={{ fontSize: 11, color: 'var(--biz)' }}>{impedimento}</div>
                  )}
                  {/* O adiantamento ainda `solicitado` NÃO entra na conta —
                      ninguém decidiu. Mas quem vai pagar precisa saber que ele
                      existe antes de fechar. */}
                  {l.pendentes > 0 && (
                    <div style={{ fontSize: 11, color: 'var(--red)' }}>
                      {l.pendentes} adiantamento(s) a decidir
                    </div>
                  )}
                </td>
              </tr>
            )
          })}
        </tbody>
      </Table>
      {erro !== '' && <p className="login-err">{erro}</p>}
      <p className="priv-note">
        A pagar = dias trabalhados no mês da saída + reembolsos e diárias que nenhuma folha vai
        pagar − adiantamentos agendados − faltas do mês. O saldo de recesso NÃO entra: a rescisão
        paga o que a pessoa trabalhou. O valor do dia é a base ÷ 30, a mesma do desconto de falta. A lista é recalculada a cada consulta: aprovar um
        reembolso depois do desligamento muda o total sozinho. A rescisão já paga aparece como{' '}
        <b>Pago</b>, com a data, e os números daquele instante não podem ser alterados depois.
      </p>
      <p className="priv-note">
        O status segue as mesmas etapas do adiantamento. <b>Aguardando CFO</b>: o CFO clica no
        status e aprova — isso abre o distrato desta saída, com o total calculado acima, já
        assinado por ele — ou reprova. <b>Pagar</b>: o Financeiro aprova informando a data de
        pagamento, e a linha vira <b>Pago</b>; só ele altera o status final depois disso. O
        distrato aparece também na aba <b>Histórico</b>. Para acertar outro valor (férias
        combinadas, equipamento a descontar), o distrato é aberto pelo RH em Cadastro › Saída,
        onde o número é negociado — e chega aqui esperando a assinatura do CFO.
      </p>

      {/*
        O MODAL DE QUEM PAGA — e ele é UM para as DUAS portas que levam a
        `paga`: a última etapa do Financeiro e a volta da reprovada por ele.
        As duas pedem a MESMA data, e `pagarAlvo` carrega qual delas chamou.

        A etapa do CFO aprova em um clique: não há campo nenhum, e um modal de
        confirmação vazio só acrescentaria um clique.
      */}
      <Modal
        open={pagarAlvo != null}
        title="Aprovar para pagamento"
        subtitle={`${pagarAlvo?.linha.nome ?? '—'} · ${formatarBRL(pagarAlvo?.linha.total ?? null)}`}
        onClose={fecharModais}
      >
        <Field label="Data de pagamento" htmlFor="rescisao-data-pagamento" required>
          <input
            id="rescisao-data-pagamento"
            type="date"
            value={dataPagamento}
            onChange={(e) => setDataPagamento(e.target.value)}
          />
        </Field>
        {erroDoModal !== '' && pagarAlvo != null && (
          <p className="login-err" style={{ marginTop: 12 }}>
            {erroDoModal}
          </p>
        )}
        <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <Button variant="sec" onClick={fecharModais}>
            Cancelar
          </Button>
          <Button variant="pri" disabled={agindo} onClick={() => void confirmarPagamento()}>
            Confirmar pagamento
          </Button>
        </div>
      </Modal>

      {/*
        A REPROVAÇÃO DA ETAPA PERGUNTA ANTES. Modal próprio e não um com texto
        variável: a frase que descreve a decisão é o que impede o clique errado,
        e um subtítulo montado por ternário seria a parte mais importante do
        aviso escrita no lugar onde menos se repara.
      */}
      <Modal
        open={aReprovar != null}
        title="Reprovar a rescisão?"
        subtitle="A linha fica aqui marcada como reprovada e aparece também na aba Histórico."
        onClose={fecharModais}
      >
        <p>
          Reprovar a rescisão de <b>{aReprovar?.nome ?? ''}</b>, no total de{' '}
          <b>{formatarBRL(aReprovar?.total ?? 0)}</b>?
        </p>
        <p className="priv-note" style={{ marginTop: 10 }}>
          Reprovada pelo CFO, ela só volta se o distrato for excluído. Reprovada pelo Financeiro,
          ele mesmo pode voltar a aprová-la por aqui, informando a data de pagamento.
        </p>
        {erroDoModal !== '' && aReprovar != null && (
          <p className="login-err" style={{ marginTop: 12 }}>
            {erroDoModal}
          </p>
        )}
        <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <Button variant="sec" onClick={fecharModais}>
            Cancelar
          </Button>
          <Button variant="pri" disabled={agindo} onClick={() => void confirmarReprovacao()}>
            {agindo ? 'Reprovando…' : 'Tenho certeza, reprovar'}
          </Button>
        </div>
      </Modal>
    </Block>
  )
}

/* ─────────────────────── Aba Solicitação de compra ─────────────────────── */

/** O teto da quantidade — o mesmo `QUANTIDADE_MAX` do backend, para avisar antes. */
const QUANTIDADE_MAX_COMPRA = 10000

/**
 * Quantas notas fiscais uma compra paga aceita — o mesmo `NOTAS_MAX_COMPRA` do
 * service, aqui para avisar ANTES de subir cinco arquivos e tomar um 400.
 *
 * O número é arbitrado (compra paga em duas notas é comum; em seis, não), e é o
 * servidor que o impõe — este aqui só poupa a viagem.
 */
const NOTAS_MAX_COMPRA = 5

/** 'AAAA-MM-DD' de hoje, no fuso de quem está na tela. */
function hojeLocalIso(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

interface AbaComprasProps {
  meuId: string
  /** A primeira leitura da página ainda está em voo — desenha esqueleto. */
  carregando: boolean
  /**
   * Quem PARTICIPA da decisão (0122): o Financeiro e o CFO — a mesma lista do
   * `requireAcesso` das duas rotas. Decide o subtítulo e a contagem "a
   * decidir" do bloco; o que cada linha oferece é pergunta de `quem`.
   */
  podeDecidir: boolean
  /**
   * QUEM ESTÁ OLHANDO, para o chip de status (04/11/2026): a compra anda nas
   * duas etapas do adiantamento, e `opcoesDeStatusDaCompra` responde linha a
   * linha o que esta pessoa pode fazer — o CFO na triagem, o Financeiro no
   * pagamento. Quem recusa de verdade é o servidor; aqui só se esconde o que
   * levaria 403.
   */
  quem: QuemDecide
  /** As compras da visão: o Financeiro, o RH e o C-Level recebem todas; os demais, as suas. */
  solicitacoes: Premiacao[]
  perfis: Record<string, PerfilResumo>
  recarregar: () => Promise<void>
  avisar: (msg: string) => void
}

/**
 * SOLICITAÇÃO DE COMPRA (0092, 0122): qualquer funcionário cria; o Financeiro e
 * o CFO decidem.
 *
 * DUAS MODALIDADES, uma escolha no alto do formulário:
 *   · SOLICITAR COMPRA — o item e a quantidade, sem preço. Quem pede não sabe
 *     quanto custa;
 *   · ANEXAR PAGAMENTO — a compra JÁ FEITA: item, quantidade, VALOR e a NOTA
 *     FISCAL. Não é pedido, é prestação de contas.
 *
 * Quem cria e quando são o usuário logado e hoje — aparecem na tela, mas não vão
 * no corpo: o servidor grava o solicitante a partir do token, e a data é a de
 * criação da linha. Um campo "nome" editável seria o jeito de pedir compra em
 * nome de outra pessoa.
 *
 * COMPRAMOS É A DECISÃO FINAL (0122): a linha vai para 'aprovada' e aparece no
 * aba Histórico — não há mais etapa na mesa do CFO,
 * porque o CFO passou a decidir aqui. RECUSAMOS encerra com justificativa
 * obrigatória, que quem pediu lê nesta mesma lista.
 */
function AbaCompras({
  meuId,
  carregando,
  podeDecidir,
  quem,
  solicitacoes,
  perfis,
  recarregar,
  avisar,
}: AbaComprasProps) {
  const [modalidade, setModalidade] = useState<ModalidadeDeCompra>('solicitacao')
  const [item, setItem] = useState('')
  const [quantidade, setQuantidade] = useState('')
  /**
   * Só na modalidade "pagamento": quanto foi pago, e as notas que o comprovam.
   *
   * LISTA, e não um arquivo: compra paga sai em mais de uma nota — o produto
   * numa, o frete na outra —, e com um campo só a segunda chegava por WhatsApp.
   * A lista mora AQUI porque o `CampoArquivos` só reporta a escolha: o seletor
   * nativo devolve apenas os arquivos da última vez, e substituir perderia os
   * anteriores sem avisar (ver o componente).
   */
  const [valor, setValor] = useState('')
  const [notas, setNotas] = useState<File[]>([])
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [agindo, setAgindo] = useState(false)
  const [baixando, setBaixando] = useState('')
  const [aReprovar, setAReprovar] = useState<Premiacao | null>(null)
  const [justificativa, setJustificativa] = useState('')
  const [erroReprovar, setErroReprovar] = useState('')
  const ehPagamento = modalidade === 'pagamento'

  const nomeDe = (id: string) => perfis[id]?.nome ?? '—'
  /* `perfis` na dependência, e não `nomeDe`: a closure é nova a cada render e
     remontaria o catálogo a cada tecla digitada na pílula. */
  const colunasDaBusca = useMemo(() => colunasDasCompras({ nomeDe: (id) => perfis[id]?.nome ?? '—' }), [perfis])
  const b = useBuscaNaColuna(colunasDaBusca)
  const linhasDaBusca = b.aplicar(solicitacoes)

  async function enviar() {
    setErro('')
    const texto = item.trim()
    if (texto === '') {
      setErro('Descreva o item a comprar.')
      return
    }
    const n = Number(quantidade)
    if (quantidade.trim() === '' || !Number.isInteger(n) || n < 1 || n > QUANTIDADE_MAX_COMPRA) {
      setErro(`Informe a quantidade: um número inteiro de 1 a ${QUANTIDADE_MAX_COMPRA}.`)
      return
    }
    /*
     * O VALOR E A NOTA SÃO OBRIGATÓRIOS SÓ NO PAGAMENTO — e o banco repete a
     * exigência (`solicitacoes_compra_pagamento_completo`). Sem o arquivo não há
     * o que conferir; sem o valor não há quanto.
     *
     * `valor` já é o decimal canônico do `InputMoeda` ('3500.50') — nada de
     * `replace` de vírgula aqui: a conversão do que foi digitado é dele.
     */
    const numero = Number(valor)
    const arquivos = notas
    if (ehPagamento) {
      if (!Number.isFinite(numero) || numero <= 0) {
        setErro('Informe o valor pago.')
        return
      }
      if (arquivos.length === 0) {
        setErro('Anexe a nota fiscal da compra.')
        return
      }
      /*
       * O TETO DE NOVO AQUI, embora o campo já corte na escolha: o limite é
       * regra do formulário, não gentileza do componente, e quem o lê no
       * `enviar` não precisa ir conferir o `onAdicionar` para saber que ele
       * vale. A frase é a MESMA do servidor — duas redações para o mesmo
       * limite fariam parecer que são dois limites.
       */
      if (arquivos.length > NOTAS_MAX_COMPRA) {
        setErro(`Anexe no máximo ${NOTAS_MAX_COMPRA} notas fiscais por compra.`)
        return
      }
    }
    setEnviando(true)
    try {
      /*
       * FormData SEMPRE, e não JSON no pedido e multipart no pagamento: são a
       * mesma rota, e dois formatos no mesmo lugar é como um dos dois para de
       * ser exercitado. O `apiFetch` já sabe não forçar o Content-Type quando o
       * corpo é FormData, e o backend lê o multipart nas duas modalidades.
       */
      const form = new FormData()
      form.append('modalidade', modalidade)
      form.append('item', texto)
      form.append('quantidade', String(n))
      if (ehPagamento && arquivos.length > 0) {
        form.append('valor', String(numero))
        // UM `append` POR ARQUIVO, todos no mesmo campo: é como o multipart
        // manda vários, e é o que o `.array('nota')` do Express e o `getAll`
        // do edge leem. Um `append` de array viraria a string "[object File]".
        for (const arquivo of arquivos) form.append('nota', arquivo)
      }
      await apiFetch('/api/solicitacoes/compras', { method: 'POST', body: form })
      setItem('')
      setQuantidade('')
      setValor('')
      setNotas([])
      avisar(
        ehPagamento
          ? // O número no aviso é a CONFIRMAÇÃO do que subiu: quem anexou cinco
            // notas e lê "com a nota fiscal" fica sem saber se foram as cinco.
            `Pagamento enviado ao Financeiro com ${
              arquivos.length === 1 ? 'a nota fiscal' : `as ${arquivos.length} notas fiscais`
            }.`
          : 'Solicitação de compra enviada ao Financeiro.',
      )
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível enviar a solicitação.')
    } finally {
      setEnviando(false)
    }
  }

  /**
   * UMA ROTA SÓ: `PATCH /status` com o alvo, e o service escolhe a função —
   * o despachante que Reembolsos e Premiações já usam, com o ramo da compra
   * dentro (`alterarStatusEmEtapas`). Mandar `/aceitar` e `/reprovar` daqui
   * espalharia pela tela a regra de qual verbo é de qual etapa.
   */
  async function gravarStatus(s: Premiacao, status: StatusDaCompra, justificativa?: string) {
    await apiFetch(`/api/solicitacoes/${s.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify(justificativa != null ? { status, justificativa } : { status }),
    })
  }

  /**
   * A AÇÃO DO MENU DO CHIP (04/11/2026). A reprovação de ETAPA pede
   * justificativa e abre o modal; o resto é um clique — ver
   * `exigeJustificativaNaCompra`.
   */
  async function decidirEtapa(s: Premiacao, acao: AcaoDeStatus) {
    if (exigeJustificativaNaCompra(acao)) {
      abrirReprovar(s)
      return
    }
    const alvo = statusAlvoDaCompra(acao, s)
    setAgindo(true)
    try {
      await gravarStatus(s, alvo)
      avisar(
        `Compra de ${nomeDe(s.solicitante_id)}: status alterado para ${rotuloDaEtapaDaCompra(alvo).toLowerCase()}.`,
      )
      await recarregar()
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível mudar o status.')
    } finally {
      setAgindo(false)
    }
  }

  /**
   * AS NOTAS FISCAIS DA COMPRA PAGA — UM CLIQUE, TODAS ELAS.
   *
   * Mesma mecânica de `baixarComprovantes` no histórico de reembolsos: signed
   * URL de 5 minutos POR ARQUIVO, pela rota que refaz a autorização no servidor
   * (§6 da ARCHITECTURE — o bucket é privado e o `path` não é URL).
   *
   * Uma nota vai direto; duas ou mais vão num .zip só (ver `baixarAnexos`).
   * Não é economia de cliques: downloads em série, um por âncora, o navegador
   * entrega pela metade — o Chrome pede "permitir vários downloads" ou descarta
   * os seguintes, porque depois do primeiro já não contam como gesto do
   * usuário. Quem confere a compra receberia três notas de cinco, sem aviso.
   *
   * O primeiro erro para tudo e avisa: .zip com quatro de cinco notas, calado,
   * é pior do que .zip nenhum.
   */
  async function baixarNota(s: Premiacao) {
    const anexos = anexosDoComprovante(s)
    if (anexos.length === 0) return
    setBaixando(s.id)
    try {
      await baixarAnexos({
        anexos,
        urlDe: async (i) =>
          ((await apiFetch(`/api/solicitacoes/${s.id}/comprovante?indice=${i}`)) as { url: string })
            .url,
        nomeDoZip: `Compra - ${nomeDe(s.solicitante_id)} - ${s.created_at.slice(0, 10)}.zip`,
      })
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível baixar as notas fiscais.')
    } finally {
      setBaixando('')
    }
  }

  function abrirReprovar(s: Premiacao) {
    setAReprovar(s)
    setJustificativa('')
    setErroReprovar('')
  }

  function fecharReprovar() {
    setAReprovar(null)
    setJustificativa('')
    setErroReprovar('')
  }

  async function confirmarReprovar() {
    if (!aReprovar) return
    const motivo = justificativa.trim()
    // Obrigatória, como na mesa do CFO: quem é negado tem direito a saber por quê.
    if (motivo === '') {
      setErroReprovar('Explique o motivo da reprovação.')
      return
    }
    setAgindo(true)
    try {
      // Vale nas duas mesas: na triagem o service chama `reprovarCompra`; em
      // "Aguardando pagamento", `reprovarReembolsoAprovado` — que preserva o
      // carimbo do CFO, e é o que deixa esta reprovada voltar a paga.
      await gravarStatus(aReprovar, 'reprovada', motivo)
      const nome = nomeDe(aReprovar.solicitante_id)
      fecharReprovar()
      avisar(`Compra de ${nome} reprovada.`)
      await recarregar()
    } catch (e) {
      setErroReprovar(e instanceof Error ? e.message : 'Não foi possível reprovar a solicitação.')
    } finally {
      setAgindo(false)
    }
  }

  /* Quem decide ESTA linha: a máquina de etapas, com a régua de ninguém decidir
     o próprio pedido dentro (`opcoesDeStatusDaCompra`). */
  const quemDecideAqui = { ...quem, id: meuId }

  return (
    <>
      <Block
        number={<ShoppingCart size={15} />}
        title="Nova solicitação de Compra"
        subtitle="Peça uma compra, ou anexe o pagamento de uma compra que já foi feita"
      >
        {/*
          SÃO DOIS BOTÕES, UM SÓ ESCOLHÍVEL — o mesmo `.seg` da diária de evento
          e do tipo de ausência nas Folgas.

          A pergunta decide o FORMULÁRIO (com valor e nota, ou sem) e o que a
          linha significa para quem confere. Num `<select>` fechado, só a opção
          escolhida ficaria visível, e metade do que a aba faz ficaria escondida
          atrás de um clique — ninguém descobriria que é possível anexar um
          pagamento já feito.
        */}
        <div className="f full">
          <label>
            O que você quer fazer? <span className="req">*</span>
          </label>
          <div className="seg">
            {MODALIDADES_DE_COMPRA.map((m) => (
              <label key={m.chave}>
                <input
                  type="radio"
                  name="compra-modalidade"
                  checked={modalidade === m.chave}
                  onChange={() => setModalidade(m.chave)}
                />
                <span>
                  {m.label} <small>{m.hint}</small>
                </span>
              </label>
            ))}
          </div>
        </div>
        <div className="grid" style={{ marginTop: 16 }}>
          <Field label="Solicitante">
            <div className="ro val">
              <b>{nomeDe(meuId)}</b>
            </div>
          </Field>
          <Field label="Data da solicitação">
            <div className="ro val">
              <b>{formatarData(hojeLocalIso())}</b>
            </div>
          </Field>
        </div>
        <div className="grid" style={{ marginTop: 16 }}>
          <Field label="Descrição do item" htmlFor="compra-item" className="full">
            <textarea
              id="compra-item"
              value={item}
              maxLength={1000}
              placeholder={
                ehPagamento
                  ? 'O que foi comprado — modelo, especificação, para quê…'
                  : 'O que precisa ser comprado — modelo, especificação, para quê…'
              }
              onChange={(e) => setItem(e.target.value)}
            />
          </Field>
          <Field label="Quantidade" htmlFor="compra-quantidade">
            <input
              id="compra-quantidade"
              type="number"
              min={1}
              max={QUANTIDADE_MAX_COMPRA}
              step={1}
              inputMode="numeric"
              value={quantidade}
              onChange={(e) => setQuantidade(e.target.value)}
            />
          </Field>
        </div>
        {/*
          O VALOR E A NOTA SÓ EXISTEM NO PAGAMENTO, e não aparecem desabilitados
          na outra modalidade: campo cinza convida a perguntar como habilitá-lo,
          e aqui a resposta é "não é dessa modalidade". O 'R$' sai do próprio
          `InputMoeda`, e é por isso que o rótulo não repete o símbolo.
        */}
        {ehPagamento && (
          <div className="grid" style={{ marginTop: 16 }}>
            <Field label="Valor pago" required htmlFor="compra-valor">
              <InputMoeda id="compra-valor" valor={valor} placeholder="0,00" aoMudar={setValor} />
            </Field>
            <Field
              label="Nota fiscal"
              required
              hint={`· PDF ou imagem · até ${NOTAS_MAX_COMPRA} arquivos`}
              htmlFor="compra-nota"
            >
              {/*
                O `CampoArquivos` (plural) SOMA o que for escolhido, e por isso
                o corte do teto é aqui: ele reporta a escolha, e quem decide o
                que entra na lista é esta função. Cortar o excedente em silêncio
                seria perder nota sem avisar — então o excedente vira ERRO, com
                a mesma frase do servidor.
              */}
              <CampoArquivos
                id="compra-nota"
                accept="application/pdf,image/*"
                arquivos={notas}
                onAdicionar={(novos) => {
                  const juntas = [...notas, ...novos]
                  if (juntas.length > NOTAS_MAX_COMPRA) {
                    setErro(`Anexe no máximo ${NOTAS_MAX_COMPRA} notas fiscais por compra.`)
                    setNotas(juntas.slice(0, NOTAS_MAX_COMPRA))
                    return
                  }
                  setErro('')
                  setNotas(juntas)
                }}
                onRemover={(i) => {
                  setErro('')
                  setNotas(notas.filter((_, n) => n !== i))
                }}
                rotulo="Escolher notas"
                rotuloMais="Anexar mais notas"
                vazio="Nenhuma nota"
                disabled={enviando}
              />
            </Field>
          </div>
        )}
        {erro && <p className="login-err">{erro}</p>}
        <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end' }}>
          <Button variant="pri" onClick={() => void enviar()} disabled={enviando}>
            <Send size={16} />{' '}
            {enviando ? 'Enviando…' : ehPagamento ? 'Enviar pagamento' : 'Enviar solicitação'}
          </Button>
        </div>
      </Block>

      <Block
        number={<ListChecks size={15} />}
        title="Solicitações de Compra"
        subtitle={
          podeDecidir
            ? 'Decida pelo status: o CFO aprova ou reprova a triagem, o Financeiro registra o pagamento'
            : 'Acompanhe o status dos pedidos'
        }
        headerRight={
          podeDecidir ? (
            <Tag>
              {solicitacoes.filter((s) => s.status === 'aguardando_financeiro').length} a decidir
            </Tag>
          ) : undefined
        }
        className="mt-4"
      >
        <BuscaNaColuna {...b.props} />
        <Table rolar={linhasDaBusca.length > LINHAS_ANTES_DE_ROLAR}>
          {/* SEM A COLUNA "AÇÃO" (04/11/2026): a decisão mora no chip de Status,
              nas duas etapas do adiantamento — o mesmo movimento que já tirou a
              "Ação" das outras tabelas do Financeiro. */}
          <thead className="th-ordenavel">
            <CabecalhoOrdenavel {...b.cabecalho} />
          </thead>
          <tbody>
            {carregando && (
              <EsqueletoDeTabela colunas={7} rotulo="Carregando as solicitações de compra…" />
            )}
            {!carregando && linhasDaBusca.length === 0 && (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}>
                  {b.buscando
                    ? `Nada encontrado em ${b.rotuloDaColuna} para “${b.busca.trim()}”.`
                    : 'Nenhuma solicitação de compra ainda.'}
                </td>
              </tr>
            )}
            {linhasDaBusca.map((s) => {
              const anexos = anexosDoComprovante(s)
              return (
                <tr key={s.id}>
                  <td>
                    <b>{nomeDe(s.solicitante_id)}</b>
                  </td>
                  <td>{formatarData(s.created_at.slice(0, 10))}</td>
                  {/* O ITEM ABRE SOB DEMANDA (04/11/2026): "Ver item" mostra o
                      texto numa bolha ao clicar. A descrição de uma compra é a
                      coluna mais larga da tabela, e aberta em todas as linhas
                      ela empurrava as outras seis. A busca continua lendo o
                      texto pelo catálogo (`colunasDasCompras`), não pela célula. */}
                  <td>
                    <DicaAoClicar rotulo="Ver item" texto={s.observacao ?? ''} />
                  </td>
                  <td>{s.quantidade ?? '—'}</td>
                  <td>{s.valor != null ? formatarBRL(s.valor) : '—'}</td>
                  {/*
                    A NOTA FISCAL FICA NA CÉLULA DA MODALIDADE, e não em coluna
                    própria: ela só existe no pagamento anexado, então uma
                    coluna inteira ficaria vazia na maioria das linhas — e o
                    botão responde justamente a "que pagamento é este?".
                  */}
                  <td>
                    {MODALIDADE_COMPRA_LABEL[modalidadeDaCompra(s)]}
                    {anexos.length > 0 && (
                      <span className="hint" style={{ display: 'block', marginTop: 4 }}>
                        {/*
                          UM BOTÃO SÓ, QUE BAIXA TODAS — como na coluna de
                          comprovantes do histórico de reembolsos.

                          Com cinco notas, um botão por arquivo viraria uma
                          fileira de botões iguais em que o número não diz nada
                          sobre o arquivo; e a pergunta de quem confere uma
                          compra não é "quero a terceira", é "quero ver as
                          notas". Os nomes ficam no `title`, que é onde cabem
                          sem empurrar a coluna.

                          A CONTAGEM ENTRA NO RÓTULO só a partir de duas:
                          "Baixar 1 nota" ao lado de uma nota é ruído.
                        */}
                        <SmallButton
                          tone="neutral"
                          title={anexos.map((a) => a.nome).join(', ')}
                          disabled={baixando === s.id}
                          onClick={() => void baixarNota(s)}
                        >
                          <Download size={13} />{' '}
                          {baixando === s.id
                            ? 'Baixando…'
                            : anexos.length === 1
                              ? 'Baixar nota'
                              : `Baixar ${anexos.length} notas`}
                        </SmallButton>
                      </span>
                    )}
                  </td>
                  <td>
                    {/*
                      A DECISÃO MORA NO CHIP DE STATUS (04/11/2026), nas duas
                      etapas do adiantamento — o mesmo chip da fila, de
                      Reembolsos e de Premiações, com a compra traduzida para a
                      máquina dele (`etapasDaCompra`): o CFO abre Aprovar e
                      Reprovar em "Aguardando CFO" e depois só lê; o Financeiro
                      assume em "Aguardando pagamento", e no fim só ele mexe.
                      Quem só acompanha lê o chip — sem botão, sem menu.
                    */}
                    <StatusDoAdiantamento
                      status={statusDaCompraNoFluxo(s.status)}
                      nome={nomeDe(s.solicitante_id)}
                      opcoes={opcoesDeStatusDaCompra(s, quemDecideAqui)}
                      rotularPeloAlvo={mandaEmQualquerStatus(quemDecideAqui)}
                      rotulos={ROTULOS_DA_COMPRA}
                      disabled={agindo}
                      aoEscolher={(acao) => void decidirEtapa(s, acao)}
                    />
                    {s.justificativa_decisao != null && (
                      <span className="hint" style={{ display: 'block' }}>
                        {s.justificativa_decisao}
                      </span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </Table>
        <p className="priv-note">
          A compra anda em duas etapas: o CFO aprova ou reprova a triagem, e o Financeiro registra
          o pagamento. Cada passo fica no histórico de decisões da aba Aprovações e não é apagado.
        </p>
      </Block>

      <Modal
        open={aReprovar != null}
        title="Reprovar solicitação de compra"
        subtitle="Quem pediu vê o motivo na lista de solicitações."
        onClose={fecharReprovar}
      >
        {aReprovar && (
          <p>
            <b>{nomeDe(aReprovar.solicitante_id)}</b> · {aReprovar.observacao ?? '—'} ·{' '}
            {aReprovar.quantidade ?? '—'} un.
            {aReprovar.valor != null && <> · {formatarBRL(aReprovar.valor)}</>}
          </p>
        )}
        <div className="f full" style={{ marginTop: 14 }}>
          <label htmlFor="compra-justificativa">
            Justificativa <span className="req">*</span>
          </label>
          <textarea
            id="compra-justificativa"
            value={justificativa}
            onChange={(e) => setJustificativa(e.target.value)}
            placeholder="Por que esta compra não segue…"
          />
        </div>
        {erroReprovar && (
          <p className="login-err" style={{ marginTop: 12 }}>
            {erroReprovar}
          </p>
        )}
        <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <Button variant="sec" onClick={fecharReprovar}>
            Cancelar
          </Button>
          <Button variant="danger" disabled={agindo} onClick={() => void confirmarReprovar()}>
            Confirmar reprovação
          </Button>
        </div>
      </Modal>
    </>
  )
}

/* ─────────────────────────── Aba Aprovações ────────────────────────────── */

/**
 * O QUE A COLUNA "COMPROVANTE" DO HISTÓRICO MOSTRA (0107).
 *
 * Três respostas, e a terceira é a que faz a coluna servir para algo:
 *
 *   · 'Anexado'          — o recibo do pagamento está lá;
 *   · 'Sem comprovante'  — foi aprovado e o recibo ainda não veio. É a única
 *                          linha ACIONÁVEL da coluna, e o que ela aponta;
 *   · '—'                — não houve pagamento. REPROVADA cai aqui, e é de
 *                          propósito: "Sem comprovante" numa reprovação leria
 *                          como tarefa pendente onde ninguém tem nada a fazer,
 *                          e a coluna existe justamente para apontar o que
 *                          falta. O mesmo vale para o que ainda espera decisão,
 *                          que o histórico não lista mas o tipo permite.
 *
 * Fica FORA do componente, como `rotuloDaSolicitacao`: é uma regra de rótulo,
 * não tem estado e se lê melhor ao lado da tabela que a usa.
 */
function rotuloDoComprovanteDePagamento(s: Premiacao): string {
  if (anexosDoPagamento(s).length > 0) return 'Anexado'
  return STATUS_COMPROVAVEIS.includes(s.status) ? 'Sem comprovante' : '—'
}


interface AbaHistoricoProps {
  carregando: boolean
  /** TODAS as solicitações, sem o corte da mesa — ver `historicoUnificado`. */
  solicitacoes: Premiacao[]
  /** A lista da gestão de adiantamentos — a mesma da fila da aba Adiantamento. */
  adiantamentos: Adiantamento[]
  perfis: Record<string, PerfilResumo>
}

/**
 * O HISTÓRICO DO FINANCEIRO — tudo o que está nas tabelas do módulo, numa
 * tabela só, para ler e não para mexer.
 *
 * ERAM DOIS BLOCOS (até 28/10/2026): em cima a fila "Aguardando pagamento",
 * onde o CFO assinava, e embaixo o "Histórico de decisões". A fila saiu, com
 * todas as ações dela, e a aba virou "Histórico".
 *
 * E ERA UMA LISTA SÓ (até 29/10/2026): as solicitações que "chegaram à mesa".
 * A nota fiscal, a compra em triagem, a diária antes do CRO, todos os
 * adiantamentos e as rescisões em aberto ficavam de fora. Pedido do dono do
 * sistema: TODOS os itens de TODAS as tabelas do Financeiro entram aqui, e
 * nenhum sai da tabela onde nasceu por estar aqui. Quem junta as três fontes
 * numa linha só é `montarHistorico`; esta aba só desenha.
 *
 * ⚠️ SEM COLUNA DE AÇÃO, como antes. O histórico é a relação do que existe —
 *    ler, não mexer. Quem decide continua decidindo na tabela de origem, e
 *    o item fica nas duas.
 *
 * ⚠️ `naMesaDoCfo` NÃO É MAIS LIDA AQUI. Ela segue alimentando as pílulas de
 *    Diárias e Comissão da aba Nota Fiscal, que precisam do corte da mesa.
 */
function AbaHistorico({ carregando, solicitacoes, adiantamentos, perfis }: AbaHistoricoProps) {
  /*
   * AS RESCISÕES VÊM DA MESMA ROTA DA ABA RESCISÃO, lidas aqui porque aquela
   * aba carrega a própria lista ao montar e nada dela vive na página. Quem
   * alcança esta aba (`veAprovacoes`) é exatamente quem alcança aquela
   * (`veRescisoes`), então a rota não recusa ninguém que chegou até aqui.
   *
   * Falhou a leitura? A tabela segue com as outras duas fontes. Uma rescisão a
   * menos é melhor do que histórico nenhum — e a aba Rescisão mostra o erro
   * dela por extenso, no lugar certo.
   */
  const [rescisoes, setRescisoes] = useState<RescisaoLinha[]>([])
  useEffect(() => {
    let vivo = true
    void (async () => {
      try {
        const r = await apiFetch<{ rescisoes: RescisaoLinha[] }>('/api/financeiro/rescisoes')
        if (vivo) setRescisoes(Array.isArray(r?.rescisoes) ? r.rescisoes : [])
      } catch {
        if (vivo) setRescisoes([])
      }
    })()
    return () => {
      vivo = false
    }
  }, [])

  const nomeDe = useCallback(
    (id: string | null | undefined) => (id != null ? (perfis[id]?.nome ?? '—') : '—'),
    [perfis],
  )

  /* As três regras de TELA da solicitação — título, detalhe e comprovante —
     são as funções desta página; o módulo só as recebe. */
  const todas = useMemo(
    () =>
      montarHistorico({
        solicitacoes,
        adiantamentos,
        rescisoes,
        nomeDe,
        tituloDaSolicitacao: rotuloDaSolicitacao,
        detalheDaSolicitacao,
        comprovanteDaSolicitacao: rotuloDoComprovanteDePagamento,
      }),
    [solicitacoes, adiantamentos, rescisoes, nomeDe],
  )
  const b = useBuscaNaColuna(COLUNAS_DO_HISTORICO)
  const linhas = b.aplicar(todas)

  return (
    <Block
      number={<ClipboardCheck size={15} />}
      title="Histórico"
      subtitle="Tudo o que está nas tabelas do financeiro — decidido ou ainda esperando. Nada sai de onde nasceu por estar aqui."
      headerRight={
        <>
          {/* O CONTADOR É DA LISTA INTEIRA, e não do que a busca deixou passar:
              ele responde "quantos itens o histórico contabiliza", que é
              pergunta sobre a tabela e não sobre o filtro. */}
          <Tag>
            {todas.length} {todas.length === 1 ? 'registro' : 'registros'}
          </Tag>
          <RestrictedBadge>Acesso restrito ao Financeiro, RH e C-Level</RestrictedBadge>
        </>
      }
      className="mt-4"
    >
      <BuscaNaColuna {...b.props} />
      <Table rolar={linhas.length > LINHAS_ANTES_DE_ROLAR}>
        {/*
          AS MESMAS SETE COLUNAS PARA TODOS OS ACESSOS. "Comprovante" (0107) é
          a visão de auditoria do que a aba "Comprovantes de pagamento" opera:
          'Anexado', 'Sem comprovante' ou travessão para o que não pede recibo
          — adiantamento e rescisão em aberto entram com travessão, porque o
          recibo deles não passa por esta tabela.
        */}
        <thead className="th-ordenavel">
          <CabecalhoOrdenavel {...b.cabecalho} />
        </thead>
        <tbody>
          {carregando && (
            <EsqueletoDeTabela colunas={7} linhas={3} rotulo="Carregando o histórico…" />
          )}
          {!carregando && linhas.length === 0 && (
            <tr>
              <td colSpan={7} style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}>
                {b.buscando
                  ? `Nada encontrado em ${b.rotuloDaColuna} para “${b.busca.trim()}”.`
                  : 'Nenhuma solicitação no histórico.'}
              </td>
            </tr>
          )}
          {linhas.map((l) => (
            <tr key={l.id}>
              <td>
                <b>{l.quem}</b>
              </td>
              <td>
                {l.titulo}
                {l.detalhe != null && (
                  <span className="hint" style={{ display: 'block' }}>
                    {l.detalhe}
                  </span>
                )}
              </td>
              <td>{l.valor != null ? formatarBRL(l.valor) : '—'}</td>
              <td>{l.decididoEm != null ? formatarData(l.decididoEm.slice(0, 10)) : '—'}</td>
              <td>{l.responsavel}</td>
              <td>
                <span className={`tp ${l.classe}`}>
                  <i />
                  {l.status}
                </span>
                {l.justificativa != null && (
                  <span className="hint" style={{ display: 'block' }}>
                    {l.justificativa}
                  </span>
                )}
              </td>
              <td>{l.comprovante}</td>
            </tr>
          ))}
        </tbody>
      </Table>
      <p className="priv-note">
        O histórico de cada decisão fica registrado e não é apagado por nenhuma alteração
        posterior. Os itens continuam também nas tabelas em que nasceram.
      </p>
    </Block>
  )
}

/* ───────────────── Aba Comprovantes de pagamento (0107) ────────────────── */

interface AbaComprovantesPagamentoProps {
  carregando: boolean
  solicitacoes: Premiacao[]
  perfis: Record<string, PerfilResumo>
  recarregar: () => Promise<void>
  avisar: (msg: string) => void
}

/**
 * ONDE O PAGAMENTO APROVADO GANHA O RECIBO DE QUE SAIU.
 *
 * A mesa do CFO autoriza; quem executa é o Financeiro, no banco, fora do
 * portal. Até aqui o portal registrava a AUTORIZAÇÃO e nada sobre a EXECUÇÃO —
 * o recibo do PIX, o comprovante da transferência — e esses arquivos circulavam
 * por WhatsApp, ou seja fora da trilha que a §15 exige.
 *
 * A LISTA É A DA MESA, com o veredicto a mais: quem decide o que entra é
 * `pagamentosParaComprovar`, no módulo, e não um filtro aqui — a aba Histórico
 * tem os dois mesmos recortes (nota fiscal fora, o que parou antes da mesa
 * fora), e duas cópias divergiriam no dia em que alguém acrescentasse um tipo a
 * uma só. O porquê de cada corte está escrito lá.
 *
 * TABELA ÚNICA, como o Histórico — mas com outro recorte. Lá está tudo o que
 * passou pela mesa; aqui só o que ela autorizou, porque quem confere pagamento
 * precisa justamente ver na mesma tela o que já tem recibo e o que falta. A coluna "Comprovante" é o que responde isso de relance.
 *
 * SEM COLUNA DE SOMENTE LEITURA: a aba inteira é do RH e do Financeiro (ver
 * `veComprovantesDePagamento`), então todo mundo que chega aqui anexa. Quem não
 * chega não tem a aba — e a barreira de verdade é o `requireAcesso` das duas
 * rotas, que recusaria o upload de todo jeito.
 */
function AbaComprovantesPagamento({
  carregando,
  solicitacoes,
  perfis,
  recarregar,
  avisar,
}: AbaComprovantesPagamentoProps) {
  const [aAnexar, setAAnexar] = useState<Premiacao | null>(null)
  const [arquivos, setArquivos] = useState<File[]>([])
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  /** O id da linha cujos comprovantes estão baixando — trava só o botão dela. */
  const [baixando, setBaixando] = useState('')

  const colunasDaBusca = useMemo(
    () =>
      colunasDosComprovantes<Premiacao>({
        quem: (s) => s.equipe ?? (s.beneficiario_id ? (perfis[s.beneficiario_id]?.nome ?? '—') : '—'),
        pagamento: (s) => `${rotuloDaSolicitacao(s)} ${detalheDaSolicitacao(s) ?? ''}`.trim(),
        anexos: (s) => anexosDoPagamento(s).length,
      }),
    [perfis],
  )
  const b = useBuscaNaColuna(colunasDaBusca)
  /* A busca vem DEPOIS de `pagamentosParaComprovar`: é ele que decide o que é
     fila de trabalho desta aba, e procurar fora dela traria linha de outra. */
  const linhas = b.aplicar(useMemo(() => pagamentosParaComprovar(solicitacoes), [solicitacoes]))

  const quem = (s: Premiacao) =>
    s.equipe ?? (s.beneficiario_id ? (perfis[s.beneficiario_id]?.nome ?? '—') : '—')

  function abrir(s: Premiacao) {
    setAAnexar(s)
    setArquivos([])
    setErro('')
  }

  function fechar() {
    setAAnexar(null)
    setArquivos([])
    setErro('')
  }

  /**
   * ANEXAR ACUMULA, não substitui — no componente e no servidor.
   *
   * Um pagamento pode sair em duas parcelas, e o recibo da segunda não apaga o
   * da primeira; é a mesma razão pela qual o `CampoArquivos` abaixo só REPORTA
   * a escolha e deixa a lista crescer aqui. Comprovante errado se corrige
   * anexando o certo, e os dois ficam: perder a prova de um pagamento que
   * aconteceu é o que a §15 proíbe.
   */
  async function enviar() {
    if (aAnexar == null) return
    if (arquivos.length === 0) {
      setErro('Escolha o comprovante do pagamento.')
      return
    }
    setErro('')
    setEnviando(true)
    try {
      // `comprovante` repetido, uma entrada por arquivo: é o que o
      // `.array('comprovante')` do multer e o `lerCorpoComArquivos` da Edge
      // esperam. `FormData` sem Content-Type — o `apiFetch` deixa o navegador
      // montar o boundary.
      const form = new FormData()
      for (const arquivo of arquivos) form.append('comprovante', arquivo)
      await apiFetch(`/api/solicitacoes/${aAnexar.id}/comprovante-pagamento`, {
        method: 'POST',
        body: form,
      })
      const nome = quem(aAnexar)
      fechar()
      avisar(`Comprovante de pagamento de ${nome} anexado.`)
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível anexar o comprovante.')
    } finally {
      setEnviando(false)
    }
  }

  /**
   * UM CLIQUE, TODOS OS RECIBOS DA LINHA — a mesma mecânica de
   * `baixarComprovantes` no histórico de reembolsos: um recibo vai direto,
   * dois ou mais num .zip só (ver `baixarAnexos` — em downloads separados o
   * navegador entregava só parte deles). O primeiro erro para tudo e avisa.
   */
  async function baixar(s: Premiacao) {
    const anexos = anexosDoPagamento(s)
    if (anexos.length === 0) return
    setBaixando(s.id)
    try {
      await baixarAnexos({
        anexos,
        urlDe: async (i) =>
          (
            (await apiFetch(`/api/solicitacoes/${s.id}/comprovante-pagamento?indice=${i}`)) as {
              url: string
            }
          ).url,
        nomeDoZip: `Comprovantes de pagamento - ${quem(s)} - ${(s.data_ocorrencia ?? s.created_at).slice(0, 10)}.zip`,
      })
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível baixar o comprovante.')
    } finally {
      setBaixando('')
    }
  }

  const semComprovante = linhas.filter((s) => anexosDoPagamento(s).length === 0).length

  return (
    <>
      <Block
        number={<Paperclip size={15} />}
        title="Comprovantes de pagamento"
        subtitle="Os pagamentos aprovados pela mesa e o recibo de que cada um saiu"
        /* O contador diz QUANTOS FALTAM, e não quantos há: a pergunta desta aba
           é "o que ainda não tem recibo?". "12 pagamentos" não é acionável. */
        headerRight={
          <Tag>
            {semComprovante === 0
              ? 'Todos com comprovante'
              : `${semComprovante} sem comprovante`}
          </Tag>
        }
        className="mt-4"
      >
        <BuscaNaColuna {...b.props} />
        <Table rolar={linhas.length > LINHAS_ANTES_DE_ROLAR}>
          {/* "Comprovante" É DADO e entra pelo catálogo — a célula escreve
              'Aguardando comprovante' ou 'Anexado', e procurar por "aguardando"
              é como se separa o que falta do que já veio. "Ação" é botão e vai
              em `extras`. */}
          <thead className="th-ordenavel">
            <CabecalhoOrdenavel {...b.cabecalho} extras={<th>Ação</th>} />
          </thead>
          <tbody>
            {carregando && <EsqueletoDeTabela colunas={8} rotulo="Carregando os pagamentos…" />}
            {!carregando && linhas.length === 0 && (
              <tr>
                <td
                  colSpan={8}
                  style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}
                >
                  {b.buscando
                    ? `Nada encontrado em ${b.rotuloDaColuna} para “${b.busca.trim()}”.`
                    : 'Nenhum pagamento aprovado ainda — o que a mesa aprovar aparece aqui.'}
                </td>
              </tr>
            )}
            {linhas.map((s) => {
              const anexos = anexosDoPagamento(s)
              return (
                <tr key={s.id}>
                  <td>
                    <b>{quem(s)}</b>
                    {s.equipe != null && <span className="hint"> · time</span>}
                  </td>
                  <td>{s.setor ?? '—'}</td>
                  <td><CelulaDoPremio s={s} /></td>
                  <td>{s.valor != null ? formatarBRL(s.valor) : '—'}</td>
                  <td>{s.decidido_em != null ? formatarData(s.decidido_em.slice(0, 10)) : '—'}</td>
                  <td>
                    <span className={`tp ${STATUS_CLASSE[s.status]}`}>
                      <i />
                      {STATUS_LABEL_PREMIACAO[s.status]}
                    </span>
                  </td>
                  {/* SEM ANEXO NÃO HÁ BOTÃO: um que abrisse vazio prometeria um
                      arquivo onde não há. Aí a célula diz o que falta, que é a
                      informação que esta aba existe para dar. */}
                  <td>
                    {anexos.length === 0 ? (
                      <span className="hint">Aguardando comprovante</span>
                    ) : (
                      <SmallButton
                        tone="neutral"
                        disabled={baixando === s.id}
                        onClick={() => void baixar(s)}
                      >
                        <Download size={13} />{' '}
                        {anexos.length === 1 ? 'Baixar' : `Baixar ${anexos.length} arquivos`}
                      </SmallButton>
                    )}
                  </td>
                  <td>
                    <SmallButton tone="neutral" onClick={() => abrir(s)}>
                      {anexos.length === 0 ? 'Anexar' : 'Anexar mais'}
                    </SmallButton>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </Table>
        <p className="priv-note">
          Acesso restrito ao RH e ao Financeiro. O comprovante fica em bucket privado e só se abre
          por link assinado de poucos minutos; anexar não altera o status do pagamento, e cada envio
          fica registrado na trilha da solicitação.
        </p>
      </Block>

      <Modal
        open={aAnexar != null}
        title="Anexar comprovante de pagamento"
        subtitle="PDF ou imagem, até 10 MB por arquivo. O anexo não substitui os anteriores."
        onClose={fechar}
      >
        {aAnexar && (
          <p>
            <b>{quem(aAnexar)}</b> · {rotuloDaSolicitacao(aAnexar)}
            {aAnexar.valor != null && <> · {formatarBRL(aAnexar.valor)}</>}
          </p>
        )}
        <div style={{ marginTop: 14 }}>
          <Field className="full" label="Comprovante" htmlFor="comprov-pagamento">
            <CampoArquivos
              id="comprov-pagamento"
              accept="application/pdf,image/*"
              arquivos={arquivos}
              onAdicionar={(novos) => setArquivos((atuais) => [...atuais, ...novos])}
              onRemover={(indice) => setArquivos((atuais) => atuais.filter((_, i) => i !== indice))}
              rotulo="Escolher comprovante"
              disabled={enviando}
            />
          </Field>
        </div>
        {erro && (
          <p className="login-err" style={{ marginTop: 12 }}>
            {erro}
          </p>
        )}
        <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <Button variant="sec" onClick={fechar}>
            Cancelar
          </Button>
          <Button variant="pri" disabled={enviando} onClick={() => void enviar()}>
            {enviando ? 'Enviando…' : 'Anexar'}
          </Button>
        </div>
      </Modal>
    </>
  )
}

/* ──────────────────────── Aba Nota Fiscal (§6) ─────────────────────────── */

/**
 * AS PÍLULAS DE COMPOSIÇÃO do valor a emitir — salário, diárias e comissão.
 *
 * Reusa o `.pill` da pílula de status (mesma altura, mesmo raio, mesma
 * tipografia) SEM o ponto colorido: ali o ponto codifica estado, e aqui não há
 * estado nenhum a codificar — três bolinhas da mesma cor só pesariam a linha.
 * Por isso não passa pelo componente `Pill`: ele existe para pôr o ponto.
 *
 * `<ul>` com `aria-label`, e não três `<span>` soltos: para quem usa leitor de
 * tela, "Salário 5.000, Diárias 2.000, Comissão 1.500" só significa algo se
 * vier anunciado como a composição de UM valor — o que o rótulo da lista diz.
 *
 * ⚠️ NÃO ESCREVA "total" NEM "=" AQUI. As três não somam o líquido: VA, VT,
 *    prêmio, desconto de falta e adiantamento também entram nele — e, desde que
 *    diárias e comissão passaram a sair da fila da mesa do CFO, duas
 *    delas falam de dinheiro que nem entrou nesse líquido ainda. Ver o
 *    cabeçalho de `composicaoDaNf.ts`.
 */
function ComposicaoDaNf({ parcelas }: { parcelas: ParcelaDaNf[] }) {
  return (
    <ul
      aria-label="Composição do valor a emitir"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        gap: 8,
        listStyle: 'none',
        margin: '0 0 12px',
        padding: 0,
      }}
    >
      {parcelas.map((p) => (
        <li key={p.chave} className="pill draft">
          {p.label} <b style={{ marginLeft: 4 }}>{p.texto}</b>
        </li>
      ))}
    </ul>
  )
}

interface AbaNotaFiscalProps {
  meuId: string
  carregando: boolean
  solicitacoes: Premiacao[]
  /**
   * A fila da mesa do CFO — o que a aba Histórico mostra ainda sem decisão.
   *
   * É a fila INTEIRA, de todo mundo, porque é a mesma lista que aquela tabela
   * recebe e duas cópias dela divergiriam. O recorte por pessoa é de
   * `composicaoDaNf`, que só soma o que tem `beneficiario_id` de quem olha.
   */
  fila: LinhaDaFila[]
  perfis: Record<string, PerfilResumo>
  /** Quem está olhando — a tabela de notas despacha status e exclui pela linha. */
  permissaoDeStatus: PermissaoDeStatus
  /** Quem está olhando, para a coluna de situação em etapas (30/10/2026). */
  quem: QuemDecide
  recarregar: () => Promise<void>
  avisar: (msg: string) => void
}

/**
 * A nota fiscal do próprio prestador.
 *
 * O §6 diz "selecionar seu próprio nome" — então não há select de pessoa: o
 * nome é mostrado e o servidor grava o beneficiário a partir do TOKEN. Um
 * `<select>` aqui seria um campo que só tem uma opção e que, se aceito no
 * corpo, deixaria alguém emitir nota em nome de outra pessoa.
 */
function AbaNotaFiscal({
  meuId,
  carregando,
  solicitacoes,
  fila,
  perfis,
  permissaoDeStatus,
  quem,
  recarregar,
  avisar,
}: AbaNotaFiscalProps) {
  const [valor, setValor] = useState('')
  const [tipoNf, setTipoNf] = useState<string>(TIPOS_NF[0].chave)
  const [observacao, setObservacao] = useState('')
  const [nota, setNota] = useState<File | null>(null)
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  /*
   * O valor a emitir: o PRÓPRIO líquido na folha mais recente FECHADA, que o
   * servidor só entrega depois do fechamento — antes disso a folha ainda muda,
   * e número que muda depois da nota emitida é retrabalho. Falha na rota (a
   * janela em que a Netlify publicou e a edge function ainda não) = sem valor:
   * a aba continua como sempre foi, com o prestador digitando.
   */
  const [nfDaFolha, setNfDaFolha] = useState<MinhaNf | null>(null)
  useEffect(() => {
    let vivo = true
    apiFetch<unknown>('/api/financeiro/minha-nf')
      .then((bruto) => {
        // A conferência da resposta mora em `lerMinhaNf`: as mesmas três
        // recusas de antes (folha aberta, valor ausente, valor não positivo),
        // mais o `salario` que a API antiga não manda.
        const r = lerMinhaNf(bruto)
        if (!vivo || r == null) return
        const daFolha = r.valor
        setNfDaFolha(r)
        // Preenche só o campo ainda vazio: o que a pessoa digitou é dela.
        //
        // DECIMAL COM PONTO, que é o que o `InputMoeda` recebe e devolve
        // ('3500.50'); a vírgula e o ponto de milhar quem desenha é ele. Era
        // `.replace('.', ',')` porque o campo era de texto e mostrava o estado
        // cru — hoje isso cairia como texto que não cabe na máscara.
        setValor((v) => (v === '' ? daFolha.toFixed(2) : v))
      })
      .catch(() => { })
    return () => {
      vivo = false
    }
  }, [])

  const meuNome = perfis[meuId]?.nome ?? '—'
  /*
   * Derivado do estado, e não um estado próprio: duas fontes para a mesma
   * informação é como elas passam a discordar.
   *
   * `fila` é a MESMA lista que a aba Histórico mostra, e é de lá que saem as pílulas de Diárias e Comissão. Não
   * há rota nova: o que `composicaoDaNf` precisa (tipo, status, valor e
   * beneficiário) já vinha do Supabase para a página.
   *
   * `nfDaFolha` pode ser `null` e a chamada acontece de todo jeito: a fila não
   * espera o fechamento da folha, e rende pílula sozinha. Só o salário depende
   * dela.
   */
  const parcelas = composicaoDaNf(nfDaFolha, fila, meuId)

  async function enviar() {
    setErro('')
    // `valor` já é o decimal canônico do `InputMoeda` ('3500.50') — nada de
    // `replace` de vírgula aqui: a conversão de texto digitado é dele.
    const numero = Number(valor)
    if (!Number.isFinite(numero) || numero <= 0) return setErro('Informe o valor da nota.')
    if (nota == null) return setErro('Anexe o arquivo da nota fiscal.')

    setEnviando(true)
    try {
      const form = new FormData()
      form.append('valor', String(numero))
      form.append('tipo_nf', tipoNf)
      if (observacao.trim() !== '') form.append('observacao', observacao.trim())
      form.append('nota', nota)
      await apiFetch('/api/solicitacoes/notas-fiscais', { method: 'POST', body: form })
      setValor('')
      setObservacao('')
      setNota(null)
      // Ao Financeiro, e não ao CFO: a nota não passa mais pela mesa dele (05/11/2026).
      avisar('Nota fiscal enviada ao Financeiro.')
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível enviar a nota.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <>
      <Block
        number={<FileText size={15} />}
        title="Enviar nota fiscal"
        subtitle="A sua nota, do seu CNPJ"
        className="mt-4"
      >
        {nfDaFolha != null ? (
          <p className="ro" style={{ marginBottom: 12 }}>
            {`Folha de ${rotuloCompetencia(nfDaFolha.competencia)} fechada — valor a emitir: `}
            <b>{formatarBRL(nfDaFolha.valor)}</b>
          </p>
        ) : (
          <p className="priv-note" style={{ marginBottom: 12 }}>
            O valor a emitir aparece aqui quando o RH fechar a folha do mês.
          </p>
        )}
        {/*
          IRMÃO DO <p>, E NÃO FILHO DE UM FRAGMENTO COM ELE.
          Envolver os dois num `<>` dentro do ternário parece inócuo e não é: a
          posição passa a ter Fragment de um lado e `<p>` do outro, o React para
          de reconciliar `<p>` ↔ `<p>` em lugar e passa a DESMONTAR o parágrafo
          antigo para montar um novo. O nó que o teste já tinha em mão virava nó
          solto, e `nf-e-comissao.test.tsx` quebrava em
          `expect(<p>).toBeInTheDocument()` — achava o elemento e o perdia.

          Fora do ternário, a posição do `<p>` não muda, e a lista é só mais um
          irmão depois dele. DEPOIS, porque a primeira pergunta é "quanto
          emitir?" e a composição responde a segunda.

          A LISTA NÃO DEPENDE MAIS DO `<p>` ACIMA: desde que diárias e comissão
          passaram a sair da fila de aprovações, ela aparece também quando a
          folha não fechou — ao lado do aviso de esperar, e não em vez dele. E
          aparece mesmo sem nada na fila, com as duas em R$ 0,00: o zero é
          resposta, e a linha ausente se confundia com "a tela não sabe".

          O `length > 0` fica: hoje a lista só sai vazia se as duas da fila
          virarem `null` algum dia, e nesse dia a moldura sozinha não diria nada.
        */}
        {parcelas.length > 0 && <ComposicaoDaNf parcelas={parcelas} />}
        <div className="grid">
          <Field label="Emitente" hint="· você">
            <div className="ro val">
              <b>{meuNome}</b>
            </div>
          </Field>
          {/* O MESMO `InputMoeda` da ficha, do convite e do mínimo garantido —
              uma máscara de dinheiro só no portal.

              Era um campo de texto livre, e o envio fazia
              `Number(valor.replace(',', '.'))`: o próprio exemplo do
              placeholder ("5.000,00") não passava, porque o `replace` troca só
              a primeira ocorrência e o `Number` recebia '5.000.00' — NaN, e o
              prestador lia "Informe o valor da nota." com o valor preenchido na
              frente dele. Pior que o erro: '5.000' — o milhar como se escreve —
              virava R$ 5,00 calado.

              O 'R$' sai do próprio componente, e é por isso que o rótulo perdeu
              o '(R$)': estavam dizendo a mesma coisa duas vezes. */}
          <Field label="Valor da NF" required htmlFor="nf-valor">
            <InputMoeda id="nf-valor" valor={valor} placeholder="0,00" aoMudar={setValor} />
          </Field>
        </div>

        <div className="grid" style={{ marginTop: 16 }}>
          <Field label="Tipo da NF" required htmlFor="nf-tipo">
            <Select
              id="nf-tipo"
              value={tipoNf}
              onChange={setTipoNf}
              opcoes={TIPOS_NF.map((t) => ({ valor: t.chave, label: t.label }))}
            />
          </Field>
          <Field label="Arquivo da NF" required hint="· PDF ou imagem" htmlFor="nf-arquivo">
            <CampoArquivo
              id="nf-arquivo"
              accept="application/pdf,image/*"
              arquivo={nota}
              onEscolher={setNota}
              rotulo="Escolher nota"
              vazio="Nenhuma nota"
              disabled={enviando}
            />
          </Field>
        </div>

        <div className="f full" style={{ marginTop: 16 }}>
          <label htmlFor="nf-obs">
            Observação <span className="hint">· opcional</span>
          </label>
          <textarea
            id="nf-obs"
            value={observacao}
            onChange={(e) => setObservacao(e.target.value)}
            placeholder="Competência, número da nota, o que ajudar quem confere…"
          />
        </div>

        {erro && <p className="login-err">{erro}</p>}

        <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end' }}>
          <Button variant="pri" onClick={() => void enviar()} disabled={enviando}>
            <Send size={16} /> {enviando ? 'Enviando…' : 'Enviar nota fiscal'}
          </Button>
        </div>
      </Block>

      {/* `ordenavel` + `comBusca`, agora independentes: o cabeçalho ordena as
          seis colunas, cada uma pela régua que faz sentido nela, e a pílula
          acima da tabela procura na coluna DO DROPDOWN — começando por
          colaborador, que é a pergunta que se faz primeiro a uma lista de
          notas. `semJustificativa` fica de fora: aqui a coluna de status cabe o
          motivo da recusa, que é a resposta que quem envia nota procura antes
          de qualquer outra. */}
      <HistoricoSolicitacoes
        titulo="Notas fiscais"
        carregando={carregando}
        icone={<FileText size={15} />}
        solicitacoes={solicitacoes}
        perfis={perfis}
        motivos={TIPOS_NF}
        ordenavel
        comBusca
        /* OS DOIS PEDIDOS DE 30/10/2026, como em Reembolsos: os filtros na
           pílula e a coluna de situação no fluxo do adiantamento. O `comMes`
           saiu porque o filtro de data já oferece os meses das linhas — dois
           seletores de mês na mesma pílula seriam a mesma pergunta duas vezes.
           `permissaoDeStatus` fica pelo Editar. */
        comFiltros
        decideEmEtapas={quem}
        comComprovante
        comEdicao
        permissaoDeStatus={permissaoDeStatus}
        recarregar={recarregar}
        avisar={avisar}
      />
    </>
  )
}

/* ───────────────── Comissão — página da aba Reembolsos (0108) ───────────── */

/*
 * O QUE ESTAVA AQUI: a aba de IMPORTAR PLANILHA de comissão (§5) — upload,
 * relação de importações, desfazer e baixar o arquivo. Ela saiu do portal por
 * decisão de produto: comissão passou a ser lançada à mão, com aprovação.
 *
 * O QUE SOBREVIVEU, e é importante: `comissao_importacoes` e `comissao_itens`
 * continuam no banco, e `computarFolha` continua lendo as duas. O que já foi
 * importado segue na folha da competência dele — apagar isso mudaria folhas
 * fechadas. A coluna "Comissão" da folha passou a somar DUAS fontes: aquele
 * histórico e as comissões aprovadas aqui (ver `comissaoImportada` no service).
 */

interface PaginaDeComissaoProps {
  carregando: boolean
  /** As solicitações de tipo `comissao` — a lista inteira, sem recorte de visão. */
  solicitacoes: Premiacao[]
  perfis: Record<string, PerfilResumo>
  desligados: Record<string, true>
  /** Quem está olhando — é o que transforma a coluna "Aprovação" em menu. */
  permissaoDeStatus: PermissaoDeStatus
  recarregar: () => Promise<void>
  avisar: (msg: string) => void
}

/**
 * A SEGUNDA PÁGINA DA ABA REEMBOLSOS: lançar comissão e decidir sobre ela.
 *
 * DOIS BLOCOS, e a separação é a do trabalho: em cima se CRIA, embaixo se
 * DECIDE. São mãos diferentes no mesmo time — `recusarAutoDecisao` barra quem
 * decide a solicitação que ele mesmo abriu, então na prática quem lança pede a
 * outra pessoa que aprove.
 *
 * POR QUE COMISSÃO PRECISA DE APROVAÇÃO, e a planilha não precisava: o valor é
 * apurado FORA do portal — a regra de cálculo é do negócio, não do sistema — e
 * vem digitado à mão. Não há tabela de onde derivá-lo nem fórmula que o
 * confira, então a conferência é a trava. É a mesma razão pela qual o reembolso
 * exige comprovante e a diária não: onde o sistema não pode calcular, alguém
 * precisa olhar.
 */
function PaginaDeComissao({
  carregando,
  solicitacoes,
  perfis,
  desligados,
  permissaoDeStatus,
  recarregar,
  avisar,
}: PaginaDeComissaoProps) {
  // O mesmo recorte do seletor do `BlocoLancarComissao`: gente ativa, eu incluído.
  const ativos = useMemo(() => Object.values(perfis).filter((p) => !desligados[p.id]), [perfis, desligados])
  return (
    <>
      <BlocoLancarComissao
        perfis={perfis}
        desligados={desligados}
        recarregar={recarregar}
        avisar={avisar}
      />
      <LancarPorPlanilha
        tipo="comissao"
        pessoas={ativos}
        existentes={solicitacoes}
        recarregar={recarregar}
        avisar={avisar}
      />
      <TabelaDeComissoes
        carregando={carregando}
        solicitacoes={solicitacoes}
        perfis={perfis}
        permissaoDeStatus={permissaoDeStatus}
        recarregar={recarregar}
        avisar={avisar}
      />
    </>
  )
}

/**
 * O LANÇAMENTO: quem recebe, quanto, e quando.
 *
 * Três campos, e nenhum a mais. Não há motivo (comissão não tem catálogo — no
 * reembolso é Uber/Estacionamento, na diária é Turbo/Focus) nem comprovante: o
 * que comprova uma comissão é a apuração que a gerou, e ela vive fora daqui.
 * A observação fica opcional, para quem quiser deixar a referência da apuração.
 */
function BlocoLancarComissao({
  perfis,
  desligados,
  recarregar,
  avisar,
}: {
  perfis: Record<string, PerfilResumo>
  desligados: Record<string, true>
  recarregar: () => Promise<void>
  avisar: (msg: string) => void
}) {
  const [beneficiarioId, setBeneficiarioId] = useState('')
  const [valor, setValor] = useState('')
  /**
   * A DATA JÁ VEM PREENCHIDA com hoje — é o pedido, e é o caso comum: quem
   * lança comissão lança a que acabou de apurar. Campo vazio obrigaria a digitar
   * de novo a data mais provável, lançamento após lançamento.
   *
   * `hojeLocalIso` e não `toISOString().slice(0,10)`: aquele devolve UTC, e das
   * 21h às 24h no Brasil isso é o dia seguinte — a comissão nasceria datada de
   * amanhã para quem lança à noite.
   */
  const [data, setData] = useState(hojeLocalIso())
  const [observacao, setObservacao] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  /*
   * Quem pode receber: gente ATIVA, eu incluído.
   *
   * Ao contrário do reembolso, não há `podeSerSiMesmo` aqui: comissão de quem
   * lança é caso NORMAL — o time comercial apura a própria —, e quem decide
   * continua sendo outro (`recusarAutoDecisao` no backend). Os desligados saem
   * porque é decisão futura; o mapa de nomes segue inteiro, senão a tabela
   * abaixo perderia o nome de quem recebeu comissão antes de sair.
   */
  const pessoas = useMemo(
    () =>
      Object.values(perfis)
        .filter((p) => !desligados[p.id])
        .sort((a, b) => (a.nome ?? '').localeCompare(b.nome ?? '')),
    [perfis, desligados],
  )

  async function enviar() {
    setErro('')
    if (!beneficiarioId) return setErro('Escolha quem recebe a comissão.')
    const numero = Number(valor.replace(',', '.'))
    if (!Number.isFinite(numero) || numero <= 0) return setErro('Informe um valor maior que zero.')
    if (!data) return setErro('Informe a data da comissão.')

    setEnviando(true)
    try {
      await apiFetch('/api/solicitacoes/comissoes', {
        method: 'POST',
        body: JSON.stringify({
          beneficiario_id: beneficiarioId,
          valor: numero,
          data_ocorrencia: data,
          observacao: observacao.trim() || null,
        }),
      })
      setBeneficiarioId('')
      setValor('')
      setObservacao('')
      setData(hojeLocalIso())
      avisar('Comissão lançada — ela entra na folha quando for aprovada.')
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível lançar a comissão.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Block
      number={<Plus size={15} />}
      title="Lançar comissão"
      subtitle="Entra na folha da competência em que for aprovada"
      headerRight={<RestrictedBadge>Acesso restrito ao RH, C-Level e Financeiro</RestrictedBadge>}
      className="mt-4"
    >
      <div className="grid">
        <Field label="Colaborador" required htmlFor="com-pessoa">
          <Select
            id="com-pessoa"
            value={beneficiarioId}
            onChange={setBeneficiarioId}
            placeholder="Selecione…"
            opcoes={pessoas.map((p) => ({ valor: p.id, label: rotuloDoColaborador(p) }))}
          />
        </Field>
        <Field label="Valor (R$)" required htmlFor="com-valor">
          <input
            id="com-valor"
            inputMode="decimal"
            value={valor}
            onChange={(e) => setValor(e.target.value)}
            placeholder="Ex.: 1.250,00"
          />
        </Field>
        <Field label="Data" required htmlFor="com-data" hint="· do fato, não do lançamento">
          <input
            id="com-data"
            type="date"
            value={data}
            onChange={(e) => setData(e.target.value)}
          />
        </Field>
      </div>

      <div className="f full" style={{ marginTop: 16 }}>
        <label htmlFor="com-obs">
          Observação <span className="hint">· opcional</span>
        </label>
        <textarea
          id="com-obs"
          value={observacao}
          onChange={(e) => setObservacao(e.target.value)}
          placeholder="A referência da apuração, o período, o que ajudar quem aprova…"
        />
      </div>

      {erro && <p className="login-err">{erro}</p>}

      <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end' }}>
        <Button variant="pri" onClick={() => void enviar()} disabled={enviando}>
          <Send size={16} /> {enviando ? 'Lançando…' : 'Lançar comissão'}
        </Button>
      </div>
      <p className="priv-note">
        A COMPETÊNCIA É A DA APROVAÇÃO, não a da data acima: o que define o mês é quando a empresa
        assumiu o gasto. Uma comissão de setembro aprovada em outubro entra na folha de outubro — a
        mesma regra do reembolso e da diária. Quem lança não aprova: a decisão é de outra pessoa do
        time.
      </p>
    </Block>
  )
}

/**
 * A RELAÇÃO DE COMISSÕES, com a coluna "Aprovação" editável.
 *
 * TABELA PRÓPRIA, e não o `HistoricoSolicitacoes` que serve reembolso, diária e
 * nota fiscal. Aquele tem seis colunas fixas — Colaborador, Setor, Motivo,
 * Valor, Data, Status — e duas não existem aqui: comissão não tem motivo (sem
 * catálogo) e o setor não responde pergunta nenhuma numa lista de apuração.
 * Reusá-lo exigiria um motivo inventado e um cabeçalho renomeado por prop, e o
 * resultado seria uma tabela de seis colunas em que duas não dizem nada.
 *
 * O QUE SE REUSA É O QUE IMPORTA: a `CelulaDeStatus`, que é o dropdown branco
 * de bordas arredondadas (`.st-menu`) com as opções do tipo. Para a comissão
 * elas são três — em aberto, reprovar, aprovar — e saem de
 * `opcoesDeStatus('comissao')`, com os impedimentos de `statusDaSolicitacao`
 * espelhando o que o backend recusa. Aprovar carimba `competencia_folha`, e é
 * assim que o valor "cai direto na folha".
 */
function TabelaDeComissoes({
  carregando,
  solicitacoes,
  perfis,
  permissaoDeStatus,
  recarregar,
  avisar,
}: {
  carregando: boolean
  solicitacoes: Premiacao[]
  perfis: Record<string, PerfilResumo>
  permissaoDeStatus: PermissaoDeStatus
  recarregar: () => Promise<void>
  avisar: (msg: string) => void
}) {
  /** Qual menu está aberto — um por vez, como no histórico de diárias. */
  const [statusAberto, setStatusAberto] = useState<string | null>(null)
  const fecharStatus = useCallback(() => setStatusAberto(null), [])

  const colunasDaBusca = useMemo(
    () => colunasDasComissoes({ nomeDe: (id) => perfis[id]?.nome ?? '—' }),
    [perfis],
  )
  const b = useBuscaNaColuna(colunasDaBusca)
  const lancadas = b.aplicar(solicitacoes)

  /* O CONTADOR CONTA A TABELA INTEIRA, e não `lancadas`: ele responde "o que
     falta aprovar?", que é pergunta sobre a fila e não sobre o que a busca
     deixou passar. Contar o filtrado faria o cabeçalho dizer "nada em aberto"
     só porque alguém digitou um nome. */
  const emAberto = solicitacoes.filter((s) => s.status === 'aguardando_aprovacao').length

  return (
    <Block
      number={<Wallet size={15} />}
      title="Comissões"
      subtitle="O que foi lançado e em que pé está cada uma"
      /* O contador diz QUANTAS ESPERAM DECISÃO, e não quantas há: a pergunta
         desta tabela é "o que falta aprovar?". */
      headerRight={
        <Tag>{emAberto === 0 ? 'Nada em aberto' : `${emAberto} em aberto`}</Tag>
      }
      className="mt-4"
    >
      <BuscaNaColuna {...b.props} />
      <Table rolar={lancadas.length > LINHAS_ANTES_DE_ROLAR}>
        {/* "APROVAÇÃO", e não "Status": nesta tabela a coluna é a decisão — é
            por ela que se aprova e se reprova. Nas outras ela se chama Status
            porque lá há estados que não são veredicto (entrega, pagamento,
            volta para a fila). O rótulo mora no catálogo, e é de lá que o
            cabeçalho e o dropdown da busca o leem — um só. */}
        <thead className="th-ordenavel">
          <CabecalhoOrdenavel {...b.cabecalho} />
        </thead>
        <tbody>
          {carregando && <EsqueletoDeTabela colunas={5} rotulo="Carregando as comissões…" />}
          {!carregando && lancadas.length === 0 && (
            <tr>
              <td colSpan={5} style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}>
                {b.buscando
                  ? `Nada encontrado em ${b.rotuloDaColuna} para “${b.busca.trim()}”.`
                  : 'Nenhuma comissão lançada.'}
              </td>
            </tr>
          )}
          {lancadas.map((s) => (
            <tr key={s.id}>
              <td>
                <b>{s.beneficiario_id != null ? (perfis[s.beneficiario_id]?.nome ?? '—') : '—'}</b>
                {/* Quem lançou fica à vista: é a informação que quem aprova
                    precisa antes de decidir, e é o que `recusarAutoDecisao`
                    usa para barrar a própria assinatura. */}
                <span className="hint" style={{ display: 'block' }}>
                  por {perfis[s.solicitante_id]?.nome ?? '—'}
                </span>
              </td>
              <td>{s.valor != null ? formatarBRL(s.valor) : '—'}</td>
              <td>{formatarData((s.data_ocorrencia ?? s.created_at).slice(0, 10))}</td>
              {/* A COMPETÊNCIA só existe depois da aprovação — é ela que o
                  carimbo de `decidir()` grava, e é a resposta a "em que folha
                  isto caiu?". Antes disso, travessão: prometer um mês para o
                  que ninguém aprovou seria dizer que o dinheiro já está lá. */}
              <td>{s.competencia_folha != null ? rotuloCompetencia(s.competencia_folha) : '—'}</td>
              <td className={statusAberto === s.id ? 'st-aberta' : undefined}>
                <CelulaDeStatus
                  solicitacao={s}
                  permissao={permissaoDeStatus}
                  aberto={statusAberto === s.id}
                  aoAbrir={() => setStatusAberto(s.id)}
                  aoFechar={fecharStatus}
                  recarregar={recarregar}
                  avisar={avisar}
                />
                {s.justificativa_decisao != null && (
                  <span className="hint" style={{ display: 'block' }}>
                    {s.justificativa_decisao}
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
      <p className="priv-note">
        APROVAR LANÇA NA FOLHA: o valor entra na coluna <b>Comissão</b> da Folha de pagamentos da
        competência em que a aprovação acontecer, e a aba Pagamentos passa a mostrá-lo. Reprovar não
        lança nada. Voltar para "em aberto" desfaz o lançamento — limpa a competência carimbada —, e
        cada mudança fica registrada na trilha da solicitação.
      </p>
    </Block>
  )
}


/* ──────────────────────── Aba Reembolsos (§7) ──────────────────────────── */

interface AbaSolicitacaoProps {
  meuId: string
  carregando: boolean
  podeSolicitar: boolean
  solicitacoes: Premiacao[]
  perfis: Record<string, PerfilResumo>
  /** Ids de quem foi desligado — sai do seletor, fica no histórico. */
  desligados: Record<string, true>
  /** O solicitante pode ser o próprio beneficiário? Só o RH pode. */
  podeSerSiMesmo: boolean
  /**
   * Quem está olhando, para a coluna de situação saber de quem é cada etapa
   * (30/10/2026) — o mesmo `quemDecide` da fila de adiantamentos.
   */
  quem: QuemDecide
  recarregar: () => Promise<void>
  avisar: (msg: string) => void
}

/**
 * Reembolso: o líder pede a devolução de uma despesa que alguém pagou do bolso.
 *
 * Sempre para UMA PESSOA — quem adiantou o dinheiro foi uma pessoa, e é a ela
 * que se devolve. E sempre com comprovante: sem ele o valor seria a palavra de
 * quem pediu, e o CFO assinaria no escuro.
 */
function AbaReembolsos({
  meuId,
  carregando,
  podeSolicitar,
  solicitacoes,
  perfis,
  desligados,
  podeSerSiMesmo,
  quem,
  recarregar,
  avisar,
}: AbaSolicitacaoProps) {
  const [beneficiarioId, setBeneficiarioId] = useState('')
  const [valor, setValor] = useState('')
  const [motivo, setMotivo] = useState(MOTIVOS_REEMBOLSO[0].chave)
  const [observacao, setObservacao] = useState('')
  /**
   * OS COMPROVANTES, no plural (0104).
   *
   * Uma despesa reembolsável raramente cabe num arquivo: a ida e a volta são
   * dois recibos, o almoço da equipe é a nota mais o comprovante do cartão. Com
   * um anexo só, o resto chegava por WhatsApp — fora da trilha que o §15 exige.
   */
  const [comprovantes, setComprovantes] = useState<File[]>([])
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  /*
   * Quem pode ser beneficiário: gente ATIVA, e eu mesmo só se for o RH.
   *
   * O corte dos desligados é aqui, no seletor, e não em `perfis` — o mapa de
   * nomes segue inteiro, senão o histórico de quem foi reembolsado antes de
   * sair perderia o nome e viraria "—" na tabela abaixo.
   */
  const pessoas = useMemo(
    () =>
      Object.values(perfis)
        .filter((p) => (podeSerSiMesmo || p.id !== meuId) && !desligados[p.id])
        .sort((a, b) => (a.nome ?? '').localeCompare(b.nome ?? '')),
    [perfis, meuId, desligados, podeSerSiMesmo],
  )

  async function enviar() {
    setErro('')
    if (!beneficiarioId) return setErro('Escolha quem será reembolsado.')
    const numero = Number(valor.replace(',', '.'))
    if (!Number.isFinite(numero) || numero <= 0) return setErro('Informe um valor maior que zero.')
    if (observacao.trim() === '') return setErro('Descreva como o valor foi usado.')
    if (comprovantes.length === 0) return setErro('Anexe o comprovante da despesa.')

    setEnviando(true)
    try {
      // FormData e não JSON: os comprovantes vão junto, e o `apiFetch` já sabe
      // não forçar o Content-Type quando o corpo é FormData.
      const form = new FormData()
      form.append('beneficiario_id', beneficiarioId)
      form.append('valor', String(numero))
      form.append('motivo', motivo)
      form.append('observacao', observacao.trim())
      /*
       * O MESMO NOME DE CAMPO, REPETIDO — é o que o `.array('comprovante')` do
       * multer e o `getAll('comprovante')` do Deno leem. Campos numerados
       * (`comprovante_1`…) não seriam lidos por nenhum dos dois, e o reembolso
       * chegaria ao servidor sem anexo nenhum.
       */
      for (const c of comprovantes) form.append('comprovante', c)
      await apiFetch('/api/solicitacoes/reembolsos', { method: 'POST', body: form })
      setBeneficiarioId('')
      setValor('')
      setObservacao('')
      setComprovantes([])
      avisar('Reembolso enviado para o CFO.')
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível registrar o reembolso.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <>
      {podeSolicitar && (
        <Block
          number={<Receipt size={15} />}
          title="Solicitar reembolso"
          subtitle="Despesa paga do próprio bolso, com comprovante"
          className="mt-4"
        >
          <div className="grid">
            <Field label="Colaborador" required htmlFor="reemb-pessoa">
              <Select
                id="reemb-pessoa"
                value={beneficiarioId}
                onChange={setBeneficiarioId}
                placeholder="Selecione…"
                opcoes={pessoas.map((p) => ({ valor: p.id, label: rotuloDoColaborador(p) }))}
              />
            </Field>
            <Field label="Valor (R$)" required htmlFor="reemb-valor">
              <input
                id="reemb-valor"
                inputMode="decimal"
                value={valor}
                onChange={(e) => setValor(e.target.value)}
                placeholder="Ex.: 48,90"
              />
            </Field>
          </div>

          <div className="grid" style={{ marginTop: 16 }}>
            <Field label="Motivo" required htmlFor="reemb-motivo">
              <Select
                id="reemb-motivo"
                value={motivo}
                onChange={setMotivo}
                opcoes={MOTIVOS_REEMBOLSO.map((m) => ({ valor: m.chave, label: m.label }))}
              />
            </Field>
            <Field
              label="Comprovante"
              required
              hint="· PDF ou imagem, quantos precisar"
              htmlFor="reemb-arquivo"
            >
              <CampoArquivos
                id="reemb-arquivo"
                accept="application/pdf,image/*"
                arquivos={comprovantes}
                /* O componente é que ACUMULA e descarta repetido — ele
                   devolve a lista inteira, já somada. Ver `CampoArquivos`. */
                onAdicionar={(novos) => setComprovantes((atual) => [...atual, ...novos])}
                onRemover={(i) => setComprovantes((atual) => atual.filter((_, j) => j !== i))}
                rotulo="Escolher comprovantes"
                vazio="Nenhum comprovante"
                disabled={enviando}
              />
            </Field>
          </div>

          <div className="f full" style={{ marginTop: 16 }}>
            <label htmlFor="reemb-obs">
              Observação <span className="req">*</span>{' '}
              <span className="hint">· como o valor foi usado</span>
            </label>
            <textarea
              id="reemb-obs"
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
              placeholder="Ex.: corrida do aeroporto até o evento, ida e volta…"
            />
          </div>

          {erro && <p className="login-err">{erro}</p>}

          <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end' }}>
            <Button variant="pri" onClick={() => void enviar()} disabled={enviando}>
              <Send size={16} /> {enviando ? 'Enviando…' : 'Enviar para o CFO'}
            </Button>
          </div>
        </Block>
      )}

      {/* `comBusca` SEM `ordenavel`: é o arranjo que o desacoplamento liberou.
          Esta tabela nunca teve cabeçalho clicável, e por isso não tinha busca —
          a busca dependia dele para escolher a coluna. Agora o dropdown escolhe,
          e a pílula aparece aqui sem que o cabeçalho precise virar botão. */}
      {/*
        OS DOIS PEDIDOS DE 30/10/2026, nesta tabela e só nela: `comFiltros`
        põe data, valor e status na pílula, e `decideEmEtapas` leva a coluna de
        situação para o fluxo do adiantamento (Aguardando CFO → Pagar → Pago,
        ou Reprovado), com o chip que decide a etapa. `recarregar` entra
        porque agora a tabela grava.
      */}
      <HistoricoSolicitacoes
        titulo="Reembolsos"
        carregando={carregando}
        icone={<Receipt size={15} />}
        solicitacoes={solicitacoes}
        perfis={perfis}
        motivos={MOTIVOS_REEMBOLSO}
        comBusca
        comFiltros
        buscaSoPorNome
        comComprovante
        decideEmEtapas={quem}
        recarregar={recarregar}
        avisar={avisar}
      />
    </>
  )
}

/* ───────────────────────── Aba Diárias (§8) ────────────────────────────── */

/**
 * Diária: o líder lança o dia trabalhado fora da rotina.
 *
 * O valor NÃO é digitado — sai da tabela do §8 pelo par (categoria, contexto),
 * e a tela mostra o mesmo número que o servidor vai gravar. Quem manda é o
 * servidor: se as duas tabelas divergirem, é a dele que paga.
 */
/**
 * A aba de Diárias precisa saber QUEM ESTÁ OLHANDO — o Reembolso não.
 *
 * A lista é despachada linha a linha, e quem despacha o quê é diferente: o CFO
 * e o C-Level assinam, o Financeiro confere a entrega, e os três devolvem para
 * a fila. A régua inteira vem num objeto só (a mesma que a aba de Notas fiscais
 * recebe) em vez de flags soltas: com duas flags, acrescentar o C-Level teria
 * exigido mexer aqui, na NF e nos dois literais que as montavam.
 *
 * Fica aqui, e não em `AbaSolicitacaoProps`, para não pendurar no reembolso uma
 * permissão que ele não usa.
 */
/* ───────────────────────── Calendário de diárias ──────────────────────── */

/**
 * A MATRIZ DE DIÁRIAS (29/10/2026) — a visão padrão da aba.
 *
 * Pedido do dono do sistema, com um modelo: colaboradores por setor nas
 * linhas, dias por evento nas colunas, o valor em cada célula com a observação
 * embaixo, o total por pessoa, a soma de cada setor, e os cards de resumo em
 * cima. A conta é de `montarCalendario`; aqui só se desenha.
 *
 * ⚠️ O VISUAL É O DO PORTAL, não o do modelo. O modelo é escuro com faixas
 *    saturadas; aqui as faixas são os pares de etiqueta que o tema já tem
 *    (`--teal-*`, `--info-*`, `--roxo-*`…), que viram no escuro sozinhos, e
 *    a moldura é o `Block` de todas as outras tabelas.
 *
 * ⚠️ A COMPETÊNCIA PADRÃO É O ÚLTIMO MÊS COM DIÁRIA, e não o mês de hoje: em
 *    5 de setembro quem abre a aba quer ver o fechamento de agosto, não um
 *    calendário vazio. O seletor no cabeçalho troca; `''` no estado é "o
 *    automático", que acompanha a lista quando ela chega.
 */
function CalendarioDeDiarias({
  carregando,
  solicitacoes,
  perfis,
}: {
  carregando: boolean
  solicitacoes: Premiacao[]
  perfis: Record<string, PerfilResumo>
}) {
  const [competencia, setCompetencia] = useState('')
  const meses = useMemo(() => competenciasDoHistorico(solicitacoes, new Date()), [solicitacoes])
  const ultimaComDiaria = useMemo(
    () =>
      solicitacoes.reduce<string>((maior, s) => {
        const c = competenciaDaLinha(s)
        return c > maior ? c : maior
      }, ''),
    [solicitacoes],
  )
  const efetiva = competencia !== '' ? competencia : ultimaComDiaria
  const nomeDe = useCallback((id: string) => perfis[id]?.nome ?? '—', [perfis])
  const calendario = useMemo(
    () => montarCalendario(filtrarPorCompetencia(solicitacoes, efetiva), nomeDe),
    [solicitacoes, efetiva, nomeDe],
  )
  const colunas = calendario.dias.length + 2

  return (
    <Block
      number={<CalendarClock size={15} />}
      title="Diárias"
      subtitle="Quem recebe o quê, por dia e por evento"
      headerRight={
        <>
          <span className="matriz-competencia">
            competência <b>{efetiva !== '' ? rotuloDaCompetencia(efetiva) : '—'}</b>
          </span>
          {meses.length > 0 && (
            <Select
              className="busca-mes"
              value={efetiva}
              onChange={setCompetencia}
              aria-label="Competência do calendário"
              opcoes={meses.map((m) => ({ valor: m, label: rotuloDaCompetencia(m) }))}
            />
          )}
          <RestrictedBadge>Cada um vê o que lhe diz respeito</RestrictedBadge>
        </>
      }
      className="mt-4"
    >
      {/* O RESUMO: o total do mês e um card por evento, na cor da faixa dele. */}
      <div className="diarias-resumo">
        <div className="resumo-card cor-aviso">
          <span className="resumo-titulo">Total de diárias devidas</span>
          <b>{formatarBRL(calendario.total)}</b>
          <span className="resumo-sub">{resumoDoTotal(calendario)}</span>
        </div>
        {calendario.grupos.map((g) => (
          <div key={`${g.motivo}:${g.dias[0]?.data ?? ''}`} className={`resumo-card cor-${corDoIndice(g.indice)}`}>
            <span className="resumo-titulo">
              {g.rotulo} · {g.periodo}
            </span>
            <b>{formatarBRL(g.total)}</b>
            <span className="resumo-sub">{resumoDoGrupo(g)}</span>
          </div>
        ))}
      </div>

      <div className="matriz-rolagem">
        <table className="matriz-diarias" aria-label="Calendário de diárias">
          <thead>
            <tr>
              <th rowSpan={2} className="matriz-colab" scope="col">
                Colaborador
              </th>
              {calendario.grupos.map((g) => (
                <th
                  key={`${g.motivo}:${g.dias[0]?.data ?? ''}`}
                  colSpan={g.dias.length}
                  scope="colgroup"
                  className={`matriz-grupo cor-${corDoIndice(g.indice)}`}
                >
                  {g.rotulo}
                </th>
              ))}
              <th rowSpan={2} className="matriz-total" scope="col">
                Total
              </th>
            </tr>
            <tr>
              {calendario.grupos.flatMap((g) =>
                g.dias.map((d) => (
                  <th key={d.data} scope="col" className={`matriz-dia cor-${corDoIndice(g.indice)}`}>
                    <span>{d.rotulo}</span>
                    <small>{d.sub}</small>
                  </th>
                )),
              )}
            </tr>
          </thead>
          <tbody>
            {carregando && (
              <tr>
                <td colSpan={colunas} className="matriz-vazia">
                  Carregando as diárias…
                </td>
              </tr>
            )}
            {!carregando && calendario.quantidade === 0 && (
              <tr>
                <td colSpan={colunas} className="matriz-vazia">
                  {efetiva !== ''
                    ? `Nenhuma diária em ${rotuloDaCompetencia(efetiva)}.`
                    : 'Nenhuma diária registrada.'}
                </td>
              </tr>
            )}
            {calendario.setores.map((setor) => (
              <Fragment key={setor.setor}>
                <tr className="matriz-setor">
                  <td>
                    <i className={`matriz-ponto cor-${corDoIndice(setor.indice)}`} aria-hidden="true" />
                    {setor.setor}
                  </td>
                  <td colSpan={Math.max(calendario.dias.length, 1)} className="matriz-setor-resumo">
                    {resumoDoSetor(setor)}
                  </td>
                  <td className="matriz-total">{formatarBRL(setor.total)}</td>
                </tr>
                {setor.linhas.map((linha) => (
                  <tr key={linha.beneficiarioId}>
                    <td className="matriz-colab">
                      <b>{linha.nome}</b>
                    </td>
                    {calendario.grupos.flatMap((g) =>
                      g.dias.map((d) => {
                        const celula = linha.celulas[d.data]
                        const classes = ['matriz-celula', `cor-${corDoIndice(g.indice)}`]
                        if (celula != null) classes.push('com-valor')
                        if (celula?.pendente === true) classes.push('pendente')
                        return (
                          <td
                            key={d.data}
                            className={classes.join(' ')}
                            title={
                              celula?.pendente === true
                                ? 'Ainda aguardando decisão'
                                : undefined
                            }
                          >
                            {celula != null && (
                              <>
                                <span className="matriz-valor">{formatarBRL(celula.valor)}</span>
                                {celula.observacoes.length > 0 && (
                                  <small>{celula.observacoes.join(' · ')}</small>
                                )}
                              </>
                            )}
                          </td>
                        )
                      }),
                    )}
                    <td className="matriz-total">
                      <b>{formatarBRL(linha.total)}</b>
                    </td>
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="priv-note">
        O calendário mostra o que é devido no mês: aprovadas e as que ainda esperam decisão
        (tracejadas). A reprovada não entra. Para decidir, editar ou excluir uma diária, use a
        visão em lista.
      </p>
    </Block>
  )
}

interface ChaveDeFracaoProps {
  meia: boolean
  rotulo: string
  aoAlternar: () => void
}

function ChaveDeFracao({ meia, rotulo, aoAlternar }: ChaveDeFracaoProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={meia}
      aria-label={rotulo}
      className="chave-fracao"
      onClick={aoAlternar}
    >
      <span className="chave-fracao-trilho" aria-hidden="true">
        <span className="chave-fracao-bolha" />
        <span className={`chave-fracao-lado${meia ? '' : ' ativo'}`}>Inteira</span>
        <span className={`chave-fracao-lado${meia ? ' ativo' : ''}`}>½ Meia</span>
      </span>
    </button>
  )
}

/* SEM `quem`: a coluna de situação das Diárias decide pela `permissaoDeStatus`
   (a célula da §9), e não pelo fluxo em etapas do reembolso. */
interface AbaDiariasProps extends Omit<AbaSolicitacaoProps, 'quem'> {
  permissaoDeStatus: PermissaoDeStatus
}

function AbaDiarias({
  meuId,
  carregando,
  podeSolicitar,
  solicitacoes,
  perfis,
  desligados,
  podeSerSiMesmo,
  permissaoDeStatus,
  recarregar,
  avisar,
}: AbaDiariasProps) {
  const [beneficiarioId, setBeneficiarioId] = useState('')
  const [motivo, setMotivo] = useState<string>(MOTIVOS_DIARIA[0].chave)
  const [local, setLocal] = useState<LocalDiaria>('dentro')
  const [inicio, setInicio] = useState('')
  const [fim, setFim] = useState('')
  const [meia, setMeia] = useState(false)
  const [observacao, setObservacao] = useState('')
  const evento = ehEvento(motivo)
  const localFixo = ehEventoDentroDaBrl(motivo)
  const contexto = contextoDaDiaria(motivo, local)
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  /*
   * A VISÃO DA TABELA (29/10/2026): o calendário é a padrão, e a lista de
   * antes fica atrás da chave. As duas leem a mesma lista; o que muda é a
   * pergunta — "quem recebe o quê por dia" no calendário, "em que pé está
   * cada pedido" na lista, que é onde se decide, edita e exclui.
   */
  const [visao, setVisao] = useState<'calendario' | 'lista'>('calendario')

  /*
   * Quem pode ser beneficiário: gente ATIVA, e eu mesmo só se for o RH.
   *
   * O corte dos desligados é aqui, no seletor, e não em `perfis` — o mapa de
   * nomes segue inteiro, senão o histórico de quem foi reembolsado antes de
   * sair perderia o nome e viraria "—" na tabela abaixo.
   */
  const pessoas = useMemo(
    () =>
      Object.values(perfis)
        .filter((p) => (podeSerSiMesmo || p.id !== meuId) && !desligados[p.id])
        .sort((a, b) => (a.nome ?? '').localeCompare(b.nome ?? '')),
    [perfis, meuId, desligados, podeSerSiMesmo],
  )

  /*
   * A CATEGORIA SAI DO SETOR DE QUEM RECEBE — não existe mais `<select>` para
   * ela. Era o campo que mais errava: o rótulo dizia "do trabalho, não do
   * setor", e quem lança dezenas de diárias de um evento não relê rótulo.
   * Escolhido o colaborador, o setor do cadastro dele dá a coluna da tabela.
   *
   * O risco de derivar está em `categoriaDoSetor`, que trata `profiles.setor`
   * como o texto livre que ele é e tem padrão explícito. O que fecha o risco é
   * a TELA: o setor derivado e a categoria a que ele levou aparecem ao lado do
   * valor, antes do envio. Derivação que se lê não é derivação calada.
   */
  const setorDoBeneficiario = perfis[beneficiarioId]?.setor ?? null
  const categoria = categoriaDoSetor(setorDoBeneficiario)

  const periodo = valorDoPeriodo(categoria, contexto, inicio, fim, meia)
  const valorPorDia = valorDaDiaria(categoria, contexto, inicio, meia)
  const valorMostrado = periodo.dias.length > 0 ? periodo.total : valorPorDia
  const quantidade = periodo.dias.length

  async function enviar() {
    setErro('')
    if (!beneficiarioId) return setErro('Escolha quem recebe a diária.')
    if (quantidade === 0) return setErro('Informe a data da diária no calendário — um dia, ou o período inteiro.')
    if (periodo.total == null) {
      return setErro('A tabela não prevê diária de viagem para a Limpeza.')
    }
    if (exigeObservacao(motivo) && observacao.trim() === '') {
      return setErro('Descreva o motivo da diária na observação.')
    }

    setEnviando(true)
    let enviadas = 0
    let destino = evento ? 'CRO' : 'CFO'
    try {
      for (const dia of periodo.dias) {
        const resposta = await apiFetch<{ solicitacao?: { status?: string } }>('/api/solicitacoes/diarias', {
          method: 'POST',
          body: JSON.stringify({
            beneficiario_id: beneficiarioId,
            categoria,
            contexto,
            motivo,
            data_ocorrencia: dia.data,
            observacao: observacao.trim() || null,
            evento,
            meia_diaria: meia,
          }),
        })
        enviadas += 1
        destino = resposta?.solicitacao?.status === 'aguardando_cro' ? 'CRO' : 'CFO'
      }
      setBeneficiarioId('')
      setInicio('')
      setFim('')
      setMeia(false)
      setObservacao('')
      avisar(
        enviadas === 1
          ? `Diária enviada para o ${destino}.`
          : `${enviadas} diárias enviadas para o ${destino}.`,
      )
      await recarregar()
    } catch (e) {
      const mensagem = e instanceof Error ? e.message : 'Não foi possível registrar a diária.'
      if (enviadas === 0) {
        setErro(mensagem)
      } else {
        const falhou = periodo.dias[enviadas]?.data
        setErro(
          `${enviadas} de ${quantidade} diárias registradas; a de ${formatarData(falhou)} falhou: ${mensagem}`,
        )
        await recarregar()
      }
    } finally {
      setEnviando(false)
    }
  }

  return (
    <>
      {podeSolicitar && (
        <Block
          number={<CalendarClock size={15} />}
          title="Solicitar diária"
          subtitle="O valor sai da tabela, por dia, pelo motivo e pelo setor de quem recebe"
          className="mt-4"
        >
          <div className="grid">
            <Field label="Colaborador" required htmlFor="diaria-pessoa">
              <Select
                id="diaria-pessoa"
                value={beneficiarioId}
                onChange={setBeneficiarioId}
                placeholder="Selecione…"
                buscavel
                placeholderDaBusca="Pesquisar colaborador…"
                vazioDaBusca="Nenhum colaborador com esse nome."
                opcoes={pessoas.map((p) => ({
                  valor: p.id,
                  label: rotuloDoColaborador(p, 'cargo'),
                  etiqueta: p.cargo,
                }))}
              />
            </Field>
            <Field label="Data da diária" required htmlFor="diaria-data" hint="· um dia, ou o período inteiro">
              <SeletorDePeriodo
                id="diaria-data"
                rotulo="Calendário da diária"
                inicio={inicio}
                fim={fim}
                onChange={(de, ate) => {
                  setInicio(de)
                  setFim(ate)
                }}
              />
            </Field>
          </div>

          <div className="grid" style={{ marginTop: 16 }}>
            {/* Campo de LEITURA, no lugar do antigo `<select>` de categoria: o
                setor vem do cadastro de quem foi escolhido, e a pílula mostra a
                coluna da tabela a que ele levou. É o que impede a derivação de
                ser calada — ver o comentário em `categoria`, acima. */}
            <Field label="Setor" hint="· do cadastro de quem recebe">
              <div className="ro">
                <span>{setorDoBeneficiario ?? '—'}</span>
                <span className="auto">{rotuloDaCategoria(categoria)}</span>
              </div>
            </Field>
            <Field
              label="Motivo"
              required
              htmlFor="diaria-motivo"
              hint={
                localFixo
                  ? '· evento dentro da BRL: passa pelo CRO antes do CFO'
                  : evento
                    ? '· evento da BRL: passa pelo CRO, e acontece dentro ou fora'
                    : '· diga onde a diária acontece'
              }
            >
              <Select
                id="diaria-motivo"
                value={motivo}
                onChange={setMotivo}
                opcoes={opcoesDeMotivoDaDiaria()}
              />
              {!localFixo && (
                <div className="seg seg-local" role="radiogroup" aria-label="Onde a diária acontece">
                  {LOCAIS_DIARIA.map((l) => (
                    <label key={l.chave}>
                      <input
                        type="radio"
                        name="diaria-local"
                        checked={local === l.chave}
                        onChange={() => setLocal(l.chave)}
                      />
                      <span>
                        {l.label} <small>{l.descricao}</small>
                      </span>
                    </label>
                  ))}
                </div>
              )}
            </Field>
          </div>

          <div className="grid" style={{ marginTop: 16 }}>
            <Field
              label="Valor"
              className="full"
              hint={
                meia
                  ? '· da tabela, pela metade'
                  : quantidade > 1
                    ? '· da tabela, somado dia a dia'
                    : '· da tabela, por dia, não editável'
              }
            >
              <div className="ro val diaria-valor">
                <b>{valorMostrado != null ? formatarBRL(valorMostrado) : '—'}</b>
                <div className="diaria-valor-fim">
                  <span className="auto">
                    {quantidade === 0 ? 'por dia' : quantidade === 1 ? '1 diária' : `${quantidade} diárias`}
                  </span>
                  <ChaveDeFracao
                    meia={meia}
                    rotulo="Meia diária"
                    aoAlternar={() => setMeia((m) => !m)}
                  />
                </div>
              </div>
              {quantidade > 1 && (
                <ul className="diaria-dias" aria-label="Valor de cada dia">
                  {periodo.dias.map((d) => (
                    <li key={d.data}>
                      <span>
                        {diaDaSemanaCurto(d.data)} {formatarData(d.data).slice(0, 5)}
                      </span>
                      <b>{d.valor != null ? formatarBRL(d.valor) : '—'}</b>
                    </li>
                  ))}
                </ul>
              )}
            </Field>
          </div>

          <div className="f full" style={{ marginTop: 16 }}>
            <label htmlFor="diaria-obs">
              Observação {exigeObservacao(motivo) && <span className="req">*</span>}{' '}
              <span className="hint">
                {exigeObservacao(motivo)
                  ? '· obrigatória quando o motivo é "Outros"'
                  : '· opcional'}
              </span>
            </label>
            <textarea
              id="diaria-obs"
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
              placeholder="Descreva o motivo da diária…"
            />
          </div>

          {erro && <p className="login-err">{erro}</p>}

          <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end' }}>
            <Button variant="pri" onClick={() => void enviar()} disabled={enviando}>
              <Send size={16} />{' '}
              {enviando ? 'Enviando…' : evento ? 'Enviar para o CRO' : 'Enviar para o CFO'}
            </Button>
          </div>
        </Block>
      )}
      {podeSolicitar && (
        <LancarPorPlanilha
          tipo="diaria"
          pessoas={pessoas}
          existentes={solicitacoes}
          recarregar={recarregar}
          avisar={avisar}
        />
      )}

      {/*
        `comEdicao` CONDICIONAL, e é a diferença para a tabela da NF.

        Lá a coluna sempre tem o Baixar, então ela sempre existe. Aqui a coluna
        existe só para o Editar — e editar a diária é das cinco mãos que operam
        a tabela (`operaDiaria`). Para o resto, uma coluna "Ação" vazia
        prometeria uma ação que a linha não tem.

        `desligados` vai junto porque o modal reabre o seletor de colaborador:
        quem saiu não entra na lista, mas o titular atual fica mesmo desligado.
      */}
      <div className="diarias-visao mt-4" role="group" aria-label="Visão das diárias">
        <button
          type="button"
          aria-pressed={visao === 'calendario'}
          onClick={() => setVisao('calendario')}
        >
          <CalendarClock size={14} aria-hidden="true" /> Calendário
        </button>
        <button type="button" aria-pressed={visao === 'lista'} onClick={() => setVisao('lista')}>
          <ListChecks size={14} aria-hidden="true" /> Lista
        </button>
      </div>
      {visao === 'calendario' ? (
        <CalendarioDeDiarias carregando={carregando} solicitacoes={solicitacoes} perfis={perfis} />
      ) : (
        <HistoricoSolicitacoes
          titulo="Diárias"
          carregando={carregando}
          icone={<CalendarClock size={15} />}
          solicitacoes={solicitacoes}
          perfis={perfis}
          motivos={MOTIVOS_DIARIA}
          ordenavel
          comBusca
          /* OS TRÊS FILTROS NA PÍLULA (30/10/2026), como em Reembolsos e NF:
             data, valor e status. O `comMes` saiu pelo mesmo motivo — o filtro
             de data já oferece os meses das linhas. A coluna de situação fica
             com a célula da §9: o pedido das Diárias foi só os filtros. */
          comFiltros
          /* E SEM O SELETOR DE COLUNA (30/10/2026), como em Reembolsos: a busca
             é só pelo nome do colaborador. */
          buscaSoPorNome
          semJustificativa
          comEdicao={operaDiaria(permissaoDeStatus)}
          desligados={desligados}
          permissaoDeStatus={permissaoDeStatus}
          recarregar={recarregar}
          avisar={avisar}
        />
      )}
    </>
  )
}

/* ─────────────── O dropdown de decisão da fila do CFO ──────────────────── */

/* ───────────── Rótulos do distrato na mesa do CFO ──────────────────────── */

/*
 * O DISTRATO PERDEU A ABA, MAS NÃO A MESA.
 *
 * A aba própria dele saiu do Financeiro; o tipo continua vivo — o RH abre um
 * pela aba Saída do Cadastro, a aprovação da rescisão abre outro, e os dois
 * chegam a Aprovações como sempre chegaram. É por isso que os dois rótulos
 * abaixo ficam: quem os usa é a fila de quem assina, não a aba que saiu.
 */

/**
 * O QUE A COLUNA "PRÊMIO" DA MESA DO CFO MOSTRA.
 *
 * `motivo` é o mesmo SLOT em todos os tipos (0056), e `nomeDoPremio` só conhece
 * o vocabulário das premiações — nos outros ele devolve a chave crua. Passava
 * despercebido enquanto as chaves eram palavras ('evento'); com o distrato
 * seriam 'a_pedido_prestador' e 'a_pedido_empresa', que ninguém lê.
 *
 * O distrato ganha o rótulo do motivo da SAÍDA, que é o contexto de que quem
 * assina precisa. Os outros continuam como estavam — mudar o rótulo deles não é
 * assunto desta mudança.
 */
/**
 * Como o distrato se chama NA TELA. Uma constante, e não a palavra solta nos
 * dois lugares que a usam (a coluna do prêmio e o aviso da decisão): são o
 * mesmo nome para a mesma coisa, e divergir deles seria a tela chamando a linha
 * de "Rescisão" na tabela e de outra coisa no toast do clique.
 */
const NOME_DA_RESCISAO = 'Rescisão'

function rotuloDaSolicitacao(s: Premiacao): string {
  /*
   * O DISTRATO SE CHAMA "RESCISÃO" na coluna que nomeia o pagamento.
   *
   * Ele mostrava o motivo do DESLIGAMENTO ('A pedido do prestador'), que
   * responde por que a pessoa saiu — não que pagamento é aquele. Quem aprova a
   * conta na aba Rescisão e vai procurá-la em "Aguardando pagamento" lia, na
   * coluna do tipo, uma frase sobre a saída: nada dizia que aquela linha era a
   * rescisão que ele acabou de mandar para a mesa.
   *
   * "Rescisão", e não "Distrato": distrato é o documento, rescisão é o dinheiro
   * — e é o nome da aba de onde a linha veio. O motivo da saída não se perdeu,
   * desceu para a linha de apoio (ver `detalheDaSolicitacao`).
   */
  if (s.tipo === 'distrato') return NOME_DA_RESCISAO
  // O item vai na coluna de motivo (é a `observacao`); aqui, o tipo e o quanto.
  if (s.tipo === 'compra') return `Compra · ${s.quantidade ?? '—'} un.`
  return nomeDoPremio(s.motivo, s.motivo_outro)
}

/**
 * A segunda linha da coluna do prêmio, ou `null` quando não há o que dizer.
 *
 * Hoje só o distrato tem: o motivo da saída, que era o título e virou apoio.
 * Separado do rótulo porque são duas perguntas — "que pagamento é este?" e "de
 * que saída ele veio?" —, e porque quem só precisa do nome (o modal do motivo,
 * o cabeçalho do anexo) continua chamando o `rotuloDaSolicitacao` sozinho.
 */
function detalheDaSolicitacao(s: Premiacao): string | null {
  return s.tipo === 'distrato' ? rotuloDoMotivo(MOTIVOS_DO_DISTRATO, s.motivo) : null
}

/**
 * A célula "Prêmio" das tabelas de Aprovações — o nome do pagamento e, embaixo,
 * o detalhe que o qualifica.
 *
 * Componente, e não duas chamadas soltas em cada `<td>`: as duas tabelas da aba
 * (a fila e o histórico) mostram a mesma célula, e a terceira cópia já havia
 * aparecido na aba de comprovantes. Uma só mantém as três concordando.
 */
function CelulaDoPremio({ s }: { s: Premiacao }) {
  const detalhe = detalheDaSolicitacao(s)
  return (
    <>
      {rotuloDaSolicitacao(s)}
      {detalhe != null && (
        <span className="hint" style={{ display: 'block' }}>
          {detalhe}
        </span>
      )}
    </>
  )
}

/**
 * Os motivos que um distrato carrega — o vocabulário de `desligamentos.motivo`.
 *
 * O slot `motivo` é o mesmo em todos os tipos (ver 0056): no reembolso é
 * Uber/Estacionamento, na diária é Turbo/Focus, e aqui é POR QUE A PESSOA SAIU,
 * copiado do desligamento pelo servidor. 'pendente' não entra: um distrato com
 * motivo por levantar é recusado antes de chegar à mesa do CFO.
 */
const MOTIVOS_DO_DISTRATO: readonly Opcao[] = [
  { chave: 'a_pedido_prestador', label: 'A pedido do prestador' },
  { chave: 'a_pedido_empresa', label: 'A pedido da empresa' },
]

/* ─────────────── Histórico comum a reembolsos e diárias ────────────────── */

interface HistoricoProps {
  titulo: string
  carregando: boolean
  icone: ReactNode
  solicitacoes: Premiacao[]
  perfis: Record<string, PerfilResumo>
  motivos: readonly Opcao[]
  comComprovante?: boolean
  /**
   * A TABELA OFERECE EDITAR — e a coluna que o abriga nasce daqui.
   *
   * Com `comComprovante`, o Editar entra AO LADO do Baixar e a coluna passa a
   * se chamar "Ações" (a Nota fiscal, 0111). SEM ele, a coluna existe só para
   * o Editar e se chama "Ação", no singular (as Diárias, 13/10/2026) — porque
   * ali é uma só, e "Ações" prometeria uma segunda que não existe.
   *
   * NAS DIÁRIAS ISTO É CONDICIONAL, e na NF não: editar a diária é só de quem
   * opera a tabela (`operaDiaria`), e uma coluna de ação vazia para o resto
   * seria pior que coluna nenhuma — ela promete uma ação e não entrega. Na
   * nota a coluna sempre tem o Baixar, então nunca fica vazia.
   */
  comEdicao?: boolean
  /**
   * Quem saiu da empresa — só o modal de edição da diária usa.
   *
   * Ele reabre o seletor de colaborador, e oferecer ali quem já foi desligado
   * é oferecer um lançamento que o portal não deixa criar. `perfis` segue
   * inteiro, com os desligados dentro: é dele que a tabela tira o NOME de quem
   * recebeu a diária antes de sair.
   */
  desligados?: Record<string, true>
  /**
   * Cabeçalho que ORDENA a tabela ao ser clicado.
   *
   * Ligado só nas Diárias, que é onde a lista cresce sem parar (um evento
   * grande lança dezenas de uma vez) e onde as perguntas de quem lê são de
   * ordem: quem recebeu mais, o que é do meu setor, o que ainda está pendente.
   * Reembolso e NF continuam na ordem do servidor — mais recente primeiro.
   */
  ordenavel?: boolean
  /**
   * A PÍLULA DE BUSCA por coluna — independente do `ordenavel`.
   *
   * NÃO EXIGE MAIS `ordenavel`. Exigia porque a busca procurava na coluna que o
   * clique no cabeçalho tinha ordenado: sem cabeçalho clicável não havia como
   * trocar de coluna. Quem escolhe hoje é o dropdown da pílula, e as duas
   * capacidades deixaram de depender uma da outra.
   */
  comBusca?: boolean
  /**
   * O SELETOR DE MÊS na pílula — separado do `comBusca`, e não de carona nele.
   *
   * Andava junto porque os dois moravam na mesma moldura, e o histórico de
   * Reembolsos, que não tinha busca, também não tinha mês. Quando a busca
   * passou a valer para as dez tabelas, o mês vinha atrás e apareceria em
   * Reembolsos — um filtro a mais que ninguém pediu. A prop separa as duas
   * coisas e deixa o recorte por mês onde ele já estava.
   */
  comMes?: boolean
  /**
   * A coluna de status mostra o STATUS, e mais nada.
   *
   * Ligado nas Diárias: a justificativa da decisão é texto livre do CFO, e
   * numa lista que passa de dezenas de linhas ela empilha um parágrafo dentro
   * da célula — a coluna deixa de ser um punhado de chips comparáveis (que é o
   * que faz a ordenação por status valer alguma coisa) e vira mural de recados.
   * O prazo continua: ele qualifica o "aguardando", não é comentário sobre ele.
   */
  semJustificativa?: boolean
  /**
   * Quem está olhando — só com isto a coluna de status vira menu.
   *
   * Passado só nas Diárias: é a lista que o CFO e o Financeiro despacham linha a
   * linha. Sem a permissão, a coluna continua sendo o chip de leitura de sempre.
   *
   * E é a ÚNICA porta de decisão da tabela desde que a coluna "Aprovação" saiu:
   * os botões Aprovar e Reprovar não existem mais, nem o modal de motivo que o
   * segundo abria. Quem muda a diária muda pelo chip — inclusive a etapa do CRO
   * (0099), que o item "Aguardando aprovação do CFO" faz andar. A justificativa
   * da reprovação continua exigida na rota da MESA DO CFO (`POST /:id/reprovar`),
   * que é onde reprovar é decisão e não correção de lançamento.
   */
  permissaoDeStatus?: PermissaoDeStatus
  /**
   * OS TRÊS FILTROS NA PÍLULA — data, valor e status (30/10/2026).
   *
   * Ligado só em Reembolsos, a pedido: "o que chegou esta semana", "qual é o
   * maior", "o que ainda espera o CFO". São os mesmos filtros da fila de
   * adiantamentos e da aba Rescisão, pelo mesmo `useBuscaNaColuna` — a tabela
   * só entrega o catálogo (`colunasDoHistorico`). Sem área: esta tabela tem
   * Setor, mas o pedido não o nomeou, e um filtro a mais é ruído.
   *
   * O mês (`comMes`) continua separado: é o recorte das Diárias e da NF, e os
   * dois nunca aparecem juntos.
   */
  comFiltros?: boolean
  /**
   * SEM O SELETOR DE COLUNA (`colunaFixa`, 30/10/2026): a busca procura só na
   * primeira coluna do catálogo, Colaborador. Pedido para Reembolsos, o mesmo
   * da fila de adiantamentos e da aba Rescisão. O catálogo continua inteiro.
   */
  buscaSoPorNome?: boolean
  /**
   * A COLUNA DE SITUAÇÃO NO FLUXO DO ADIANTAMENTO (30/10/2026) — pedido do
   * dono do sistema para a aba Reembolsos: "a exata mesma regra de aprovação e
   * as etapas" da fila de adiantamentos.
   *
   * Com isto a célula vira o `StatusDoAdiantamento` (o chip que decide a
   * etapa), e a coluna fala o vocabulário dele: Aguardando CFO → Pagar → Pago,
   * ou Reprovado. Quem traduz o reembolso para essa máquina é
   * `etapasDoReembolso`; quem grava é `PATCH /api/solicitacoes/:id/status`,
   * que tem o ramo do reembolso no service.
   *
   * EXCLUI `permissaoDeStatus`: as duas são portas para a mesma coluna, e a
   * tabela usa a primeira que vier. Reembolsos passa esta; Diárias e NF, a
   * outra.
   */
  decideEmEtapas?: QuemDecide
  recarregar?: () => Promise<void>
  avisar: (msg: string) => void
}

/* ─────────────── A célula de status que muda o status (§9) ─────────────── */

interface CelulaDeStatusProps {
  solicitacao: Premiacao
  permissao: PermissaoDeStatus
  aberto: boolean
  aoAbrir: () => void
  aoFechar: () => void
  recarregar: () => Promise<void>
  avisar: (msg: string) => void
  /**
   * Pede a CONFIRMAÇÃO da exclusão — quem a desenha é a tabela, não a célula.
   *
   * O `Modal` fica sempre no DOM (quem o esconde é o CSS), então um por célula
   * seria um `role="dialog"` por linha da tabela. A tabela tem um só, e a
   * célula só diz qual linha ele deve perguntar.
   *
   * OPCIONAL, e é o que mantém a promessa honesta: a tabela de Comissão usa a
   * mesma célula e não tem esse modal. Sem o pedido, o item não é desenhado —
   * em vez de aparecer e não fazer nada. (Comissão também não oferece exclusão
   * por tipo, em `ofereceExclusao`; são as duas pontas da mesma regra.)
   */
  aoPedirExclusao?: () => void
}

/**
 * O chip de status vira botão, e o menu abre logo abaixo dele.
 *
 * O MENU VAI PARA O `document.body`, por portal, e não fica dentro do `<td>`.
 * A tabela rola dentro do card (`.tbl-wrap.rolagem-v`, a partir de seis linhas)
 * e tem `overflow-x` sempre: um menu posicionado dentro da célula seria cortado
 * pela borda do card exatamente nas últimas linhas — que é onde ele mais abre.
 * Com posição fixa medida do gatilho, ele escapa do recorte; em troca, rolar ou
 * redimensionar FECHA o menu, porque a medida envelhece no mesmo instante.
 *
 * As três opções aparecem sempre, e as impossíveis vêm DESABILITADAS com o
 * motivo no `title` — a régua de `statusDaSolicitacao` é a mesma do backend.
 * Sumir com a opção faria o menu mudar de tamanho a cada linha e deixaria sem
 * resposta a pergunta "por que não posso?".
 */
function CelulaDeStatus({
  solicitacao,
  permissao,
  aberto,
  aoAbrir,
  aoFechar,
  recarregar,
  avisar,
  aoPedirExclusao,
}: CelulaDeStatusProps) {
  const [ancora, setAncora] = useState<{ top: number; left: number; width: number } | null>(null)
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  const gatilho = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)

  /**
   * Esc, clique fora e ROLAGEM fecham o menu.
   *
   * A rolagem entra na lista porque a posição é medida uma vez, na abertura: se
   * o menu ficasse aberto durante a rolagem, ele flutuaria parado enquanto a
   * linha dele passa por baixo — apontando para outra diária.
   */
  useEffect(() => {
    if (!aberto) return
    function noDocumento(e: MouseEvent) {
      const alvo = e.target as Node
      if (menu.current?.contains(alvo) || gatilho.current?.contains(alvo)) return
      aoFechar()
    }
    function naTecla(e: KeyboardEvent) {
      if (e.key === 'Escape') aoFechar()
    }
    document.addEventListener('mousedown', noDocumento)
    document.addEventListener('keydown', naTecla)
    window.addEventListener('scroll', aoFechar, true)
    window.addEventListener('resize', aoFechar)
    return () => {
      document.removeEventListener('mousedown', noDocumento)
      document.removeEventListener('keydown', naTecla)
      window.removeEventListener('scroll', aoFechar, true)
      window.removeEventListener('resize', aoFechar)
    }
  }, [aberto, aoFechar])

  const chip = (
    <span className={`tp ${STATUS_CLASSE[solicitacao.status]}`}>
      <i />
      {rotuloDoStatus(solicitacao.status, solicitacao.tipo)}
    </span>
  )

  // Sem transição possível o chip continua chip: célula clicável que só abre
  // opções cinzas promete o que não cumpre.
  if (!podeMexerNoStatus(solicitacao, permissao)) return chip

  function fechar() {
    setErro('')
    aoFechar()
  }

  function alternar() {
    if (aberto) return fechar()
    const caixa = gatilho.current?.getBoundingClientRect()
    if (caixa) setAncora({ top: caixa.bottom + 4, left: caixa.left, width: caixa.width })
    setErro('')
    aoAbrir()
  }

  /**
   * Um clique, uma mudança — nenhuma opção abre segundo passo.
   *
   * NEM MESMO REPROVAR. A justificativa continua obrigatória na MESA DO CFO
   * (`POST /:id/reprovar`), que é onde reprovar é decisão e
   * a pessoa está decidindo. Aqui, na tabela, a mudança é de correção — e um
   * campo obrigatório no meio do menu transforma um clique em formulário.
   * Quem quiser registrar o porquê tem a mesa do CFO para isso.
   */
  // "Voltar para a fila" não tem destino fixo: a diária de evento cuja etapa
  // do CRO não terminou volta para ele (`destinoDaVolta`, espelho do servidor).
  const destinoDe = (alvo: StatusPremiacao): StatusPremiacao =>
    alvo === 'aguardando_aprovacao' ? destinoDaVolta(solicitacao) : alvo

  async function enviar(status: StatusPremiacao) {
    setEnviando(true)
    setErro('')
    try {
      await apiFetch(`/api/solicitacoes/${solicitacao.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      })
      fechar()
      // O aviso nomeia O TIPO, e não "Diária" fixo: a mesma célula despacha a
      // tabela de Notas fiscais desde que ela saiu da fila de aprovação.
      avisar(
        `${TIPO_LABEL[solicitacao.tipo]}: status alterado para ` +
        `${rotuloDoStatus(destinoDe(status), solicitacao.tipo).toLowerCase()}.`,
      )
      await recarregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível mudar o status.')
    } finally {
      setEnviando(false)
    }
  }



  return (
    <>
      <button
        type="button"
        ref={gatilho}
        className="st-gatilho"
        aria-haspopup="menu"
        aria-expanded={aberto}
        onClick={alternar}
      >
        {chip}
      </button>
      {aberto &&
        ancora != null &&
        createPortal(
          <div
            ref={menu}
            className="st-menu"
            role="menu"
            style={{ top: ancora.top, left: ancora.left, minWidth: Math.max(ancora.width, 184) }}
          >
            {/* AS OPÇÕES SAEM DO TIPO. A diária oferece as três decisões mais
                a volta para a fila; a nota fiscal, só "aguardando" e "pago" —
                ela não passa pela mesa do CFO, e oferecer ali um "aprovada"
                prometeria uma etapa que ninguém executa. */}
            {opcoesDeStatus(solicitacao.tipo, permissao).map((alvo) => {
              const impedimento = impedimentoDoStatus(solicitacao, alvo, permissao)
              return (
                <button
                  key={alvo}
                  type="button"
                  role="menuitem"
                  className="st-opcao"
                  disabled={impedimento != null || enviando}
                  title={impedimento ?? undefined}
                  aria-current={solicitacao.status === alvo}
                  onClick={() => void enviar(alvo)}
                >
                  <span className={`tp ${STATUS_CLASSE[destinoDe(alvo)]}`}>
                    <i />
                    {rotuloDoStatus(destinoDe(alvo), solicitacao.tipo)}
                  </span>
                </button>
              )
            })}
            {/*
              EXCLUIR, abaixo de um traço e só na NOTA FISCAL (`ofereceExclusao`).

              Separado das situações porque não é uma delas: as de cima movem a
              linha, esta a tira da lista. O clique NÃO exclui — abre a
              confirmação, que é o que falta a um item de menu para poder apagar
              sem perguntar duas vezes.
            */}
            {ofereceExclusao(solicitacao.tipo) &&
              aoPedirExclusao != null &&
              (() => {
                const impedimento = impedimentoDaExclusao(solicitacao, permissao)
                return (
                  <>
                    <button
                      type="button"
                      role="menuitem"
                      className="st-opcao st-opcao-risco"
                      disabled={impedimento != null || enviando}
                      title={impedimento ?? undefined}
                      onClick={() => {
                        fechar()
                        aoPedirExclusao()
                      }}
                    >
                      <Trash2 size={14} /> Excluir
                    </button>
                  </>
                )
              })()}
            {erro !== '' && <p className="login-err">{erro}</p>}
          </div>,
          document.body,
        )}
    </>
  )
}

/* ───────── O fluxo em etapas de cada LINHA: reembolso ou nota fiscal ───────── */

/**
 * DUAS MÁQUINAS NA MESMA TABELA (05/11/2026). O `HistoricoSolicitacoes` com
 * `decideEmEtapas` serve a aba Reembolsos e a de Notas fiscais, e até aqui as
 * duas falavam `etapasDoReembolso` (Aguardando CFO → Pagar → Pago). A nota
 * perdeu a mesa do CFO a pedido do dono do sistema — "deixe somente a opção
 * pago e recusado, sendo possível reverter" — e passou a falar `etapasDaNota`
 * (Aguardando pagamento → Pago ou Reprovado, e os dois se trocam).
 *
 * A ESCOLHA É PELO TIPO DA LINHA, e não por uma prop da tabela: cada tabela só
 * tem um tipo, mas a régua mora na linha, e é a linha que o servidor confere.
 * Uma prop a mais seria um segundo lugar para a verdade divergir — a tabela
 * dizendo "nota" sobre uma linha de reembolso.
 */
function ehNota(s: Premiacao): boolean {
  return s.tipo === 'nota_fiscal'
}

function statusNoFluxoDaLinha(s: Premiacao): StatusAdiantamento {
  return ehNota(s) ? statusDaNotaNoFluxo(s.status) : statusNoFluxo(s.status)
}

/** O que a célula ESCREVE — é com isto que a busca e o filtro de status comparam. */
function rotuloNoFluxoDaLinha(s: Premiacao): string {
  const noFluxo = statusNoFluxoDaLinha(s)
  return (ehNota(s) ? ROTULOS_DA_NOTA[noFluxo] : undefined) ?? STATUS_LABEL[noFluxo]
}

function opcoesDaLinha(s: Premiacao, quem: QuemDecide): AcaoDeStatus[] {
  return ehNota(s) ? opcoesDeStatusDaNota(s, quem) : opcoesDeStatusDoReembolso(s, quem)
}

function statusAlvoDaLinha(acao: AcaoDeStatus, s: Premiacao): StatusDoReembolso {
  return ehNota(s) ? statusAlvoDaNota(acao) : statusAlvo(acao, s)
}

function exigeJustificativaNaLinha(acao: AcaoDeStatus, s: Premiacao): boolean {
  return ehNota(s) ? exigeJustificativaDaNota(acao) : exigeJustificativa(acao)
}

/**
 * A relação de um tipo de solicitação.
 *
 * NÃO há filtro por papel aqui: quem chega a cada linha já foi decidido pela
 * policy da 0056 (dono, beneficiário, líder do setor, RH/C-Level, financeiro).
 * Refiltrar na tela criaria uma segunda régua para divergir da primeira — e
 * seria a régua que não vale.
 */
function HistoricoSolicitacoes({
  titulo,
  carregando,
  icone,
  solicitacoes,
  perfis,
  motivos,
  comComprovante = false,
  comEdicao = false,
  desligados = {},
  ordenavel = false,
  comBusca = false,
  comMes = false,
  semJustificativa = false,
  permissaoDeStatus,
  comFiltros = false,
  buscaSoPorNome = false,
  decideEmEtapas,
  recarregar,
  avisar,
}: HistoricoProps) {
  const [baixando, setBaixando] = useState('')
  /**
   * O mês escolhido no seletor, ou '' para todos.
   *
   * Começa VAZIO — a tabela abre inteira, como sempre abriu. Assumir o mês
   * corrente esconderia as diárias de julho de quem abre a tela em 1º de agosto
   * para conferir justamente o mês que fechou.
   */
  const [competencia, setCompetencia] = useState('')
  /**
   * Qual linha está com o menu de status aberto — um id, não um booleano por
   * célula: dois menus abertos ao mesmo tempo deixariam ambíguo qual diária a
   * próxima escolha muda.
   */
  /** A linha cujo motivo está aberto no modal — a linha, e não o id: o modal
   *  mostra o rótulo, a observação e a marca de evento dela. */
  const [motivoAberto, setMotivoAberto] = useState<Premiacao | null>(null)
  const [statusAberto, setStatusAberto] = useState<string | null>(null)
  const fecharStatus = useCallback(() => setStatusAberto(null), [])

  /**
   * A linha que o modal de confirmação está perguntando se exclui.
   *
   * Guarda a LINHA, e não só o id: o modal precisa dizer de quem e de quanto é
   * o lançamento que vai sumir. "Excluir este registro?" sem o nome e o valor
   * transforma a confirmação em obstáculo — a pessoa confirma sem ler, que é o
   * oposto do que um modal de confirmação existe para provocar.
   *
   * Quem pode excluir sai da MESMA permissão que desenha o menu de status (ver
   * `impedimentoDaExclusao`), e não de uma prop própria: as duas ações
   * respondem à mesma pergunta — quem responde pelo lançamento é quem corrige o
   * lançamento errado —, e duas portas separadas divergiriam na primeira
   * mudança de régua.
   */
  const [aExcluir, setAExcluir] = useState<Premiacao | null>(null)
  const [excluindo, setExcluindo] = useState(false)
  const [erroExcluir, setErroExcluir] = useState('')
  /** A nota que o modal de edição está corrigindo — a linha, pelo mesmo motivo. */
  const [aEditar, setAEditar] = useState<Premiacao | null>(null)

  /*
   * O FLUXO EM ETAPAS (`decideEmEtapas`): a linha que o modal de justificativa
   * está reprovando, e o texto dela. A reprovação de ETAPA pede justificativa,
   * como na fila de adiantamentos; a correção do fim (pago → reprovado) é um
   * clique — ver `exigeJustificativa`.
   */
  const [aReprovar, setAReprovar] = useState<Premiacao | null>(null)
  const [justificativaDaReprovacao, setJustificativaDaReprovacao] = useState('')
  const [erroDaReprovacao, setErroDaReprovacao] = useState('')
  const [decidindo, setDecidindo] = useState(false)

  function fecharReprovacao() {
    setAReprovar(null)
    setJustificativaDaReprovacao('')
    setErroDaReprovacao('')
  }

  /**
   * UMA ROTA SÓ: `PATCH /status` com o alvo, e o service escolhe a função —
   * é o despachante que a célula das Diárias já usa, com o ramo do reembolso
   * dentro (`alterarStatusDoReembolso`). Mandar `/aprovar` e `/reprovar` daqui
   * espalharia pela tela a regra de qual verbo é de qual etapa.
   */
  async function gravarStatus(s: Premiacao, status: StatusDoReembolso, justificativa?: string) {
    await apiFetch(`/api/solicitacoes/${s.id}/status`, {
      method: 'PATCH',
      body: JSON.stringify(justificativa != null ? { status, justificativa } : { status }),
    })
  }

  async function decidirEtapa(s: Premiacao, acao: AcaoDeStatus) {
    if (exigeJustificativaNaLinha(acao, s)) {
      setAReprovar(s)
      return
    }
    const alvo = statusAlvoDaLinha(acao, s)
    setDecidindo(true)
    try {
      await gravarStatus(s, alvo)
      avisar(
        `${TIPO_LABEL[s.tipo]}: status alterado para ${rotuloNoFluxoDaLinha({ ...s, status: alvo }).toLowerCase()}.`,
      )
      await recarregar?.()
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível mudar o status.')
    } finally {
      setDecidindo(false)
    }
  }

  async function confirmarReprovacao() {
    if (aReprovar == null) return
    const texto = justificativaDaReprovacao.trim()
    if (texto === '') {
      setErroDaReprovacao('Explique o motivo da reprovação.')
      return
    }
    setDecidindo(true)
    setErroDaReprovacao('')
    try {
      await gravarStatus(aReprovar, 'reprovada', texto)
      const tipo = TIPO_LABEL[aReprovar.tipo]
      fecharReprovacao()
      avisar(`${tipo} reprovado.`)
      await recarregar?.()
    } catch (e) {
      setErroDaReprovacao(e instanceof Error ? e.message : 'Não foi possível reprovar.')
    } finally {
      setDecidindo(false)
    }
  }

  function fecharExclusao() {
    setAExcluir(null)
    setErroExcluir('')
  }

  /**
   * A exclusão é LÓGICA no servidor — carimba `excluida_em` e registra quem e
   * quando (`solicitacoes_eventos` tem trigger que recusa DELETE físico). Pela
   * tela, no entanto, não há volta: a linha sai das tabelas e da folha.
   *
   * O erro fica DENTRO do modal, e a linha permanece. Um toast com o modal
   * fechado diria "não foi possível" sobre uma lista em que a nota continua lá,
   * e a pessoa não saberia se deve tentar de novo.
   */
  async function excluir() {
    if (aExcluir == null || recarregar == null) return
    setExcluindo(true)
    setErroExcluir('')
    try {
      await apiFetch(`/api/solicitacoes/${aExcluir.id}`, { method: 'DELETE' })
      const nome =
        aExcluir.beneficiario_id != null
          ? (perfis[aExcluir.beneficiario_id]?.nome ?? 'registro')
          : 'registro'
      const tipo = TIPO_LABEL[aExcluir.tipo]
      fecharExclusao()
      avisar(`${tipo} de ${nome} excluída.`)
      await recarregar()
    } catch (e) {
      setErroExcluir(e instanceof Error ? e.message : 'Não foi possível excluir.')
    } finally {
      setExcluindo(false)
    }
  }

  /*
   * O CATÁLOGO DA TABELA E O HOOK DA PÍLULA (30/10/2026).
   *
   * Era uma busca e uma ordem PRÓPRIAS (`filtrarHistorico`, `ordenarHistorico`,
   * um `useState` de coluna e outro de ordem). Saíram quando a aba Reembolsos
   * pediu os filtros de data, valor e status, que só existem em
   * `useBuscaNaColuna` — e reescrevê-los aqui seria a segunda cópia de uma
   * regra que já tem dona. O que a tabela entrega ao hook é o MESMO texto que
   * as funções antigas calculavam (`colunasDoHistorico`), então a busca e a
   * ordem continuam achando e ordenando o que achavam e ordenavam.
   *
   * A ORDEM É UMA na tabela inteira, e a busca procura na coluna DO DROPDOWN,
   * não na que ordena — as duas decisões já valiam aqui e são as do hook.
   *
   * `useMemo` no catálogo porque um array novo a cada render remontaria o
   * `useMemo` de dentro do hook a cada tecla digitada.
   */
  const colunasDaBusca = useMemo(
    () =>
      colunasDoHistorico({
        perfis,
        motivos,
        /* No fluxo em etapas a célula fala o vocabulário do adiantamento, e a
           busca e o filtro de status comparam com o que está escrito nela. */
        textoDoStatus: decideEmEtapas != null ? rotuloNoFluxoDaLinha : undefined,
      }),
    [perfis, motivos, decideEmEtapas],
  )
  /*
   * OS MESES E OS STATUS DO FILTRO saem das linhas, pela mesma coluna que o
   * recorte usa — a regra da fila de adiantamentos. No fluxo em etapas o status
   * lista o FLUXO inteiro na ordem dele (`opcoesDeStatusDoFluxo`), como nas
   * outras duas abas que falam esse vocabulário; fora dele, o que está na
   * tabela, sem repetir.
   */
  const mesesDasDatas = useMemo(
    () => (comFiltros ? mesesDasLinhas(solicitacoes, colunasDaBusca, 'data') : []),
    [comFiltros, solicitacoes, colunasDaBusca],
  )
  const statusDoFiltro = useMemo(() => {
    if (!comFiltros) return []
    if (decideEmEtapas != null) {
      // A nota tem o caminho dela, sem a etapa do CFO (`etapasDaNota`).
      if (solicitacoes.some(ehNota)) return opcoesDeFiltroDaNota()
      return opcoesDeStatusDoFluxo(solicitacoes.map((s) => statusNoFluxo(s.status)))
    }
    const vistos = new Set<string>()
    for (const s of solicitacoes) vistos.add(rotuloDoStatus(s.status, s.tipo))
    return [...vistos].sort((x, y) => x.localeCompare(y, 'pt-BR')).map((v) => ({ valor: v, label: v }))
  }, [comFiltros, decideEmEtapas, solicitacoes])
  const b = useBuscaNaColuna(
    colunasDaBusca,
    comFiltros
      ? {
          data: { coluna: 'data', meses: mesesDasDatas },
          valor: { coluna: 'valor' },
          status: { coluna: 'status', opcoes: statusDoFiltro },
        }
      : {},
  )

  /**
   * Os meses oferecidos saem de TODAS as linhas, não das já filtradas: uma
   * lista que encolhe conforme se escolhe nela deixaria de ter volta — escolher
   * agosto apagaria julho das opções, e não haveria como chegar de novo em julho
   * sem limpar o campo de busca antes.
   */
  const meses = useMemo(() => competenciasDoHistorico(solicitacoes, new Date()), [solicitacoes])

  /*
   * A ORDEM DOS TRÊS: mês, depois texto, depois ordenação.
   *
   * O mês primeiro porque ele delimita o assunto — a busca por "125" dentro de
   * agosto é outra pergunta que a busca por "125" no ano inteiro. Invertidos, o
   * "nada encontrado" da tela mentiria: diria que não há nada em agosto quando
   * o que não há é dentro do que a busca já tinha deixado passar.
   */
  const doMes = comMes ? filtrarPorCompetencia(solicitacoes, competencia) : solicitacoes
  const linhas = b.aplicar(doMes)

  /**
   * Os atributos da célula — hoje só a classe que já vinha de fora.
   *
   * ERA O DESTAQUE DA COLUNA: `col-ordenada` mais um `data-acento` que dizia de
   * que cor, e a coluna inteira mudava de tom junto com o título. Saiu com as
   * cores das tabelas desta aba, e o motivo é que o tingimento existia para
   * casar o cabeçalho clicado com o campo de busca que ele alimentava. Com a
   * busca na pílula esse casamento acabou: o clique só ordena, e a seta do
   * `aria-sort` no `<th>` já diz por qual coluna, sem pintar nada.
   *
   * A função fica, mesmo reduzida a uma linha: são vinte e tantas chamadas, e
   * trocá-las por `className={extra}` espalharia a decisão em vez de deixá-la
   * num lugar só, onde o próximo que quiser destacar coluna já tem onde mexer.
   */
  function celula(_coluna: string, extra = '') {
    return { className: extra === '' ? undefined : extra }
  }

  /**
   * O anexo NÃO é link direto para o Storage: o bucket é privado e sem policy.
   * O backend confere quem pode ver e devolve uma URL assinada de 5 minutos.
   */
  /**
   * UM CLIQUE, TODOS OS COMPROVANTES DA LINHA.
   *
   * A rota entrega UM arquivo por chamada (`?indice=`) e continua assim: ela
   * assina uma key do bucket privado, e assinar várias numa resposta só faria a
   * mesma função responder duas coisas diferentes. Quem junta é a tela.
   *
   * UM ANEXO vai direto, por âncora: o servidor assina com
   * `Content-Disposition: attachment` (ver `comprovanteSignedUrl`), e o clique
   * SALVA em vez de navegar.
   *
   * DOIS OU MAIS vão num .zip só (ver `baixarAnexos`). Eram downloads
   * separados, um por âncora, em série — e com muitos arquivos o navegador
   * entregava só parte: o Chrome pede "permitir vários downloads" ou descarta
   * os que chegam em sequência. Um reembolso com 12 recibos chegava pela
   * metade, sem aviso.
   *
   * O PRIMEIRO ERRO PARA tudo e avisa. Seguir em frente baixaria onze de doze
   * em silêncio, e quem confere o reembolso não teria como saber que falta um.
   */
  async function baixarComprovantes(s: Premiacao) {
    const anexos = anexosDoComprovante(s)
    if (anexos.length === 0) return
    setBaixando(s.id)
    const nome = s.beneficiario_id != null ? (perfis[s.beneficiario_id]?.nome ?? '—') : '—'
    try {
      await baixarAnexos({
        anexos,
        urlDe: async (i) =>
          ((await apiFetch(`/api/solicitacoes/${s.id}/comprovante?indice=${i}`)) as { url: string })
            .url,
        nomeDoZip: `${TIPO_LABEL[s.tipo]} - ${nome} - ${(s.data_ocorrencia ?? s.created_at).slice(0, 10)}.zip`,
      })
    } catch (e) {
      avisar(e instanceof Error ? e.message : 'Não foi possível baixar o comprovante.')
    } finally {
      setBaixando('')
    }
  }

  /*
   * A ÚLTIMA COLUNA, e o nome dela sai do que ela TEM dentro.
   *
   * Eram duas coisas presas numa prop só: `comComprovante` desenhava a coluna
   * E o botão de baixar, e o Editar entrava de carona. A diária não tem
   * comprovante nenhum e precisa da coluna — com a prop velha, pedi-la traria
   * junto um "Baixar" para um anexo que não existe.
   *
   *   Baixar + Editar → "Ações"  (Nota fiscal)
   *   Baixar          → "Comprovante" (Reembolso)
   *   Editar          → "Ação"  (Diárias)
   */
  const temAcoes = comComprovante || comEdicao
  const rotuloDasAcoes = !comComprovante ? 'Ação' : comEdicao ? 'Ações' : 'Comprovante'

  return (
    <Block
      number={icone}
      title={titulo}
      subtitle="Do pedido até o lançamento na folha"
      headerRight={<RestrictedBadge>Cada um vê o que lhe diz respeito</RestrictedBadge>}
      className="mt-4"
    >
      {comBusca && (
        /*
         * SEM `ordenavel` NA CONDIÇÃO. Era `ordenavel && comBusca`, porque a
         * coluna da busca saía do cabeçalho clicável — sem ele não havia como
         * escolher onde procurar. Hoje quem escolhe é o dropdown, e a busca
         * deixou de depender da ordenação para existir.
         *
         * A dica "Clique no título de uma coluna para pesquisar nela" saiu com
         * o acoplamento que ela explicava.
         */
        <BuscaNaColuna {...b.props} colunaFixa={buscaSoPorNome}>
          {/* O mês entra na pílula, à direita: é filtro da mesma tabela, e
              fora dela seriam dois recortes em duas molduras diferentes.
              Some quando não há lançamento nenhum — um seletor de mês com uma
              opção só ("Todos") pede uma escolha que não existe. */}
          {comMes && meses.length > 0 && (
            <Select
              className="busca-mes"
              value={competencia}
              onChange={setCompetencia}
              aria-label="Filtrar por mês"
              placeholder="Todos os meses"
              opcoes={meses.map((m) => ({ valor: m, label: rotuloDaCompetencia(m) }))}
            />
          )}
        </BuscaNaColuna>
      )}

      <Table rolar={linhas.length > LINHAS_ANTES_DE_ROLAR}>
        <thead className={ordenavel ? 'th-ordenavel' : undefined}>
          {/* Sem `ordenavel` o cabeçalho é o de sempre: texto, sem botão nenhum.
              "Folha" e "Comprovante" ficam de fora mesmo com ele ligado — a
              competência só existe depois da aprovação e o comprovante é um
              botão; ordenar por qualquer um dos dois embaralha sem responder
              pergunta nenhuma. */}
          <tr>
            {colunasDaBusca.map((coluna) =>
              ordenavel ? (
                <ThOrdenavel
                  key={coluna.chave}
                  coluna={coluna.chave}
                  rotulo={coluna.label}
                  ordem={b.cabecalho.ordem}
                  aoOrdenar={b.cabecalho.aoOrdenar}
                />
              ) : (
                <th key={coluna.chave}>{coluna.label}</th>
              ),
            )}
            {temAcoes && <th>{rotuloDasAcoes}</th>}
          </tr>
        </thead>
        <tbody>
          {carregando && (
            <EsqueletoDeTabela colunas={6 + (temAcoes ? 1 : 0)} rotulo="Carregando a lista…" />
          )}
          {!carregando && linhas.length === 0 && (
            <tr>
              <td
                colSpan={
                  6 + (temAcoes ? 1 : 0)
                }
                style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}
              >
                {/* Lista vazia, mês sem lançamento e busca sem resultado são
                    TRÊS coisas diferentes. "Nenhum registro" diante de um filtro
                    faria parecer que os lançamentos sumiram — e o mês entra na
                    frase porque a lista de meses é contínua de propósito: quem
                    escolhe um mês vazio precisa ler que ele é vazio. */}
                {b.buscando
                  ? `Nada encontrado em ${b.rotuloDaColuna} para “${b.busca.trim()}”${competencia !== '' ? ` em ${rotuloDaCompetencia(competencia)}` : ''
                  }.`
                  : competencia !== ''
                    ? `Nenhum lançamento em ${rotuloDaCompetencia(competencia)}.`
                    : b.filtrando
                      ? 'Nenhum registro com esses filtros.'
                      : 'Nenhum registro.'}
              </td>
            </tr>
          )}
          {linhas.map((s) => (
            <tr key={s.id}>
              <td {...celula('colaborador')}>
                <b>{s.beneficiario_id != null ? (perfis[s.beneficiario_id]?.nome ?? '—') : '—'}</b>
              </td>
              <td {...celula('setor')}>{s.setor ?? '—'}</td>
              {/*
                O MOTIVO FICA ATRÁS DE UM BOTÃO.
                A célula empilhava o rótulo, a observação inteira (texto livre
                de como o valor foi usado) e, na diária, a marca de evento —
                num card de sete colunas é o que decide a altura da linha. Em
                botão, a tabela volta a ser comparável linha a linha, e quem
                precisa do detalhe abre.
              */}
              <td {...celula('motivo')}>
                <SmallButton tone="neutral" onClick={() => setMotivoAberto(s)}>
                  Ver motivo
                </SmallButton>
              </td>
              <td {...celula('valor', 'num')}>
                {s.valor != null ? formatarBRL(s.valor) : '—'}
                {s.meia_diaria === true && <span className="selo-meia">½ meia</span>}
              </td>
              {/* Para a diária vale a data em que ELA ocorreu, não a do pedido:
                  é a data do fato que responde "essa já foi lançada?". */}
              <td {...celula('data')}>
                {formatarData((s.data_ocorrencia ?? s.created_at).slice(0, 10))}
              </td>
              <td {...celula('status', statusAberto === s.id ? 'st-aberta' : '')}>
                {/*
                  O FLUXO EM ETAPAS vem primeiro: é o chip da fila de
                  adiantamentos, com o reembolso traduzido para a máquina dele.
                  Quem decide o que o menu oferece é `opcoesDeStatusDoReembolso`
                  — lista vazia é chip de leitura, sem botão.
                */}
                {decideEmEtapas != null && recarregar != null ? (
                  <StatusDoAdiantamento
                    status={statusNoFluxoDaLinha(s)}
                    nome={s.beneficiario_id != null ? (perfis[s.beneficiario_id]?.nome ?? '—') : '—'}
                    opcoes={opcoesDaLinha(s, decideEmEtapas)}
                    rotularPeloAlvo={mandaEmQualquerStatus(decideEmEtapas)}
                    /* A nota fala os nomes dela: "Aguardando pagamento" no chip,
                       "Pago" e "Reprovado" no menu (`etapasDaNota`). */
                    rotulos={ehNota(s) ? ROTULOS_DA_NOTA : undefined}
                    rotulosDasAcoes={ehNota(s) ? ROTULOS_DAS_ACOES_DA_NOTA : undefined}
                    disabled={decidindo}
                    aoEscolher={(acao) => void decidirEtapa(s, acao)}
                    /* A exclusão continua pela mesma régua de antes
                       (`ofereceExclusao` + `impedimentoDaExclusao`): só a nota,
                       e só para quem a permissão deixa. */
                    aoExcluir={
                      ofereceExclusao(s.tipo) &&
                      permissaoDeStatus != null &&
                      impedimentoDaExclusao(s, permissaoDeStatus) == null
                        ? () => setAExcluir(s)
                        : undefined
                    }
                  />
                ) : permissaoDeStatus != null && recarregar != null ? (
                  <CelulaDeStatus
                    solicitacao={s}
                    permissao={permissaoDeStatus}
                    aberto={statusAberto === s.id}
                    aoAbrir={() => setStatusAberto(s.id)}
                    aoFechar={fecharStatus}
                    recarregar={recarregar}
                    avisar={avisar}
                    aoPedirExclusao={() => setAExcluir(s)}
                  />
                ) : (
                  <span className={`tp ${STATUS_CLASSE[s.status]}`}>
                    <i />
                    {rotuloDoStatus(s.status, s.tipo)}
                  </span>
                )}
                {s.status === 'aguardando_aprovacao' && (
                  <span
                    className={`hint prazo-${situacaoDoPrazo(s.prazo_em)}`}
                    style={{ display: 'block' }}
                  >
                  </span>
                )}
                {!semJustificativa && s.justificativa_decisao != null && (
                  <span className="hint" style={{ display: 'block' }}>
                    {s.justificativa_decisao}
                  </span>
                )}
              </td>
              {temAcoes && (
                <td>
                  {/*
                    UM BOTÃO SÓ, QUE BAIXA TODOS.
                    Eram N numerados ("Abrir 1", "Abrir 2"…): com três recibos a
                    coluna virava uma fileira de botões iguais em que o número
                    não dizia nada sobre o arquivo. E a pergunta de quem confere
                    um reembolso não é "quero o segundo" — é "quero ver os
                    comprovantes".

                    O número entra no rótulo só quando há mais de um: "Baixar 1
                    arquivo" ao lado de um recibo é ruído. `anexosDoComprovante`
                    cobre a ficha antiga, que tem `comprovante_path` e lista
                    vazia.
                  */}
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {comComprovante && anexosDoComprovante(s).length > 0 && (
                      <SmallButton
                        tone="approve"
                        title={anexosDoComprovante(s)
                          .map((a) => a.nome)
                          .join(', ')}
                        disabled={baixando === s.id}
                        onClick={() => void baixarComprovantes(s)}
                      >
                        {baixando === s.id
                          ? 'Baixando…'
                          : anexosDoComprovante(s).length === 1
                            ? 'Baixar'
                            : `Baixar ${anexosDoComprovante(s).length} arquivos`}
                      </SmallButton>
                    )}
                    {/*
                      EDITAR, em coluna própria — e não no menu de status como
                      o Excluir: o prestador edita a própria nota não paga e não
                      tem menu de status (a célula dele é um chip parado), e na
                      diária o pedido foi nominal por uma coluna "Ação".

                      Só aparece para quem pode editar ESTA linha
                      (`podeEditarSolicitacao` — na nota, quem a enviou ou quem
                      opera a tabela; na diária, só quem opera); o servidor
                      confere de novo, em `editarNotaFiscal` e `editarDiaria`.
                    */}
                    {comEdicao &&
                      permissaoDeStatus != null &&
                      recarregar != null &&
                      podeEditarSolicitacao(s, permissaoDeStatus) && (
                        <SmallButton tone="neutral" onClick={() => setAEditar(s)}>
                         Editar
                        </SmallButton>
                      )}
                  </div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </Table>
      <p className="priv-note">
        Cada prestador vê apenas os próprios registros; o líder, os do seu setor; RH, Financeiro e
        C-Level, todos. Depois de aprovado pelo CFO, o valor entra sozinho na folha do mês da
        aprovação — não há lançamento manual, e a competência se lê na aba Pagamentos.
      </p>

      {/*
        O conteúdo do motivo, que a célula deixou de empilhar.

        MONTADO SÓ QUANDO ABERTO, e não `open={...}` sobre um modal sempre
        presente: o `Modal` desenha `role="dialog"` com `aria-label={title}` de
        qualquer jeito, e um diálogo rotulado "Motivo" permanente no DOM faz
        `getByLabelText(/Motivo/)` achar DOIS campos — ele e o `<select>` de
        motivo do formulário acima. A consulta ambígua quebraria o formulário
        para quem usa leitor de tela pelo mesmo motivo que quebra o teste.
      */}
      {motivoAberto != null && (
        <Modal
          open
          title="Motivo"
          subtitle={
            motivoAberto != null
              ? (motivoAberto.beneficiario_id != null
                ? (perfis[motivoAberto.beneficiario_id]?.nome ?? undefined)
                : undefined)
              : undefined
          }
          onClose={() => setMotivoAberto(null)}
        >
          {motivoAberto != null && (
            <>
              <p className="motivo-aberto-rotulo">{rotuloDoMotivo(motivos, motivoAberto.motivo)}</p>
              {motivoAberto.evento === true && <p className="flow-note">Diária de evento.</p>}
              <p className="flow-note">
                {motivoAberto.observacao ?? 'Sem observação — o motivo acima é o que foi registrado.'}
              </p>
            </>
          )}
        </Modal>
      )}

      {/* A CONFIRMAÇÃO DA EXCLUSÃO — pedida pelo item "Excluir" do menu de
          status. UM modal para a tabela inteira, e não um por linha: o `Modal`
          fica sempre no DOM, e um por célula seria um `dialog` por nota. */}
      {aExcluir != null && (
        <Modal
          open
          title="Excluir registro"
          subtitle={TIPO_LABEL[aExcluir.tipo]}
          onClose={fecharExclusao}
        >
          <p className="flow-note">
            <b>
              {aExcluir.beneficiario_id != null
                ? (perfis[aExcluir.beneficiario_id]?.nome ?? '—')
                : '—'}
            </b>{' '}
            · {rotuloDoMotivo(motivos, aExcluir.motivo)}
            {aExcluir.valor != null ? ` · ${formatarBRL(aExcluir.valor)}` : ''}
          </p>
          <p className="flow-note">
            O registro sai das tabelas e deixa de entrar na folha. O histórico da solicitação
            continua guardado, com quem excluiu e quando — não há como desfazer pela tela.
          </p>
          {erroExcluir !== '' && <p className="login-err">{erroExcluir}</p>}
          <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button variant="sec" onClick={fecharExclusao}>
              Cancelar
            </Button>
            <Button variant="pri" disabled={excluindo} onClick={() => void excluir()}>
              <Trash2 size={16} /> {excluindo ? 'Excluindo…' : 'Excluir'}
            </Button>
          </div>
        </Modal>
      )}
      {/*
        A JUSTIFICATIVA DA REPROVAÇÃO — só no fluxo em etapas, e só montado
        quando aberto (um `role="dialog"` permanente por tabela seria um
        diálogo a mais em cada aba). Quem é negado tem direito a saber por quê:
        é a mesma assimetria da fila de adiantamentos e da mesa do CFO.
      */}
      {aReprovar != null && (
        <Modal
          open
          title={`Reprovar ${TIPO_LABEL[aReprovar.tipo].toLowerCase()}`}
          subtitle={`${
            aReprovar.beneficiario_id != null
              ? (perfis[aReprovar.beneficiario_id]?.nome ?? '—')
              : '—'
          }${aReprovar.valor != null ? ` · ${formatarBRL(aReprovar.valor)}` : ''}`}
          onClose={fecharReprovacao}
        >
          <Field label="Justificativa da reprovação" htmlFor="reprovar-justificativa" required>
            <textarea
              id="reprovar-justificativa"
              rows={4}
              placeholder="Explique o motivo da reprovação…"
              value={justificativaDaReprovacao}
              onChange={(e) => setJustificativaDaReprovacao(e.target.value)}
            />
          </Field>
          {erroDaReprovacao !== '' && (
            <p className="login-err" style={{ marginTop: 12 }}>
              {erroDaReprovacao}
            </p>
          )}
          <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <Button variant="sec" onClick={fecharReprovacao}>
              Cancelar
            </Button>
            <Button variant="pri" disabled={decidindo} onClick={() => void confirmarReprovacao()}>
              Confirmar reprovação
            </Button>
          </div>
        </Modal>
      )}
      {/*
        DOIS MODAIS, UM POR TIPO — e não um só com `if`s dentro.

        O que cada um edita quase não se encontra: a nota tem valor digitado,
        tipo e ARQUIVO; a diária tem colaborador, data, contexto, motivo, a
        marca de evento e um valor que ela NÃO digita — ele sai da tabela do
        §8. Um modal que servisse aos dois seria dois formulários dentro de um
        componente, com metade dos campos desligados em cada abertura.
      */}
      {aEditar != null &&
        (aEditar.tipo === 'diaria' ? (
          <ModalEditarDiaria
            diaria={aEditar}
            perfis={perfis}
            desligados={desligados}
            aoFechar={() => setAEditar(null)}
            aoSalvo={async () => {
              setAEditar(null)
              avisar('Diária atualizada.')
              await recarregar?.()
            }}
          />
        ) : (
          <ModalEditarNota
            nota={aEditar}
            nome={
              aEditar.beneficiario_id != null
                ? (perfis[aEditar.beneficiario_id]?.nome ?? '—')
                : '—'
            }
            aoFechar={() => setAEditar(null)}
            aoSalvo={async () => {
              setAEditar(null)
              avisar('Nota fiscal atualizada.')
              await recarregar?.()
            }}
          />
        ))}

    </Block>
  )
}

/* ───────────────────────── Editar nota fiscal (0111) ───────────────────────── */

interface ModalEditarNotaProps {
  nota: Premiacao
  /** De quem é a nota: o subtítulo diz, para ninguém corrigir a nota errada. */
  nome: string
  aoFechar: () => void
  aoSalvo: () => Promise<void>
}

/**
 * Corrige uma nota fiscal já enviada: valor, tipo, observação e arquivo.
 *
 * Abre PREENCHIDO com o que a nota tem. O arquivo é o único campo que começa
 * vazio, e vazio quer dizer "manter o atual" — o nome dele fica à vista, para
 * que ninguém reenvie a mesma nota achando que precisa.
 *
 * Quem pode editar qual nota a tela já filtrou (`impedimentoDaEdicao`), e o
 * servidor confere de novo (`editarNotaFiscal`): o prestador, a própria nota
 * não paga; quem opera a tabela de notas (RH, Financeiro, CFO, C-Level e CRO),
 * qualquer uma.
 */
function ModalEditarNota({ nota, nome, aoFechar, aoSalvo }: ModalEditarNotaProps) {
  // Decimal com ponto, que é o que o `InputMoeda` recebe ('3500.50').
  const [valor, setValor] = useState(nota.valor != null ? nota.valor.toFixed(2) : '')
  const [tipoNf, setTipoNf] = useState<string>(nota.motivo ?? TIPOS_NF[0].chave)
  const [observacao, setObservacao] = useState(nota.observacao ?? '')
  const [arquivo, setArquivo] = useState<File | null>(null)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  const atual = anexosDoComprovante(nota)[0] ?? null

  async function salvar() {
    setErro('')
    const numero = Number(valor)
    if (!Number.isFinite(numero) || numero <= 0) return setErro('Informe o valor da nota.')

    setSalvando(true)
    try {
      const form = new FormData()
      form.append('valor', String(numero))
      form.append('tipo_nf', tipoNf)
      // Vai sempre, mesmo vazia: apagar a observação também é uma edição.
      form.append('observacao', observacao.trim())
      if (arquivo != null) form.append('nota', arquivo)
      await apiFetch(`/api/solicitacoes/notas-fiscais/${nota.id}`, {
        method: 'PATCH',
        body: form,
      })
      await aoSalvo()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar a nota.')
      setSalvando(false)
    }
  }

  return (
    <Modal
      open
      title="Editar nota fiscal"
      subtitle={`${nome} · ${rotuloDoStatus(nota.status, nota.tipo)}`}
      onClose={aoFechar}
    >
      <div className="grid">
        <Field label="Valor da NF" required htmlFor="nf-edit-valor">
          <InputMoeda id="nf-edit-valor" valor={valor} placeholder="0,00" aoMudar={setValor} />
        </Field>
        <Field label="Tipo da NF" required htmlFor="nf-edit-tipo">
          <Select
            id="nf-edit-tipo"
            value={tipoNf}
            onChange={setTipoNf}
            opcoes={TIPOS_NF.map((t) => ({ valor: t.chave, label: t.label }))}
          />
        </Field>
      </div>

      <div className="grid" style={{ marginTop: 16 }}>
        <Field
          label="Arquivo da NF"
          hint={atual != null ? '· escolha outro só para trocar' : '· PDF ou imagem'}
          htmlFor="nf-edit-arquivo"
        >
          <CampoArquivo
            id="nf-edit-arquivo"
            accept="application/pdf,image/*"
            arquivo={arquivo}
            onEscolher={setArquivo}
            rotulo="Trocar arquivo"
            vazio={atual != null ? `Mantém ${atual.nome}` : 'Nenhuma nota'}
            disabled={salvando}
          />
        </Field>
      </div>

      <div className="f full" style={{ marginTop: 16 }}>
        <label htmlFor="nf-edit-obs">
          Observação <span className="hint">· opcional</span>
        </label>
        <textarea
          id="nf-edit-obs"
          value={observacao}
          onChange={(e) => setObservacao(e.target.value)}
          placeholder="Competência, número da nota, o que ajudar quem confere…"
        />
      </div>

      {nota.status === 'paga' && (
        <p className="flow-note" style={{ marginTop: 12 }}>
          Esta nota já está paga. A edição fica registrada no histórico, com o valor anterior.
        </p>
      )}
      {erro && <p className="login-err">{erro}</p>}

      <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
        <Button variant="sec" onClick={aoFechar}>
          Cancelar
        </Button>
        <Button variant="pri" disabled={salvando} onClick={() => void salvar()}>
          <Check size={16} /> {salvando ? 'Salvando…' : 'Salvar alterações'}
        </Button>
      </div>
    </Modal>
  )
}

/* ──────────────────── Editar diária — a coluna "Ação" ─────────────────── */

interface ModalEditarDiariaProps {
  diaria: Premiacao
  /** O mapa INTEIRO, com desligados dentro: é dele que sai o nome do titular. */
  perfis: Record<string, PerfilResumo>
  /** Quem saiu — o seletor não os oferece. Ver `pessoas`, abaixo. */
  desligados: Record<string, true>
  aoFechar: () => void
  aoSalvo: () => Promise<void>
}

/**
 * Corrige uma diária já lançada: colaborador, data, contexto, motivo,
 * observação e a marca de evento.
 *
 * É O MESMO FORMULÁRIO DO LANÇAMENTO, e de propósito — os mesmos campos, na
 * mesma ordem, com as mesmas derivações à vista. Quem corrige acabou de olhar
 * para o formulário que criou a linha; um modal com outra disposição obrigaria
 * a reaprender a tela no momento em que a pessoa já sabe o que quer mudar.
 *
 * O VALOR NÃO É DIGITADO AQUI TAMPOUCO. Ele sai da tabela do §8 pelo par
 * (categoria, contexto) e pela DATA — sábado e domingo sobem o dia útil para a
 * linha de fim de semana. O servidor recalcula de todo jeito (`editarDiaria`);
 * mostrar aqui é o que impede a tela de prometer um número e o histórico
 * mostrar outro.
 *
 * A CATEGORIA VEM DO SETOR DE QUEM RECEBE, como no lançamento: trocar o
 * colaborador reescreve setor, categoria e valor de uma vez. Os três aparecem
 * à vista antes de salvar — derivação que se lê não é derivação calada.
 *
 * Quem pode editar a tela já filtrou (`impedimentoDaEdicao`: só quem opera a
 * tabela de diárias), e o servidor confere de novo.
 */
function ModalEditarDiaria({
  diaria,
  perfis,
  desligados,
  aoFechar,
  aoSalvo,
}: ModalEditarDiariaProps) {
  const [beneficiarioId, setBeneficiarioId] = useState(diaria.beneficiario_id ?? '')
  const [dataOcorrencia, setDataOcorrencia] = useState((diaria.data_ocorrencia ?? '').slice(0, 10))
  const [contexto, setContexto] = useState<string>(diaria.contexto ?? CONTEXTOS_DIARIA[0].chave)
  const [motivo, setMotivo] = useState<string>(diaria.motivo ?? MOTIVOS_DIARIA[0].chave)
  const [observacao, setObservacao] = useState(diaria.observacao ?? '')
  const [meia, setMeia] = useState(diaria.meia_diaria === true)
  const [evento, setEvento] = useState(diaria.evento === true)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)

  /**
   * A diária ainda não foi decidida? É o que libera a marca de evento.
   *
   * Ela não é informação da linha — é o CAMINHO dela (o CRO antes do CFO).
   * Mudá-la depois da decisão a desfaria sem passar pela mesa, e o servidor
   * recusa (`editarDiaria`). Aqui os dois botões vêm desabilitados com a saída
   * escrita embaixo: devolver para a fila, que o menu de status já faz.
   */
  const naFila = diaria.status === 'aguardando_cro' || diaria.status === 'aguardando_aprovacao'

  /*
   * O TITULAR ATUAL CONTINUA NA LISTA MESMO DESLIGADO.
   *
   * O corte de desligados é o do lançamento — não se abre diária para quem
   * saiu. Mas a diária de quem saiu DEPOIS do lançamento existe, e tirá-lo da
   * lista faria o `<select>` abrir em outra pessoa: o modal trocaria sozinho o
   * beneficiário de uma linha que ninguém pediu para trocar.
   */
  const pessoas = useMemo(
    () =>
      Object.values(perfis)
        .filter((p) => !desligados[p.id] || p.id === diaria.beneficiario_id)
        .sort((a, b) => (a.nome ?? '').localeCompare(b.nome ?? '')),
    [perfis, desligados, diaria.beneficiario_id],
  )

  const setorDoBeneficiario = perfis[beneficiarioId]?.setor ?? null
  const categoria = categoriaDoSetor(setorDoBeneficiario)
  const valorSugerido = valorDaDiaria(categoria, contexto, dataOcorrencia, meia)

  /** De quem é a diária — o subtítulo diz, para ninguém corrigir a linha errada. */
  const titular =
    diaria.beneficiario_id != null ? (perfis[diaria.beneficiario_id]?.nome ?? '—') : '—'

  async function salvar() {
    setErro('')
    if (beneficiarioId === '') return setErro('Escolha quem recebe a diária.')
    if (dataOcorrencia === '') return setErro('Informe a data em que a diária ocorreu.')
    // O único par sem valor é viagem + Limpeza — N/A na tabela oficial. O
    // servidor recusaria igual; barrar aqui poupa o envio e explica antes.
    if (valorSugerido == null) {
      return setErro('A tabela não prevê diária de viagem para a Limpeza.')
    }
    if (exigeObservacao(motivo) && observacao.trim() === '') {
      return setErro('Descreva o motivo da diária na observação.')
    }

    setSalvando(true)
    try {
      // `valor` fora do corpo, como no lançamento: quem o determina é a tabela
      // do servidor, e mandá-lo daqui só criaria a dúvida sobre qual vale.
      await apiFetch(`/api/solicitacoes/diarias/${diaria.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          beneficiario_id: beneficiarioId,
          categoria,
          contexto,
          motivo,
          data_ocorrencia: dataOcorrencia,
          observacao: observacao.trim() || null,
          evento,
          meia_diaria: meia,
        }),
      })
      await aoSalvo()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar a diária.')
      setSalvando(false)
    }
  }

  return (
    <Modal
      open
      title="Editar diária"
      subtitle={`${titular} · ${rotuloDoStatus(diaria.status, diaria.tipo)}`}
      onClose={aoFechar}
    >
      <div className="grid">
        <Field label="Colaborador" required htmlFor="diaria-edit-pessoa">
          <Select
            id="diaria-edit-pessoa"
            value={beneficiarioId}
            onChange={setBeneficiarioId}
            placeholder="Selecione…"
            buscavel
            placeholderDaBusca="Pesquisar colaborador…"
            vazioDaBusca="Nenhum colaborador com esse nome."
            opcoes={pessoas.map((p) => ({
              valor: p.id,
              label: rotuloDoColaborador(p, 'cargo'),
              etiqueta: p.cargo,
            }))}
          />
        </Field>
        <Field label="Data da diária" required htmlFor="diaria-edit-data">
          <input
            id="diaria-edit-data"
            type="date"
            value={dataOcorrencia}
            onChange={(e) => setDataOcorrencia(e.target.value)}
          />
        </Field>
      </div>

      <div className="grid" style={{ marginTop: 16 }}>
        <Field label="Setor" hint="· do cadastro de quem recebe">
          <div className="ro">
            <span>{setorDoBeneficiario ?? '—'}</span>
            <span className="auto">{rotuloDaCategoria(categoria)}</span>
          </div>
        </Field>
        <Field label="Contexto" required htmlFor="diaria-edit-contexto">
          <Select
            id="diaria-edit-contexto"
            value={contexto}
            onChange={setContexto}
            opcoes={CONTEXTOS_DIARIA.map((c) => ({ valor: c.chave, label: c.label }))}
          />
        </Field>
      </div>

      <div className="grid" style={{ marginTop: 16 }}>
        <Field label="Motivo" required htmlFor="diaria-edit-motivo">
          <Select
            id="diaria-edit-motivo"
            value={motivo}
            onChange={setMotivo}
            opcoes={MOTIVOS_DIARIA.map((m) => ({ valor: m.chave, label: m.label }))}
          />
        </Field>
        <Field label="Valor" hint={meia ? '· da tabela, pela metade' : '· da tabela, não editável'}>
          <div className="ro val diaria-valor">
            <b>{valorSugerido != null ? formatarBRL(valorSugerido) : '—'}</b>
            <div className="diaria-valor-fim">
              <ChaveDeFracao
                meia={meia}
                rotulo="Corrigir para meia diária"
                aoAlternar={() => setMeia((m) => !m)}
              />
            </div>
          </div>
        </Field>
      </div>

      <div className="f full" style={{ marginTop: 16 }}>
        <label>
          É diária de evento? <span className="req">*</span>{' '}
          <span className="hint">· a de evento passa pelo CRO antes do CFO</span>
        </label>
        <div className="seg">
          <label>
            <input
              type="radio"
              name="diaria-edit-evento"
              checked={!evento}
              disabled={!naFila || salvando}
              onChange={() => setEvento(false)}
            />
            <span>
              Não <small>vai direto para o CFO</small>
            </span>
          </label>
          <label>
            <input
              type="radio"
              name="diaria-edit-evento"
              checked={evento}
              disabled={!naFila || salvando}
              onChange={() => setEvento(true)}
            />
            <span>
              Sim <small>passa pelo CRO antes do CFO</small>
            </span>
          </label>
        </div>
        {!naFila && (
          <p className="hint" style={{ marginTop: 6 }}>
            Esta diária já foi decidida: para mudar o caminho dela, devolva-a para a fila pelo menu
            de status.
          </p>
        )}
      </div>

      <div className="f full" style={{ marginTop: 16 }}>
        <label htmlFor="diaria-edit-obs">
          Observação {exigeObservacao(motivo) && <span className="req">*</span>}{' '}
          <span className="hint">
            {exigeObservacao(motivo) ? '· obrigatória quando o motivo é "Outros"' : '· opcional'}
          </span>
        </label>
        <textarea
          id="diaria-edit-obs"
          value={observacao}
          onChange={(e) => setObservacao(e.target.value)}
          placeholder="Descreva o motivo da diária…"
        />
      </div>

      {/*
        O AVISO DA FOLHA — e ele é sobre uma folha que pode estar FECHADA.
        `computarFolha` soma as diárias aprovadas da competência a cada leitura,
        então mudar o valor aqui muda aquele fechamento. Quem corrige precisa
        saber disso antes de salvar, não depois de alguém estranhar o total.
      */}
      {diaria.competencia_folha != null && (
        <p className="flow-note" style={{ marginTop: 12 }}>
          Esta diária já entrou na folha de {rotuloDaCompetencia(diaria.competencia_folha)}. Mudar o
          valor muda aquele fechamento, e a edição fica registrada no histórico.
        </p>
      )}
      {erro && <p className="login-err">{erro}</p>}

      <div style={{ marginTop: 18, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
        <Button variant="sec" onClick={aoFechar}>
          Cancelar
        </Button>
        <Button variant="pri" disabled={salvando} onClick={() => void salvar()}>
          <Check size={16} /> {salvando ? 'Salvando…' : 'Salvar alterações'}
        </Button>
      </div>
    </Modal>
  )
}

/* ───────────────── Lançamentos derivados na folha (§14) ────────────────── */

/** "2 lançamentos" / "1 lançamento" — o sub-rótulo que abre o número. */
function rotuloDeLancamentos(quantos: number): string {
  // O singular não é capricho: a coluna de Comissão quase sempre tem UM
  // lançamento, então "1 lançamentos" seria o caso COMUM, não a exceção rara.
  return `${quantos} ${quantos === 1 ? 'lançamento' : 'lançamentos'}`
}

/**
 * Célula de diárias, comissão ou adiantamentos na folha: o total e, abaixo, de
 * quantos lançamentos ele veio — com motivo e valor de cada um no `title`.
 *
 * Nenhum dos três sai do modal de ajustes, então o RH vê um número que ele não
 * lançou. O sub-rótulo é o que responde "de onde saiu isso?" sem trocar de
 * tela; é o mesmo recurso que a falta usa dentro de Descontos.
 *
 * Com `motivos`, a célula LISTA cada origem embaixo do total, visível, em vez
 * de deixá-la só no `title` — é o que a coluna Diárias faz. Ver
 * `origensVisiveis`: quem fecha a folha confere aquela coluna contra a aba de
 * Diárias linha a linha, e detalhe atrás do mouse não se confere.
 */
function CelulaDerivada({
  l,
  motivos,
  className = 'num',
  ...resto
}: {
  l: LancamentoDerivado
  motivos?: readonly Opcao[]
} & TdHTMLAttributes<HTMLTableCellElement>) {
  const { visiveis, restantes } = motivos == null
    ? // SEM CATÁLOGO A CÉLULA NÃO LISTA AS ORIGENS — MAS CONTINUA CONTANDO-AS.
    //
    // `restantes: 0` aqui apagava o sub-rótulo INTEIRO das colunas SEM
    // catálogo, e com ele o `title` do §14: quem visse o número não tinha
    // mais como saber de onde ele saiu, que é a única coisa que este
    // componente existe para responder. O comentário na chamada daquela
    // coluna continuava prometendo o sub-rótulo, e ele não vinha.
    { visiveis: [], restantes: l.itens.length }
    : origensVisiveis(l, motivos)
  return (
    <td className={className} {...resto}>
      {formatarBRL(l.valor)}
      {/* Uma linha por diária, na ordem em que o backend as agrupou. O total
          continua em cima: é ele que entra na conta do líquido, e a lista
          existe para se conferir de onde ele saiu. */}
      {visiveis.map((o) => (
        <span key={o.id} className="fx-origem">
          {o.texto}
        </span>
      ))}
      {restantes > 0 && (
        // O excedente é CONTADO, não escondido: a linha da folha não pode
        // crescer sem limite, e sumir com dois lançamentos sem dizer que eles
        // existem é o tipo de silêncio que faz alguém fechar a folha errada.
        <span className="fx-origem" title={detalheDoLancamento(l)}>
          {/* O "+" só faz sentido quando há lista ACIMA para somar. Em
              Comissão e Adiantamentos, que não listam nada, o sub-rótulo É a
              contagem inteira — e um "+1 lançamento" solto pareceria haver
              outro lançamento escondido além dele. */}
          {visiveis.length > 0 && '+'}
          {rotuloDeLancamentos(restantes)}
        </span>
      )}
    </td>
  )
}

/**
 * O detalhe que vai no `title`: uma linha por solicitação, com motivo e valor.
 *
 * É a resposta à pergunta do §14 sem abrir outra tela. Não substitui as abas de
 * Diárias e Comissão, que trazem comprovante e histórico completo — resolve o
 * caso comum, que é conferir de onde saiu um número enquanto se lê a folha.
 */
function detalheDoLancamento(l: LancamentoDerivado): string {
  return l.itens
    .map((i) => `${i.motivo ?? 'lançamento'} · ${formatarBRL(i.valor)}`)
    .join('\n')
}

/** 'pago em 2026-11-05' (a `descricao` que a folha monta) → '2026-11-05'. */
function dataDoPagamento(descricao: string | null): string | null {
  return /pago em (\d{4}-\d{2}-\d{2})/.exec(descricao ?? '')?.[1] ?? null
}

/**
 * O DETALHE DOS ADIANTAMENTOS DA LINHA, NO HOVER (e no foco) DA CÉLULA.
 *
 * Era só um `title` com "motivo · valor", que demora a abrir, não funciona no
 * toque e não dizia QUANDO cada adiantamento foi pago — que é a pergunta de
 * quem estranha o número. O painel lista pedido a pedido: data de pagamento,
 * motivo e valor, com o total que entra no líquido.
 *
 * "PAGO EM OUTRO MÊS" É O ALARME. A folha só desconta o adiantamento cuja
 * `competencia_desconto` é a do mês aberto, e essa competência nasce do mês
 * do pagamento. Item pago em outro mês nesta lista é dado inconsistente no
 * banco — foi assim que apareceram adiantamentos de meses anteriores somando
 * na folha de produção —, e a tela passa a mostrá-lo em vez de escondê-lo.
 *
 * Em portal com `position: fixed`, como o menu de decisão: a tabela da folha
 * rola na horizontal, e um painel preso à célula seria cortado por ela.
 */
function DetalheDoAdiantamento({
  l,
  competencia,
  aoAbrir,
}: {
  l: LancamentoDerivado
  competencia: string
  /** Só para o RH: o clique abre o modal de desconsiderar (0138). */
  aoAbrir?: () => void
}) {
  const gatilho = useRef<HTMLSpanElement>(null)
  const [ancora, setAncora] = useState<DOMRect | null>(null)
  const fechar = useCallback(() => setAncora(null), [])

  // Rolar com o painel aberto o deixaria flutuando longe da linha.
  useEffect(() => {
    if (ancora == null) return
    window.addEventListener('scroll', fechar, true)
    window.addEventListener('resize', fechar)
    return () => {
      window.removeEventListener('scroll', fechar, true)
      window.removeEventListener('resize', fechar)
    }
  }, [ancora, fechar])

  if (l.itens.length === 0) return null
  const mes = competencia.slice(0, 7)
  const foraDoMes = l.itens.filter((i) => {
    const pago = dataDoPagamento(i.descricao)
    return pago != null && pago.slice(0, 7) !== mes && i.desconsiderado == null
  }).length
  const desconsiderados = l.itens.filter((i) => i.desconsiderado != null).length
  const editados = l.itens.filter((i) => i.editado != null).length

  const LARGURA = 330
  const altura = 96 + l.itens.length * 26 + (desconsiderados + editados) * 18 + (aoAbrir ? 20 : 0)
  const posicao =
    ancora == null
      ? null
      : {
          left: Math.max(8, Math.min(ancora.right - LARGURA, window.innerWidth - LARGURA - 8)),
          // Perto do rodapé da janela, abre para cima.
          top: ancora.bottom + 6 + altura > window.innerHeight ? Math.max(8, ancora.top - 6 - altura) : ancora.bottom + 6,
        }

  return (
    <>
      <span
        ref={gatilho}
        className={`fx-falta fx-detalhe${foraDoMes > 0 ? ' fx-detalhe-alerta' : ''}`}
        tabIndex={0}
        aria-label={`${rotuloDeLancamentos(l.itens.length)}: ${l.itens
          .map((i) => {
            const pago = dataDoPagamento(i.descricao)
            return `${formatarBRL(i.valor)}${pago ? `, pago em ${formatarData(pago)}` : ''}`
          })
          .join('; ')}`}
        onMouseEnter={() => gatilho.current && setAncora(gatilho.current.getBoundingClientRect())}
        onMouseLeave={fechar}
        onFocus={() => gatilho.current && setAncora(gatilho.current.getBoundingClientRect())}
        onBlur={fechar}
        role={aoAbrir ? 'button' : undefined}
        onClick={
          aoAbrir
            ? () => {
                fechar()
                aoAbrir()
              }
            : undefined
        }
        onKeyDown={
          aoAbrir
            ? (e) => {
                if (e.key !== 'Enter' && e.key !== ' ') return
                e.preventDefault()
                fechar()
                aoAbrir()
              }
            : undefined
        }
      >
        {rotuloDeLancamentos(l.itens.length)}
        {desconsiderados > 0 && ` · ${desconsiderados} desconsiderado${desconsiderados === 1 ? '' : 's'}`}
        {editados > 0 && ` · ${editados} editado${editados === 1 ? '' : 's'}`}
        {foraDoMes > 0 && ' · conferir'}
      </span>
      {posicao != null &&
        createPortal(
          <div className="fx-detalhe-painel" role="tooltip" style={{ ...posicao, width: LARGURA }}>
            <b>Adiantamentos descontados nesta folha</b>
            <table>
              <thead>
                <tr>
                  <th>Pago em</th>
                  <th>Motivo</th>
                  <th className="num">Valor</th>
                </tr>
              </thead>
              <tbody>
                {l.itens.map((i) => {
                  const pago = dataDoPagamento(i.descricao)
                  const desconsiderado = i.desconsiderado != null
                  const outroMes = pago != null && pago.slice(0, 7) !== mes && !desconsiderado
                  return (
                    <tr
                      key={i.id}
                      className={desconsiderado ? 'fx-detalhe-desconsiderado' : outroMes ? 'fx-detalhe-outro-mes' : undefined}
                    >
                      <td>
                        {pago != null ? formatarData(pago) : '—'}
                        {outroMes && <span className="fx-detalhe-tag">outro mês</span>}
                        {desconsiderado && <span className="fx-detalhe-tag fx-detalhe-tag-neutra">desconsiderado</span>}
                        {i.editado != null && <span className="fx-detalhe-tag fx-detalhe-tag-neutra">editado</span>}
                        {(i.desconsiderado ?? i.editado) != null && (
                          <span className="fx-detalhe-justificativa">{(i.desconsiderado ?? i.editado)?.justificativa}</span>
                        )}
                      </td>
                      <td>{i.motivo != null ? (MOTIVO_LABEL[i.motivo as MotivoAdiantamento] ?? i.motivo) : '—'}</td>
                      <td className="num">
                        {desconsiderado ? (
                          <s>{formatarBRL(i.valor)}</s>
                        ) : i.editado != null ? (
                          <>
                            <s>{formatarBRL(i.editado.valor_original)}</s> {formatarBRL(i.valor)}
                          </>
                        ) : (
                          formatarBRL(i.valor)
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={2}>Total descontado</td>
                  <td className="num">{formatarBRL(l.valor)}</td>
                </tr>
              </tfoot>
            </table>
            {foraDoMes > 0 && (
              <p>
                {foraDoMes === 1 ? 'Um adiantamento foi pago' : `${foraDoMes} adiantamentos foram pagos`} fora
                deste mês e mesmo assim está{foraDoMes === 1 ? '' : 'ão'} marcado{foraDoMes === 1 ? '' : 's'} para
                descontar aqui. Confira a data de pagamento.
              </p>
            )}
            {aoAbrir && <small>Clique para editar o valor de um desconto ou desconsiderá-lo.</small>}
          </div>,
          document.body,
        )}
    </>
  )
}

/* ─────────────────────────── Aba Pagamentos ────────────────────────────── */

function AbaPagamentos({ ehRh, avisar }: { ehRh: boolean; avisar: (msg: string) => void }) {
  const [mes, setMes] = useState(mesAtual())
  const competencia = `${mes}-01`
  const [folha, setFolha] = useState<FolhaResposta | null>(null)
  const [erro, setErro] = useState('')
  const [carregando, setCarregando] = useState(false)
  const [ajusteAlvo, setAjusteAlvo] = useState<FolhaLinha | null>(null)
  /**
   * De quem são os adiantamentos abertos no modal de desconsiderar (0138).
   * Guarda o ID, e não a linha: depois de cada ação a folha recarrega, e o
   * modal tem de mostrar a linha NOVA — a antiga ainda somaria o desconto.
   */
  const [descontoAlvoId, setDescontoAlvoId] = useState<string | null>(null)
  const setDescontoAlvo = (l: FolhaLinha) => setDescontoAlvoId(l.user_id)
  const [agindo, setAgindo] = useState(false)
  /**
   * A ordem da tabela. Começa NULA — a folha abre na ordem do servidor, que é
   * a mesma do PDF; ordenar é escolha de quem confere, e o relatório impresso
   * não muda por causa dela.
   */
  const [ordem, setOrdem] = useState<OrdemDaFolha | null>(null)
  const [busca, setBusca] = useState('')

  const ordenarPor = useCallback(
    (coluna: ColunaDaFolha) => setOrdem((atual) => proximaOrdemDeTabela(atual, coluna)),
    [],
  )

  /**
   * A busca procura na coluna DO DROPDOWN — não mais na que ordena.
   *
   * Era `ordem?.coluna`, a regra do histórico de Diárias, e caiu com ela. Aqui
   * o acoplamento doía mais do que lá: a folha tem nove colunas numéricas, e
   * escolher "procurar em Líquido" reordenava a tabela inteira por líquido —
   * exatamente a ordem que quem estava conferindo linha por linha não queria.
   */
  const [colunaBuscada, setColunaBuscada] = useState<ColunaDaFolha>(
    COLUNA_DE_BUSCA_PADRAO_DA_FOLHA,
  )
  const rotuloBuscado = ROTULO_DA_COLUNA_DA_FOLHA[colunaBuscada].toLowerCase()
  const colunasDaBusca = useMemo(
    () => COLUNAS_DA_FOLHA.map((c) => ({ chave: c, label: ROTULO_DA_COLUNA_DA_FOLHA[c] })),
    [],
  )

  const linhas = useMemo(
    () => ordenarFolha(filtrarFolha(folha?.linhas ?? [], colunaBuscada, busca), ordem),
    [folha, colunaBuscada, busca, ordem],
  )

  /** Há busca digitada? É o que separa "folha vazia" de "nada encontrado". */
  const filtrando = busca.trim() !== ''

  /**
   * Os atributos da célula — hoje só a classe que já vinha de fora.
   *
   * Era o destaque da coluna ordenada (`col-ordenada` + o `data-acento` que
   * dizia de que cor). Saiu com as cores das tabelas desta aba — ver o gêmeo
   * em `HistoricoSolicitacoes`, que perdeu o mesmo par e pelo mesmo motivo.
   */
  function celula(_coluna: ColunaDaFolha, extra = '') {
    return { className: extra === '' ? undefined : extra }
  }

  const carregar = useCallback(async () => {
    setErro('')
    setCarregando(true)
    try {
      setFolha(await apiFetch<FolhaResposta>(`/api/financeiro/folha?competencia=${competencia}`))
    } catch (e) {
      setFolha(null)
      setErro(e instanceof Error ? e.message : 'Não foi possível carregar a folha.')
    } finally {
      setCarregando(false)
    }
  }, [competencia])

  useEffect(() => {
    void carregar()
  }, [carregar])

  const fechada = folha?.status === 'fechada'

  /**
   * Abre o relatório da folha numa janela e dispara a impressão — o diálogo
   * é onde vive o "Salvar como PDF". O HTML é montado na lib, que é testável.
   */
  function gerarPdf() {
    if (folha == null) return
    const janela = window.open('', '_blank')
    if (janela == null) {
      avisar('O navegador bloqueou a janela do relatório. Permita pop-ups para este site.')
      return
    }
    janela.document.write(
      construirRelatorioFolhaHtml(folha, new Date().toISOString().slice(0, 10)),
    )
    janela.document.close()
    janela.focus()
    janela.print()
  }

  async function alternarStatus() {
    setErro('')
    setAgindo(true)
    try {
      await apiFetch(`/api/financeiro/folha/${fechada ? 'reabrir' : 'fechar'}`, {
        method: 'POST',
        body: JSON.stringify({ competencia }),
      })
      avisar(fechada ? 'Folha reaberta.' : 'Folha fechada.')
      await carregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível alterar o status da folha.')
    } finally {
      setAgindo(false)
    }
  }

  return (
    <>
      <Block
        number={<Wallet size={15} />}
        title="Folha de pagamentos"
        subtitle="Folha derivada: salário base (ou mínimo garantido), adiantamentos agendados e ajustes do RH"
        headerRight={ehRh ? <Tag>Visão do RH</Tag> : <Tag>Somente leitura</Tag>}
      >
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 14, flexWrap: 'wrap' }}>
          <Field label="Competência" required>
            <input type="month" value={mes} onChange={(e) => setMes(e.target.value)} />
          </Field>
          <div style={{ paddingBottom: 8 }}>
            <Pill variant={fechada ? 'ok' : 'info'}>
              {rotuloCompetencia(competencia)} · {fechada ? 'Fechada' : 'Aberta'}
            </Pill>
          </div>
          {/* O PDF é de quem vê a folha — é a mesma tabela da tela, sem nada a mais. */}
          <div style={{ marginLeft: 'auto', paddingBottom: 4 }}>
            <Button variant="sec" disabled={carregando || folha == null} onClick={gerarPdf}>
              <FileText size={16} /> Baixar em PDF
            </Button>
          </div>
          {ehRh && (
            <div style={{ paddingBottom: 4 }}>
              <Button
                variant={fechada ? 'sec' : 'pri'}
                disabled={agindo || carregando}
                onClick={() => void alternarStatus()}
              >
                {fechada ? 'Reabrir folha' : 'Fechar folha'}
              </Button>
            </div>
          )}
        </div>

        {erro && (
          <p className="login-err" style={{ marginTop: 12 }}>
            {erro}
          </p>
        )}

        <div style={{ marginTop: 14 }}>
          {/* A PÍLULA SAIU DA LINHA DOS CONTROLES e veio para cima da tabela.
              Era um `Field` "Pesquisar" entre a competência e o botão de PDF, o
              que a punha entre controles da FOLHA (que mês, fechar, imprimir) —
              e ela não é da folha, é da tabela. Aqui ela fica onde o que ela
              filtra está, que é a mesma posição nas outras nove. */}

          <BuscaNaColuna
            colunas={colunasDaBusca}
            coluna={colunaBuscada}
            aoTrocarColuna={(c) => setColunaBuscada(c as ColunaDaFolha)}
            busca={busca}
            aoBuscar={setBusca}
          />
          
          <Table rolar={(folha?.linhas.length ?? 0) > LINHAS_ANTES_DE_ROLAR}>
            {/* `th-ordenavel` é o que faz o cabeçalho continuar sendo cabeçalho
                no celular, em vez de virar a primeira linha do cartão. */}
            <thead className="th-ordenavel">
              <tr>
                {COLUNAS_DA_FOLHA.map((coluna) => (
                  <ThOrdenavel
                    key={coluna}
                    coluna={coluna}
                    rotulo={ROTULO_DA_COLUNA_DA_FOLHA[coluna]}
                    ordem={ordem}
                    aoOrdenar={ordenarPor}
                  />
                ))}
                {/* "Ação" não ordena: é o botão de ajustes. Ordenar por ele
                    embaralharia a folha sem responder pergunta nenhuma. */}
                {ehRh && <th>Ação</th>}
              </tr>
            </thead>
            <tbody>
              {carregando && (
                <EsqueletoDeTabela
                  colunas={ehRh ? 10 : 9}
                  linhas={8}
                  rotulo="Carregando a folha…"
                />
              )}
              {!carregando && (folha == null || linhas.length === 0) && (
                <tr>
                  <td
                    colSpan={ehRh ? 10 : 9}
                    style={{ textAlign: 'center', padding: 18, color: 'var(--muted)' }}
                  >
                    {/* Folha vazia e busca sem resultado são coisas
                        diferentes: "nenhum prestador ativo" diante de um texto
                        digitado faria parecer que a folha do mês sumiu. */}
                    {filtrando
                      ? `Nada encontrado em ${rotuloBuscado} para “${busca.trim()}”.`
                      : 'Nenhum prestador ativo com ficha cadastrada para esta competência.'}
                  </td>
                </tr>
              )}
              {linhas.map((l) => (
                <tr key={l.user_id}>
                  <td {...celula('colaborador')}>
                    {l.nome ?? '—'}
                    {l.cargo != null && (
                      <span style={{ color: 'var(--muted)' }}> · {l.cargo}</span>
                    )}
                  </td>
                  {/* A base explica de onde veio quando não veio do contrato.
                      Sem isso o RH reajusta o salário no Cadastro, volta aqui,
                      vê o mesmo número e conclui que o portal não salvou — foi
                      exatamente o que aconteceu. */}
                  <td {...celula('base', 'num')}>
                    {l.origem === 'sem_salario' ? (
                      <span className="fx-pendente">sem salário cadastrado</span>
                    ) : (
                      <>
                        {formatarBRL(l.base)}
                        {(l.origem === 'minimo' || l.origem === 'fixo') && (
                          <span
                            className="fx-falta"
                            title="O contrato tem valor menor (ou nenhum). O acordo é um piso: enquanto ele valer, é ele que paga."
                          >
                            veio do {l.origem === 'minimo' ? 'mínimo garantido' : 'valor fixo do acordo'}
                          </span>
                        )}
                        {l.novato != null && (
                          <span
                            className="fx-falta"
                            title="Mês da contratação: cada dia corrido desde a entrada vale salário ÷ 30, o mesmo trinta do desconto de falta. No mês seguinte, o valor volta a ser cheio sozinho."
                          >
                            proporcional desde {l.novato.desde.slice(8, 10)}/
                            {l.novato.desde.slice(5, 7)} · {l.novato.dias}/30
                          </span>
                        )}
                      </>
                    )}
                  </td>
                  <td {...celula('minimo', 'num')}>
                    {l.minimo != null ? formatarBRL(l.minimo) : '—'}
                  </td>
                  {/* Abre em lançamentos como reembolso e diária: é um número
                      que o RH não lançou, e a primeira pergunta de quem o vê é
                      qual pedido o gerou. O selo de pendência avisa do que
                      ainda NÃO está aí — o `solicitado` não desconta, mas
                      ninguém pode fechar a folha sem saber que ele existe. */}
                  <td {...celula('adiantamentos', 'num')}>
                    {formatarBRL(lancamento(l.adiantamentos).valor)}
                    <DetalheDoAdiantamento
                      l={lancamento(l.adiantamentos)}
                      competencia={competencia}
                      aoAbrir={ehRh ? () => setDescontoAlvo(l) : undefined}
                    />
                    {(l.adiantamentos_pendentes ?? 0) > 0 && (
                      <span
                        className="fx-falta"
                        title="Pedido ainda em aprovação: não entra na conta desta folha, e vai descontar na competência que sair da data de pagamento, quando o Financeiro aprovar."
                      >
                        {l.adiantamentos_pendentes} a decidir
                      </span>
                    )}
                  </td>
                  <td {...celula('beneficios', 'num')}>{formatarBRL(l.beneficios)}</td>
                  {/* Diárias e comissões vêm de solicitação aprovada pelo CFO,
                      não do modal de ajustes. O sub-rótulo abre o número em
                      lançamentos, e o `title` traz motivo e valor de cada um —
                      é o §14 ("consultar a solicitação que gerou o valor")
                      sem exigir uma segunda tela para uma pergunta de um dado.

                      ⚠️ A COLUNA REEMBOLSOS SAIU DAQUI: reembolso é pago por
                      fora, pelo Comprovante de pagamento. Ela ficava "para
                      conferência" sem somar no líquido, e uma coluna de folha
                      que ninguém paga pela folha é o convite a pagar duas
                      vezes. Devolvê-la pede mexer também no `colSpan` acima. */}
                  {/* `motivos` só aqui: a Diárias é a coluna que se confere
                      contra a aba, uma diária por vez. Abrir as duas colunas
                      derivadas encheria a linha de texto de 11px e faria a
                      folha parar de se ler como tabela. */}
                  <CelulaDerivada
                    l={lancamento(l.diarias)}
                    motivos={MOTIVOS_DIARIA}
                    {...celula('diarias', 'num')}
                  />
                  <CelulaDerivada l={lancamento(l.comissoes)} {...celula('comissoes', 'num')} />
                  <td {...celula('descontos', 'num')}>
                    {formatarBRL(l.descontos)}
                    {/* Abre o número quando parte dele veio de falta. Sem isto,
                        o RH vê um desconto que não lançou e não tem como saber
                        de onde saiu sem abrir o módulo de Folgas. */}
                    {l.faltas.dias > 0 && (
                      <span
                        className="fx-falta"
                        title={`${l.faltas.dias} ${l.faltas.dias === 1 ? 'dia' : 'dias'} × ${formatarBRL(valorDoDiaDeFalta(l.base))} por dia = ${formatarBRL(l.faltas.valor)}`}
                      >
                        {l.faltas.dias} {l.faltas.dias === 1 ? 'dia' : 'dias'} de falta ·{' '}
                        {rotuloDosDiasDeFalta(l.faltas.periodos)}
                      </span>
                    )}
                  </td>
                  <td {...celula('liquido', 'num')}>
                    <b>{formatarBRL(l.liquido)}</b>
                  </td>
                  {ehRh && (
                    <td>
                      {l.origem === 'sem_salario' ? (
                        /* Link, e não botão: leva para OUTRO módulo, e o RH
                           precisa poder abrir em outra aba para não perder a
                           folha que está conferindo. `?ficha=` abre a ficha
                           dele — mandar para a lista seria devolver a busca. */
                        <a className="btn-sm btn-ap" href={`/cadastro?ficha=${l.user_id}`}>
                          Completar cadastro
                        </a>
                      ) : (
                        <SmallButton tone="approve" onClick={() => setAjusteAlvo(l)}>
                          Ajustes
                        </SmallButton>
                      )}
                    </td>
                  )}
                </tr>
              ))}
              {/* A linha de totais fica FORA da ordenação — ela é o rodapé da
                  tabela, não uma linha da folha. Mas acompanha o destaque da
                  coluna, senão o tom acabaria uma linha antes do fim. */}
              {folha != null && linhas.length > 0 && (
                <tr style={{ fontWeight: 800 }}>
                  <td {...celula('colaborador')}>
                    Totais
                    {/* Os totais vêm do servidor e são os da FOLHA INTEIRA —
                        não são recalculados sobre o que a busca deixou na tela.
                        Somar só o visível daria um número que não bate com o
                        PDF nem com o fechamento; dizer de quem é o total custa
                        uma linha e não cria uma segunda verdade. */}
                    {filtrando && <span className="fx-falta">da folha inteira</span>}
                  </td>
                  <td {...celula('base', 'num')}>{formatarBRL(folha.totais.base)}</td>
                  <td {...celula('minimo', 'num')}>—</td>
                  <td {...celula('adiantamentos', 'num')}>
                    {formatarBRL(folha.totais.adiantamentos)}
                  </td>
                  <td {...celula('beneficios', 'num')}>{formatarBRL(folha.totais.beneficios)}</td>
                  <td {...celula('diarias', 'num')}>{formatarBRL(folha.totais.diarias ?? 0)}</td>
                  <td {...celula('comissoes', 'num')}>
                    {formatarBRL(folha.totais.comissoes ?? 0)}
                  </td>
                  <td {...celula('descontos', 'num')}>
                    {formatarBRL(folha.totais.descontos)}
                    {folha.totais.faltas > 0 && (
                      <span className="fx-falta">
                        sendo {formatarBRL(folha.totais.faltas)} de faltas
                      </span>
                    )}
                  </td>
                  <td {...celula('liquido', 'num')}>{formatarBRL(folha.totais.liquido)}</td>
                  {ehRh && <td />}
                </tr>
              )}
            </tbody>
          </Table>
        </div>
        <p className="priv-note">
          Líquido = base − adiantamentos − descontos + benefícios + diárias + comissão. O
          reembolso NÃO entra na folha: ele é pago por fora, pelo Comprovante de pagamento. A base
          usa o mínimo garantido quando vigente na competência; senão, o valor mensal da ficha. As
          faltas registradas pelo RH em Folgas &amp; recessos entram nos descontos automaticamente,
          a base ÷ 30 por dia — corrigir a data lá refaz o cálculo aqui. Diárias e comissões
          entram assim que o CFO aprova, na competência da aprovação; reprovar ou corrigir a
          solicitação refaz o número sozinho, porque a folha é recalculada a cada consulta. A coluna
          Comissão vem da planilha importada pelo Financeiro; o campo Comissão do modal de ajustes
          continua existindo, para a correção pontual que a planilha não cobre.
        </p>
      </Block>

      {/* Modal de ajustes (RH) */}
      {descontoAlvoId != null && folha != null && (
        <ModalDescontosDoAdiantamento
          linha={folha.linhas.find((x) => x.user_id === descontoAlvoId) ?? null}
          competencia={competencia}
          fechada={fechada}
          aoFechar={() => setDescontoAlvoId(null)}
          aoMudou={carregar}
          avisar={avisar}
        />
      )}
      {ajusteAlvo != null && (
        <ModalAjustes
          linha={ajusteAlvo}
          competencia={competencia}
          aoFechar={() => setAjusteAlvo(null)}
          aoSalvo={async () => {
            setAjusteAlvo(null)
            avisar('Ajustes da folha salvos.')
            await carregar()
          }}
        />
      )}
    </>
  )
}

/* ─────────────────────── Modal de ajustes da folha ─────────────────────── */

const CAMPOS_AJUSTE: { key: 'va' | 'vt' | 'premio' | 'bonificacao' | 'comissao' | 'outros' | 'descontos_extra'; label: string }[] = [
  { key: 'va', label: 'Vale-alimentação (R$)' },
  { key: 'vt', label: 'Vale-transporte (R$)' },
  { key: 'premio', label: 'Prêmio (R$)' },
  { key: 'bonificacao', label: 'Bonificação (R$)' },
  { key: 'comissao', label: 'Comissão (R$)' },
  { key: 'outros', label: 'Outros benefícios (R$)' },
  { key: 'descontos_extra', label: 'Descontos extra (R$)' },
]

/**
 * DESCONSIDERAR O DESCONTO DE UM ADIANTAMENTO NA FOLHA (0138) — só o RH.
 *
 * O adiantamento não some: continua listado, riscado, com a justificativa, e
 * sai da soma da coluna e do líquido (quem tira da soma é o servidor). Voltar
 * a descontar apaga a decisão. A justificativa é obrigatória: é ela que
 * explica, no mês seguinte, por que aquele dinheiro não voltou.
 *
 * Folha FECHADA não muda — o servidor recusa e a tela já desliga os botões.
 */
function ModalDescontosDoAdiantamento({
  linha,
  competencia,
  fechada,
  aoFechar,
  aoMudou,
  avisar,
}: {
  linha: FolhaLinha | null
  competencia: string
  fechada: boolean
  aoFechar: () => void
  aoMudou: () => Promise<void>
  avisar: (msg: string) => void
}) {
  /** Qual linha está com o formulário aberto, e para quê. */
  const [editando, setEditando] = useState<{ id: string; acao: 'desconsiderar' | 'editar' } | null>(null)
  const [justificativa, setJustificativa] = useState('')
  const [novoValor, setNovoValor] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const l = linha == null ? null : lancamento(linha.adiantamentos)

  async function desconsiderar(id: string) {
    if (justificativa.trim() === '') {
      setErro('Escreva a justificativa para desconsiderar o desconto.')
      return
    }
    setEnviando(true)
    setErro('')
    try {
      await apiFetch(`/api/financeiro/folha/adiantamentos/${id}/desconsiderar`, {
        method: 'POST',
        body: JSON.stringify({ justificativa: justificativa.trim() }),
      })
      setEditando(null)
      setJustificativa('')
      avisar('Desconto desconsiderado: ele não entra mais na soma da folha.')
      await aoMudou()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível desconsiderar o desconto.')
    } finally {
      setEnviando(false)
    }
  }

  async function editarValor(id: string) {
    const valor = Number(novoValor)
    if (!Number.isFinite(valor) || valor <= 0) {
      setErro('Informe o novo valor do desconto, maior que zero.')
      return
    }
    if (justificativa.trim() === '') {
      setErro('Escreva a justificativa para editar o valor do desconto.')
      return
    }
    setEnviando(true)
    setErro('')
    try {
      await apiFetch(`/api/financeiro/folha/adiantamentos/${id}/desconto`, {
        method: 'PUT',
        body: JSON.stringify({ valor, justificativa: justificativa.trim() }),
      })
      setEditando(null)
      setJustificativa('')
      setNovoValor('')
      avisar('Valor do desconto editado: a folha passa a descontar o valor novo.')
      await aoMudou()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível editar o valor do desconto.')
    } finally {
      setEnviando(false)
    }
  }

  function abrirFormulario(id: string, acao: 'desconsiderar' | 'editar') {
    setEditando({ id, acao })
    setJustificativa('')
    setNovoValor('')
    setErro('')
  }

  async function voltarADescontar(id: string) {
    setEnviando(true)
    setErro('')
    try {
      await apiFetch(`/api/financeiro/folha/adiantamentos/${id}/desconsiderar`, { method: 'DELETE' })
      avisar('O adiantamento voltou a ser descontado pelo valor original.')
      await aoMudou()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível voltar a descontar.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Modal
      open
      title="Adiantamentos descontados"
      subtitle={`${linha?.nome ?? '—'} · ${rotuloCompetencia(competencia)} — o adiantamento não muda: muda o quanto esta folha desconta dele.`}
      onClose={aoFechar}
    >
      {fechada && (
        <p className="priv-note" style={{ marginTop: 0 }}>
          Esta folha está fechada. Reabra a folha para mudar algum desconto.
        </p>
      )}
      {l == null || l.itens.length === 0 ? (
        <p className="priv-note">Nenhum adiantamento descontado nesta folha.</p>
      ) : (
        <Table>
          <thead>
            <tr>
              <th>Pago em</th>
              <th>Motivo</th>
              <th>Valor</th>
              <th>Situação</th>
            </tr>
          </thead>
          <tbody>
            {l.itens.map((i) => {
              const pago = dataDoPagamento(i.descricao)
              const desconsiderado = i.desconsiderado
              return (
                <tr key={i.id} className={desconsiderado ? 'fx-detalhe-desconsiderado' : undefined}>
                  <td className="num">{pago != null ? formatarData(pago) : '—'}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    {i.motivo != null ? (MOTIVO_LABEL[i.motivo as MotivoAdiantamento] ?? i.motivo) : '—'}
                  </td>
                  <td className="num">
                    {desconsiderado ? (
                      <s>{formatarBRL(i.valor)}</s>
                    ) : i.editado != null ? (
                      <>
                        <s>{formatarBRL(i.editado.valor_original)}</s>
                        <br />
                        {formatarBRL(i.valor)}
                      </>
                    ) : (
                      formatarBRL(i.valor)
                    )}
                  </td>
                  <td>
                    {editando?.id === i.id ? (
                      <div style={{ display: 'grid', gap: 6, minWidth: 240 }}>
                        {editando.acao === 'editar' && (
                          <InputMoeda
                            id={`novo-valor-${i.id}`}
                            valor={novoValor}
                            placeholder={`Até ${formatarBRL(i.editado?.valor_original ?? i.valor)}`}
                            aoMudar={setNovoValor}
                          />
                        )}
                        <textarea
                          id={`justificativa-${i.id}`}
                          aria-label={
                            editando.acao === 'editar'
                              ? 'Justificativa para editar o valor do desconto'
                              : 'Justificativa para desconsiderar o desconto'
                          }
                          rows={3}
                          placeholder={
                            editando.acao === 'editar'
                              ? 'Por que descontar um valor diferente?'
                              : 'Por que este desconto não deve ser cobrado?'
                          }
                          value={justificativa}
                          onChange={(e) => setJustificativa(e.target.value)}
                          autoFocus={editando.acao === 'desconsiderar'}
                        />
                        <div style={{ display: 'flex', gap: 6 }}>
                          <SmallButton
                            tone={editando.acao === 'editar' ? 'approve' : 'reject'}
                            disabled={enviando}
                            onClick={() =>
                              void (editando.acao === 'editar' ? editarValor(i.id) : desconsiderar(i.id))
                            }
                          >
                            {enviando ? 'Salvando…' : 'Confirmar'}
                          </SmallButton>
                          <SmallButton
                            tone="neutral"
                            disabled={enviando}
                            onClick={() => {
                              setEditando(null)
                              setErro('')
                            }}
                          >
                            Cancelar
                          </SmallButton>
                        </div>
                      </div>
                    ) : i.editado != null ? (
                      <>
                        <Pill variant="rev">Editado</Pill>
                        <div className="fx-detalhe-justificativa">{i.editado.justificativa}</div>
                        <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                          <SmallButton
                            tone="neutral"
                            disabled={fechada || enviando}
                            onClick={() => void voltarADescontar(i.id)}
                          >
                            Voltar ao valor original
                          </SmallButton>
                          <SmallButton
                            tone="neutral"
                            disabled={fechada || enviando}
                            onClick={() => abrirFormulario(i.id, 'editar')}
                          >
                            Editar valor
                          </SmallButton>
                        </div>
                      </>
                    ) : desconsiderado ? (
                      <>
                        <Pill variant="draft">Desconsiderado</Pill>
                        <div className="fx-detalhe-justificativa">{desconsiderado.justificativa}</div>
                        <SmallButton
                          tone="neutral"
                          disabled={fechada || enviando}
                          onClick={() => void voltarADescontar(i.id)}
                          style={{ marginTop: 6 }}
                        >
                          Voltar a descontar
                        </SmallButton>
                      </>
                    ) : (
                      <>
                        <Pill variant="info">Desconta</Pill>
                        <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
                          <SmallButton
                            tone="neutral"
                            disabled={fechada || enviando}
                            onClick={() => abrirFormulario(i.id, 'editar')}
                          >
                            Editar valor
                          </SmallButton>
                          <SmallButton
                            tone="neutral"
                            disabled={fechada || enviando}
                            onClick={() => abrirFormulario(i.id, 'desconsiderar')}
                          >
                            Desconsiderar
                          </SmallButton>
                        </div>
                      </>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </Table>
      )}
      {erro && <p className="login-err" style={{ marginTop: 12 }}>{erro}</p>}
      {l != null && (
        <p className="priv-note">
          Total descontado na folha: <b>{formatarBRL(l.valor)}</b>
        </p>
      )}
    </Modal>
  )
}

function ModalAjustes({
  linha,
  competencia,
  aoFechar,
  aoSalvo,
}: {
  linha: FolhaLinha
  competencia: string
  aoFechar: () => void
  aoSalvo: () => Promise<void>
}) {
  const [valores, setValores] = useState<Record<string, string>>(() => {
    const iniciais: Record<string, string> = {}
    for (const campo of CAMPOS_AJUSTE) {
      const bruto = linha.ajuste?.[campo.key]
      iniciais[campo.key] = bruto == null || Number(bruto) === 0 ? '' : String(bruto)
    }
    return iniciais
  })
  const [obs, setObs] = useState(linha.ajuste?.obs ?? '')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)

  async function salvar() {
    setErro('')
    const body: Record<string, unknown> = { user_id: linha.user_id, competencia }
    for (const campo of CAMPOS_AJUSTE) {
      const num = valores[campo.key] === '' ? 0 : Number(valores[campo.key])
      if (!Number.isFinite(num) || num < 0) {
        setErro(`Valor inválido em "${campo.label}". Informe um número maior ou igual a zero.`)
        return
      }
      body[campo.key] = num
    }
    body.obs = obs.trim() || null
    setEnviando(true)
    try {
      await apiFetch('/api/financeiro/folha/ajustes', {
        method: 'PUT',
        body: JSON.stringify(body),
      })
      await aoSalvo()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível salvar os ajustes.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Modal
      open
      title="Ajustes da folha"
      subtitle={`${linha.nome ?? '—'} · ${rotuloCompetencia(competencia)} — benefícios somam ao líquido; descontos extra subtraem.`}
      onClose={aoFechar}
    >
      <div className="grid">
        {CAMPOS_AJUSTE.map((campo) => (
          <Field key={campo.key} label={campo.label}>
            <input
              type="number"
              step="0.01"
              min={0}
              value={valores[campo.key]}
              onChange={(e) => setValores((v) => ({ ...v, [campo.key]: e.target.value }))}
              placeholder="0,00"
            />
          </Field>
        ))}
      </div>
      <div className="f full" style={{ marginTop: 14 }}>
        <label>Observações</label>
        <textarea
          rows={3}
          placeholder="Contexto dos lançamentos…"
          value={obs}
          onChange={(e) => setObs(e.target.value)}
        />
      </div>
      {erro && (
        <p className="login-err" style={{ marginTop: 12 }}>
          {erro}
        </p>
      )}
      <div style={{ marginTop: 16, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
        <Button variant="sec" onClick={aoFechar}>
          Cancelar
        </Button>
        <Button variant="pri" disabled={enviando} onClick={() => void salvar()}>
          {enviando ? 'Salvando…' : 'Salvar ajustes'}
        </Button>
      </div>
    </Modal>
  )
}
