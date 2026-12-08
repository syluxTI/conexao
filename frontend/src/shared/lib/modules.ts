import type { LucideIcon } from 'lucide-react'
import {
  Award,
  BarChart3,
  Briefcase,
  CalendarDays,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Columns3,
  CreditCard,
  FileText,
  GraduationCap,
  HeartPulse,
  ImagePlus,
  Laptop,
  MessageSquare,
  Newspaper,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  Brain,
  Trophy,
  UserPlus,
} from 'lucide-react'
import type { Funcao, Role, Visao } from './roles'
import { ROLES, isFuncao } from './roles'

export interface ModuleDef {
  id: string
  path: string
  label: string
  description: string
  icon: LucideIcon
  /** Papéis com acesso à rota (usado por RoleRoute e pela sidebar). */
  roles: Role[]
  /**
   * Funções específicas com acesso à rota. Ausente = nenhuma função entra.
   *
   * Campo SEPARADO de `roles`, e não uma união dentro dele, porque `ALL` abaixo
   * é `Role[]` e alimenta onze módulos: uma função que coubesse em `roles`
   * entraria em `ALL` no dia em que alguém a acrescentasse a `ROLES`, e abriria
   * os onze de uma vez sem que nada ficasse vermelho. Aqui ela só aparece onde
   * foi digitada — dois lugares, e há teste contando quais.
   */
  funcoes?: Funcao[]
  /** Rótulo do grupo na sidebar. */
  group: string
  /**
   * Fora da BARRA LATERAL, sem sair do registro.
   *
   * O módulo continua com rota, com gate de papel e com `funcoes` — só não
   * ganha uma linha no menu. É o que separa "este assunto não se alcança pelo
   * menu" de "este assunto não existe": `destaques` é o gate das abas que hoje
   * moram dentro de Folgas, e `documentos` ainda responde em `/documentos` para
   * quem tem o endereço guardado. Apagá-los daqui levaria o gate junto.
   */
  ocultoNaSidebar?: boolean
}

const ALL: Role[] = [...ROLES]

/** O gate único: vale para a sidebar e para o `RoleRoute`. */
export function moduloVisivel(modulo: ModuleDef, visao: Visao | null | undefined): boolean {
  if (visao == null) return false
  return isFuncao(visao)
    ? (modulo.funcoes?.includes(visao) ?? false)
    : modulo.roles.includes(visao)
}

/**
 * Registro central dos módulos do portal.
 * A sidebar, o roteador e as páginas placeholder derivam tudo daqui.
 * Ajuste `roles` conforme cada módulo for implementado.
 */
export const MODULES: ModuleDef[] = [
  {
    id: 'denuncia',
    path: '/denuncia',
    label: 'Canal de denúncia',
    description:
      'Canal seguro e anônimo para relatar condutas inadequadas. Nenhum dado de identificação é vinculado ao relato.',
    icon: ShieldAlert,
    roles: ALL,
    group: 'Conformidade',
  },
  {
    id: 'compliance',
    path: '/compliance',
    label: 'Compliance',
    description:
      'Código de conduta, políticas internas e trilha de aceite com valor jurídico (quem, quando e qual versão).',
    icon: ShieldCheck,
    roles: ALL,
    group: 'Conformidade',
  },
  {
    id: 'documentos',
    path: '/documentos',
    label: 'Documentos',
    description:
      'Cofre de documentos institucionais. Acesso restrito ao RH e C-Level.',
    icon: FileText,
    roles: ['rh', 'cfo'],
    group: 'Conformidade',
    // Fora do menu por pedido (11/10/2026). A rota continua de pé para quem
    // tem o endereço guardado; nada no portal aponta mais para cá.
    ocultoNaSidebar: true,
  },
  {
    id: 'cadastro',
    path: '/cadastro',
    label: 'Cadastro',
    description:
      'Gestão de prestadores: cadastro, ativos, desligados, turnover e documentos. Acesso restrito ao RH e C-Level.',
    icon: UserPlus,
    roles: ['rh', 'cfo'],
    // O financeiro entra só na aba "Prestadores cadastrados", em leitura, e com
    // a ficha recortada aos três blocos de pagamento — quem faz o recorte é a
    // `fichas_do_financeiro()` da 0053, no banco, não a tela.
    funcoes: ['financeiro'],
    group: 'Pessoas',
  },
  {
    id: 'equipamentos',
    path: '/equipamentos',
    label: 'Controle de equipamentos',
    description:
      'O que cada pessoa recebeu na entrada e devolveu na saída, com termo de entrega. Acesso restrito ao RH, C-Level e Financeiro.',
    icon: Laptop,
    // Os três registram entrega e devolução (0109). A função CFO fica de fora:
    // o pedido foi "visível apenas para C-Level, RH e Financeiro".
    roles: ['rh', 'cfo'],
    funcoes: ['financeiro'],
    group: 'Pessoas',
  },
  {
    id: 'people',
    path: '/people',
    label: 'People Analytics',
    description:
      'Relatório consolidado de RH para a liderança: headcount, turnover, custo, recrutamento e desenvolvimento.',
    icon: BarChart3,
    // Só RH e C-Level, como no original (`data-roles="rh,cfo"`). O relatório é
    // da empresa inteira; o líder acompanha o time dele pelos módulos próprios.
    roles: ['rh', 'cfo'],
    group: 'Pessoas',
  },
  {
    id: 'cultura',
    path: '/cultura',
    label: 'Cultura organizacional',
    description:
      'Missão, visão e valores, documentos institucionais, o organograma da empresa e os destaques do mês.',
    icon: Sparkles,
    roles: ALL,
    group: 'Pessoas',
  },
  {
    id: 'criativos',
    path: '/criativos',
    label: 'Criativos',
    description:
      'Artes de RH no padrão visual da BRL: boas-vindas, aniversariantes e ascensão para baixar e publicar.',
    icon: ImagePlus,
    roles: ['rh'],
    group: 'Pessoas',
  },
  {
    id: 'blog',
    path: '/blog',
    label: 'Blog RH',
    description:
      'Comunicados, novidades e conteúdos do RH. Todo o time lê e reage; a publicação é do RH.',
    icon: Newspaper,
    roles: ALL,
    group: 'Pessoas',
  },
  {
    id: 'feedback-pdi',
    path: '/feedback-pdi',
    label: 'Feedback & PDI',
    description:
      'Ciclos de feedback 1:1 e Plano de Desenvolvimento Individual. Cada colaborador vê apenas o próprio PDI.',
    icon: MessageSquare,
    roles: ALL,
    group: 'Pessoas',
  },
  {
    id: 'destaques',
    path: '/destaques',
    label: 'Destaques do mês',
    description:
      'Reconhecimento mensal: o líder elege o funcionário do mês e a gestão pede as premiações.',
    icon: Award,
    roles: ['lider', 'rh', 'cfo'],
    // O ACESSO DO CFO entra aqui — é o segundo módulo dele, e o único fora do
    // Financeiro. Não bastou abrir o gate: medido em Postgres, ele lia ZERO
    // destaques e UM perfil (o dele), então a tela viria vazia. A 0069 é que o
    // faz enxergar, e a rota de premiações ganhou guarda própria para ele.
    // Reembolso e diária continuam FORA do alcance dele de propósito: quem
    // assina a aprovação não abre a solicitação que vai assinar.
    //
    // O Financeiro entra junto: tem os mesmos acessos do CFO (0101), e a
    // policy de `destaques` o conhece desde então.
    funcoes: ['aprovador_financeiro', 'financeiro'],
    group: 'Pessoas',
    /*
     * FORA DO MENU DESDE 11/10/2026 — as duas abas dele foram para dentro de
     * outras telas, por pedido: Destaques em Folgas & recessos, e Premiações
     * no Financeiro (desde 28/10/2026).
     *
     * O registro FICA, e é ele que continua respondendo "quem pode
     * reconhecer alguém": o gate das duas abas é este `roles`/`funcoes`,
     * lido por `alcancaModulo('destaques', …)` nas duas páginas. As duas são
     * `roles: ALL`, então sem este gate a tela de premiação apareceria para
     * todo colaborador — e o backend recusaria o pedido depois do formulário
     * inteiro preenchido.
     */
    ocultoNaSidebar: true,
  },
  {
    id: 'financeiro',
    path: '/financeiro',
    label: 'Financeiro',
    description:
      'Holerites, adiantamentos, premiações e informações financeiras individuais — dados confidenciais, visíveis só ao próprio colaborador e ao RH/C-Level.',
    icon: CreditCard,
    roles: ALL,
    // `financeiro`: a folha em somente leitura, e tudo o que o CFO faz aqui —
    // assinar as solicitações e decidir adiantamento. Tem os mesmos acessos do
    // CFO desde a 0101.
    //
    // `aprovador_financeiro` (o CFO): este é o ÚNICO módulo do acesso dele, e é
    // de propósito — o acesso existe para uma coisa só, assinar as solicitações
    // que aguardam decisão. O acesso ao resto do portal continua vindo do papel.
    //
    // `aprovador_cro` (o CRO, 0099): idem — a etapa dele é a aba Diárias, e a
    // tela já abre nela. Folgas e Destaques NÃO entram: ele não decide ausência
    // nem assina premiação.
    funcoes: ['financeiro', 'aprovador_financeiro', 'aprovador_cro'],
    group: 'Financeiro',
  },
  {
    id: 'folgas',
    path: '/folgas',
    label: 'Folgas & recessos',
    description:
      'Solicitação e aprovação de folgas, recessos e liberações, com calendário do time.',
    icon: CalendarDays,
    roles: ALL,
    // O TERCEIRO MÓDULO UNIVERSAL QUE TAMBÉM ABRE PARA A FUNÇÃO — e o único
    // cujo `roles` já era `ALL`.
    //
    // Sem esta linha o financeiro chegava na tela de "Acesso restrito", e não
    // na tabela de aprovações: `moduloVisivel` é o gate do `RoleRoute`, e sob a
    // visão de uma FUNÇÃO ele só olha `funcoes`. Que o papel da pessoa alcance
    // o módulo não ajuda ali — a visão da função SUBSTITUI o papel, é o que a
    // prévia do RH mostra e o que um link `?acesso=financeiro` produz.
    //
    // Foi o que faltou depois de a regra de `decisao.ts` já deixar o financeiro
    // decidir e de a 0078 já deixá-lo LER as ausências: as duas metades certas
    // atrás de uma porta fechada.
    funcoes: ['financeiro', 'aprovador_financeiro'],
    group: 'Pessoas',
  },
  {
    id: 'ponto',
    path: '/ponto',
    label: 'Ponto eletrônico',
    description:
      'Registro de jornada dos colaboradores CLT (prestadores PJ não batem ponto).',
    icon: Clock,
    roles: ['rh', 'cfo'],
    group: 'Pessoas',
  },
  {
    id: 'vagas',
    path: '/vagas',
    label: 'Vagas',
    description:
      'Recrutamento e seleção: publicação de vagas e candidaturas. Acesso restrito à gestão.',
    icon: Briefcase,
    roles: ['lider', 'rh', 'cfo'],
    group: 'Pessoas',
  },
  {
    id: 'jd',
    path: '/job-description',
    label: 'Job Description',
    description:
      'Descrições de cargo: missão, metas por nível, requisitos e perfil. Acesso restrito ao RH e C-Level.',
    icon: ScrollText,
    roles: ['rh', 'cfo'],
    group: 'Pessoas',
  },
  {
    id: 'kanban',
    path: '/kanban',
    label: 'Kanban',
    description:
      'Quadro de controle de demandas do RH: colunas e cartões editáveis, com data de vencimento. Assunto exclusivo do RH.',
    icon: Columns3,
    // Só o RH — "assunto exclusivo do RH" (0116). Nem o C-Level entra.
    roles: ['rh'],
    group: 'Pessoas',
  },
  {
    id: 'checklist',
    path: '/checklist',
    label: 'Checklist',
    description:
      'Checklists operacionais do RH: modelos de admissão e demissão, responsável por checklist, marcação dos itens e impressão. Assunto exclusivo do RH.',
    icon: ClipboardCheck,
    // Só o RH — "assunto exclusivo do RH" (0121), como o Kanban. Nem o C-Level entra.
    roles: ['rh'],
    group: 'Pessoas',
  },
  {
    id: 'nr1',
    path: '/nr1',
    label: 'NR-1 · Saúde psicossocial',
    description:
      'Avaliação de riscos psicossociais (NR-1). Respostas 100% anônimas — o RH acessa apenas agregados por setor.',
    icon: HeartPulse,
    roles: ALL,
    group: 'Saúde & bem-estar',
  },
  {
    id: 'pesquisas',
    path: '/pesquisas',
    label: 'Pesquisas',
    description:
      'Pesquisas internas de clima, eNPS e feedback. O RH monta o questionário, apura e lê os resultados. Assunto exclusivo do RH.',
    icon: ClipboardList,
    /*
     * Quem responde recebe o link por e-mail ("Link de formulário") e cai em
     * `/formulario/:id`, que fica FORA de `MODULES` de propósito: não é um
     * assunto da barra lateral, e o gate dela é o público-alvo da pesquisa, não
     * o papel. Pôr a rota aqui esconderia o formulário de todo mundo que não é
     * RH — isto é, de quem ele existe para alcançar.
     */
    roles: ['rh'],
    group: 'Saúde & bem-estar',
  },
  {
    id: 'plano-saude',
    path: '/plano-saude',
    label: 'Plano de saúde',
    description:
      'Informações do plano de saúde, carteirinhas e dependentes. Dados de saúde tratados como sensíveis (LGPD).',
    icon: Stethoscope,
    roles: ALL,
    group: 'Saúde & bem-estar',
  },
  {
    id: 'testes',
    path: '/testes',
    label: 'Testes comportamentais',
    description:
      'Perfil, DISC, 16 Tipos e IE. Você responde; o RH analisa e o compilado alimenta o PDI.',
    icon: Brain,
    roles: ALL,
    group: 'Pessoas',
  },
  {
    id: 'tempo-de-casa',
    path: '/tempo-de-casa',
    label: 'Tempo de casa',
    description:
      'Coleção Seleta do Legado: o programa de reconhecimento por tempo de casa e o painel de cronograma com a trajetória de todo o quadro.',
    icon: Trophy,
    roles: ['rh'],
    group: 'Pessoas',
  },
  {
    id: 'treinamentos',
    path: '/treinamentos',
    label: 'Treinamentos',
    description: 'Trilhas de treinamento, materiais e acompanhamento de conclusão.',
    icon: GraduationCap,
    roles: ALL,
    group: 'Pessoas',
  },
]

/** Grupos na ordem de exibição da sidebar. */
/**
 * Os módulos que um ACESSO alcança, na ordem em que foram registrados.
 *
 * Lista PLANA, sem passar por `MODULE_GROUPS`: na sidebar eles vivem numa seção
 * própria ("Acesso adicional"), e essa seção É o grupo deles. Espalhá-los pelos
 * grupos normais misturaria o que a pessoa alcança pelo papel com o que ela
 * alcança pelo acesso — que é justamente a distinção que a seção existe para
 * mostrar.
 */
export function modulosDaFuncao(funcao: Funcao | null | undefined): ModuleDef[] {
  if (funcao == null) return []
  return MODULES.filter((m) => m.funcoes?.includes(funcao) ?? false)
}

export const MODULE_GROUPS = ['Pessoas', 'Saúde & bem-estar', 'Conformidade', 'Financeiro']

/**
 * A VISÃO QUE ALCANÇA o módulo `id`: o papel quando ele basta, a função quando é
 * ela que abre a porta, `null` quando ninguém alcança.
 *
 * Existe para quem precisa do gate de um módulo estando DENTRO de outro — a
 * aba Destaques mora em Folgas e a de Premiações no Financeiro, e ali
 * `moduloVisivel(destaques, visao)` sozinho mente duas vezes:
 *
 *   ESCONDE DE QUEM ALCANÇA. Folgas é `roles: ALL`, então o papel alcança a tela
 *   primeiro e `resolverVisao` devolve SEMPRE o papel: quem tem função entra
 *   como 'colaborador', e as abas sumiriam justamente para o acesso que existe
 *   para abri-las.
 *
 *   E DESENHA A TELA ERRADA. O painel de Destaques decide por visão quem indica,
 *   quem lê o consolidado e o que o crachá diz. Lida só em `role`, a função
 *   viraria 'colaborador' e o CFO veria as duas abas VAZIAS — sem formulário,
 *   sem consolidado e com "Visão do RH" escrito em cima. Por isso a função não
 *   volta como um booleano: volta como a visão que a tela deve usar.
 *
 * A ORDEM É A DE `resolverVisao` — papel antes de função, porque acesso só abre,
 * nunca fecha. Um RH que também tem a função do financeiro continua sendo RH
 * aqui, e é o que o crachá tem de dizer.
 *
 * `visao` pode ser ela mesma uma função: a prévia do RH a troca de propósito, e
 * é assim que ele confere o que concedeu.
 */
export function visaoQueAlcanca(
  id: string,
  visao: Visao | null | undefined,
  funcao: Funcao | null | undefined,
): Visao | null {
  const modulo = MODULES.find((m) => m.id === id)
  if (modulo == null) return null
  if (moduloVisivel(modulo, visao)) return visao ?? null
  if (moduloVisivel(modulo, funcao)) return funcao ?? null
  return null
}

/** Se a pessoa alcança o módulo `id`, de qualquer um dos dois caminhos. */
export function alcancaModulo(
  id: string,
  visao: Visao | null | undefined,
  funcao: Funcao | null | undefined,
): boolean {
  return visaoQueAlcanca(id, visao, funcao) != null
}

export function findModuleByPath(pathname: string): ModuleDef | undefined {
  return MODULES.find((m) => pathname === m.path || pathname.startsWith(m.path + '/'))
}
