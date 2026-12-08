/**
 * Tipos e conteúdo estático do módulo Cultura organizacional.
 * `Documento` espelha a tabela genérica `documentos` (categoria 'cultura');
 * O organograma vem de GET /api/cultura/organograma como lista de pessoas.
 * Os textos institucionais foram copiados do protótipo (template.html).
 */

import type { PessoaOrganograma } from './organograma'

export interface Documento {
  id: string
  titulo: string
  descricao: string | null
  categoria: string
  chave: string | null
  arquivo_path: string | null
  arquivo_nome: string | null
  ordem: number
  criado_por: string | null
  created_at: string
}

/**
 * Slots FIXOS dos documentos institucionais (abas dedicadas da página).
 * `chave` casa com `documentos.chave` (seed da migration 0015); `label` é o
 * rótulo CURTO da aba — o título completo vem do registro no banco.
 */
export const DOCS_CULTURA = [
  { chave: 'manual_cultura', label: 'Manual de Cultura' },
  { chave: 'manual_colaborador', label: 'Manual do Colaborador' },
  { chave: 'codigo_etica', label: 'Código de Ética' },
  { chave: 'pagamento_eventos', label: 'Pagamento em Eventos' },
  { chave: 'governanca_rh', label: 'Governança RH' },
] as const

/** Chave de um dos 5 slots de documento (também é o id da aba). */
export type DocChave = (typeof DOCS_CULTURA)[number]['chave']

/**
 * O organograma agora vem como LISTA, não como árvore: o agrupamento por setor
 * (o desenho do original) mora em `organograma.ts`, como função pura.
 */
export type { PessoaOrganograma } from './organograma'

/* ── Onboarding (trilhas + seções) ───────────────────────────────────────── */

export type TipoSecao = 'capa' | 'texto' | 'lista' | 'time'

/** Trilha de onboarding — espelha `onboarding_trilhas`. */
export interface Trilha {
  id: string
  nome: string
  setor: string | null
  ordem: number
  criado_por: string | null
  created_at: string
}

/** Seção ordenada da trilha — espelha `onboarding_secoes`. */
export interface Secao {
  id: string
  trilha_id: string
  tipo: TipoSecao
  titulo: string | null
  texto: string | null
  ordem: number
}

/** Rótulos pt-BR dos tipos de seção (select do construtor e leitura). */
export const TIPO_SECAO_LABEL: Record<TipoSecao, string> = {
  capa: 'Capa (destaque)',
  texto: 'Texto (parágrafos)',
  lista: 'Lista (um item por linha)',
  time: 'Time (cards da equipe)',
}

/**
 * Membro da equipe — recorte público de GET /api/cultura/equipe.
 *
 * `fotoUrl` já vem ASSINADA pelo backend e vale poucos minutos: o bucket das
 * fotos de rosto é privado, então não há como a tela montar essa URL sozinha.
 * `null` é o caso comum — a maioria das fichas ainda não tem foto —, e quem
 * desenha o card resolve isso com as iniciais.
 */
export interface MembroEquipe {
  nome: string | null
  cargo: string | null
  setor: string | null
  fotoUrl: string | null
}

/**
 * Iniciais para o lugar da foto: 'Ana Maria Souza' → 'AS'.
 *
 * Cópia local, como a do módulo Blog (`blog/lib.ts`): seis linhas duplicadas
 * valem mais que um import atravessando módulos — e esta também ganha teste,
 * pelos cards do time.
 */
export function iniciaisDoNome(nome: string | null | undefined): string {
  const partes = (nome ?? '').trim().split(/\s+/).filter(Boolean)
  if (partes.length === 0) return '?'
  const primeira = partes[0][0] ?? ''
  const ultima = partes.length > 1 ? (partes[partes.length - 1][0] ?? '') : ''
  return (primeira + ultima).toUpperCase()
}

/* ── Squads (identidade dos times) ───────────────────────────────────────── */

/**
 * Identidade de uma squad — espelha `squads`. Quem faz parte dela não é coluna:
 * sai de `integrantesDaSquad` (a escolha do RH, ou o setor).
 */
export interface Squad {
  id: string
  setor: string
  nome: string
  slogan: string | null
  cor: string | null
  missao: string | null
  valores: string | null
  postura: string | null
  dna: string | null
  grito: string | null
  lider: string | null
  /** A PESSOA que lidera (0098): é ela quem vê o time da squad. `lider` é o nome. */
  lider_id?: string | null
  vice: string | null
  bandeira_path: string | null
  ordem: number
  criado_por: string | null
  created_at: string
}

/* ── Conteúdo estático da aba Cultura (copiado do protótipo) ─────────────── */

export const CULTURA_HERO = {
  lead: 'Acreditamos que toda empresa próspera se torna um ambiente onde pessoas, famílias e sonhos também prosperam.',
  sub: 'Somos uma escola de negócios prática e direta. Formamos empresários que querem crescer com inteligência, estrutura e método. Nosso foco está em resultado, cultura e legado.',
}

export const CULTURA_MISSAO =
  'Capacitar líderes com estratégias modernas e aplicáveis, alinhadas às necessidades reais do mercado, ajudando-os a alcançar resultados excepcionais.'

export const CULTURA_VISAO =
  'Formar uma comunidade de profissionais e empresários que apliquem o conhecimento adquirido para transformar suas vidas, negócios e setores de atuação.'

export const CULTURA_VALORES = [
  'Educação',
  'Transparência',
  'Comprometimento',
  'Lealdade',
  'Protagonismo: quem vê, resolve',
  'Trabalho em equipe é inegociável',
]

export const CULTURA_GUIA = [
  'Valorização de pessoas',
  'Transparência e ética',
  'Meritocracia e desenvolvimento contínuo',
  'Equilíbrio entre resultados e bem-estar',
]

/** '2026-07-24' (ou ISO com hora) → '24/07/2026' (sem passar por Date, evita fuso). */
export function formatarData(iso: string | null | undefined): string {
  if (!iso) return '—'
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

/* ─────────────────────── Projeto de Squads por Setor ────────────────────── */

export interface SecaoProjeto {
  numero: number
  titulo: string
  paragrafos?: string[]
  itens?: string[]
}

/**
 * As 14 seções do projeto de squads, portadas do protótipo.
 *
 * Ficam em constante e não no banco porque são o TEXTO DO PROJETO, não dado
 * operacional: mudam quando o RH revisa o documento, não no dia a dia, e não há
 * tela para editá-las. Se um dia virar conteúdo editável, vira tabela.
 */
export const PROJETO_SQUADS: SecaoProjeto[] = [
  {
    numero: 1,
    titulo: 'Apresentação',
    paragrafos: [
      'Fortalecer a cultura organizacional, aumentar o engajamento e melhorar a produtividade por meio de equipes organizadas por setor. Cada squad desenvolve sua identidade, trabalha de forma colaborativa e busca resultados alinhados à estratégia da empresa.',
    ],
  },
  {
    numero: 2,
    titulo: 'Objetivos',
    paragrafos: [
      'Geral: desenvolver equipes de alta performance, com integração, pertencimento, disciplina e foco em resultados.',
    ],
    itens: [
      'Melhorar a comunicação',
      'Estimular o trabalho em equipe',
      'Desenvolver liderança',
      'Incentivar criatividade e inovação',
      'Promover responsabilidade e comprometimento',
      'Aumentar a produtividade',
      'Fortalecer a cultura',
    ],
  },
  {
    numero: 3,
    titulo: 'Estrutura',
    paragrafos: [
      'Cada setor é uma squad e deve ter: nome, bandeira oficial, missão, valores, postura, DNA e grito de guerra.',
    ],
  },
  {
    numero: 4,
    titulo: 'Identidade',
    paragrafos: [
      'O nome representa a equipe (Alpha, Impacto, Elite, Fênix, Foco…). A bandeira leva nome, cores, símbolo ou mascote e slogan.',
      'Definir também missão, valores, postura, DNA (a frase-essência) e grito de guerra.',
    ],
  },
  {
    numero: 5,
    titulo: 'Organização',
    paragrafos: [
      'Líder, vice-líder (opcional) e integrantes. O líder distribui atividades, organiza reuniões, acompanha metas, resolve conflitos e apresenta resultados.',
    ],
  },
  {
    numero: 6,
    titulo: 'Reuniões',
    itens: [
      'Diária (quando necessário): até 15 min, alinhamento',
      'Semanal: metas, dificuldades, planejamento',
      'Mensal: indicadores, reconhecimento, melhorias',
    ],
  },
  {
    numero: 7,
    titulo: 'Comunicação',
    paragrafos: [
      'Canais oficiais, comunicação respeitosa, compartilhamento das informações importantes e registro das decisões.',
    ],
  },
  {
    numero: 8,
    titulo: 'Indicadores',
    paragrafos: [
      'Produtividade, qualidade, cumprimento de metas, redução de retrabalho, organização, inovação, trabalho em equipe, pontualidade e participação, além de metas cumpridas, participação em treinamentos e feedbacks registrados do setor.',
    ],
  },
  {
    numero: 9,
    titulo: 'Avaliação',
    paragrafos: [
      'Colaboradores avaliados por comprometimento, disciplina, trabalho em equipe, iniciativa, responsabilidade e resultados.',
    ],
  },
  {
    numero: 10,
    titulo: 'Reconhecimento',
    paragrafos: [
      'Mensal: Squad Destaque por desempenho, produtividade, inovação, organização, espírito de equipe e metas. Receberá troféu e brindes.',
    ],
  },
  {
    numero: 11,
    titulo: 'Normas gerais',
    paragrafos: [
      'Respeitar colegas, cumprir horários, manter postura profissional, cuidar dos materiais, seguir processos, agir com ética, preservar informações confidenciais e representar bem a squad.',
    ],
  },
  {
    numero: 12,
    titulo: 'Cultura',
    paragrafos: [
      'Cooperação, confiança, respeito, comunicação, inovação, excelência, responsabilidade e desenvolvimento contínuo. Cada colaborador é corresponsável pelo sucesso da squad.',
    ],
  },
  {
    numero: 13,
    titulo: 'Implantação',
    itens: [
      'Criação das squads',
      'Escolha dos líderes',
      'Criação da identidade',
      'Apresentação oficial',
      'Início das atividades',
      'Avaliações mensais',
    ],
  },
  {
    numero: 14,
    titulo: 'Considerações finais',
    paragrafos: [
      'O projeto transforma cada setor em uma equipe organizada e alinhada à estratégia, fortalecendo a cultura, o protagonismo e o reconhecimento do desempenho coletivo. O sucesso depende do comprometimento de todos.',
    ],
  },
]

/**
 * Prazo da avaliação mensal das squads: o último dia ÚTIL do mês da data
 * recebida, em 'AAAA-MM-DD'. Mesma regra do fechamento dos destaques.
 */
export function prazoDaAvaliacao(hoje: Date): string {
  const d = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0)
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() - 1)
  const mes = String(d.getMonth() + 1).padStart(2, '0')
  const dia = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mes}-${dia}`
}

/* ─────────────────── Avaliação mensal da squad (0038) ──────────────────── */

/**
 * Os nove indicadores, NA ORDEM em que as notas são gravadas em
 * `squad_avaliacoes.notas`. Mexer na ordem aqui reescreve o significado de toda
 * avaliação já gravada — para trocar um rótulo, troque o texto, nunca a posição.
 */
export const INDICADORES_SQUAD = [
  'Produtividade',
  'Qualidade',
  'Cumprimento de metas',
  'Organização',
  'Inovação',
  'Trabalho em equipe',
  'Pontualidade',
  'Participação',
  'Redução de retrabalho',
] as const

const MESES_EXTENSO = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro',
]

/** 'Julho de 2026' — o rótulo do mês no banner da avaliação. */
export function mesPorExtenso(date: Date): string {
  return `${MESES_EXTENSO[date.getMonth()]} de ${date.getFullYear()}`
}

/** Hoje (ou a data dada) → 'AAAA-MM-01', a competência do mês de referência. */
export function competenciaDoMes(date: Date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`
}

export interface AvaliacaoSquad {
  id: string
  squad_id: string
  competencia: string
  notas: number[]
  destaque: string | null
  conquistas: string | null
  dificuldades: string | null
  created_at: string
  updated_at: string
}

/**
 * Média das notas, com uma casa. `null` quando não há avaliação — e não zero:
 * "ainda não avaliada" não é "tirou zero", e a diferença decide se a squad
 * entra ou não na disputa do destaque do mês.
 */
export function mediaDaAvaliacao(notas: number[] | null | undefined): number | null {
  if (notas == null || notas.length === 0) return null
  return Math.round((notas.reduce((a, b) => a + b, 0) / notas.length) * 10) / 10
}

/**
 * 'AAAA-MM-01' → 'Agosto de 2026'.
 *
 * A conversão é por `split`, NÃO por `new Date(competencia)`: o construtor lê
 * 'AAAA-MM-DD' como UTC, e no fuso do Brasil o dia 1º às 00:00Z é o último dia
 * do mês ANTERIOR. A avaliação de março apareceria como fevereiro.
 */
export function rotuloDaCompetencia(competencia: string): string {
  const [ano, mes] = competencia.split('-')
  const i = Number(mes) - 1
  if (ano == null || Number.isNaN(i) || MESES_EXTENSO[i] == null) return competencia
  return `${MESES_EXTENSO[i]} de ${ano}`
}

/** As avaliações da squad, da mais recente para a mais antiga. */
export function historicoDeAvaliacoes(
  avaliacoes: AvaliacaoSquad[] | null | undefined,
): AvaliacaoSquad[] {
  return [...(avaliacoes ?? [])].sort((a, b) => b.competencia.localeCompare(a.competencia))
}

/**
 * Campos como valores e postura são textos multilinha — um item por linha, como
 * o RH digitou. Viram chips na tela.
 */
export function itensDeLinha(texto: string | null | undefined): string[] {
  return (texto ?? '')
    .split(/\n+/)
    .map((x) => x.trim())
    .filter(Boolean)
}

/** A squad de maior média no mês. Quem não foi avaliada não concorre. */
export function squadDestaqueDoMes(
  squads: { nome: string; notas: number[] | null | undefined }[],
): { nome: string; media: number } | null {
  const avaliadas = squads
    .map((s) => ({ nome: s.nome, media: mediaDaAvaliacao(s.notas) }))
    .filter((s): s is { nome: string; media: number } => s.media != null)
  if (avaliadas.length === 0) return null
  return avaliadas.reduce((melhor, s) => (s.media > melhor.media ? s : melhor))
}

/* ────────────────── Quais setores viram card na aba Squads ─────────────── */

/**
 * Os setores que têm squad — a mesma lista do original (`SQUAD_LIST`).
 *
 * A aba derivava um card de CADA setor encontrado no Cadastro, e por isso
 * "Diretoria" e "Pedagógico" apareciam como "squad a definir". Não é o desenho
 * do protótipo: lá a lista é fixa, e área de liderança e apoio simplesmente não
 * entra na divisão por squads.
 *
 * Para incluir um setor novo, acrescente-o aqui.
 */
export const SETORES_COM_SQUAD = [
  'RH',
  'Comercial',
  'Financeiro',
  'TI',
  'Consultoria',
  'Customer Success',
  'Marketing',
] as const

/** 'Customer Success ' e 'customer success' são o mesmo setor. */
function chaveDoSetor(setor: string | null | undefined): string {
  return (setor ?? '').trim().toLocaleLowerCase('pt-BR')
}

/** 'customer success' → 'Customer Success'. Nulo se o setor não tem squad. */
function setorDaLista(bruto: string | null | undefined): string | null {
  const chave = chaveDoSetor(bruto)
  return SETORES_COM_SQUAD.find((s) => chaveDoSetor(s) === chave) ?? null
}

/* ─────────────────────── Integrantes da squad (0088) ────────────────────── */

/** O mínimo de uma pessoa que a aba Squads usa: quem é e de que setor. */
export interface PessoaDaSquad {
  id: string
  setor: string | null
}

/**
 * Quem o RH escolheu para cada squad: squad_id → user_ids, lidos de
 * `squad_integrantes` (0088). Squad que não está no mapa segue o setor.
 */
export type EscolhidosPorSquad = ReadonlyMap<string, ReadonlySet<string>>

/**
 * Os integrantes EFETIVOS da squad, na ordem de `pessoas`.
 *
 * Com escolha do RH, são os escolhidos — de qualquer setor. Sem escolha, é o
 * setor da squad no Cadastro, como sempre foi: quem entra no setor entra na
 * squad sozinho, e quem sai, sai.
 *
 * `pessoas` é a equipe ATIVA (o organograma já vem sem os desligados), e é por
 * ela que o escolhido desligado some: a linha dele continua em
 * `squad_integrantes`, mas não há pessoa com aquele id para mostrar.
 *
 * Conjunto VAZIO vale o mesmo que não ter escolha. É assim que o banco guarda
 * "segue o setor" — squad sem linha em `squad_integrantes` —, e por isso o
 * backend recusa gravar uma escolha sem ninguém.
 */
export function integrantesDaSquad<P extends PessoaDaSquad>(
  squad: Pick<Squad, 'setor'>,
  pessoas: readonly P[],
  escolhidos: ReadonlySet<string> | undefined,
): P[] {
  if (escolhidos != null && escolhidos.size > 0) {
    return pessoas.filter((p) => escolhidos.has(p.id))
  }
  const setor = chaveDoSetor(squad.setor)
  // Sem setor não há "todo o setor": a squad nova, com o campo ainda em
  // branco, juntaria todo mundo que está sem setor na ficha.
  if (setor === '') return []
  return pessoas.filter((p) => chaveDoSetor(p.setor) === setor)
}

/**
 * Em que squad cada pessoa está hoje: user_id → nomes das squads.
 *
 * É a dica do campo de escolha: quem monta uma squad com gente de outro setor
 * precisa ver quem já está em outra. Estar em duas não é proibido — o projeto
 * não diz isso em lugar nenhum —, só não pode acontecer sem ninguém perceber.
 * A regra é a de `integrantesDaSquad`, então a dica nunca discorda do card.
 */
export function squadsDeCadaPessoa(
  squads: readonly Squad[],
  pessoas: readonly PessoaDaSquad[],
  escolhidos: EscolhidosPorSquad,
): Map<string, string[]> {
  const mapa = new Map<string, string[]>()
  for (const s of squads) {
    for (const p of integrantesDaSquad(s, pessoas, escolhidos.get(s.id))) {
      mapa.set(p.id, [...(mapa.get(p.id) ?? []), s.nome])
    }
  }
  return mapa
}

/**
 * Chave de BUSCA: sem acento e sem caixa — quem digita "jose" procura o José.
 * Cópia da do Cadastro (`cadastro/lib.ts`), pelo mesmo motivo do
 * `iniciaisDoNome` acima: cinco linhas não justificam um import entre módulos.
 */
function paraBusca(texto: string | null | undefined): string {
  return (texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLocaleLowerCase('pt-BR')
}

/**
 * A lista do campo de escolha: quem é do setor da squad primeiro — é de lá que
 * sai quase todo integrante — e o resto depois, cada grupo na ordem que veio
 * (por nome, do organograma). A ordem NÃO depende de quem está marcado: se
 * dependesse, a linha pularia de lugar debaixo do clique.
 *
 * A busca olha nome, cargo e setor, que é o que a linha mostra, e exige cada
 * palavra digitada, em qualquer ordem — como a busca do Cadastro.
 */
export function pessoasParaEscolher(
  pessoas: readonly PessoaOrganograma[],
  setor: string,
  termo: string,
): PessoaOrganograma[] {
  const palavras = paraBusca(termo).split(/\s+/).filter((x) => x !== '')
  const chave = chaveDoSetor(setor)
  const doSetor: PessoaOrganograma[] = []
  const resto: PessoaOrganograma[] = []
  for (const p of pessoas) {
    const alvo = `${paraBusca(p.nome)} ${paraBusca(p.cargo)} ${paraBusca(p.setor)}`
    if (!palavras.every((palavra) => alvo.includes(palavra))) continue
    if (chave !== '' && chaveDoSetor(p.setor) === chave) doSetor.push(p)
    else resto.push(p)
  }
  return [...doSetor, ...resto]
}

export interface SetorDeSquad {
  rotulo: string
  integrantes: number
  squad?: Squad
}

/**
 * Um card por setor da lista, com a contagem de integrantes e a squad quando
 * houver.
 *
 * Squad JÁ CRIADA entra mesmo se o setor dela não estiver na lista: conteúdo
 * que alguém escreveu não some da tela por causa de uma constante — sumiria em
 * silêncio, que é a pior forma de perder dado.
 *
 * Card de setor sem squad conta quem é do setor. Card de squad conta quem É DA
 * SQUAD (`integrantesDaSquad`) — o mesmo número que o "Ver squad" lista.
 */
export function setoresDeSquad(
  pessoas: readonly PessoaDaSquad[],
  squads: Squad[],
  escolhidos: EscolhidosPorSquad = new Map(),
): SetorDeSquad[] {
  const porChave = new Map<string, SetorDeSquad>()

  for (const m of pessoas) {
    const rotulo = setorDaLista(m.setor)
    if (rotulo == null) continue
    const chave = chaveDoSetor(rotulo)
    const info = porChave.get(chave) ?? { rotulo, integrantes: 0, squad: undefined }
    info.integrantes += 1
    porChave.set(chave, info)
  }

  for (const s of squads) {
    const rotulo = setorDaLista(s.setor) ?? s.setor.trim()
    if (!rotulo) continue
    const chave = chaveDoSetor(rotulo)
    const info = porChave.get(chave) ?? { rotulo, integrantes: 0, squad: undefined }
    info.squad = s
    info.integrantes = integrantesDaSquad(s, pessoas, escolhidos.get(s.id)).length
    porChave.set(chave, info)
  }

  return [...porChave.values()].sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR'))
}

/* ──── Rosca de metas do setor: card da grade e modal "Ver squad" (0114) ─── */

/**
 * Uma linha de `metas_resumo_por_setor()` — a composição das metas de UM setor
 * na situação de HOJE.
 *
 * ERA O RETRATO DO FIM DO MÊS DA ÚLTIMA FOLHA FECHADA (0106) e passou a ser
 * hoje na 0114: sem nenhuma folha fechada a função não devolvia linha, e o
 * gráfico simplesmente não existia. Com isso `folha_status` saiu do caminho.
 *
 * Os números continuam vindo somados do banco, e por UMA razão — a que
 * sobreviveu: `metas_select` (0105) não entrega ao colaborador a meta do
 * vizinho, e este gráfico é aberto por qualquer autenticado. A conta tem de
 * acontecer onde o setor inteiro é visível, e de lá só saem CONTAGENS.
 *
 * O VENCIMENTO USA A MESMA RÉGUA DA ABA METAS (`statusDaMeta`): vencida é a
 * partir do dia SEGUINTE ao prazo. A função usava `<=` e contradizia aquela
 * tela por um dia em cada meta — ver a 0120.
 */
export interface ResumoMetasSetor {
  /**
   * 'AAAA-MM-01' do mês CORRENTE — o mês em que o gráfico foi lido.
   *
   * Continua na forma antiga (era a competência da última folha fechada) para
   * a tela não ter que mudar de formato; hoje ela não recorta nada, porque a
   * régua é o dia de hoje. Ver a 0114.
   */
  competencia: string
  setor: string
  alcancadas: number
  em_andamento: number
  atrasadas: number
  inconclusas: number
  nao_alcancadas: number
  /** O que o banco contou. O desenho usa a soma dos cinco — ver `fatiasDeMetas`. */
  total: number
}

export type StatusDoResumo = keyof Omit<ResumoMetasSetor, 'competencia' | 'setor' | 'total'>

/**
 * Os cinco desfechos, na ORDEM dos blocos da aba Metas, com as cores que
 * aquela tela já usa.
 *
 * ⚠️ A PALETA É A DO PORTAL, DE PROPÓSITO, E ELA TEM UM PROBLEMA MEDIDO.
 * `#ef8219` (atrasadas) e `#8bbf4a` (alcançadas) ficam a ΔE 3,8 no espaço OKLab
 * em deuteranopia — o piso aceitável é 8. São os dois desfechos mais opostos do
 * gráfico, e para parte dos leitores seriam a mesma fatia.
 *
 * O conserto aqui NÃO é trocar a cor: verde/laranja/vermelho/cinza são o que os
 * cinco blocos da aba Metas usam, e uma paleta própria faria "verde" significar
 * duas coisas em duas telas do mesmo portal. O conserto é NÃO DEIXAR
 * INFORMAÇÃO SÓ NA COR, e são três camadas:
 *
 *   1. `hachura` na fatia de atrasadas — a textura separa o par que a cor não
 *      separa (mesma saída da pizza do NR-1, que documenta o caso irmão).
 *   2. a legenda escreve rótulo, contagem e porcentagem de cada fatia;
 *   3. nada do gráfico existe só no gráfico: a legenda é a tabela.
 *
 * Trocar a paleta na origem resolveria melhor, e é decisão de outra tarefa —
 * ela reescreveria a aba Metas inteira.
 */
export const STATUS_DO_RESUMO: {
  k: StatusDoResumo
  rotulo: string
  cor: string
  hachura: boolean
}[] = [
  { k: 'alcancadas', rotulo: 'Alcançadas', cor: 'var(--green)', hachura: false },
  { k: 'em_andamento', rotulo: 'Em andamento', cor: 'var(--blue)', hachura: false },
  { k: 'atrasadas', rotulo: 'Atrasadas', cor: 'var(--orange)', hachura: true },
  { k: 'inconclusas', rotulo: 'Inconclusas', cor: 'var(--muted)', hachura: false },
  { k: 'nao_alcancadas', rotulo: 'Não alcançadas', cor: 'var(--red)', hachura: false },
]

/** Uma fatia da rosca, já com tudo que o `<circle>` e a legenda precisam. */
export interface FatiaMetas {
  k: StatusDoResumo
  rotulo: string
  cor: string
  hachura: boolean
  /** A contagem crua. Vai na legenda junto da porcentagem — ver `pctInteiras`. */
  valor: number
  /** Porcentagem INTEIRA. A soma das fatias é exatamente 100. */
  pct: number
  /** `stroke-dasharray`: comprimento do arco e o resto da circunferência. */
  dash: string
  /** `stroke-dashoffset`: onde esta fatia começa. */
  offset: number
}

/**
 * A rosca é um `<circle>` com `stroke-dasharray`, e não `<path>` com arcos — a
 * mesma técnica da rosca do Pesquisas e da pizza do NR-1, pelo mesmo motivo: um
 * traço grosso de raio fixo resolve o desenho com uma conta só, sem
 * trigonometria e sem o caso especial da fatia de 100%, que em `<path>`
 * degenera (o ponto inicial coincide com o final).
 */
const RAIO_ROSCA = 60
const CIRCUNFERENCIA_ROSCA = 2 * Math.PI * RAIO_ROSCA

/**
 * O vão entre fatias vizinhas, em unidades do viewBox (≈2px no tamanho em que a
 * rosca é desenhada).
 *
 * Não é enfeite: é a terceira camada contra o par laranja/verde que a cor não
 * separa. Duas fatias encostadas com cores a ΔE 3,8 em deuteranopia leem como
 * UMA fatia; com uma fresta da cor do cartão entre elas, leem como duas.
 *
 * Com UMA fatia só o vão é zero — a rosca inteira é um anel fechado, e abrir
 * uma fresta nela pareceria um pedaço faltando.
 */
const VAO_ROSCA = 2

/**
 * Porcentagens inteiras que SOMAM 100, por maior resto.
 *
 * `Math.round` em cada fatia não fecha: três fatias iguais dão 33+33+33 = 99, e
 * um gráfico de composição que não fecha em 100 faz quem lê desconfiar do resto
 * da tela. Aqui cada fatia leva o piso da sua porcentagem e as sobras vão para
 * quem tem a maior parte fracionária — empate decidido pela ordem, para o
 * resultado não depender da ordenação do motor.
 */
function pctInteiras(valores: number[]): number[] {
  const total = valores.reduce((s, v) => s + v, 0)
  if (total <= 0) return valores.map(() => 0)
  const brutas = valores.map((v) => (v / total) * 100)
  const pcts = brutas.map((b) => Math.floor(b))
  let sobra = 100 - pcts.reduce((s, v) => s + v, 0)
  const porResto = brutas
    .map((b, i) => ({ i, resto: b - Math.floor(b) }))
    .sort((a, b) => b.resto - a.resto || a.i - b.i)
  for (const { i } of porResto) {
    if (sobra <= 0) break
    pcts[i] += 1
    sobra -= 1
  }
  return pcts
}

/**
 * Transforma o resumo do banco nas fatias da rosca.
 *
 * A base da porcentagem é a SOMA DOS CINCO DESFECHOS, não a coluna `total`: é a
 * soma que o desenho representa, e se um dia as duas divergirem o gráfico tem
 * de continuar fechando em 100.
 *
 * Desfecho zerado é DESCARTADO, não desenhado com comprimento zero: um arco de
 * comprimento zero ainda pinta a ponta do traço e deixa um respingo de cor na
 * borda da rosca.
 */
export function fatiasDeMetas(resumo: ResumoMetasSetor | null | undefined): FatiaMetas[] {
  if (resumo == null) return []
  const valores = STATUS_DO_RESUMO.map((s) => Number(resumo[s.k]) || 0)
  const soma = valores.reduce((s, v) => s + v, 0)
  if (soma <= 0) return []

  const pcts = pctInteiras(valores)
  const vao = valores.filter((v) => v > 0).length > 1 ? VAO_ROSCA : 0
  let percorrido = 0
  const fatias: FatiaMetas[] = []
  STATUS_DO_RESUMO.forEach((status, i) => {
    const valor = valores[i]
    if (valor <= 0) return
    const comprimento = (valor / soma) * CIRCUNFERENCIA_ROSCA
    /*
     * O ARCO PINTADO é mais curto que a fatia; a diferença é o vão. Quem avança
     * é `percorrido`, com o comprimento INTEIRO — assim a fresta aparece entre
     * as fatias sem deslocar as seguintes.
     *
     * O piso de 1 existe para a fatia minúscula: uma meta em quinhentas mede
     * menos que o próprio vão, e subtrair deixaria um arco de comprimento
     * negativo, que o SVG desenha como nada. Ela perde o vão, não a existência.
     */
    const pintado = Math.max(comprimento - vao, 1)
    fatias.push({
      k: status.k,
      rotulo: status.rotulo,
      cor: status.cor,
      hachura: status.hachura,
      valor,
      pct: pcts[i],
      dash: `${pintado.toFixed(2)} ${(CIRCUNFERENCIA_ROSCA - pintado).toFixed(2)}`,
      // `|| 0` normaliza o `-0` da primeira fatia: negar zero em JS dá `-0`,
      // que vira a string "-0" no atributo do SVG. Funciona, mas suja o DOM.
      offset: -percorrido || 0,
    })
    percorrido += comprimento
  })
  return fatias
}

/**
 * A linha do setor pedido, entre as que a função devolveu.
 *
 * A função entrega UMA linha por setor da empresa, e o modal é de uma squad: a
 * escolha é aqui. `'comercial '` e `'Comercial'` são o mesmo setor, como em todo
 * o portal — o nome é texto que o Cadastro grava.
 */
export function resumoDoSetor(
  linhas: ResumoMetasSetor[] | null | undefined,
  setor: string | null | undefined,
): ResumoMetasSetor | null {
  const chave = chaveDoSetor(setor)
  if (chave === '') return null
  return (linhas ?? []).find((l) => chaveDoSetor(l.setor) === chave) ?? null
}
