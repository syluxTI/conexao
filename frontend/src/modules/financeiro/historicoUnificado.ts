/**
 * O HISTÓRICO QUE CONTABILIZA TUDO (29/10/2026).
 *
 * A aba Histórico lia uma lista só — as solicitações que "chegaram à mesa" —
 * e deixava de fora o resto do Financeiro: a nota fiscal, a compra ainda em
 * triagem, a diária de evento antes do CRO, todos os adiantamentos e as
 * rescisões em aberto. Pedido do dono do sistema: TODOS os itens de TODAS as
 * tabelas do Financeiro entram na tabela do Histórico, e nenhum deles sai da
 * tabela onde nasceu por estar aqui.
 *
 * Este módulo é a régua disso, pura e testável: recebe as três fontes e
 * devolve UMA lista com a mesma forma — quem, o quê, quanto, quando foi
 * decidido, por quem, em que pé está, se tem comprovante. É a mesma forma que
 * a tabela já tinha; o que muda é de onde as linhas vêm.
 *
 * ⚠️ A RESCISÃO APROVADA NÃO ENTRA DUAS VEZES. Aprovar uma rescisão abre um
 *    DISTRATO em `solicitacoes_financeiras` (ver `aprovarRescisao` no service),
 *    e o distrato já é uma solicitação — já está na primeira fonte, com o
 *    título "Rescisão". Por isso a terceira fonte só contribui com as rescisões
 *    AINDA SEM distrato: são as que não tinham tela nenhuma aqui.
 *
 * ⚠️ NADA É FILTRADO POR STATUS. "Contabilizar" é o oposto de recortar: a
 *    compra reprovada na triagem, o adiantamento recusado e a NF aguardando
 *    entram com o status dizendo o que são. Quem quiser só o decidido tem o
 *    dropdown de status da pílula de busca.
 *
 * ⚠️ QUEM ALCANÇA A ABA já lê as três fontes inteiras: RH, C-Level, Financeiro
 *    e CFO leem todas as solicitações (policy da 0056), a lista da gestão de
 *    adiantamentos (`adiantamentos_da_gestao`, 0127) e as rescisões
 *    (`requireAcesso` da rota). Não há recorte de visão a fazer aqui.
 */

import type { ColunaBuscavel } from '../../shared/lib/buscaNaColuna'
import { VAZIO } from '../../shared/lib/buscaNaColuna'
import type { Premiacao } from '../../shared/lib/premiacoes'
import { STATUS_CLASSE, rotuloDoStatus } from '../../shared/lib/premiacoes'
import type { Adiantamento, StatusAdiantamento } from './lib'
import { MOTIVO_LABEL, STATUS_LABEL, formatarBRL, formatarData } from './lib'

/** Uma linha do Histórico, venha de onde vier. */
export interface LinhaDoHistorico {
  /** Única entre as três fontes — é a `key` da linha. */
  id: string
  origem: 'solicitacao' | 'adiantamento' | 'rescisao'
  /** O beneficiário, já com nome (ou a equipe, na premiação coletiva). */
  quem: string
  /** O título da coluna "Prêmio": "Adiantamento", "Rescisão", "Compra · 3 un."… */
  titulo: string
  /** A linha de apoio sob o título: o motivo da saída, o motivo do adiantamento. */
  detalhe: string | null
  valor: number | null
  /** ISO (data ou instante) de quando foi decidido; `null` enquanto espera. */
  decididoEm: string | null
  /** O nome de quem decidiu, ou travessão. */
  responsavel: string
  /** O status POR EXTENSO — já no vocabulário daquela fonte. */
  status: string
  /** A classe da etiqueta `.tp` — ver `STATUS_CLASSE` das premiações. */
  classe: string
  /** A justificativa da decisão, quando houve. */
  justificativa: string | null
  /** "Anexado", "Sem comprovante" ou travessão. */
  comprovante: string
  /** O instante de ORDENAÇÃO: o mais recente primeiro, como as tabelas de origem. */
  quando: string
}

/** O que o Histórico precisa de uma rescisão — subconjunto da `RescisaoLinha` da página. */
export interface RescisaoNoHistorico {
  user_id: string
  nome: string | null
  data_saida: string
  total: number
  pago: { pago_em: string; pago_por: string | null } | null
  /** Não nulo = já virou distrato, e o distrato é quem aparece. */
  aprovada: { distrato_id: string; status: string } | null
}

export interface FontesDoHistorico {
  solicitacoes: readonly Premiacao[]
  adiantamentos: readonly Adiantamento[]
  rescisoes: readonly RescisaoNoHistorico[]
  /** O mapa de nomes da página. `null`/desconhecido = travessão. */
  nomeDe: (id: string | null | undefined) => string
  /* As três regras de TELA da solicitação ficam na página, que é quem as tem:
     o título ("Rescisão" para o distrato, "Compra · N un."), o detalhe (o
     motivo da saída) e o rótulo do comprovante. Vêm como funções para este
     módulo não precisar conhecer a tela. */
  tituloDaSolicitacao: (s: Premiacao) => string
  detalheDaSolicitacao: (s: Premiacao) => string | null
  comprovanteDaSolicitacao: (s: Premiacao) => string
}

/**
 * A classe da etiqueta para cada status de ADIANTAMENTO, no vocabulário de
 * cores das premiações — a tabela é uma só e as etiquetas têm de ler igual:
 * o que espera é `liberacao`, o aprovado é `folga`, o pago é `paga`, o
 * recusado é `reprovada`.
 */
const CLASSE_DO_ADIANTAMENTO: Record<StatusAdiantamento, string> = {
  aguardando_cfo: 'liberacao',
  aguardando_cro: 'liberacao',
  solicitado: 'liberacao',
  aprovado_para_pagamento: 'folga',
  agendado: 'folga',
  paga: 'paga',
  recusado: 'reprovada',
}

function linhaDaSolicitacao(s: Premiacao, f: FontesDoHistorico): LinhaDoHistorico {
  return {
    id: `solicitacao:${s.id}`,
    origem: 'solicitacao',
    quem: s.equipe ?? (s.beneficiario_id != null ? f.nomeDe(s.beneficiario_id) : VAZIO),
    titulo: f.tituloDaSolicitacao(s),
    detalhe: f.detalheDaSolicitacao(s),
    valor: s.valor,
    decididoEm: s.decidido_em,
    responsavel: s.decidido_por != null ? f.nomeDe(s.decidido_por) : VAZIO,
    status: rotuloDoStatus(s.status, s.tipo),
    classe: STATUS_CLASSE[s.status] ?? '',
    justificativa: s.justificativa_decisao,
    comprovante: f.comprovanteDaSolicitacao(s),
    quando: s.created_at,
  }
}

/**
 * O adiantamento. "Decidido em" é o carimbo do CFO (0127) ou, pago, a data do
 * pagamento; o recusado não tem carimbo de data e fica em travessão — a tabela
 * de origem também não o tem. O MOTIVO vem na linha de apoio só para quem o
 * banco entrega (o RH): para os outros a função já o devolve nulo.
 */
function linhaDoAdiantamento(a: Adiantamento, f: FontesDoHistorico): LinhaDoHistorico {
  const decididoEm =
    a.status === 'paga'
      ? (a.data_pagamento ?? a.aprovado_cfo_em ?? null)
      : (a.aprovado_cfo_em ?? null)
  const decididoPor = a.decidido_por ?? a.aprovado_cfo_por ?? null
  return {
    id: `adiantamento:${a.id}`,
    origem: 'adiantamento',
    quem: f.nomeDe(a.user_id),
    titulo: 'Adiantamento',
    detalhe: a.motivo != null ? MOTIVO_LABEL[a.motivo] : null,
    valor: a.valor,
    decididoEm,
    responsavel: decididoPor != null ? f.nomeDe(decididoPor) : VAZIO,
    status: STATUS_LABEL[a.status] ?? a.status,
    classe: CLASSE_DO_ADIANTAMENTO[a.status] ?? '',
    justificativa: a.status === 'recusado' ? a.justificativa_rh : null,
    comprovante: VAZIO,
    quando: a.created_at,
  }
}

/** A rescisão ainda sem distrato: "Em aberto", ou "Paga" com a data da baixa. */
function linhaDaRescisao(r: RescisaoNoHistorico, f: FontesDoHistorico): LinhaDoHistorico {
  return {
    id: `rescisao:${r.user_id}:${r.data_saida}`,
    origem: 'rescisao',
    quem: r.nome ?? VAZIO,
    titulo: 'Rescisão',
    detalhe: `Saída em ${formatarData(r.data_saida)}`,
    valor: r.total,
    decididoEm: r.pago?.pago_em ?? null,
    responsavel: r.pago?.pago_por != null ? f.nomeDe(r.pago.pago_por) : VAZIO,
    status: r.pago != null ? 'Paga' : 'Em aberto',
    classe: r.pago != null ? 'paga' : 'liberacao',
    justificativa: null,
    comprovante: VAZIO,
    quando: r.data_saida,
  }
}

/**
 * As três fontes numa lista só, do mais recente para o mais antigo.
 *
 * A ordem é por `quando` como TEXTO: `created_at` é ISO com instante e
 * `data_saida` é ISO só com a data, e os dois se comparam entre si pelo prefixo
 * — o mesmo atalho de `comoData` e de `intervaloDoRecorte`. O `sort` é
 * estável: duas linhas no mesmo instante ficam na ordem em que entraram.
 */
export function montarHistorico(f: FontesDoHistorico): LinhaDoHistorico[] {
  const linhas: LinhaDoHistorico[] = [
    ...f.solicitacoes.map((s) => linhaDaSolicitacao(s, f)),
    ...f.adiantamentos.map((a) => linhaDoAdiantamento(a, f)),
    ...f.rescisoes.filter((r) => r.aprovada == null).map((r) => linhaDaRescisao(r, f)),
  ]
  return linhas.sort((a, b) => (a.quando < b.quando ? 1 : a.quando > b.quando ? -1 : 0))
}

/**
 * O catálogo da tabela do Histórico — as mesmas sete colunas de sempre, agora
 * sobre a linha unificada. Os `label` são os `<th>`; as `chave` são as que a
 * pílula de busca e o cabeçalho ordenável já conheciam.
 *
 * Status ordena pelo RÓTULO, sem a justificativa: ordenar pelo texto buscável
 * agruparia as reprovadas pelo que foi escrito, não pelo veredicto.
 */
export const COLUNAS_DO_HISTORICO: readonly ColunaBuscavel<LinhaDoHistorico>[] = [
  { chave: 'beneficiario', label: 'Beneficiário', texto: (l) => l.quem },
  { chave: 'premio', label: 'Prêmio', texto: (l) => `${l.titulo} ${l.detalhe ?? ''}`.trim() },
  { chave: 'valor', label: 'Valor', texto: (l) => (l.valor != null ? formatarBRL(l.valor) : VAZIO) },
  {
    chave: 'decidido',
    label: 'Decidido em',
    texto: (l) => (l.decididoEm != null ? formatarData(l.decididoEm.slice(0, 10)) : VAZIO),
  },
  { chave: 'responsavel', label: 'Responsável', texto: (l) => l.responsavel },
  {
    chave: 'status',
    label: 'Status',
    texto: (l) => `${l.status} ${l.justificativa ?? ''}`.trim(),
    ordenarPor: (l) => l.status,
  },
  { chave: 'comprovante', label: 'Comprovante', texto: (l) => l.comprovante },
]
