import {
  formatarBRL,
  lancamento,
  rotuloCompetencia,
  type FolhaLinha,
  type FolhaResposta,
} from './lib'

/**
 * O RELATÓRIO DA FOLHA DE PAGAMENTOS, em HTML para imprimir ou salvar em PDF.
 *
 * Devolve HTML em vez de abrir a janela, pelo mesmo arranjo dos relatórios de
 * vagas e de metas: a montagem é testável; a página só cuida do `window.open`
 * e do `print()` — o diálogo de impressão é onde vive o "Salvar como PDF".
 *
 * O relatório é uma FOTO da tela: mesmas colunas, mesmos números, nenhum
 * recálculo aqui — se a folha muda, é o servidor quem manda a nova.
 */
export function construirRelatorioFolhaHtml(folha: FolhaResposta, hoje: string): string {
  const esc = (s: string) =>
    s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c)

  const dataBr = hoje.slice(0, 10).split('-').reverse().join('/')
  const fechada = folha.status === 'fechada'

  const linhaHtml = (l: FolhaLinha) => {
    const cargo = l.cargo != null && l.cargo !== '' ? ` · ${esc(l.cargo)}` : ''
    const novato =
      l.novato != null
        ? `<br><i>proporcional desde ${l.novato.desde.slice(8, 10)}/${l.novato.desde.slice(5, 7)} · ${l.novato.dias}/30</i>`
        : ''
    const base =
      l.origem === 'sem_salario' ? '<i>sem salário</i>' : formatarBRL(l.base) + novato
    return (
      `<tr><td>${esc(l.nome ?? '—')}${cargo}</td>` +
      `<td class="num">${base}</td>` +
      `<td class="num">${l.minimo != null ? formatarBRL(l.minimo) : '—'}</td>` +
      `<td class="num">${formatarBRL(lancamento(l.adiantamentos).valor)}</td>` +
      `<td class="num">${formatarBRL(l.beneficios)}</td>` +
      `<td class="num">${formatarBRL(lancamento(l.diarias).valor)}</td>` +
      `<td class="num">${formatarBRL(lancamento(l.comissoes).valor)}</td>` +
      `<td class="num">${formatarBRL(l.descontos)}</td>` +
      `<td class="num"><b>${formatarBRL(l.liquido)}</b></td></tr>`
    )
  }

  const t = folha.totais
  const totaisHtml =
    `<tr class="tot"><td><b>Totais</b></td>` +
    `<td class="num"><b>${formatarBRL(t.base)}</b></td>` +
    `<td class="num">—</td>` +
    `<td class="num"><b>${formatarBRL(t.adiantamentos)}</b></td>` +
    `<td class="num"><b>${formatarBRL(t.beneficios)}</b></td>` +
    `<td class="num"><b>${formatarBRL(t.diarias ?? 0)}</b></td>` +
    `<td class="num"><b>${formatarBRL(t.comissoes ?? 0)}</b></td>` +
    `<td class="num"><b>${formatarBRL(t.descontos)}</b></td>` +
    `<td class="num"><b>${formatarBRL(t.liquido)}</b></td></tr>`

  const titulo = `Folha de pagamentos — ${rotuloCompetencia(folha.competencia)}`

  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<title>${titulo}</title>
<style>
  body{font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#2b2b2b;margin:32px;font-size:12px}
  h1{font-size:19px;margin:0 0 4px}
  .sub{color:#5b6472;font-size:12.5px;margin:0 0 18px}
  table{width:100%;border-collapse:collapse}
  th,td{text-align:left;padding:6px 7px;border-bottom:1px solid #eef1f6}
  th{font-size:10.5px;text-transform:uppercase;letter-spacing:.04em;color:#5b6472}
  td.num,th.num{text-align:right;white-space:nowrap}
  tr.tot td{background:#f2f5fa;border-top:2px solid #dfe5ee}
  .nota{color:#5b6472;font-size:11.5px;margin-top:14px}
  .no-print{float:right;border:1px solid #dfe5ee;border-radius:10px;background:#fff;padding:8px 14px;font:inherit;font-weight:600;color:#2b2b2b;cursor:pointer}
  @media print{body{margin:0}.no-print{display:none}}
</style></head><body>
<button class="no-print" onclick="window.print()">Baixar em PDF</button>
<h1>${titulo}</h1>
<p class="sub">Conexão RH · BRL Educação — ${fechada ? 'Fechada' : 'Aberta'} · gerado em ${dataBr}${
    fechada ? '' : '. <b>Folha ainda aberta: o número ainda pode mudar.</b>'
  }</p>
<table>
  <thead><tr><th>Colaborador</th><th class="num">Base</th><th class="num">Mín. garantido</th><th class="num">Adiantamentos</th><th class="num">Benefícios</th><th class="num">Diárias</th><th class="num">Comissão</th><th class="num">Descontos</th><th class="num">Líquido</th></tr></thead>
  <tbody>${folha.linhas.map(linhaHtml).join('')}${totaisHtml}</tbody>
</table>
<p class="nota">Líquido = base − adiantamentos − descontos + benefícios + diárias + comissão.
O reembolso NÃO entra na folha: ele é pago por fora, pelo Comprovante de pagamento.
A base usa o mínimo garantido quando vigente na competência; senão, o valor mensal da ficha.</p>
</body></html>`
}
