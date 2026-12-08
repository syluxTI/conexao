/**
 * A BUSCA POR COLUNA das tabelas do Financeiro — o catálogo de cada uma.
 *
 * A aba tem dez tabelas em sete componentes, e duas delas já buscavam por
 * coluna: o histórico (Reembolsos/Diárias/NF) e a folha de Pagamentos. Nessas
 * duas a coluna da busca era A MESMA que ordenava — escolhida pelo clique no
 * cabeçalho. Hoje a escolha é de um dropdown na pílula acima da tabela, e o
 * clique no título só ordena.
 *
 * POR QUE DESACOPLAR: o clique fazia duas coisas de uma vez, e as duas tinham
 * vocabulários diferentes de coluna útil. "Ordenar por valor" e "procurar em
 * valor" são perguntas distintas, e quem queria a segunda pagava a primeira —
 * reordenava a tabela debaixo dos olhos só para poder digitar. As outras oito
 * tabelas não tinham busca nenhuma, e não tinham porque não tinham cabeçalho
 * clicável: a busca estava presa a um mecanismo que só duas delas usavam.
 *
 * ⚠️ A BUSCA PROCURA O QUE A CÉLULA MOSTRA, e é por isso que cada coluna traz
 *    uma função `texto` em vez de um nome de campo. Quem digita está lendo a
 *    tela: procura "125" olhando para "R$ 125,00", "10/08" olhando para
 *    "10/08/2026" e "Ana" olhando para um nome que no banco é um UUID. Buscar
 *    no dado cru não acharia nenhum dos três.
 *
 *    A comparação (busca vazia não filtra, por pedaço, texto sem acento e sem
 *    caixa) mora em `filtrarPorTexto`, no shared — a mesma dos dois cabeçalhos
 *    clicáveis de antes, e é só o texto de cada célula que difere entre as
 *    tabelas.
 *
 * ⚠️ OS CATÁLOGOS SÃO FÁBRICAS, e recebem o que é da página (quem é o nome de
 *    um id, como se chama o pagamento daquela linha). Importar isso daqui
 *    puxaria `FinanceiroPage` para dentro de um módulo que ela importa; passar
 *    por parâmetro mantém o catálogo puro, deixa o teste entregar nomes falsos
 *    e declara, na assinatura, exatamente de que texto cada tabela depende.
 *
 * ⚠️ AS LINHAS SÃO FORMAS ESTRUTURAIS, não os tipos completos. `Premiacao` tem
 *    trinta campos e a busca usa seis; `RescisaoLinha` nem é exportada da
 *    página. Declarar só o que se lê é o mesmo arranjo de `LinhaDaFila` em
 *    `composicaoDaNf.ts`, e tem o mesmo efeito: o catálogo não quebra quando
 *    alguém acrescenta campo na linha.
 */

import { VAZIO } from '../../shared/lib/buscaNaColuna'
import type { ColunaBuscavel } from '../../shared/lib/buscaNaColuna'
import { MOTIVO_LABEL, STATUS_LABEL, formatarBRL, formatarData, formatarPercentual, rotuloCompetencia } from './lib'
import type { MotivoAdiantamento, StatusAdiantamento } from './lib'
import {
  MODALIDADE_COMPRA_LABEL,
  STATUS_LABEL as STATUS_LABEL_PREMIACAO,
  modalidadeDaCompra,
} from '../../shared/lib/premiacoes'
import type { Status as StatusPremiacao } from '../../shared/lib/premiacoes'
import { rotuloDaEtapaDaCompra } from './etapasDaCompra'

/*
 * O TIPO E O MOTOR DA BUSCA MORAM NO SHARED, e são reexportados daqui.
 *
 * Eles nasceram neste arquivo, quando a pílula era só do Financeiro. No dia em
 * que a segunda aba precisou deles, ficar aqui obrigaria outro módulo a
 * importar de `modules/financeiro` — um módulo importando do irmão, que é
 * exatamente a dependência que a pasta `shared` existe para evitar.
 *
 * A reexportação fica para quem já os importava deste módulo não ter que mudar
 * de porta: o que é do Financeiro (os oito catálogos abaixo) continua aqui.
 */
export { filtrarNaColuna, VAZIO } from '../../shared/lib/buscaNaColuna'
export type { ColunaBuscavel } from '../../shared/lib/buscaNaColuna'

/* ─────────────── Adiantamento · "Meus adiantamentos" ──────────────────── */

export interface LinhaDeAdiantamento {
  valor: number
  motivo: string | null
  recebimento_desejado: string | null
  status: string
  data_pagamento: string | null
  justificativa_rh: string | null
}

/**
 * As seis colunas de "Meus adiantamentos".
 *
 * "Resposta do RH" entra na busca mesmo só existindo na linha recusada: é
 * texto livre, e texto livre é justamente o que não se acha correndo o olho.
 */
export const COLUNAS_DOS_MEUS_ADIANTAMENTOS: readonly ColunaBuscavel<LinhaDeAdiantamento>[] = [
  { chave: 'valor', label: 'Valor', texto: (a) => formatarBRL(a.valor) },
  {
    chave: 'motivo',
    label: 'Motivo',
    texto: (a) => (a.motivo != null ? MOTIVO_LABEL[a.motivo as MotivoAdiantamento] : VAZIO),
  },
  {
    chave: 'recebimento',
    label: 'Recebimento desejado',
    texto: (a) => formatarData(a.recebimento_desejado),
  },
  {
    chave: 'status',
    label: 'Status',
    texto: (a) => STATUS_LABEL[a.status as StatusAdiantamento] ?? a.status,
  },
  { chave: 'pagamento', label: 'Data de pagamento', texto: (a) => formatarData(a.data_pagamento) },
  {
    chave: 'resposta',
    label: 'Resposta do RH',
    texto: (a) => (a.status === 'recusado' ? (a.justificativa_rh ?? VAZIO) : VAZIO),
  },
]

/* ───────────── Adiantamento · solicitações da gestão ──────────────────── */

export interface LinhaDaGestao {
  user_id: string
  created_at: string
  valor: number | null
  motivo: string | null
  status: string
  salario_base: number | null
  percentual: number | null
  data_pagamento: string | null
}

/**
 * As colunas da fila de adiantamentos da gestão.
 *
 * SEM COLUNA TIPO (25/10/2026). A lista juntava reembolso e diária, e a coluna
 * dizia qual era qual; desfeita a união, ela repetiria "Adiantamento" em toda
 * linha — e no dropdown da busca ofereceria procurar numa palavra que é a mesma
 * em todas elas.
 *
 * `decide` recorta o catálogo como recorta o `<thead>`: sem ele não há coluna
 * Motivo na tabela, e oferecê-la no dropdown deixaria escolher uma coluna que
 * não está na tela — a busca filtraria por um texto invisível.
 *
 * COLABORADOR É A PRIMEIRA, e isso tem consequência: a pílula abre na primeira
 * coluna do catálogo, e a pergunta que esta fila responde é "cadê o pedido do
 * Matheus".
 *
 * VALOR CARREGA O SALÁRIO E O PERCENTUAL, porque a célula os mostra na linha de
 * apoio ("20% de R$ 15.000"). Quem procura "15.000" está lendo aquilo. STATUS
 * CARREGA A DATA DE PAGAMENTO pela mesma razão.
 */
export function colunasDaGestaoDeSolicitacoes(opts: {
  decide: boolean
  nomeDe: (id: string) => string
  setorDe: (id: string) => string
}): ColunaBuscavel<LinhaDaGestao>[] {
  const { decide, nomeDe, setorDe } = opts
  const colunas: ColunaBuscavel<LinhaDaGestao>[] = [
    { chave: 'colaborador', label: 'Colaborador', texto: (l) => nomeDe(l.user_id) },
    { chave: 'area', label: 'Área', texto: (l) => setorDe(l.user_id) },
    { chave: 'solicitado', label: 'Solicitado em', texto: (l) => formatarData(l.created_at) },
    {
      chave: 'valor',
      label: 'Valor',
      texto: (l) => {
        const base =
          l.salario_base != null
            ? ` ${formatarPercentual(l.percentual)} de ${formatarBRL(l.salario_base)}`
            : ''
        return `${formatarBRL(l.valor)}${base}`
      },
      /* O TEXTO É COMPOSTO: "R$ 3.000,00 20% de R$ 15.000,00". A busca precisa
         dos dois números, a ordem precisa de um — e é o da coluna, não o do
         salário. Sem isto a grandeza cairia no texto inteiro e a tabela
         ordenaria pelo dígito que viesse primeiro na string. */
      ordenarPor: (l) => l.valor,
    },
  ]
  if (decide) {
    colunas.push({
      chave: 'motivo',
      label: 'Motivo',
      texto: (l) => (l.motivo != null ? MOTIVO_LABEL[l.motivo as MotivoAdiantamento] : VAZIO),
    })
  }
  colunas.push({
    chave: 'status',
    label: 'Status',
    texto: (l) => {
      const quando = l.data_pagamento != null ? ` ${formatarData(l.data_pagamento)}` : ''
      return `${STATUS_LABEL[l.status as StatusAdiantamento] ?? l.status}${quando}`
    },
    /* SÓ O RÓTULO DO STATUS ordena. Com a data de pagamento colada, a ordem
       passaria a ser por data dentro de cada status — e como a data só existe
       no agendado, metade da coluna ordenaria por uma coisa e metade por outra. */
    ordenarPor: (l) => STATUS_LABEL[l.status as StatusAdiantamento] ?? l.status,
  })
  return colunas
}

/* ───────────────────────── Rescisões em aberto ────────────────────────── */

export interface LinhaDeRescisao {
  nome: string | null
  cargo: string | null
  data_contrato: string | null
  data_saida: string | null
  total: number
  dias_trabalhados: number
  valor_dia: number
  /**
   * O status DERIVADO pelo servidor, no vocabulário do adiantamento
   * (30/10/2026): `aguardando_cfo`, `aprovado_para_pagamento`, `paga`,
   * `recusado`. É o que a célula mostra, e o que o filtro de status compara.
   */
  status: string
  /** Quando foi paga — a baixa antiga ou o distrato pago. A célula a mostra sob o chip. */
  data_pagamento: string | null
}

/**
 * As seis colunas das rescisões.
 *
 * "Valor" carrega as parcelas que a célula abre embaixo do total ("21 dias ×
 * R$ 150,00"): um total de rescisão que não se abre é número que ninguém
 * assina, e quem confere procura pelo pedaço, não pelo total. A coluna se
 * chamava "A pagar" até 30/10/2026; passou a "Valor" a pedido do dono do
 * sistema — é o nome que a fila de adiantamentos já usa, e é o nome que a
 * pastilha de ordem herda ("Ordenar por valor", não "por a pagar").
 *
 * "Status" é o rótulo do fluxo (`STATUS_LABEL`, o MESMO da fila de
 * adiantamentos) mais a data de pagamento quando houver — a célula mostra as
 * duas coisas, e quem procura "05/09" está olhando para a linha de apoio. O
 * menu que decide a etapa não entra: ele é controle, não texto.
 */
export const COLUNAS_DAS_RESCISOES: readonly ColunaBuscavel<LinhaDeRescisao>[] = [
  { chave: 'prestador', label: 'Prestador', texto: (l) => l.nome ?? VAZIO },
  { chave: 'cargo', label: 'Cargo', texto: (l) => l.cargo ?? VAZIO },
  { chave: 'entrada', label: 'Entrada', texto: (l) => formatarData(l.data_contrato) },
  { chave: 'saida', label: 'Saída', texto: (l) => formatarData(l.data_saida) },
  {
    chave: 'total',
    label: 'Valor',
    texto: (l) =>
      `${formatarBRL(l.total)} ${l.dias_trabalhados} dias × ${formatarBRL(l.valor_dia)}`,
    /* As parcelas entram na busca e NÃO na ordem: o valor é o total, e
       ordenar pela string traria os dias e o valor-dia para dentro da conta. */
    ordenarPor: (l) => l.total,
  },
  {
    chave: 'status',
    label: 'Status',
    texto: (l) => {
      const quando = l.data_pagamento != null ? ` ${formatarData(l.data_pagamento)}` : ''
      return `${STATUS_LABEL[l.status as StatusAdiantamento] ?? l.status}${quando}`
    },
    /* SÓ O RÓTULO ordena — a mesma razão da fila de adiantamentos: com a data
       colada, a ordem seria por data dentro de cada status, e a data só existe
       na paga. */
    ordenarPor: (l) => STATUS_LABEL[l.status as StatusAdiantamento] ?? l.status,
  },
]

/* ──────────────────────────────── Compras ─────────────────────────────── */

export interface LinhaDeCompra {
  solicitante_id: string
  created_at: string
  observacao: string | null
  /** Opcional porque só a compra tem: em `Premiacao` ela é `number | null | undefined`. */
  quantidade?: number | null
  /** 0122: o valor existe só na modalidade "pagamento anexado". */
  valor: number | null
  /** 0122: 'solicitacao' | 'pagamento'. NULL é compra anterior à migration. */
  modalidade?: string | null
  status: string
  justificativa_decisao: string | null
}

/**
 * As sete colunas de Compras.
 *
 * "Item" é a `observacao` — o slot de texto livre que neste tipo guarda o que
 * se quer comprar. É a coluna em que a busca mais vale, e a única maneira de
 * achar "cadeira" numa lista de duzentos pedidos.
 *
 * MODALIDADE E VALOR entraram com a 0122, e a busca por modalidade é a pergunta
 * de quem confere: "o que já foi comprado e está esperando conferência?" é
 * procurar por "pagamento" nessa coluna.
 */
export function colunasDasCompras(opts: {
  nomeDe: (id: string) => string
}): ColunaBuscavel<LinhaDeCompra>[] {
  return [
    { chave: 'solicitante', label: 'Solicitante', texto: (s) => opts.nomeDe(s.solicitante_id) },
    { chave: 'data', label: 'Data', texto: (s) => formatarData(s.created_at.slice(0, 10)) },
    { chave: 'item', label: 'Item', texto: (s) => s.observacao ?? VAZIO },
    {
      chave: 'quantidade',
      label: 'Quantidade',
      texto: (s) => (s.quantidade != null ? String(s.quantidade) : VAZIO),
      /* Número, e não o texto dele: `localeCompare` com `numeric` acerta "2"
         contra "10", mas depender disso é depender de um detalhe de collation
         onde a grandeza já está à mão. */
      ordenarPor: (s) => s.quantidade ?? null,
    },
    {
      chave: 'valor',
      label: 'Valor',
      /* Travessão no pedido, e não "R$ 0,00": a solicitação de compra não traz
         preço, e zero afirmaria que o item não custa nada. */
      texto: (s) => (s.valor != null ? formatarBRL(s.valor) : VAZIO),
      ordenarPor: (s) => s.valor ?? null,
    },
    {
      chave: 'modalidade',
      label: 'Modalidade',
      texto: (s) => MODALIDADE_COMPRA_LABEL[modalidadeDaCompra(s)],
      ordenarPor: (s) => MODALIDADE_COMPRA_LABEL[modalidadeDaCompra(s)],
    },
    {
      chave: 'status',
      label: 'Status',
      /* O VOCABULÁRIO DAS ETAPAS (04/11/2026): "Aguardando CFO", "Aguardando
         pagamento", "Pago", "Reprovado" — o mesmo que o chip da célula mostra,
         para a busca achar o que a tela escreve. */
      texto: (s) =>
        `${rotuloDaEtapaDaCompra(s.status)} ${s.justificativa_decisao ?? ''}`.trim(),
      /* A justificativa é texto livre do CFO e entra só na busca: ordenar por
         ela agruparia as reprovadas pelo que foi escrito, não pelo veredicto. */
      ordenarPor: (s) => rotuloDaEtapaDaCompra(s.status),
    },
  ]
}

/* ─────────────── Histórico · a mesa do CFO ─────────────────────────────── */

export interface LinhaDaMesa {
  setor: string | null
  valor: number | null
  observacao: string | null
  status: string
  solicitante_id: string
  decidido_em: string | null
  decidido_por: string | null
  justificativa_decisao: string | null
}

/* O catálogo do Histórico mudou de casa em 29/10/2026: é `COLUNAS_DO_HISTORICO`,
   em `historicoUnificado.ts`, sobre a linha que junta solicitações,
   adiantamentos e rescisões. `LinhaDaMesa` fica para os comprovantes. */
/* ─────────────────── Comprovantes de pagamento ────────────────────────── */

/**
 * As colunas da fila de comprovantes.
 *
 * "Comprovante" aqui é 'Aguardando comprovante' ou o rótulo do botão de baixar:
 * a célula mostra uma das duas coisas, e procurar "aguardando" é como se separa
 * o que falta do que já veio sem ler a coluna linha por linha.
 */
export function colunasDosComprovantes<L extends LinhaDaMesa>(opts: {
  quem: (linha: L) => string
  pagamento: (linha: L) => string
  anexos: (linha: L) => number
}): ColunaBuscavel<L>[] {
  return [
    { chave: 'beneficiario', label: 'Beneficiário', texto: opts.quem },
    { chave: 'setor', label: 'Setor', texto: (s) => s.setor ?? VAZIO },
    { chave: 'pagamento', label: 'Pagamento', texto: opts.pagamento },
    { chave: 'valor', label: 'Valor', texto: (s) => (s.valor != null ? formatarBRL(s.valor) : VAZIO) },
    {
      chave: 'aprovado',
      label: 'Aprovado em',
      texto: (s) => (s.decidido_em != null ? formatarData(s.decidido_em.slice(0, 10)) : VAZIO),
    },
    {
      chave: 'status',
      label: 'Status',
      texto: (s) => STATUS_LABEL_PREMIACAO[s.status as StatusPremiacao] ?? s.status,
    },
    {
      chave: 'comprovante',
      label: 'Comprovante',
      texto: (s) => (opts.anexos(s) === 0 ? 'Aguardando comprovante' : 'Anexado'),
    },
  ]
}

/* ──────────────────────── Comissões lançadas ──────────────────────────── */

export interface LinhaDeComissao {
  beneficiario_id: string | null
  solicitante_id: string
  valor: number | null
  data_ocorrencia: string | null
  created_at: string
  competencia_folha: string | null
  status: string
  justificativa_decisao: string | null
}

/**
 * As cinco colunas das comissões lançadas.
 *
 * COLABORADOR CARREGA QUEM LANÇOU ("por Marina"), porque a célula o mostra na
 * linha de apoio: é o que quem aprova lê antes de decidir, e é o que
 * `recusarAutoDecisao` usa para barrar a própria assinatura.
 *
 * A coluna se chama "Aprovação" e não "Status" — é o nome do `<th>`, e ali a
 * coluna é a decisão, não um estado qualquer.
 */
export function colunasDasComissoes(opts: {
  nomeDe: (id: string) => string
}): ColunaBuscavel<LinhaDeComissao>[] {
  return [
    {
      chave: 'colaborador',
      label: 'Colaborador',
      texto: (s) =>
        `${s.beneficiario_id != null ? opts.nomeDe(s.beneficiario_id) : VAZIO} por ${opts.nomeDe(s.solicitante_id)}`,
    },
    { chave: 'valor', label: 'Valor', texto: (s) => (s.valor != null ? formatarBRL(s.valor) : VAZIO) },
    {
      chave: 'data',
      label: 'Data',
      texto: (s) => formatarData((s.data_ocorrencia ?? s.created_at).slice(0, 10)),
    },
    {
      chave: 'folha',
      label: 'Folha',
      texto: (s) => (s.competencia_folha != null ? rotuloCompetencia(s.competencia_folha) : VAZIO),
    },
    {
      chave: 'aprovacao',
      label: 'Aprovação',
      texto: (s) =>
        `${STATUS_LABEL_PREMIACAO[s.status as StatusPremiacao] ?? s.status} ${s.justificativa_decisao ?? ''}`.trim(),
      /* Só o veredicto ordena; a justificativa é texto livre e fica na busca. */
      ordenarPor: (s) => STATUS_LABEL_PREMIACAO[s.status as StatusPremiacao] ?? s.status,
    },
  ]
}
