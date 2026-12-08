/** Tipos e helpers do módulo Feedback & PDI (espelham as tabelas do banco). */

import type { Role } from '../../shared/lib/roles'
import { paginar as paginarLista, type Pagina } from '../../shared/lib/paginacao'

/* ────────────────────────────── Feedback SBI ───────────────────────────── */

export type TipoFeedback = 'reconhecimento' | 'melhoria' | 'continuo'

export interface Feedback {
  id: string
  user_id: string
  autor_id: string
  tipo: TipoFeedback
  situacao: string | null
  comportamento: string | null
  impacto: string | null
  pergunta: string | null
  fortes: string | null
  desenvolver: string | null
  plano: string | null
  prazo_retorno: string | null
  prox_conversa: string | null
  percepcao: string | null
  created_at: string
}

export const TIPO_FEEDBACK_LABEL: Record<TipoFeedback, string> = {
  reconhecimento: 'Reconhecimento',
  melhoria: 'Melhoria',
  continuo: 'Contínuo',
}

/** Mapeia o tipo de feedback para a variante visual do <Pill>. */
export const TIPO_FEEDBACK_PILL: Record<TipoFeedback, 'draft' | 'rev' | 'info' | 'ok' | 'bad'> = {
  reconhecimento: 'ok',
  melhoria: 'rev',
  continuo: 'info',
}

/** Pergunta de apoio sugerida no formulário de feedback. */
export const PERGUNTA_APOIO_DEFAULT = 'O que você acha? Como posso te apoiar?'

/* ─────────────────────────────────── PDI ───────────────────────────────── */

export type StatusPdi = 'rascunho' | 'ativo' | 'encerrado'
export type CategoriaMetaPdi = 'comportamental' | 'tecnica'
/** Horizonte da ação de desenvolvimento — o mesmo eixo dos check-ins. */
export type Trilha = '30_dias' | '60_dias' | '90_dias'
export type StatusMetaPdi = 'a_iniciar' | 'em_andamento' | 'concluida'
export type OrigemMetaPdi = 'manual' | 'solides_gap' | 'a360'

export interface PdiPlano {
  id: string
  user_id: string
  autor_id: string
  ciclo: string | null
  /** Início do ciclo — base das datas sugeridas dos marcos (migration 0027). */
  data_inicio: string | null
  /** Ponto do ciclo, independente de `status` (migration 0027). */
  etapa: EtapaPdi | null
  cargo: string | null
  perfil: string | null
  status: StatusPdi
  comentario_colaborador: string | null
  aval_entregas: string | null
  aval_desenvolvimento: string | null
  aval_recomendacao: string | null
  created_at: string
  updated_at: string
}

export interface PdiMeta {
  id: string
  pdi_id: string
  categoria: CategoriaMetaPdi
  ponto_atencao: string | null
  descricao: string
  trilha: Trilha | null
  origem: OrigemMetaPdi
  status: StatusMetaPdi
  ordem: number | null
}

export interface PdiCheckin {
  id: string
  pdi_id: string
  marco: string
  data: string | null
  texto: string | null
}

export const STATUS_PDI_LABEL: Record<StatusPdi, string> = {
  rascunho: 'Rascunho',
  ativo: 'Ativo',
  encerrado: 'Encerrado',
}

export const STATUS_PDI_PILL: Record<StatusPdi, 'draft' | 'rev' | 'info' | 'ok' | 'bad'> = {
  rascunho: 'draft',
  ativo: 'ok',
  encerrado: 'info',
}

export const CATEGORIA_META_LABEL: Record<CategoriaMetaPdi, string> = {
  comportamental: 'Comportamental',
  tecnica: 'Técnica',
}

export const TRILHA_LABEL: Record<Trilha, string> = {
  '30_dias': '30 dias',
  '60_dias': '60 dias',
  '90_dias': '90 dias',
}

export const STATUS_META_PDI_LABEL: Record<StatusMetaPdi, string> = {
  a_iniciar: 'A iniciar',
  em_andamento: 'Em andamento',
  concluida: 'Concluída',
}

export const STATUS_META_PDI_PILL: Record<StatusMetaPdi, 'draft' | 'rev' | 'info' | 'ok' | 'bad'> = {
  a_iniciar: 'draft',
  em_andamento: 'rev',
  concluida: 'ok',
}

/** Marcos fixos de check-in do PDI, na ordem de exibição. */
export const MARCOS_CHECKIN = [
  'Início',
  '30 dias',
  '60 dias',
  '90 dias',
  '6 meses',
  'Encerramento',
] as const

export type MarcoCheckin = (typeof MARCOS_CHECKIN)[number]

/* ─────────────────────────── Ciclo de desenvolvimento ──────────────────── */

/**
 * As seis etapas do ciclo, na ordem da régua. Eixo INDEPENDENTE de `StatusPdi`:
 * aquele diz se o plano está ativo, este diz onde a pessoa está no ciclo.
 */
export const ETAPAS_PDI = [
  'diagnostico',
  'conversa_1a1',
  'plano',
  'execucao',
  'checkpoints',
  'fechamento',
] as const
export type EtapaPdi = (typeof ETAPAS_PDI)[number]

export const ETAPA_PDI_LABEL: Record<EtapaPdi, string> = {
  diagnostico: 'Diagnóstico',
  conversa_1a1: 'Conversa 1:1',
  plano: 'Plano',
  execucao: 'Execução',
  checkpoints: 'Checkpoints',
  fechamento: 'Fechamento',
}

export type SituacaoEtapa = 'cumprida' | 'atual' | 'pendente'

/**
 * Situação de uma etapa em relação à etapa atual do plano. Sem etapa
 * registrada, todas ficam pendentes: plano anterior à migration 0027 não tem
 * esse dado, e inventar progresso é pior do que mostrar a régua zerada.
 */
export function etapaAlcancada(etapa: EtapaPdi, atual: EtapaPdi | null): SituacaoEtapa {
  if (atual == null) return 'pendente'
  const i = ETAPAS_PDI.indexOf(etapa)
  const j = ETAPAS_PDI.indexOf(atual)
  if (i < j) return 'cumprida'
  return i === j ? 'atual' : 'pendente'
}

/** Soma dias a uma data ISO, sem passar por fuso. */
function somarDias(iso: string, dias: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const data = new Date(Date.UTC(y, m - 1, d + dias))
  return data.toISOString().slice(0, 10)
}

/**
 * Soma meses encurtando o dia quando o mês de destino é mais curto: 31/08 + 6
 * meses vira 28/02, e não 03/03 como o `Date` faria transbordando sozinho.
 */
function somarMeses(iso: string, meses: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const alvo = new Date(Date.UTC(y, m - 1 + meses, 1))
  const ultimoDia = new Date(Date.UTC(alvo.getUTCFullYear(), alvo.getUTCMonth() + 1, 0)).getUTCDate()
  alvo.setUTCDate(Math.min(d, ultimoDia))
  return alvo.toISOString().slice(0, 10)
}

/**
 * Datas sugeridas dos seis marcos a partir do início do ciclo. O encerramento
 * não tem data derivada — no original é "fim do ciclo", que depende do
 * encerramento real e não de conta.
 */
export function datasDosMarcos(dataInicio: string): Record<MarcoCheckin, string | null> {
  if (!dataInicio) {
    return {
      Início: null,
      '30 dias': null,
      '60 dias': null,
      '90 dias': null,
      '6 meses': null,
      Encerramento: null,
    }
  }
  return {
    Início: dataInicio,
    '30 dias': somarDias(dataInicio, 30),
    '60 dias': somarDias(dataInicio, 60),
    '90 dias': somarDias(dataInicio, 90),
    '6 meses': somarMeses(dataInicio, 6),
    Encerramento: null,
  }
}

/* ──────────────────────────── Metas objetivas ──────────────────────────── */

/**
 * O que o banco guarda. `cumprida`, `atrasada` e `inconclusa` são DESFECHOS
 * escolhidos por quem fecha a meta — o líder direto do dono, ou o RH:
 *
 *   cumprida   → entregue dentro do que se combinou.
 *   atrasada   → entregue, mas fora do prazo.
 *   inconclusa → o prazo acabou e a entrega não veio.
 *
 * `vencida` NÃO entra aqui: continua derivada da data, para a meta que passou
 * do vencimento e ainda não recebeu desfecho nenhum.
 */
export type StatusMeta = 'andamento' | 'cumprida' | 'atrasada' | 'inconclusa'

export interface Meta {
  id: string
  /**
   * Dono PESSOA. NULL quando a meta é DO SETOR (0105) — e aí quem responde é
   * `setor`. Exatamente um dos dois está preenchido; o `check` da tabela é que
   * garante isso, não esta tela.
   */
  user_id: string | null
  /** Dono SETOR — o texto de `profiles.setor` (0105). NULL na meta individual. */
  setor: string | null
  autor_id: string
  /** Rótulo curto (migration 0027). NULL nas metas antigas — a tela cai na descrição. */
  titulo: string | null
  descricao: string
  data_venc: string | null
  status: StatusMeta
  observacao: string | null
  /** Data da ENTREGA. Só existe para cumprida e atrasada (0084). */
  concluida_em: string | null
  /**
   * Quem registrou o desfecho e quando (0086). NULL na meta em andamento — e
   * também nas que foram fechadas ANTES da 0086, onde o dado nunca existiu.
   */
  baixa_por: string | null
  baixa_em: string | null
  /** Anexo no bucket privado (0086). O `path` nunca vira URL: o download sai do backend. */
  anexo_path: string | null
  anexo_nome: string | null
  /** Data de ABERTURA da meta. Sempre existiu; a tela é que não a mostrava. */
  created_at: string
}

/**
 * O que o `<input type="file">` aceita, e o que o backend confere de novo.
 *
 * A lista vive nos dois lados de propósito: esta é a que FILTRA o seletor de
 * arquivos do sistema, e a do service é a que RECUSA — o `accept` do HTML é
 * conveniência, não barreira (qualquer um manda um multipart à mão).
 */
export const EXTENSOES_ANEXO_META = '.pdf,.docx,.jpg,.jpeg,.png,.webp,.tiff'

/**
 * Converte para um Date no DIA LOCAL, hora zerada.
 *
 * Os dois formatos que chegam aqui precisam de tratamentos diferentes:
 *
 *   'AAAA-MM-DD' (concluida_em)     → montado campo a campo. Passá-lo pelo
 *     parser de ISO o leria como meia-noite UTC, que no Brasil é 21h do dia
 *     ANTERIOR — e a meta fechada no dia 1º contaria um dia a menos.
 *   ISO completo (created_at, baixa_em) → parser normal e depois zera a hora,
 *     porque aí o fuso já foi aplicado e o dia local é o certo.
 */
function diaLocal(valor: string): Date {
  if (valor.length === 10) {
    const [ano, mes, dia] = valor.split('-').map(Number)
    return new Date(ano, mes - 1, dia)
  }
  const d = new Date(valor)
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

/**
 * Há quantos dias a meta está aberta — ou quantos ficou, se já foi fechada.
 *
 * Conta de DIA a DIA, com a hora zerada dos dois lados. Sem isso, abrir a tela
 * às 9h e às 23h do mesmo dia daria contagens diferentes, porque a diferença em
 * milissegundos cruzaria a fronteira das 24h no meio do dia.
 *
 * O fim é `baixa_em` (quando o desfecho foi registrado) e, na falta dele,
 * `concluida_em` — as metas fechadas antes da 0086 não têm o primeiro, e usar a
 * data da entrega nelas é a melhor aproximação que o dado permite. Meta sem
 * nenhum dos dois ainda está aberta, e o fim é hoje.
 */
export function diasEmAberto(meta: Meta, agora: Date = new Date()): number {
  const inicio = diaLocal(meta.created_at)
  const fimBruto = meta.baixa_em ?? meta.concluida_em
  const fim =
    fimBruto != null
      ? diaLocal(fimBruto)
      : new Date(agora.getFullYear(), agora.getMonth(), agora.getDate())
  // Nunca negativo: relógio de máquina atrasado não pode virar "-2 dias".
  return Math.max(0, Math.round((fim.getTime() - inicio.getTime()) / 86400000))
}

/** A frase do cartão. Tempo VERBAL diferente para a meta aberta e a fechada. */
export function textoDeDiasEmAberto(meta: Meta, agora: Date = new Date()): string {
  const dias = diasEmAberto(meta, agora)
  const fechada = meta.baixa_em != null || meta.concluida_em != null
  if (dias === 0) return fechada ? 'Aberta e fechada no mesmo dia' : 'Aberta hoje'
  const plural = `${dias} ${dias === 1 ? 'dia' : 'dias'}`
  return fechada ? `Ficou ${plural} aberta` : `${plural} em aberto`
}

/** Status EXIBIDO da meta: `vencida` é derivado por data, não armazenado. */
export type StatusMetaDerivado = StatusMeta | 'vencida'

/**
 * Desfecho gravado vence a data, sempre — em qualquer direção. Meta fechada
 * como `inconclusa` antes do prazo não volta para "em andamento" porque a data
 * ainda não chegou: quem fechou sabia o que estava fazendo.
 */
export function statusDaMeta(meta: Meta): StatusMetaDerivado {
  if (meta.status !== 'andamento') return meta.status
  if (meta.data_venc != null && meta.data_venc < hojeIso()) return 'vencida'
  return 'andamento'
}

export const STATUS_META_LABEL: Record<StatusMetaDerivado, string> = {
  andamento: 'Em andamento',
  cumprida: 'Cumprida',
  vencida: 'Vencida',
  atrasada: 'Atrasada',
  inconclusa: 'Inconclusa',
}

export const STATUS_META_PILL: Record<StatusMetaDerivado, 'draft' | 'rev' | 'info' | 'ok' | 'bad'> =
  {
    andamento: 'info',
    cumprida: 'ok',
    vencida: 'bad',
    // Entregue fora do prazo é ressalva, não fracasso: âmbar, e não vermelho.
    atrasada: 'rev',
    inconclusa: 'draft',
  }

/**
 * As opções do dropdown que FECHA a meta, na ordem em que aparecem.
 *
 * A `ajuda` não é enfeite: `atrasada` e `inconclusa` se confundem na pressa, e
 * quem fecha a meta decide uma vez só. A frase curta ao lado do rótulo é o que
 * separa "entregou fora do prazo" de "não entregou".
 */
export const DESFECHOS_DA_META = [
  { valor: 'cumprida', rotulo: 'Concluída', ajuda: 'Entregue como combinado' },
  { valor: 'atrasada', rotulo: 'Atrasada', ajuda: 'Entregue fora do prazo' },
  { valor: 'inconclusa', rotulo: 'Inconclusa', ajuda: 'Encerrada sem entrega' },
] as const satisfies readonly { valor: StatusMeta; rotulo: string; ajuda: string }[]

/** As metas repartidas nos blocos que a tela exibe separadamente. */
export interface GruposDeMetas {
  andamento: Meta[]
  alcancadas: Meta[]
  naoAlcancadas: Meta[]
  atrasadas: Meta[]
  inconclusas: Meta[]
}

/**
 * Reparte as metas nos cinco blocos, preservando a ordem de entrada — a lista
 * já vem ordenada por data de criação do banco.
 *
 * `statusDaMeta` dá precedência ao desfecho gravado sobre a data, então meta
 * cumprida depois do vencimento conta como alcançada: entregar atrasado ainda é
 * entregar. `naoAlcancadas` guarda só o que VENCEU SEM DESFECHO — o que o líder
 * fechou como atrasada ou inconclusa tem bloco próprio, senão a decisão dele
 * sumiria no mesmo bolo do que ninguém olhou.
 */
export function agruparMetas(metas: Meta[]): GruposDeMetas {
  const grupos: GruposDeMetas = {
    andamento: [],
    alcancadas: [],
    naoAlcancadas: [],
    atrasadas: [],
    inconclusas: [],
  }
  for (const meta of metas) {
    const status = statusDaMeta(meta)
    if (status === 'cumprida') grupos.alcancadas.push(meta)
    else if (status === 'atrasada') grupos.atrasadas.push(meta)
    else if (status === 'inconclusa') grupos.inconclusas.push(meta)
    else if (status === 'vencida') grupos.naoAlcancadas.push(meta)
    else grupos.andamento.push(meta)
  }
  return grupos
}

/** Quantos cartões cabem numa página de bloco de metas. */
export const METAS_POR_PAGINA = 5

export type { Pagina } from '../../shared/lib/paginacao'

/**
 * Fatia a lista de metas para exibição paginada.
 *
 * A regra mora em `shared/lib/paginacao` desde que o histórico de ausências
 * passou a paginar também; aqui sobrou só o tamanho padrão do bloco de metas,
 * que é o que de fato é desta tela.
 */
export function paginar<T>(itens: T[], pagina: number, tamanho = METAS_POR_PAGINA): Pagina<T> {
  return paginarLista(itens, pagina, tamanho)
}

/* ──────────────────────────── Diagnóstico Sólides ──────────────────────── */

export interface SolidesPerfil {
  user_id: string
  perfil: string | null
  fator_executor: number | null
  fator_comunicador: number | null
  fator_planejador: number | null
  fator_analista: number | null
  talento: string | null
  aderentes: string | null
  atualizado_em: string | null
  /** Key do PDF original no Storage; nulo em diagnóstico sem laudo anexado. */
  arquivo_path: string | null
}

export interface SolidesCompetencia {
  id: string
  user_id: string
  nome: string
  nivel: string | null
  eh_forca: boolean | null
  eh_gap_critico: boolean | null
}

/* ─────────────────────────────── Utilitários ───────────────────────────── */

/** Resumo de perfil usado nos seletores de colaborador e nas tabelas. */
export interface PerfilResumo {
  id: string
  nome: string | null
  setor: string | null
  papel: Role | null
  gestor_id: string | null
}

/**
 * Para quem este usuário pode registrar feedback, PDI e meta.
 *
 * O PAPEL QUE ENTRA AQUI É O VERDADEIRO, nunca o da prévia "Ver como". Isso não
 * é detalhe: a prévia fica guardada na aba (`AuthContext`), e o RH que a
 * esqueceu ligada passava a enxergar só os próprios liderados diretos — no caso
 * da Dulce, uma pessoa. Escopo de dado segue quem a pessoa É; a prévia muda o
 * que se desenha.
 *
 * DESLIGADO NÃO É ALVO, para ninguém — nem para o RH. Registrar meta para quem
 * saiu da empresa é dado nascendo errado, e "admin geral" não é licença para
 * isso.
 *
 * O LÍDER alcança o TIME dele: quem tem ele como gestor direto MAIS quem é da
 * squad que ele lidera MAIS os colaboradores do setor dele (`meuTime`, do
 * `meu_time()` da 0098, alargado pela 0102). Só o gestor
 * direto deixava de fora todo novato cadastrado sem gestor.
 */
export function alvosPermitidos(
  perfis: Record<string, PerfilResumo>,
  papelVerdadeiro: Role | null,
  meuId: string | null,
  desligados: Record<string, unknown>,
  meuTime: ReadonlySet<string> = new Set(),
): PerfilResumo[] {
  const ativos = Object.values(perfis).filter(
    (p) => p.id !== meuId && desligados[p.id] == null,
  )
  const escolhidos =
    papelVerdadeiro === 'rh' || papelVerdadeiro === 'cfo'
      ? ativos
      : papelVerdadeiro === 'lider'
        ? ativos.filter((p) => p.gestor_id === meuId || meuTime.has(p.id))
        : []
  return escolhidos.sort((a, b) => (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR'))
}

/**
 * Quem escreve em "Comentários do colaborador".
 *
 * O dono, o RH e o C-Level. O campo nasceu exclusivo do dono e ficava bloqueado
 * para quem gerencia — mas quem conduz a conversa de PDI é o RH, e é ele quem
 * registra o que a pessoa disse. Bloqueado, o campo só existia vazio.
 *
 * O LÍDER FICA DE FORA no PDI dos outros: ele já tem as três caixas da
 * "Avaliação final do ciclo" para a leitura dele, e esta é a voz do
 * colaborador. No PDI dele mesmo escreve, como qualquer dono — antes nem isso
 * dava, porque a trava era `disabled={podeGerir}` e pegava todo mundo que
 * gerencia, olhando o próprio plano inclusive.
 *
 * A MESMA REGRA vale no servidor (`podeEscreverComentario`, em
 * `feedbackPdi.service.ts`): a tela não decide permissão, só evita oferecer o
 * que seria recusado.
 */
export function podeEditarComentarioDoPdi(
  papelVerdadeiro: Role | null,
  meuId: string | null,
  donoId: string,
): boolean {
  if (donoId === '') return false
  if (meuId != null && donoId === meuId) return true
  return papelVerdadeiro === 'rh' || papelVerdadeiro === 'cfo'
}

/**
 * Quem pode subir o Relatório Comportamental pelo bloco "Diagnóstico Sólides".
 *
 * Só o RH, igual à importação em lote da aba Testes (`requireRole('rh')`). O
 * C-Level enxerga a fila lá, mas não aplica — e aqui vale o mesmo.
 *
 * PAPEL VERDADEIRO, não o da prévia "Ver como": um botão que aparece pela
 * prévia promete o que o backend recusa.
 */
export function podeImportarRelatorioSolides(papelVerdadeiro: Role | null): boolean {
  return papelVerdadeiro === 'rh'
}

/**
 * Quem pode abrir o PDF do laudo.
 *
 * O dono, quem administra (RH/C-Level) e o LÍDER DIRETO do dono — a mesma régua
 * que `arquivoSolidesSignedUrl` revalida no servidor. Se as duas divergirem, o
 * botão aparece e o clique morre num 403, ou o acesso existe sem ninguém ver.
 *
 * O LÍDER ENTROU DEPOIS, e vale registrar a troca: antes ele ficava fora até do
 * liderado direto, com o argumento de que já lê o diagnóstico estruturado na
 * tela e o laudo inteiro excederia a finalidade dele (LGPD art. 11,
 * minimização). A decisão de produto passou a ser outra — o líder precisa do
 * laudo para conduzir o PDI de quem ele lidera.
 *
 * O que se preservou do argumento anterior é o LIMITE: só o liderado DIRETO
 * (`gestor_id`), nunca o setor nem a empresa. É a mesma régua da 0045, e é ela
 * que impede que "líder pode ver laudo" vire "quem é líder vê laudo de
 * qualquer um".
 */
export function podeAbrirRelatorioSolides(
  papelVerdadeiro: Role | null,
  meuId: string | null,
  donoId: string,
  /** `gestor_id` do dono do laudo. Null quando ele não tem gestor cadastrado. */
  gestorDoDono: string | null,
  /** O dono é da squad que eu lidero (0098)? */
  daMinhaSquad = false,
): boolean {
  if (donoId === '') return false
  if (meuId != null && donoId === meuId) return true
  if (papelVerdadeiro === 'rh' || papelVerdadeiro === 'cfo') return true
  // Os DOIS lados têm de bater: ser líder não basta, e o `gestor_id` apontar
  // para mim também não. Um cadastro com gestor errado não deve virar acesso a
  // dado sensível só porque alguém tem papel de liderança.
  return papelVerdadeiro === 'lider' && meuId != null && (gestorDoDono === meuId || daMinhaSquad)
}

/** '2026-07-24' → '24/07/2026' (sem passar por Date, evita fuso). */
export function formatarData(iso: string): string {
  // `slice(0, 10)` porque nem toda coluna é `date`: `updated_at` e `created_at`
  // são timestamptz, e partir a string inteira no '-' fazia o dia sair como
  // "20T00:00:00+00:00". Corta a parte de hora antes de qualquer coisa.
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

/**
 * Um INSTANTE (timestamptz) → '24/07/2026 às 09:32', no fuso de quem olha.
 *
 * Esta passa por `Date` de propósito, ao contrário de `formatarData` logo
 * acima: lá a entrada é uma coluna `date`, que não tem fuso e onde o parser de
 * ISO só faria estrago. Aqui a entrada é um instante em UTC, e converter para o
 * fuso local é exatamente o que se quer — `created_at` de 02h UTC aconteceu
 * ontem à noite no Brasil, e cortar a string diria o dia errado.
 */
export function formatarDataHora(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return '—'
  const dia = String(d.getDate()).padStart(2, '0')
  const mes = String(d.getMonth() + 1).padStart(2, '0')
  const hora = String(d.getHours()).padStart(2, '0')
  const min = String(d.getMinutes()).padStart(2, '0')
  return `${dia}/${mes}/${d.getFullYear()} às ${hora}:${min}`
}

/** Hoje em 'AAAA-MM-DD' no fuso local (comparação lexicográfica). */
export function hojeIso(): string {
  const hoje = new Date()
  const m = String(hoje.getMonth() + 1).padStart(2, '0')
  const d = String(hoje.getDate()).padStart(2, '0')
  return `${hoje.getFullYear()}-${m}-${d}`
}

/* ─────────────────────────── Atas de reunião ───────────────────────────── */

export interface Ata {
  id: string
  tema: string
  data: string
  /** NULL = reunião da empresa toda; do contrário, define quem enxerga. */
  setor: string | null
  notas: string | null
  decisoes: string | null
  prox_data: string | null
  arquivo_path: string | null
  arquivo_nome: string | null
  autor_id: string
  created_at: string
}

export interface AtaParticipante {
  ata_id: string
  user_id: string
}

/**
 * Rótulo do alcance da ata. Sem setor, a reunião é da empresa toda — é o
 * "Geral · todos os setores" do original.
 */
export function alcanceDaAta(setor: string | null): string {
  return setor == null || setor.trim() === '' ? 'Todos os setores' : setor
}

/* ────────────────────────── Avaliação 360 ──────────────────────────────── */

/** As perguntas de cada bloco, na ordem em que as notas são gravadas. */
export const A360_AUTO = [
  'Entrego meu trabalho com qualidade e dentro do prazo',
  'Colaboro e apoio meus colegas de equipe',
  'Me comunico de forma clara e respeitosa',
  'Tenho iniciativa e busco soluções sem esperar ser cobrado',
  'Busco aprender e me desenvolver continuamente',
  'Ajo de acordo com a cultura e os valores da BRL',
] as const

export const A360_LIDER = [
  'Define direção, metas e prioridades com clareza',
  'Dá feedbacks e apoia o meu desenvolvimento',
  'Está disponível e me apoia quando eu preciso',
  'É coerente entre o que fala e o que faz',
  'Reconhece e valoriza as entregas do time',
  'Comunica-se de forma clara e transparente',
] as const

/* ─────────────── Os blocos de liderança do formulário 360 ──────────────── */

/** Um bloco de avaliação de líder, como está na tela. */
export interface BlocoLider {
  lider_id: string
  notas: (number | null)[]
  manter: string
  melhorar: string
}

/** O mesmo bloco pronto para o backend: sem nota faltando. */
export interface LiderParaEnviar {
  lider_id: string
  notas: number[]
  manter: string
  melhorar: string
}

export type ValidacaoLideres =
  | { ok: true; lideres: LiderParaEnviar[] }
  | { ok: false; erro: string }

/** Bloco em que a pessoa não tocou em nada. */
function blocoEmBranco(b: BlocoLider): boolean {
  return (
    b.lider_id === '' &&
    b.notas.every((n) => n == null) &&
    b.manter.trim() === '' &&
    b.melhorar.trim() === ''
  )
}

/**
 * Confere os blocos de liderança antes de enviar.
 *
 * AVALIAR A LIDERANÇA É OBRIGATÓRIO — é a regra do original, e o motivo de o
 * primeiro bloco não ter mais a saída "não vou avaliar liderança". A 360 existe
 * para dar ao líder o retorno do time; um ciclo em que a maioria pula esse bloco
 * devolve um consolidado vazio, e o `A360_MINIMO` de 3 respostas nunca é
 * atingido — o líder fica sem ver nada, sem ninguém perceber por quê.
 *
 * Do segundo bloco em diante a avaliação é voluntária: bloco intocado é
 * descartado em silêncio. Mas bloco COMEÇADO nunca é: descartar uma nota ou um
 * texto que a pessoa escreveu seria perder trabalho dela sem avisar.
 */
export function validarLideres(blocos: BlocoLider[]): ValidacaoLideres {
  const lideres: LiderParaEnviar[] = []

  for (const [k, b] of blocos.entries()) {
    const direto = k === 0
    if (!direto && blocoEmBranco(b)) continue

    if (b.lider_id === '') {
      return {
        ok: false,
        erro: direto
          ? 'Escolha o seu líder na avaliação da liderança.'
          : 'Escolha o líder a ser avaliado, ou remova o bloco extra.',
      }
    }
    if (b.notas.some((n) => n == null)) {
      return {
        ok: false,
        erro: direto
          ? 'Responda todas as perguntas sobre a liderança.'
          : 'Responda todas as perguntas do líder adicional, ou remova o bloco.',
      }
    }
    lideres.push({
      lider_id: b.lider_id,
      notas: b.notas as number[],
      manter: b.manter,
      melhorar: b.melhorar,
    })
  }

  if (lideres.length === 0) return { ok: false, erro: 'Avalie ao menos um líder.' }

  // O banco recusaria com erro de constraint (`unique (resposta_id, lider_id)`);
  // aqui a mensagem explica o que houve.
  const ids = lideres.map((l) => l.lider_id)
  if (new Set(ids).size !== ids.length) {
    return {
      ok: false,
      erro: 'Você escolheu o mesmo líder duas vezes. Cada líder é avaliado uma vez só.',
    }
  }

  return { ok: true, lideres }
}

export const A360_EMPRESA = [
  'O ambiente de trabalho e o clima são positivos',
  'A comunicação interna é clara e chega até mim',
  'Tenho as ferramentas e os recursos para fazer um bom trabalho',
  'Sinto que o meu trabalho é reconhecido',
  'Tenho oportunidades de aprender e crescer aqui',
  'Me identifico com a missão e os valores da empresa',
] as const

export const A360_PAR = [
  'Colabora e apoia o time',
  'Comunica-se bem e com respeito',
  'É confiável e cumpre os combinados',
  'Contribui com qualidade e conhecimento',
] as const

/**
 * Tópico 5, "Avaliação do seu time" — trabalho em equipe no SETOR de quem
 * responde. Diferente de pares, não aponta ninguém: é a percepção do coletivo,
 * e por isso é obrigatório como o bloco da empresa.
 */
export const A360_EQUIPE = [
  'Quando preciso de ajuda, encontro apoio no meu setor.',
  'Sinto-me à vontade para discordar e apontar problemas aqui.',
  'As informações que preciso para trabalhar circulam bem.',
  'A carga é distribuída de forma justa, todos assumem sua parte.',
  'Quando erramos, tratamos como aprendizado, não como caça ao culpado.',
  'Confio na entrega dos meus colegas.',
] as const

/**
 * Rótulo curto de cada competência da autoavaliação, na MESMA ORDEM de
 * `A360_AUTO`. A pergunta inteira não cabe num eixo de gráfico nem numa célula
 * de meta.
 */
export const A360_AUTO_CURTO = [
  'Entregas e prazo',
  'Colaboração',
  'Comunicação',
  'Iniciativa',
  'Aprendizado',
  'Cultura e valores',
] as const


/**
 * Rótulo curto de cada pergunta da liderança, na MESMA ORDEM de `A360_LIDER`.
 *
 * Existe pelo mesmo motivo de `A360_AUTO_CURTO`: no detalhe de "Liderança por
 * líder" as seis notas de cada pessoa aparecem lado a lado, e a pergunta
 * inteira não cabe num quadradinho. A legenda numerada é o que liga um ao outro.
 */
export const A360_LIDER_CURTO = [
  'Direção e metas',
  'Feedback e desenvolvimento',
  'Disponibilidade',
  'Coerência',
  'Reconhecimento',
  'Comunicação',
] as const

/** A meta de desenvolvimento correspondente a cada competência, na mesma ordem. */
export const A360_AUTO_META = [
  'Fortalecer a consistência de entregas com qualidade e no prazo',
  'Ampliar a colaboração e o apoio aos colegas',
  'Desenvolver clareza e assertividade na comunicação',
  'Desenvolver proatividade e autonomia na busca de soluções',
  'Fortalecer a busca ativa por aprendizado e desenvolvimento',
  'Reforçar o alinhamento à cultura e aos valores da BRL',
] as const

/** Nota a partir da qual a competência NÃO vira meta automática. */
const NOTA_MAXIMA_PARA_META = 3

export interface MetaGerada360 {
  competencia: string
  descricao: string
  nota: number
}

/**
 * Metas de PDI derivadas da autoavaliação: toda competência em que a pessoa se
 * deu nota até 3 vira uma meta sugerida, da nota mais baixa para a mais alta.
 *
 * É o `origem: 'a360'` de `pdi_metas` (migration 0005), que existia desde o
 * começo e nunca teve quem o gerasse. Note que a origem é a AUTOavaliação, não
 * o que os outros disseram: a meta nasce do que a própria pessoa reconheceu
 * como ponto fraco, o que é o que faz ela aceitar o plano.
 */
export function metasGeradasDa360(auto: number[]): MetaGerada360[] {
  return auto
    .map((nota, i) => ({ nota, i }))
    .filter(({ nota, i }) => nota != null && nota <= NOTA_MAXIMA_PARA_META && i < A360_AUTO_CURTO.length)
    .sort((a, b) => a.nota - b.nota)
    .map(({ nota, i }) => ({
      competencia: A360_AUTO_CURTO[i],
      descricao: `${A360_AUTO_META[i]} (a partir da autoavaliação 360, nota ${nota}/5)`,
      nota,
    }))
}

/** Legenda da escala, exibida acima de cada bloco — é assim no original. */
export const A360_LEGENDA =
  '1 = Discordo totalmente · 2 = Discordo · 3 = Neutro · 4 = Concordo · 5 = Concordo totalmente'

export interface Ciclo360 {
  id: string
  titulo: string
  aberto: boolean
  created_at: string
}

export interface RecebidoAgregado {
  respostas: number
  medias: (number | null)[] | null
  liberado: boolean
}

export interface Consolidado360 {
  ciclo: string
  respondentes: number
  pendentes: number | null
  auto: (number | null)[] | null
  empresa: (number | null)[] | null
  /**
   * Médias do tópico 5 (trabalho em equipe). Só RH e C-Level.
   *
   * Opcional pelo mesmo motivo de `lidera_alguem`: a Netlify publica o
   * frontend fora do workflow que sobe a edge function, e entre um deploy e o
   * outro a tela nova recebe o consolidado antigo, sem o campo.
   */
  equipe?: (number | null)[] | null
  enps: number | null
  minhaLideranca: RecebidoAgregado
  meusPares: RecebidoAgregado
}

/** Quantas respostas o backend exige para divulgar uma média. */
export const A360_MINIMO = 3

/**
 * Nota média → cor da barra. Mesma leitura do original: abaixo de 3 é alerta,
 * de 3 a 4 é atenção, acima disso é bom.
 */
export function corDaNota(nota: number | null): string {
  if (nota == null) return 'var(--line-2)'
  if (nota < 3) return '#C0392B'
  if (nota < 4) return '#E67E22'
  return '#2f8f57'
}

/**
 * Adesão do ciclo em % — quantos responderam sobre o total de pessoas.
 *
 * `null` quando não dá para saber: `pendentes` só é preenchido para RH/C-Level,
 * e ciclo sem ninguém é divisão por zero. Exibir "0%" nesses casos faria o RH
 * cobrar adesão de um time que não existe.
 */
export function adesaoDa360(respondentes: number, pendentes: number | null): number | null {
  if (pendentes == null) return null
  const total = respondentes + pendentes
  if (total === 0) return null
  return Math.round((respondentes / total) * 100)
}

/** Média das médias por pergunta, ignorando pergunta sem resposta. */
export function mediaGeral(medias: (number | null)[] | null | undefined): number | null {
  if (medias == null) return null
  const validas = medias.filter((n): n is number => n != null)
  if (validas.length === 0) return null
  return Math.round((validas.reduce((a, b) => a + b, 0) / validas.length) * 10) / 10
}

/* ─────────────────── Quem é avaliável como líder na 360 ─────────────────── */

/**
 * Uma pessoa dos selects da 360 — o que `a360_pessoas_avaliaveis()` devolve.
 *
 * `lidera_alguem` é opcional de propósito: a RPC só passou a mandá-lo na 0059,
 * e a Netlify publica o frontend fora do workflow que aplica as migrations.
 * Entre um deploy e o outro, a tela nova recebe o formato antigo — e um campo
 * ausente tratado como `false` degrada para o comportamento de antes (só os
 * papéis de líder), em vez de esvaziar a lista. A 0083 é a migration seguinte
 * na mesma janela: é ela que faz a RPC parar de esconder a própria pessoa, e
 * enquanto não estiver aplicada o próprio nome simplesmente não aparece — que
 * também era o comportamento de antes.
 */
export interface PessoaAvaliavel {
  id: string
  nome: string | null
  cargo: string | null
  setor: string | null
  papel: string
  lidera_alguem?: boolean
}

/**
 * Esta pessoa pode ser avaliada COMO LÍDER na 360?
 *
 * Três caminhos, e cada um cobre um caso que os outros não cobrem:
 *
 *   `papel === 'lider'`  — o caso normal, e o único que existia antes. Vale
 *   mesmo sem liderado cadastrado: esperar o `gestor_id` aparecer faria um
 *   líder recém-promovido sumir da lista do próprio time.
 *
 *   `lidera_alguem`      — quem é gestor direto de alguém ativo, qualquer que
 *   seja o papel. É o que traz a Diretora de RH e o CFO, que lideram sem ter
 *   `papel = 'lider'`.
 *
 *   `papel === 'cfo'`    — o C-Level lidera por POSIÇÃO. O CEO não tem ninguém
 *   apontando para ele em `gestor_id` e é o líder de todos.
 *
 * O QUE FICA DE FORA, e é o ponto da regra não ser `papel in (…)`: quem tem
 * papel de gestão e NÃO lidera ninguém — a Assistente de RH, a conta
 * administrativa do TI. Avaliar como líder alguém que não é seu líder não é
 * ruído: é uma nota que entra no consolidado de outra pessoa.
 */
export function ehAvaliavelComoLider(p: PessoaAvaliavel): boolean {
  return p.papel === 'lider' || p.lidera_alguem === true || p.papel === 'cfo'
}

/**
 * A lista do select "Qual líder você está avaliando?".
 *
 * O `elenco` inclui a PRÓPRIA pessoa desde a 0083, e é de propósito que esta
 * função não a retire: quem lidera precisa se ver aqui para avaliar a própria
 * liderança — ele também responde o ciclo. Quem não lidera ninguém continua
 * sem se ver, pelo mesmo `ehAvaliavelComoLider` que vale para os outros nomes.
 * O bloco de PARES é que segue sem a própria pessoa, e a retirada mora lá.
 *
 * Não reordena: a RPC já devolve `order by p.nome`, e uma segunda ordenação
 * aqui só criaria duas verdades sobre a mesma lista.
 */
export function lideresAvaliaveis(elenco: PessoaAvaliavel[]): PessoaAvaliavel[] {
  return elenco.filter(ehAvaliavelComoLider)
}

/**
 * Como cada líder aparece no select da 360: `Nome · Setor`.
 *
 * A lista de líderes é a da EMPRESA INTEIRA, e sempre foi — nem a RPC nem
 * `lideresAvaliaveis` olham o setor de quem está respondendo. O que faltava era
 * dizer isso na tela: sem o setor, quem é do Comercial não tem como saber que o
 * nome ali é o líder de TI, e dois nomes parecidos de setores diferentes são a
 * mesma linha na lista.
 *
 * O setor não revela nada novo: vem na mesma `a360_pessoas_avaliaveis()` desde
 * a 0042, com a divulgação mínima de lá, e já é o que os cards de Squads e da
 * Cultura mostram para todo mundo. O que NÃO entra aqui é `gestor_id` — o
 * organograma continua fora, e esta é a diferença entre "de onde é este líder"
 * e "quem responde a quem".
 *
 * Setor em branco cai no mesmo caminho do nulo: a ficha antiga grava `''` onde
 * a nova grava NULL, e "Ravell Nava · " é um separador pendurado no fim do
 * nome. Sem nome, sobra o id — opção vazia não dá para escolher.
 */
export function rotuloDoLider(p: PessoaAvaliavel): string {
  const nome = p.nome?.trim() ? p.nome.trim() : p.id
  const setor = p.setor?.trim() ?? ''
  return setor === '' ? nome : `${nome} · ${setor}`
}
