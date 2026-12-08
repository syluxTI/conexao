/**
 * O RELATÓRIO DO HISTÓRICO DE AUSÊNCIAS, em HTML para imprimir ou salvar em PDF.
 *
 * Devolve HTML em vez de abrir a janela, pelo mesmo arranjo do relatório da
 * folha e dos de vagas e metas: a montagem é testável; a página só cuida do
 * `window.open` e do `print()` — o diálogo de impressão é onde vive o "Salvar
 * como PDF". Nenhuma dependência nova entra no bundle por causa disto.
 *
 * O relatório é uma FOTO DA TELA, e isso tem duas consequências que importam:
 *
 *   * ele sai FILTRADO e ORDENADO como a tabela está. Gerar sempre o histórico
 *     inteiro faria o PDF desmentir a tela de quem acabou de recortar "só as
 *     recusadas da Ândrea" — por isso o cabeçalho escreve o recorte em vigor e,
 *     quando há filtro, diz de quantos registros aqueles saíram;
 *   * ele ignora a PAGINAÇÃO. Página é limite de leitura na tela, não de
 *     relatório: um PDF com as 20 primeiras linhas de 73 seria um recorte que
 *     ninguém pediu.
 *
 * O que a tabela da tela corta, aqui sai inteiro — motivo e resposta por
 * extenso, embaixo da linha a que pertencem. É a razão de o relatório existir.
 */

import {
  STATUS_LABEL,
  TIPO_LABEL,
  formatarDataDecisao,
  formatarDias,
  formatarPeriodo,
  nomeDoDecisor,
  origemDoRegistro,
  type Ausencia,
  type FiltroHistorico,
  type PerfilResumo,
  type StatusAusencia,
  type TipoAusencia,
} from './lib'
import { ROTULO_DA_COLUNA_DO_HISTORICO, type OrdemDoHistorico } from './tabelaDoHistorico'

/* ──────────────────────────── Os totais do rodapé ──────────────────────── */

export interface TotaisDoHistorico {
  registros: number
  porStatus: Record<StatusAusencia, number>
  porTipo: Record<TipoAusencia, number>
  /** Dias efetivamente ausentes: só o que foi APROVADO. */
  diasAprovados: number
}

/**
 * O resumo que vai no topo do relatório.
 *
 * `diasAprovados` conta só a aprovada de propósito: recusada e cancelada não
 * viraram ausência nenhuma, e somá-las daria um total de dias fora que nunca
 * aconteceram — o número que alguém levaria para uma conversa sobre
 * absenteísmo.
 */
export function totaisDoHistorico(linhas: readonly Ausencia[]): TotaisDoHistorico {
  const porStatus: Record<StatusAusencia, number> = {
    pendente: 0,
    aguardando_rh: 0,
    aprovada: 0,
    recusada: 0,
    cancelada: 0,
  }
  const porTipo: Record<TipoAusencia, number> = { recesso: 0, folga: 0, liberacao: 0, falta: 0 }
  let diasAprovados = 0
  for (const a of linhas) {
    porStatus[a.status] += 1
    porTipo[a.tipo] += 1
    if (a.status === 'aprovada') diasAprovados += Number(a.dias)
  }
  return { registros: linhas.length, porStatus, porTipo, diasAprovados }
}

/* ─────────────────────── O recorte, escrito por extenso ────────────────── */

const DIRECAO_LABEL = { asc: 'crescente', desc: 'decrescente' } as const

/**
 * O que este relatório contém, em uma frase.
 *
 * Existe para o PDF não poder ser confundido com o histórico inteiro depois de
 * impresso: três meses adiante, uma folha solta sobre a mesa com metade das
 * ausências e nada escrito sobre o filtro é pior do que não ter relatório.
 *
 * A pessoa sai pelo NOME. Um `user_id` no cabeçalho não diz nada a quem lê, e
 * se a RLS esconde o perfil o filtro simplesmente não é descrito — vazar o
 * UUID de alguém num papel que circula não é alternativa.
 */
export function descricaoDoRecorte(
  filtro: FiltroHistorico,
  ordem: OrdemDoHistorico | null,
  perfis: Record<string, PerfilResumo>,
): string {
  const partes: string[] = []
  const nome = filtro.pessoa === '' ? null : perfis[filtro.pessoa]?.nome
  if (nome != null && nome !== '') partes.push(`Pessoa: ${nome}`)
  if (filtro.tipo !== '') partes.push(`Tipo: ${TIPO_LABEL[filtro.tipo]}`)
  if (filtro.status !== '') partes.push(`Status: ${STATUS_LABEL[filtro.status]}`)
  if (ordem != null) {
    partes.push(
      `Ordenado por ${ROTULO_DA_COLUNA_DO_HISTORICO[ordem.coluna]} (${DIRECAO_LABEL[ordem.direcao]})`,
    )
  }
  return partes.length === 0 ? 'Todos os registros do histórico' : partes.join(' · ')
}

/* ─────────────────────────────── O documento ───────────────────────────── */

export interface DadosDoRelatorioDoHistorico {
  /** As linhas JÁ filtradas e ordenadas — todas elas, não só a página aberta. */
  linhas: readonly Ausencia[]
  perfis: Record<string, PerfilResumo>
  nomes: Record<string, string | null | undefined>
  /** Quantas linhas o histórico tem SEM filtro — é o "de N" do cabeçalho. */
  total: number
  filtro: FiltroHistorico
  ordem: OrdemDoHistorico | null
  /** 'AAAA-MM-DD'. */
  hoje: string
}

function esc(s: string): string {
  return s.replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c,
  )
}

/** A classe do selo de status — a mesma leitura das cores da tela, em tinta. */
const CLASSE_DO_STATUS: Record<StatusAusencia, string> = {
  pendente: 'st-neutro',
  aguardando_rh: 'st-neutro',
  aprovada: 'st-ok',
  recusada: 'st-bad',
  cancelada: 'st-neutro',
}

export function construirRelatorioHistoricoHtml(d: DadosDoRelatorioDoHistorico): string {
  const dataBr = d.hoje.slice(0, 10).split('-').reverse().join('/')
  const totais = totaisDoHistorico(d.linhas)
  const recortado = d.linhas.length !== d.total

  const linhaHtml = (a: Ausencia) => {
    const origem = origemDoRegistro(a)
    const decisor = nomeDoDecisor(a, d.nomes)
    const motivo = (a.motivo ?? '').trim()
    const resposta = (a.justificativa ?? '').trim()

    const principal =
      `<tr>` +
      `<td class="num">${esc(formatarDataDecisao(a))}</td>` +
      `<td>${esc(d.perfis[a.user_id]?.nome ?? '—')}</td>` +
      `<td><span class="tp tp-${a.tipo}">${esc(TIPO_LABEL[a.tipo])}</span></td>` +
      `<td class="num">${esc(formatarPeriodo(a))}</td>` +
      `<td class="num">${esc(formatarDias(a.dias))}</td>` +
      `<td><span class="st ${CLASSE_DO_STATUS[a.status]}">${esc(STATUS_LABEL[a.status])}</span></td>` +
      // O travessão some quando já há a marca do RH: "—" acima de "Lançamento
      // do RH" não acrescenta nada, e é o caso do líder sempre que a RLS
      // esconde o perfil de quem lançou.
      `<td>${origem != null && decisor === '—' ? '' : esc(decisor)}` +
      `${origem != null ? `<span class="marca">${esc(origem)}</span>` : ''}</td>` +
      `</tr>`

    // Sem motivo nem resposta não há segunda linha: uma faixa vazia embaixo de
    // cada folga de rotina encheria o PDF de ruído.
    //
    // UM `<tbody>` POR REGISTRO, e não um para a tabela toda: é o que mantém a
    // linha e a observação dela na mesma folha. `break-inside` num `<tr>` só
    // protege aquele `<tr>`; com os dois soltos no mesmo tbody, o motivo podia
    // abrir a página seguinte sozinho, sem dizer de quem é.
    if (motivo === '' && resposta === '') return `<tbody class="reg">${principal}</tbody>`

    const bloco =
      (motivo === '' ? '' : `<p><b>Motivo:</b> ${esc(motivo)}</p>`) +
      (resposta === '' ? '' : `<p><b>Resposta de quem decidiu:</b> ${esc(resposta)}</p>`)
    return `<tbody class="reg">${principal}<tr class="obs"><td colspan="7">${bloco}</td></tr></tbody>`
  }

  const corpo =
    d.linhas.length === 0
      ? `<tbody><tr><td colspan="7" class="vazio">Nenhuma ausência neste recorte.</td></tr></tbody>`
      : d.linhas.map(linhaHtml).join('')

  /** Só os tipos presentes entram no resumo: zeros não informam nada. */
  const chipsDeTipo = (Object.keys(totais.porTipo) as TipoAusencia[])
    .filter((t) => totais.porTipo[t] > 0)
    .map((t) => `<span class="chip"><b>${totais.porTipo[t]}</b> ${esc(TIPO_LABEL[t])}</span>`)
    .join('')

  const chipsDeStatus = (['aprovada', 'recusada', 'cancelada'] as StatusAusencia[])
    .filter((s) => totais.porStatus[s] > 0)
    .map(
      (s) =>
        `<span class="chip ${CLASSE_DO_STATUS[s]}"><b>${totais.porStatus[s]}</b> ${esc(STATUS_LABEL[s])}</span>`,
    )
    .join('')

  const titulo = 'Histórico de ausências'

  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<title>${titulo} — Conexão RH</title>
<style>
  /* Retrato: são sete colunas estreitas e dois blocos de texto livre embaixo
     das linhas. Em paisagem, o motivo viraria uma faixa de 25cm de largura,
     que é exatamente a leitura que o relatório existe para consertar. */
  @page{size:A4 portrait;margin:14mm}
  *{box-sizing:border-box}
  body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#2b2b2b;margin:32px;font-size:12px}
  h1{font-size:19px;margin:0 0 4px}
  .sub{color:#5b6472;font-size:12.5px;margin:0 0 4px}
  .recorte{color:#2b2b2b;font-size:12px;margin:0 0 16px;padding:8px 12px;background:#f2f5fa;border-left:3px solid #3a66c4;border-radius:0 8px 8px 0}
  .resumo{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 18px}
  .chip{border:1px solid #dfe5ee;border-radius:999px;padding:3px 10px;font-size:11.5px;color:#5b6472;background:#fff}
  .chip b{color:#2b2b2b}
  .chip.st-ok{border-color:#bfe0cc;background:#f0f8f3}
  .chip.st-bad{border-color:#f0cfcf;background:#fdf3f3}
  .chip.st-neutro{border-color:#dfe5ee;background:#f7f9fc}
  .chip.destaque{border-color:#c6d4f0;background:#eef2fb}
  table{width:100%;border-collapse:collapse}
  /* O cabeçalho se repete em toda página: sem isto, da segunda folha em diante
     o relatório é uma grade de valores sem nome de coluna. */
  thead{display:table-header-group}
  th,td{text-align:left;padding:6px 7px;border-bottom:1px solid #eef1f6;vertical-align:top}
  th{font-size:10.5px;text-transform:uppercase;letter-spacing:.04em;color:#5b6472;border-bottom:1px solid #dfe5ee}
  td.num,th.num{text-align:right;white-space:nowrap}
  /* O registro inteiro — a linha e a observação dela — cabe numa folha só: um
     motivo órfão no alto da página seguinte não diz de quem é. É o tbody por
     registro que faz isso valer para o par, e não só para cada tr isolado.
     (Sem crase nesta descrição: o CSS mora dentro de um template literal, e uma
     crase aqui fecharia a string no meio do documento.) */
  tbody.reg{break-inside:avoid}
  tr{break-inside:avoid}
  .marca{display:block;font-size:10px;color:#5b6472;font-style:italic}
  .tp{display:inline-block;font-size:11px;white-space:nowrap;border-left:3px solid #999;padding-left:6px}
  .tp-recesso{border-color:#3a66c4}
  .tp-folga{border-color:#8bbf4a}
  .tp-liberacao{border-color:#ef8219}
  .tp-falta{border-color:#b23b30}
  .st{display:inline-block;font-size:10.5px;font-weight:700;border-radius:999px;padding:1px 8px;border:1px solid #dfe5ee;background:#f7f9fc;color:#5b6472;white-space:nowrap}
  .st-ok{border-color:#bfe0cc;background:#f0f8f3;color:#15703f}
  .st-bad{border-color:#f0cfcf;background:#fdf3f3;color:#b02525}
  tr.obs td{border-bottom:1px solid #eef1f6;background:#fbfcfe;padding-top:0}
  tr.obs p{margin:0 0 3px;font-size:11.5px;line-height:1.5;color:#2b2b2b;white-space:pre-wrap;overflow-wrap:anywhere}
  tr.obs p:last-child{margin-bottom:0}
  tr.obs b{color:#5b6472;font-weight:700}
  td.vazio{text-align:center;padding:24px;color:#5b6472}
  .nota{color:#5b6472;font-size:11.5px;margin-top:14px;line-height:1.6}
  .no-print{float:right;border:1px solid #dfe5ee;border-radius:10px;background:#fff;padding:8px 14px;font:inherit;font-weight:600;color:#2b2b2b;cursor:pointer}
  @media print{body{margin:0}.no-print{display:none}}
</style></head><body>
<button class="no-print" onclick="window.print()">Baixar em PDF</button>
<h1>${titulo}</h1>
<p class="sub">Conexão RH · BRL Educação — gerado em ${dataBr}</p>
<p class="recorte">${esc(descricaoDoRecorte(d.filtro, d.ordem, d.perfis))}${
    recortado
      ? ` — <b>${totais.registros} de ${d.total} registros</b>. Este relatório NÃO é o histórico inteiro.`
      : ''
  }</p>
<div class="resumo">
  <span class="chip destaque"><b>${totais.registros}</b> ${totais.registros === 1 ? 'registro' : 'registros'}</span>
  <span class="chip destaque"><b>${formatarDias(totais.diasAprovados)}</b> ${
    totais.diasAprovados === 1 ? 'dia aprovado' : 'dias aprovados'
  }</span>
  ${chipsDeStatus}${chipsDeTipo}
</div>
<table>
  <thead><tr>
    <th class="num">Resolvido em</th><th>Colaborador</th><th>Tipo</th>
    <th class="num">Período</th><th class="num">Dias</th><th>Status</th><th>Decidido por</th>
  </tr></thead>
  ${corpo}
</table>
<p class="nota">"Motivo" é o que o solicitante escreveu ao pedir; "Resposta", o que quem recusou escreveu de volta —
os dois saem aqui por extenso, e não resumidos como na tela.
O total de dias conta só as ausências APROVADAS: recusada e cancelada não viraram ausência.
O escopo é o de quem gerou o documento — o gestor vê os liderados dele; o RH, a empresa inteira.</p>
</body></html>`
}
