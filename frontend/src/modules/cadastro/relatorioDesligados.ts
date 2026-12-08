/**
 * O RELATÓRIO DOS PRESTADORES DESLIGADOS, em HTML para imprimir ou salvar em PDF.
 *
 * Devolve HTML em vez de abrir a janela, pelo mesmo arranjo do relatório do
 * histórico de ausências e do da folha: a montagem é testável; a aba só cuida
 * do `window.open` e do `print()` — o diálogo de impressão é onde vive o
 * "Salvar como PDF". Nenhuma dependência nova entra no bundle por causa disto.
 *
 * NÃO É .XLSX de propósito. O `relatorio.ts` deste mesmo módulo gera planilha, e
 * ela existe para a ficha dos ATIVOS, com um pop-up que escolhe bloco por bloco
 * o que vaza do portal. Aqui a pergunta é outra: quem saiu, quando e por quê —
 * sete colunas que já estão na tela e que ninguém vai somar. Pedir planilha para
 * isso seria dar ao RH um arquivo para formatar antes de mostrar a alguém.
 *
 * O relatório é uma FOTO DA TELA: sai filtrado pela busca em vigor e na mesma
 * ordem, e o cabeçalho escreve o recorte — uma folha solta com metade das saídas
 * e nada escrito sobre o filtro é pior do que não ter relatório.
 *
 * ⚠️ O PAPEL SAI DO PORTAL. Vai o que a tabela já mostra, mais a admissão e o
 * tempo de casa. Nada de ficha — Pix, endereço, salário e saúde não têm o que
 * fazer num relatório de saídas — e nada da `obs` do desligamento, que é
 * carimbo de importação (ver `linhaHtml`).
 */

import { MOTIVO_LABEL, formatarData, mesesEntre } from './lib'
import type { Desligamento, MotivoDesligamento, Prestador } from './lib'

/* ──────────────────────────── Os totais do cabeçalho ───────────────────── */

export interface TotaisDosDesligados {
  registros: number
  porMotivo: Record<MotivoDesligamento, number>
}

/**
 * O resumo que vai no topo do relatório.
 *
 * Quem está na lista SEM linha de desligamento conta em `registros` e em motivo
 * nenhum: ele veio da tabela da tela, que é a fonte, e inventar um motivo para
 * fechar a soma dos selos seria pior do que a soma não fechar.
 */
export function totaisDosDesligados(
  lista: readonly Prestador[],
  desligamentos: Record<string, Desligamento>,
): TotaisDosDesligados {
  const porMotivo: Record<MotivoDesligamento, number> = {
    a_pedido_prestador: 0,
    a_pedido_empresa: 0,
    pendente: 0,
  }
  for (const p of lista) {
    const motivo = desligamentos[p.id]?.motivo
    if (motivo != null) porMotivo[motivo] += 1
  }
  return { registros: lista.length, porMotivo }
}

/* ─────────────────────────────── O documento ───────────────────────────── */

export interface DadosDoRelatorioDeDesligados {
  /** As linhas JÁ filtradas pela busca, na ordem em que a tabela as mostra. */
  lista: readonly Prestador[]
  desligamentos: Record<string, Desligamento>
  /** Quantos desligados existem SEM busca — é o "de N" do cabeçalho. */
  total: number
  /** O termo buscado, como foi digitado. Vazio = sem recorte. */
  busca: string
  /** 'AAAA-MM-DD'. */
  hoje: string
}

function esc(s: string): string {
  return s.replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c,
  )
}

/** A classe do selo de motivo — a mesma leitura das cores da tela, em tinta. */
const CLASSE_DO_MOTIVO: Record<MotivoDesligamento, string> = {
  a_pedido_prestador: 'mt-neutro',
  a_pedido_empresa: 'mt-bad',
  pendente: 'mt-rev',
}

/**
 * Tempo de casa ATÉ A SAÍDA, não até hoje.
 *
 * O `tempoDeCasa` do `lib.ts` conta até a data que recebe, e quem o chama na
 * tela passa `hojeIso()` — correto para ativo, errado aqui: o contador de quem
 * saiu em 2023 continuaria andando, e o relatório diria que ele tem três anos
 * de casa numa empresa de onde já saiu.
 */
function tempoAteASaida(admissao: string | null, saida: string | null): string {
  if (admissao == null || admissao === '' || saida == null || saida === '') return '—'
  const meses = mesesEntre(admissao, saida)
  return `${meses} ${meses === 1 ? 'mês' : 'meses'}`
}

export function construirRelatorioDesligadosHtml(d: DadosDoRelatorioDeDesligados): string {
  const dataBr = formatarData(d.hoje)
  const totais = totaisDosDesligados(d.lista, d.desligamentos)
  const busca = d.busca.trim()
  const recortado = busca !== ''

  /*
   * UMA LINHA POR PESSOA, e nada embaixo dela.
   *
   * A `obs` do desligamento NÃO entra. Na prática ela é carimbo de importação
   * — "Importado da planilha de desligados (15/07/2026)" repetido em dezenas de
   * linhas —, e uma faixa dessas embaixo de cada nome dobrava o tamanho do PDF
   * para dizer de onde o registro veio, que é pergunta de quem mantém o banco e
   * não de quem lê o relatório.
   */
  const linhaHtml = (p: Prestador) => {
    const dl = d.desligamentos[p.id]
    const motivo =
      dl == null
        ? '<span class="mt mt-neutro">—</span>'
        : `<span class="mt ${CLASSE_DO_MOTIVO[dl.motivo]}">${esc(MOTIVO_LABEL[dl.motivo])}</span>`

    return (
      `<tr>` +
      `<td>${esc(p.nome ?? '—')}</td>` +
      `<td>${esc(p.cargo ?? '—')}</td>` +
      `<td>${esc(p.setor ?? '—')}</td>` +
      `<td>${motivo}</td>` +
      `<td class="num">${esc(formatarData(p.data_contrato))}</td>` +
      `<td class="num">${esc(formatarData(dl?.data))}</td>` +
      `<td class="num">${esc(tempoAteASaida(p.data_contrato, dl?.data ?? null))}</td>` +
      `</tr>`
    )
  }

  const corpo =
    d.lista.length === 0
      ? `<tr><td colspan="7" class="vazio">Nenhum desligado neste recorte.</td></tr>`
      : d.lista.map(linhaHtml).join('')

  /** Só os motivos presentes entram no resumo: zeros não informam nada. */
  const chipsDeMotivo = (Object.keys(totais.porMotivo) as MotivoDesligamento[])
    .filter((m) => totais.porMotivo[m] > 0)
    .map(
      (m) =>
        `<span class="chip ${CLASSE_DO_MOTIVO[m]}"><b>${totais.porMotivo[m]}</b> ${esc(
          MOTIVO_LABEL[m],
        )}</span>`,
    )
    .join('')

  const titulo = 'Prestadores desligados'

  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<title>${titulo} — Conexão RH</title>
<style>
  /* Retrato: são sete colunas estreitas, três delas datas curtas. Em paisagem,
     nome e cargo ficariam perdidos numa faixa de 25cm de largura. */
  @page{size:A4 portrait;margin:14mm}
  *{box-sizing:border-box}
  body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#2b2b2b;margin:32px;font-size:12px}
  h1{font-size:19px;margin:0 0 4px}
  .sub{color:#5b6472;font-size:12.5px;margin:0 0 4px}
  .recorte{color:#2b2b2b;font-size:12px;margin:0 0 16px;padding:8px 12px;background:#f2f5fa;border-left:3px solid #3a66c4;border-radius:0 8px 8px 0}
  .resumo{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 18px}
  .chip{border:1px solid #dfe5ee;border-radius:999px;padding:3px 10px;font-size:11.5px;color:#5b6472;background:#fff}
  .chip b{color:#2b2b2b}
  .chip.destaque{border-color:#c6d4f0;background:#eef2fb}
  .chip.mt-bad{border-color:#f0cfcf;background:#fdf3f3}
  .chip.mt-rev{border-color:#f0e0bf;background:#fdf9f0}
  .chip.mt-neutro{border-color:#dfe5ee;background:#f7f9fc}
  table{width:100%;border-collapse:collapse}
  /* O cabeçalho se repete em toda página: sem isto, da segunda folha em diante
     o relatório é uma grade de valores sem nome de coluna. */
  thead{display:table-header-group}
  th,td{text-align:left;padding:6px 7px;border-bottom:1px solid #eef1f6;vertical-align:top}
  th{font-size:10.5px;text-transform:uppercase;letter-spacing:.04em;color:#5b6472;border-bottom:1px solid #dfe5ee}
  td.num,th.num{text-align:right;white-space:nowrap}
  /* Nenhuma linha se parte entre duas folhas: cada registro é uma só. */
  tr{break-inside:avoid}
  .mt{display:inline-block;font-size:10.5px;font-weight:700;border-radius:999px;padding:1px 8px;border:1px solid #dfe5ee;background:#f7f9fc;color:#5b6472;white-space:nowrap}
  .mt-bad{border-color:#f0cfcf;background:#fdf3f3;color:#b02525}
  .mt-rev{border-color:#f0e0bf;background:#fdf9f0;color:#8a5a00}
  td.vazio{text-align:center;padding:24px;color:#5b6472}
  .nota{color:#5b6472;font-size:11.5px;margin-top:14px;line-height:1.6}
  .no-print{float:right;border:1px solid #dfe5ee;border-radius:10px;background:#fff;padding:8px 14px;font:inherit;font-weight:600;color:#2b2b2b;cursor:pointer}
  @media print{body{margin:0}.no-print{display:none}}
</style></head><body>
<button class="no-print" onclick="window.print()">Baixar em PDF</button>
<h1>${titulo}</h1>
<p class="sub">Conexão RH · BRL Educação — gerado em ${dataBr}</p>
<p class="recorte">${
    recortado
      ? `Busca: ${esc(busca)} — <b>${totais.registros} de ${d.total} desligados</b>. Este relatório NÃO é a lista inteira.`
      : 'Todos os prestadores desligados'
  }</p>
<div class="resumo">
  <span class="chip destaque"><b>${totais.registros}</b> ${
    totais.registros === 1 ? 'desligado' : 'desligados'
  }</span>
  ${chipsDeMotivo}
</div>
<table>
  <thead><tr>
    <th>Nome</th><th>Função</th><th>Setor</th><th>Motivo</th>
    <th class="num">Admissão</th><th class="num">Data de saída</th><th class="num">Tempo de casa</th>
  </tr></thead>
  <tbody>${corpo}</tbody>
</table>
<p class="nota">"Tempo de casa" conta os meses completos entre a admissão e a SAÍDA — não até hoje.
"Pendente" no motivo é saída importada que o RH ainda não levantou, e não um motivo de verdade.
O escopo é o de quem gerou o documento — a lista é a mesma que a aba Desligados mostra.</p>
</body></html>`
}
