import {
  DIAS_SEMANA,
  ehDiaUtil,
  faltaNoDia,
  formatarDiaCurto,
  formatarMinutos,
  formatarSaldo,
  jornadaDiaMin,
  marcacaoImpar,
  minutosDosPares,
  minutosParaHHMM,
  rotuloMes,
  saldoDasMarcacoes,
} from './lib'
import type { DiaDoEspelho, LinhaDoEspelho, PontoConfig, ResumoDoMes } from './lib'

/**
 * O espelho do mês fora da tela: impresso (para assinar) e em .xlsx. Vale para
 * o RH, que imprime o de qualquer CLT, e para o colaborador, que imprime o seu.
 */
export interface EspelhoParaExportar {
  nome: string | null
  cargo: string | null
  ano: number
  /** 0–11 */
  mes: number
  linhas: LinhaDoEspelho[]
  cfg: Pick<PontoConfig, 'horas_semana' | 'dias_trabalho' | 'tolerancia_min'>
  hojeIso: string
  resumo: ResumoDoMes
}

/** '08:00 · 12:00 · 13:00* · 17:30' — o asterisco marca a incluída por ajuste. */
export function textoDasMarcacoes(registro: DiaDoEspelho): string {
  return registro.marcacoes.map((m) => `${m.hora}${m.origem === 'ajuste' ? '*' : ''}`).join(' · ')
}

/** A coluna de ocorrências: falta, saída que faltou, folga, o que foi desconsiderado. */
function ocorrencias(l: LinhaDoEspelho, d: EspelhoParaExportar): string {
  const itens: string[] = []
  if (faltaNoDia(l.horas, d.cfg.dias_trabalho, l.iso, d.hojeIso, l.feriado)) itens.push('Falta')
  if (marcacaoImpar(l.horas, l.iso, d.hojeIso)) itens.push('Sem saída')
  if (l.feriado != null) itens.push(`Feriado · ${l.feriado}`)
  if (l.feriado == null && !ehDiaUtil(l.iso, d.cfg.dias_trabalho) && l.horas.length === 0) {
    itens.push('Folga')
  }
  if (l.registro.desconsideradas.length > 0) {
    itens.push(`Desconsiderada(s): ${l.registro.desconsideradas.map((m) => m.hora).join(', ')}`)
  }
  return itens.join(' · ')
}

function esc(texto: string): string {
  return texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Abre a janela de impressão. `false` quando o navegador bloqueou o pop-up. */
export function imprimirEspelho(d: EspelhoParaExportar): boolean {
  const linhas = d.linhas
    .map((l) => {
      const trabalhado = minutosDosPares(l.horas)
      const saldo = saldoDasMarcacoes(l.horas, d.cfg, l.iso, d.hojeIso, l.feriado)
      return `<tr>
        <td>${formatarDiaCurto(l.iso)} · ${DIAS_SEMANA[l.diaSemana]}</td>
        <td>${textoDasMarcacoes(l.registro) || '—'}</td>
        <td>${trabalhado != null ? formatarMinutos(trabalhado) : '—'}</td>
        <td>${saldo != null ? formatarSaldo(saldo) : '—'}</td>
        <td>${esc(ocorrencias(l, d))}</td>
      </tr>`
    })
    .join('')

  const html = `
    <meta charset="utf-8" />
    <title>Espelho de ponto — ${esc(d.nome ?? '')} — ${rotuloMes(d.ano, d.mes)}</title>
    <style>
      body { font-family: Arial, Helvetica, sans-serif; color: #2b2b2b; font-size: 12px; margin: 32px; }
      h1 { font-size: 18px; margin: 0; }
      .sub { color: #5b5f6b; margin: 4px 0 18px; }
      table { width: 100%; border-collapse: collapse; margin-top: 12px; }
      th, td { border: 1px solid #c7ceea; padding: 5px 8px; text-align: left; }
      th { background: #eaeef8; font-size: 11px; text-transform: uppercase; letter-spacing: .04em; }
      tfoot td { font-weight: bold; }
      .nota { color: #5b5f6b; margin-top: 8px; }
      .ass { display: flex; gap: 60px; margin-top: 64px; }
      .ass div { flex: 1; border-top: 1px solid #2b2b2b; padding-top: 6px; text-align: center; }
    </style>
    <h1>BRL · Espelho de ponto</h1>
    <p class="sub">
      ${esc(d.nome ?? '—')}${d.cargo != null ? ` · ${esc(d.cargo)}` : ''} · Contrato CLT<br />
      Competência: ${rotuloMes(d.ano, d.mes)} · Jornada: ${d.cfg.horas_semana}h semanais em
      ${d.cfg.dias_trabalho.length} dias (${formatarMinutos(jornadaDiaMin(d.cfg))}/dia) ·
      Tolerância: ${d.cfg.tolerancia_min}min
    </p>
    <table>
      <thead>
        <tr><th>Dia</th><th>Marcações</th><th>Trabalhado</th><th>Saldo</th><th>Ocorrências</th></tr>
      </thead>
      <tbody>${linhas}</tbody>
      <tfoot>
        <tr>
          <td colspan="2">Totais — ${d.resumo.diasTrabalhados} dia(s) trabalhado(s) ·
            ${d.resumo.faltas} falta(s)</td>
          <td>${formatarMinutos(d.resumo.horasTrabalhadas)}</td>
          <td>${formatarSaldo(d.resumo.saldo)}</td>
          <td></td>
        </tr>
      </tfoot>
    </table>
    <p class="nota">As marcações se alternam entre entrada e saída. * incluída por ajuste aprovado.</p>
    <div class="ass">
      <div>Assinatura do colaborador</div>
      <div>Assinatura do responsável (RH)</div>
    </div>
  `
  const janela = window.open('', '_blank')
  if (!janela) return false
  janela.document.write(html)
  janela.document.close()
  janela.focus()
  janela.print()
  return true
}

/**
 * O espelho em .xlsx de verdade — não CSV renomeado, que dependia do separador
 * configurado na máquina de quem abre. A biblioteca vem por import dinâmico:
 * só pesa no bundle de quem clica em exportar.
 */
export async function exportarEspelhoExcel(d: EspelhoParaExportar): Promise<void> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')

  const cabecalho = ['Dia', 'Dia da semana', 'Marcações', 'Trabalhado', 'Saldo', 'Ocorrências'].map((value) => ({
    value,
    fontWeight: 'bold' as const,
    backgroundColor: '#EEF2F8',
  }))

  const linhas = d.linhas.map((l) => {
    const texto = ocorrencias(l, d)
    return [
      { value: formatarDiaCurto(l.iso), type: String },
      { value: DIAS_SEMANA[l.diaSemana], type: String },
      { value: textoDasMarcacoes(l.registro), type: String },
      { value: minutosParaHHMM(minutosDosPares(l.horas)), type: String },
      { value: minutosParaHHMM(saldoDasMarcacoes(l.horas, d.cfg, l.iso, d.hojeIso, l.feriado)), type: String },
      // Falta em vermelho: é o que o RH procura ao abrir a planilha.
      { value: texto, type: String, color: texto.startsWith('Falta') ? '#C0392B' : undefined },
    ]
  })

  const totais = [
    { value: 'Totais', fontWeight: 'bold' as const },
    { value: '', type: String },
    { value: '', type: String },
    { value: minutosParaHHMM(d.resumo.horasTrabalhadas), fontWeight: 'bold' as const, type: String },
    { value: minutosParaHHMM(d.resumo.saldo), fontWeight: 'bold' as const, type: String },
    { value: `${d.resumo.faltas} falta(s)`, fontWeight: 'bold' as const, type: String },
  ]

  const arquivo = writeXlsxFile([cabecalho, ...linhas, totais], {
    columns: [{ width: 12 }, { width: 14 }, { width: 44 }, { width: 12 }, { width: 10 }, { width: 34 }],
    sheet: rotuloMes(d.ano, d.mes),
  })
  const nome = (d.nome ?? 'colaborador').replace(/\s+/g, '_')
  await arquivo.toFile(`ponto_${nome}_${d.ano}-${String(d.mes + 1).padStart(2, '0')}.xlsx`)
}
