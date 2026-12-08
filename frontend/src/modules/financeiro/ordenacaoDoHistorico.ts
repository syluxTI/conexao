/**
 * A ORDENAÇÃO DA TABELA DE HISTÓRICO (a de Diárias, §8).
 *
 * Fica fora da tela porque "o que é maior" depende da COLUNA, e cada resposta
 * tem uma armadilha própria:
 *
 *   * valor é NÚMERO — comparado como texto, R$ 1.000 viria antes de R$ 90 e
 *     ninguém notaria, porque a tabela mostra os dois já formatados;
 *   * data é a do FATO (`data_ocorrencia`), com o dia do pedido só como
 *     recurso — é a mesma regra que a célula já usa para exibir;
 *   * motivo e status são comparados pelo RÓTULO que aparece na tela, não pela
 *     chave gravada: quem lê a coluna vê "Aguardando aprovação", não
 *     `aguardando_aprovacao`, e ordem alfabética que discorda do que está
 *     escrito parece defeito.
 *
 * Texto compara com `localeCompare('pt-BR')` para "Ângela" cair ao lado de
 * "Ana", e não depois de "Zuleica" como o `<` de code point faria.
 */

import { rotuloDoMotivo } from '../../shared/lib/diarias'
import type { Opcao } from '../../shared/lib/diarias'
import { STATUS_LABEL, rotuloDoStatus } from '../../shared/lib/premiacoes'
import type { Premiacao } from '../../shared/lib/premiacoes'
import { VAZIO } from '../../shared/lib/buscaNaColuna'
import type { ColunaBuscavel } from '../../shared/lib/buscaNaColuna'
import { formatarBRL, formatarData } from './lib'
import type { PerfilResumo } from './lib'
import { filtrarPorTexto, proximaOrdem } from '../../shared/lib/ordenacaoDeTabela'
import type { Direcao, OrdemDe } from '../../shared/lib/ordenacaoDeTabela'

/**
 * As colunas que ordenam.
 *
 * "Folha" e "Comprovante" ficam de fora de propósito: a competência é carimbada
 * na aprovação e fica vazia na maioria das linhas, e o comprovante é um botão —
 * ordenar por qualquer um dos dois embaralha a tabela sem responder pergunta
 * nenhuma.
 */
export const COLUNAS_ORDENAVEIS = ['colaborador', 'setor', 'motivo', 'valor', 'data', 'status'] as const

export type ColunaOrdenavel = (typeof COLUNAS_ORDENAVEIS)[number]

/** O nome da coluna na tela — no cabeçalho e no campo de busca, um só lugar. */
export const ROTULO_DA_COLUNA: Record<ColunaOrdenavel, string> = {
  colaborador: 'Colaborador',
  setor: 'Setor',
  motivo: 'Motivo',
  valor: 'Valor',
  data: 'Data',
  status: 'Status',
}

/**
 * Em que coluna a busca começa procurando.
 *
 * Nome, porque é a pergunta que se faz a uma lista de diárias antes de qualquer
 * outra — "o que o fulano recebeu". As outras entram quando alguém escolhe a
 * coluna, clicando no cabeçalho.
 */
export const COLUNA_DE_BUSCA_PADRAO: ColunaOrdenavel = 'colaborador'

/*
 * O ciclo de cliques mora em `shared/lib/ordenacaoDeTabela` — a folha de
 * pagamentos ordena pelas mesmas regras, e duas cópias divergiriam no primeiro
 * ajuste. Reexportados daqui para quem já os importava deste módulo continuar
 * importando de um lugar só.
 */
export { proximaOrdem }
export type { Direcao }

export type Ordem = OrdemDe<ColunaOrdenavel>

/** O que a tabela precisa saber para traduzir uma linha em texto legível. */
export interface ContextoDaOrdem {
  perfis: Record<string, PerfilResumo>
  motivos: readonly Opcao[]
}

/** O texto que a coluna mostra — vazio quando a tela desenharia "—". */
function textoDaColuna(
  s: Premiacao,
  coluna: ColunaOrdenavel,
  { perfis, motivos }: ContextoDaOrdem,
): string {
  switch (coluna) {
    case 'colaborador':
      return (s.beneficiario_id != null ? perfis[s.beneficiario_id]?.nome : null) ?? ''
    case 'setor':
      return s.setor ?? ''
    case 'motivo':
      return rotuloDoMotivo(motivos, s.motivo)
    case 'status':
      return STATUS_LABEL[s.status]
    case 'data':
      // ISO com zeros à esquerda: comparar como texto JÁ é comparar como data.
      return (s.data_ocorrencia ?? s.created_at).slice(0, 10)
    case 'valor':
      return ''
  }
}

/**
 * Compara duas linhas na coluna pedida.
 *
 * Devolve `null` quando uma das duas não tem o dado, para o chamador tratar o
 * vazio à parte — ele não é "o menor", é "o que não responde à pergunta".
 */
function compararPreenchidas(
  a: Premiacao,
  b: Premiacao,
  coluna: ColunaOrdenavel,
  ctx: ContextoDaOrdem,
): number {
  if (coluna === 'valor') return (a.valor ?? 0) - (b.valor ?? 0)
  return textoDaColuna(a, coluna, ctx).localeCompare(textoDaColuna(b, coluna, ctx), 'pt-BR', {
    sensitivity: 'base',
    numeric: true,
  })
}

/** A linha tem o dado desta coluna? Sem ele, a tabela desenha "—". */
function temDado(s: Premiacao, coluna: ColunaOrdenavel, ctx: ContextoDaOrdem): boolean {
  if (coluna === 'valor') return s.valor != null
  return textoDaColuna(s, coluna, ctx) !== ''
}

/**
 * A lista ordenada — uma CÓPIA, sempre.
 *
 * Sem ordem escolhida devolve a lista como veio (a do servidor, mais recente
 * primeiro). As linhas sem o dado da coluna vão para o fim nas DUAS direções:
 * se subissem ao topo no decrescente, a inversão pareceria ter engolido as
 * linhas de cima.
 *
 * A estabilidade do `sort` do ES2019 é o que mantém empate na ordem de chegada:
 * três diárias de R$ 125 não se remexem a cada clique.
 */
export function ordenarHistorico(
  solicitacoes: readonly Premiacao[],
  ordem: Ordem | null,
  ctx: ContextoDaOrdem,
): Premiacao[] {
  if (ordem == null) return [...solicitacoes]
  const sinal = ordem.direcao === 'asc' ? 1 : -1
  return [...solicitacoes].sort((a, b) => {
    const temA = temDado(a, ordem.coluna, ctx)
    const temB = temDado(b, ordem.coluna, ctx)
    if (!temA || !temB) return temA === temB ? 0 : temA ? -1 : 1
    return sinal * compararPreenchidas(a, b, ordem.coluna, ctx)
  })
}

/* ──────────────────────────── A busca da coluna ─────────────────────────── */

/**
 * O texto que a célula MOSTRA — é nele que a busca procura.
 *
 * Difere de `textoDaColuna`, que serve à comparação: lá a data é o ISO (que se
 * ordena como texto) e o valor não é texto nenhum (compara-se número). Quem
 * digita na busca está lendo a tela: procura "125" olhando para "R$ 125,00" e
 * "10/08" olhando para "10/08/2026".
 */
function textoVisivelDaColuna(s: Premiacao, coluna: ColunaOrdenavel, ctx: ContextoDaOrdem): string {
  if (coluna === 'valor') return s.valor != null ? formatarBRL(s.valor) : ''
  if (coluna === 'data') return formatarData((s.data_ocorrencia ?? s.created_at).slice(0, 10))
  return textoDaColuna(s, coluna, ctx)
}

/**
 * As linhas em que a coluna escolhida contém o texto buscado.
 *
 * A regra (busca vazia não filtra, comparação por pedaço, texto normalizado)
 * mora em `filtrarPorTexto`, no shared — a folha de pagamentos procura do mesmo
 * jeito, e é só o texto de cada célula que difere entre as duas.
 */
export function filtrarHistorico(
  solicitacoes: readonly Premiacao[],
  coluna: ColunaOrdenavel,
  busca: string,
  ctx: ContextoDaOrdem,
): Premiacao[] {
  return filtrarPorTexto(solicitacoes, coluna, busca, (s, c) => textoVisivelDaColuna(s, c, ctx))
}

/* ──────────────── O catálogo da tabela, para a pílula de busca ──────────── */

/**
 * AS SEIS COLUNAS COMO `ColunaBuscavel` — o que `useBuscaNaColuna` consome.
 *
 * A tabela de histórico (Reembolsos, Diárias, Notas fiscais) tinha a própria
 * busca e a própria ordem, acima; em 30/10/2026 a aba Reembolsos pediu os três
 * filtros da pílula (data, valor e status), e eles só existem no hook
 * compartilhado. Em vez de reescrever os filtros aqui, a tabela passou a
 * entregar ao hook o MESMO texto que estas funções já calculavam — e
 * `filtrarHistorico`/`ordenarHistorico` ficam para quem ainda as importa.
 *
 * O texto de cada coluna é o que a célula MOSTRA (ver `textoVisivelDaColuna`),
 * com o travessão no vazio para `ordenarPorCatalogo` mandar a linha sem dado
 * para o fim nas duas direções, como `ordenarHistorico` sempre fez.
 *
 * `textoDoStatus` troca o vocabulário da coluna de status: a aba Reembolsos
 * lê o fluxo do adiantamento ("Aguardando CFO", "Pagar", "Pago",
 * "Reprovado"), e tanto a busca quanto o filtro de status comparam com o que
 * está escrito na célula — então quem muda a célula muda aqui junto.
 */
export function colunasDoHistorico(
  opts: ContextoDaOrdem & { textoDoStatus?: (s: Premiacao) => string },
): ColunaBuscavel<Premiacao>[] {
  const ctx: ContextoDaOrdem = { perfis: opts.perfis, motivos: opts.motivos }
  const textoDoStatus = opts.textoDoStatus ?? ((s: Premiacao) => rotuloDoStatus(s.status, s.tipo))
  return COLUNAS_ORDENAVEIS.map((chave) => {
    const texto = (s: Premiacao): string => {
      if (chave === 'status') return textoDoStatus(s)
      const t = textoVisivelDaColuna(s, chave, ctx)
      return t === '' ? VAZIO : t
    }
    const coluna: ColunaBuscavel<Premiacao> = { chave, label: ROTULO_DA_COLUNA[chave], texto }
    /* A grandeza da ordem onde o texto não serve: o valor é número (R$ 1.000
       viria antes de R$ 90 por texto), e a data é o ISO, que se ordena como
       texto — a mesma regra de `compararPreenchidas`. */
    if (chave === 'valor') coluna.ordenarPor = (s) => s.valor ?? null
    if (chave === 'data') coluna.ordenarPor = (s) => (s.data_ocorrencia ?? s.created_at).slice(0, 10)
    return coluna
  })
}
