/** Tipos e helpers do módulo Destaques do mês (espelham a tabela `destaques`). */

/**
 * As duas abas do módulo — hoje em páginas diferentes: Destaques dentro de
 * Folgas & recessos (11/10/2026) e Premiações dentro do Financeiro
 * (28/10/2026). Ver `PainelDestaques`, que desenha as duas e recebe por prop
 * qual delas a página hospeda.
 *
 * Mora aqui, e não ao lado do componente, porque é o tipo da prop `aba` do
 * painel e cada página o confere ao montar. (E arquivo de componente que
 * exporta constante custa o aviso `only-export-components` do oxlint.)
 */
export const ABAS_DESTAQUES = ['destaques', 'premiacoes'] as const
export type AbaDestaques = (typeof ABAS_DESTAQUES)[number]

/** As quatro categorias do original, na ordem em que ele as exibe. */
export const CATEGORIAS = ['desempenho', 'valores', 'superacao', 'colaboracao'] as const
export type Categoria = (typeof CATEGORIAS)[number]

export const CATEGORIA_LABEL: Record<Categoria, string> = {
  desempenho: 'Desempenho / resultado',
  valores: 'Valores e cultura',
  superacao: 'Superação',
  colaboracao: 'Colaboração',
}

/**
 * Classe do chip de cada categoria. Reaproveita as cores de `.tp` já usadas em
 * Folgas — é o que o original faz, e trocar a paleta por categoria só para não
 * repetir nome de classe tornaria as duas telas incoerentes entre si.
 */
export const CATEGORIA_CLASSE: Record<Categoria, string> = {
  desempenho: 'recesso',
  valores: 'valores',
  superacao: 'folga',
  colaboracao: 'liberacao',
}

export interface Destaque {
  id: string
  user_id: string
  autor_id: string
  categoria: Categoria
  setor: string | null
  justificativa: string | null
  /** 1º dia do mês de referência ('AAAA-MM-01'). */
  competencia: string
  publicado_em: string | null
  created_at: string
}

/** Resumo de perfil usado para nomes, setor e a lista de liderados do líder. */
export interface PerfilResumo {
  id: string
  nome: string | null
  setor: string | null
  gestor_id: string | null
}

/**
 * Uma linha do `<select>` de colaborador — o que a RPC `destaques_pessoas_elegiveis`
 * (0087) devolve. Só id, nome e setor: `gestor_id` NÃO sai do banco por ali, e
 * é de propósito — o organograma não é assunto desta tela.
 */
export interface PessoaElegivel {
  id: string
  nome: string | null
  setor: string | null
}

/**
 * Quem aparece nos selects de "Indicar destaque" e "Solicitar premiação".
 *
 * A LISTA BOA VEM DO BANCO. A policy `profiles_select_own` devolve ao líder só
 * quem tem `gestor_id` apontando para ele, e esse campo é de ficha, não
 * obrigatório em lugar nenhum: onde ele está em branco o líder recebia ZERO
 * linhas e o select nascia vazio, sem erro na tela. Quem conserta isso é a
 * RPC da 0087, que devolve os liderados MAIS o setor do líder — a mesma régua
 * que o backend passou a aceitar em `autorizarAlvo`/`autorizarPessoa`.
 *
 * `elenco = null` significa RPC INDISPONÍVEL (banco ainda sem a 0087), e não
 * "ninguém elegível" — este é o caso do deploy em que o frontend chega antes da
 * migration. Aí vale o filtro antigo sobre o que a policy entregou: degrada
 * para o comportamento de hoje, não para uma tela quebrada. Lista vazia com a
 * RPC respondendo é resposta legítima e fica vazia mesmo.
 *
 * Não reordena o que veio da RPC: ela já devolve `order by p.nome`, e uma
 * segunda ordenação aqui criaria duas verdades sobre a mesma lista. O caminho
 * de fallback ordena porque a tabela `profiles` não promete ordem nenhuma.
 */
export function pessoasElegiveis(
  elenco: PessoaElegivel[] | null,
  perfis: Record<string, PerfilResumo>,
  ehRh: boolean,
  meuId: string,
): PessoaElegivel[] {
  if (elenco != null) return elenco
  return Object.values(perfis)
    .filter((p) => (ehRh ? p.id !== meuId : p.gestor_id === meuId))
    .sort((a, b) => (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR'))
    .map((p) => ({ id: p.id, nome: p.nome, setor: p.setor }))
}

const MESES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
]

/** '2026-07-01' → 'Julho de 2026' (sem passar por Date, evita fuso). */
export function competenciaLabel(dateStr: string): string {
  const [ano, mes] = dateStr.split('-')
  return `${MESES[Number(mes) - 1]} de ${ano}`
}

/** Hoje (ou a data dada) → 'AAAA-MM-01', a competência do mês de referência. */
export function primeiroDiaDoMes(date: Date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`
}

/** Último dia ÚTIL do mês (retrocede sábado/domingo). `mes` é 0–11, como em Date. */
export function ultimoDiaUtil(ano: number, mes: number): Date {
  const d = new Date(ano, mes + 1, 0) // último dia do mês
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() - 1)
  return d
}

/**
 * A linha de contagem do banner de prazo: "faltam 28 dias", "último dia útil"
 * ou "prazo encerrado".
 *
 * Compara DIA a DIA, zerando a hora dos dois lados. Sem isso, abrir a tela às
 * 9h e às 23h no mesmo dia daria contagens diferentes, porque a diferença em
 * milissegundos cai de faixa no meio do dia.
 */
export function textoDoPrazo(hoje: Date, prazo: Date): string {
  const d0 = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate())
  const d1 = new Date(prazo.getFullYear(), prazo.getMonth(), prazo.getDate())
  const dias = Math.round((d1.getTime() - d0.getTime()) / 86400000)
  if (dias > 1) return `faltam ${dias} dias`
  if (dias === 1) return 'falta 1 dia'
  if (dias === 0) return 'último dia útil'
  return 'prazo encerrado'
}
