import type { Meta, PerfilResumo, StatusMetaDerivado } from './lib'
import { STATUS_META_LABEL, formatarData, statusDaMeta } from './lib'

/**
 * Relatório de metas para apresentar à diretoria.
 *
 * A ANÁLISE é escrita pela IA (Claude), no backend — aqui ela chega pronta e
 * pode chegar `null`. O relatório é construído mesmo assim: os números são o
 * documento, a análise é o comentário. Se a API estiver fora do ar, o RH ainda
 * consegue imprimir e apresentar.
 *
 * O HTML sai por `window.open` + `print`, o mesmo caminho do People Analytics
 * (`modules/people/lib.ts`) e do espelho de ponto — nenhuma biblioteca de PDF.
 */

/** O que a IA devolve. Mesma forma no backend (`relatorioMetas.service.ts`). */
export interface AnaliseDeMetas {
  resumo: string
  destaques: string[]
  riscos: string[]
  recomendacoes: string[]
}

export interface LinhaMeta {
  dono: string
  nome: string
  setor: string
  titulo: string
  status: StatusMetaDerivado
  vencimento: string
}

export interface ResumoSetor {
  setor: string
  total: number
  cumpridas: number
  atrasadas: number
  inconclusas: number
  vencidas: number
  andamento: number
}

export interface ModeloRelatorioMetas {
  emitidoEm: string
  escopo: string
  total: number
  cumpridas: number
  /** Entregues fora do prazo — desfecho escolhido por quem fechou a meta. */
  atrasadas: number
  /** Encerradas sem entrega — também escolhido, e não derivado da data. */
  inconclusas: number
  /** Venceram SEM desfecho registrado: ninguém fechou, e o prazo passou. */
  vencidas: number
  andamento: number
  percentualCumprido: number
  porSetor: ResumoSetor[]
  linhas: LinhaMeta[]
  analise: AnaliseDeMetas | null
}

/** Do pior desfecho para o melhor dentro de cada pessoa: é o que a diretoria
 *  quer ver primeiro. */
const PESO_STATUS: Record<StatusMetaDerivado, number> = {
  vencida: 0,
  inconclusa: 1,
  atrasada: 2,
  andamento: 3,
  cumprida: 4,
}

export function montarModeloDeMetas(entrada: {
  metas: Meta[]
  perfis: Record<string, PerfilResumo>
  escopo: string
  analise: AnaliseDeMetas | null
}): ModeloRelatorioMetas {
  const { metas, perfis, escopo, analise } = entrada

  const linhas: LinhaMeta[] = metas.map((m) => {
    const perfil = m.user_id != null ? perfis[m.user_id] : undefined
    return {
      dono: m.user_id ?? `setor:${m.setor ?? ''}`,
      /*
       * A META DO SETOR (0105) entra no mesmo relatório, com o setor no lugar do
       * nome. Deixá-la como 'Sem nome' a jogaria no meio das metas de gente sem
       * ficha — e a diretoria leria uma meta da área como meta de um órfão.
       *
       * Sem perfil, um rótulo neutro: o RH lê 'Sem nome' e sabe que é dado
       * faltando. Um id cru no relatório da diretoria não diz nada a ninguém.
       */
      nome: m.setor != null ? `Setor ${m.setor}` : perfil?.nome ?? 'Sem nome',
      setor: m.setor ?? perfil?.setor ?? 'Sem setor',
      // As metas de 2026 nasceram sem `titulo` (a coluna veio na 0027) — cair
      // na descrição é o mesmo que a tela já faz.
      titulo: (m.titulo ?? '').trim() || m.descricao,
      status: statusDaMeta(m),
      vencimento: m.data_venc != null ? formatarData(m.data_venc) : '—',
    }
  })

  linhas.sort(
    (a, b) =>
      a.nome.localeCompare(b.nome, 'pt-BR') ||
      PESO_STATUS[a.status] - PESO_STATUS[b.status] ||
      a.titulo.localeCompare(b.titulo, 'pt-BR'),
  )

  const conta = (s: StatusMetaDerivado) => linhas.filter((l) => l.status === s).length
  const cumpridas = conta('cumprida')
  const atrasadas = conta('atrasada')
  const inconclusas = conta('inconclusa')
  const vencidas = conta('vencida')
  const total = linhas.length

  return {
    emitidoEm: new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }),
    escopo,
    total,
    cumpridas,
    atrasadas,
    inconclusas,
    vencidas,
    andamento: total - cumpridas - atrasadas - inconclusas - vencidas,
    // A entrega fora do prazo conta como cumprimento: a meta foi entregue, e é
    // isso que a taxa mede. O atraso aparece no KPI ao lado, não escondido aqui.
    percentualCumprido:
      total === 0 ? 0 : Math.round(((cumpridas + atrasadas) / total) * 100),
    porSetor: resumoPorSetor(linhas),
    linhas,
    analise,
  }
}

/** Um bloco por setor, do que tem mais meta vencida para o que tem menos. */
export function resumoPorSetor(linhas: LinhaMeta[]): ResumoSetor[] {
  const mapa = new Map<string, ResumoSetor>()
  for (const l of linhas) {
    const atual = mapa.get(l.setor) ?? {
      setor: l.setor,
      total: 0,
      cumpridas: 0,
      atrasadas: 0,
      inconclusas: 0,
      vencidas: 0,
      andamento: 0,
    }
    atual.total += 1
    if (l.status === 'cumprida') atual.cumpridas += 1
    else if (l.status === 'atrasada') atual.atrasadas += 1
    else if (l.status === 'inconclusa') atual.inconclusas += 1
    else if (l.status === 'vencida') atual.vencidas += 1
    else atual.andamento += 1
    mapa.set(l.setor, atual)
  }
  // O que a diretoria cobra primeiro é o que não foi entregue: vencidas e
  // inconclusas pesam juntas na ordenação.
  return [...mapa.values()].sort(
    (a, b) =>
      b.vencidas + b.inconclusas - (a.vencidas + a.inconclusas) ||
      b.total - a.total ||
      a.setor.localeCompare(b.setor, 'pt-BR'),
  )
}

/**
 * Escape de HTML. Título de meta é texto livre digitado pelo líder: sem isto,
 * um `<img onerror>` numa meta viraria script na janela de impressão.
 */
function esc(v: string): string {
  return v
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/** Cores da marca (`index.css`), literais porque o documento é outra janela. */
const COR = {
  navy: '#26356E',
  azul: '#314898',
  peri: '#AEB9E0',
  tint: '#EAEEF8',
  amarelo: '#FFCD01',
  verde: '#8BBF4A',
  vermelho: '#E63534',
  laranja: '#EF8219',
  tinta: '#2B2B2B',
  cinza: '#5B5F6B',
  linha: '#DDE1EA',
}

const CSS = `<style>
*{box-sizing:border-box}
body{font-family:Arial,Helvetica,sans-serif;color:${COR.tinta};padding:26px;background:#fff;margin:0}
.hd{border-bottom:3px solid ${COR.navy};padding-bottom:14px;margin-bottom:18px}
.hd h1{font-size:21px;margin:0;color:${COR.navy}}
.hd .sub{color:${COR.cinza};font-size:12px;margin-top:4px}
.kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-bottom:18px}
.kpi{border:1px solid ${COR.linha};border-left:5px solid ${COR.azul};border-radius:10px;padding:12px 14px}
.kpi b{font-size:26px;display:block;color:${COR.navy};line-height:1.1}
.kpi span{font-size:11.5px;color:${COR.cinza};text-transform:uppercase;letter-spacing:.05em;font-weight:700}
.kpi.ok{border-left-color:${COR.verde}}
.kpi.bad{border-left-color:${COR.vermelho}}
.kpi.wip{border-left-color:${COR.laranja}}
.kpi.warn{border-left-color:${COR.amarelo}}
.kpi.off{border-left-color:${COR.cinza}}
h2{font-size:12px;letter-spacing:.09em;text-transform:uppercase;color:${COR.cinza};margin:22px 0 10px;font-weight:700}
table{width:100%;border-collapse:collapse;font-size:12.5px}
th{text-align:left;background:${COR.tint};color:${COR.navy};font-size:11px;text-transform:uppercase;letter-spacing:.05em;padding:8px 10px;border-bottom:1px solid ${COR.linha}}
td{padding:8px 10px;border-bottom:1px solid ${COR.linha};vertical-align:top}
tr:nth-child(even) td{background:#FAFBFD}
.pill{display:inline-block;font-size:11px;font-weight:700;border-radius:999px;padding:2px 9px;white-space:nowrap}
.pill.cumprida{background:#EAF5DC;color:#4D7A1E}
.pill.vencida{background:#FBE4E4;color:#A82725}
.pill.andamento{background:#FDEEDC;color:#A55A0E}
.pill.atrasada{background:#FFF3D6;color:#8A6300}
.pill.inconclusa{background:#EDEEF2;color:#4B5162}
.ia{border:1px solid ${COR.peri};background:${COR.tint};border-radius:12px;padding:16px 18px;margin-bottom:18px}
.ia h3{margin:0 0 4px;font-size:15px;color:${COR.navy}}
.ia .fonte{font-size:11px;color:${COR.cinza};margin:0 0 12px}
.ia p.resumo{margin:0 0 14px;font-size:13.5px;line-height:1.55;color:#1F2A44}
.ia .colunas{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}
.ia h4{margin:0 0 6px;font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:${COR.cinza}}
.ia ul{margin:0;padding-left:17px;font-size:12.5px;line-height:1.5}
.ia li{margin-bottom:5px}
.ia .semanalise{margin:0;font-size:13px;color:${COR.cinza};line-height:1.5}
.rodape{margin-top:22px;padding-top:10px;border-top:1px solid ${COR.linha};font-size:11px;color:${COR.cinza}}
.faixa{height:4px;background:${COR.amarelo};margin-bottom:14px;border-radius:2px}
table,.kpi,.ia{break-inside:avoid}
tr{break-inside:avoid}
@media print{body{padding:0}}
</style>`

function bloco(titulo: string, itens: string[]): string {
  if (itens.length === 0) return ''
  return (
    `<div><h4>${esc(titulo)}</h4><ul>` +
    itens.map((i) => `<li>${esc(i)}</li>`).join('') +
    '</ul></div>'
  )
}

function secaoAnalise(analise: AnaliseDeMetas | null): string {
  if (analise == null) {
    // Dizer que faltou é melhor que um espaço em branco: quem apresenta precisa
    // saber que a leitura é dele, não que o sistema achou que estava tudo bem.
    return (
      '<div class="ia"><h3>Análise</h3>' +
      '<p class="semanalise">A análise automática não pôde ser gerada desta vez. ' +
      'Os números e a lista abaixo estão completos.</p></div>'
    )
  }
  return (
    '<div class="ia"><h3>Análise</h3>' +
    '<p class="fonte">Gerada por inteligência artificial a partir dos números deste relatório. ' +
    'Confira antes de apresentar.</p>' +
    `<p class="resumo">${esc(analise.resumo)}</p>` +
    '<div class="colunas">' +
    bloco('Destaques', analise.destaques) +
    bloco('Pontos de atenção', analise.riscos) +
    bloco('Recomendações', analise.recomendacoes) +
    '</div></div>'
  )
}

export function construirRelatorioMetasHtml(m: ModeloRelatorioMetas): string {
  const kpis =
    '<div class="kpis">' +
    `<div class="kpi"><b>${m.total}</b><span>Metas no período</span></div>` +
    `<div class="kpi ok"><b>${m.cumpridas}</b><span>Cumpridas · ${m.percentualCumprido}%</span></div>` +
    `<div class="kpi warn"><b>${m.atrasadas}</b><span>Atrasadas</span></div>` +
    `<div class="kpi off"><b>${m.inconclusas}</b><span>Inconclusas</span></div>` +
    `<div class="kpi bad"><b>${m.vencidas}</b><span>Vencidas sem desfecho</span></div>` +
    `<div class="kpi wip"><b>${m.andamento}</b><span>Em andamento</span></div>` +
    '</div>'

  const setores =
    m.porSetor.length === 0
      ? ''
      : '<h2>Por setor</h2><table><thead><tr><th>Setor</th><th>Metas</th><th>Cumpridas</th>' +
        '<th>Atrasadas</th><th>Inconclusas</th><th>Vencidas</th>' +
        '<th>Em andamento</th></tr></thead><tbody>' +
        m.porSetor
          .map(
            (s) =>
              `<tr><td>${esc(s.setor)}</td><td>${s.total}</td><td>${s.cumpridas}</td>` +
              `<td>${s.atrasadas}</td><td>${s.inconclusas}</td>` +
              `<td>${s.vencidas}</td><td>${s.andamento}</td></tr>`,
          )
          .join('') +
        '</tbody></table>'

  const detalhe =
    m.linhas.length === 0
      ? '<p>Nenhuma meta registrada no escopo deste relatório.</p>'
      : '<table><thead><tr><th>Colaborador</th><th>Setor</th><th>Meta</th><th>Prazo</th>' +
        '<th>Situação</th></tr></thead><tbody>' +
        m.linhas
          .map(
            (l) =>
              `<tr><td>${esc(l.nome)}</td><td>${esc(l.setor)}</td><td>${esc(l.titulo)}</td>` +
              `<td>${esc(l.vencimento)}</td>` +
              `<td><span class="pill ${l.status}">${esc(STATUS_META_LABEL[l.status])}</span></td></tr>`,
          )
          .join('') +
        '</tbody></table>'

  return (
    '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">' +
    '<title>Relatório de metas · Conexão RH</title>' +
    CSS +
    '</head><body>' +
    '<div class="faixa"></div>' +
    '<div class="hd"><h1>Relatório de metas</h1>' +
    `<div class="sub">Conexão RH · BRL Educação · ${esc(m.escopo)} · emitido em ${esc(m.emitidoEm)}</div></div>` +
    kpis +
    secaoAnalise(m.analise) +
    setores +
    '<h2>Metas, uma a uma</h2>' +
    detalhe +
    '<div class="rodape">Conexão RH · BRL Educação · documento interno, gerado sob demanda.</div>' +
    '</body></html>'
  )
}
