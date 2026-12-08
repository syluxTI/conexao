import { fundoDoTimbre } from '../people/lib'
import { agruparPorDept } from './lib'
import { pessoasPorArea, pessoasPorCargo } from './pessoasDoCargo'
import type { JobDescription } from './lib'
import type { PessoaDoCargo } from './pessoasDoCargo'

function esc(valor: string | null | undefined): string {
  return String(valor ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function nomeDe(p: PessoaDoCargo): string {
  return (p.nome ?? '').trim() || 'Sem nome'
}

function lista(itens: readonly string[]): string {
  const limpos = itens.map((i) => i.trim()).filter((i) => i !== '')
  if (limpos.length === 0) return ''
  return `<ul>${limpos.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`
}

function faixaDaArea(dept: string, pessoas: readonly PessoaDoCargo[]): string {
  const chips =
    pessoas.length === 0
      ? '<span class="vazio">Nenhum colaborador ativo nesta área</span>'
      : pessoas.map((p) => `<span class="chip">${esc(nomeDe(p))}</span>`).join('')
  return (
    `<div class="faixa"><div class="faixa-h"><b>${esc(dept)}</b>` +
    `<span>${pessoas.length} ${pessoas.length === 1 ? 'colaborador' : 'colaboradores'}</span></div>` +
    `<div class="faixa-c">${chips}</div></div>`
  )
}

function blocoDoCargo(jd: JobDescription, ocupantes: readonly PessoaDoCargo[]): string {
  const quem =
    ocupantes.length === 0
      ? '<p class="ninguem">Nenhum colaborador neste cargo hoje.</p>'
      : `<div class="quem">${ocupantes
          .map((p) => `<span class="chip">${esc(nomeDe(p))}</span>`)
          .join('')}</div>`

  const metas =
    jd.metas.length === 0
      ? ''
      : '<table><thead><tr><th>Nível</th><th>Salário</th><th>Meta</th></tr></thead><tbody>' +
        jd.metas
          .map(
            (m) =>
              `<tr><td>${esc(m.nivel)}</td><td>${esc(m.salario)}</td><td>${esc(m.meta)}</td></tr>`,
          )
          .join('') +
        '</tbody></table>'

  const escolaridade =
    jd.escolaridade.length === 0
      ? ''
      : `<ul>${jd.escolaridade
          .map((e) => `<li><b>${esc(e.item)}:</b> ${esc(e.desc)}</li>`)
          .join('')}</ul>`

  return [
    '<section class="cargo">',
    `<h3>${esc(jd.cargo)}</h3>`,
    quem,
    jd.missao ? `<p class="missao">${esc(jd.missao)}</p>` : '',
    jd.perfil_comp ? `<h4>Perfil comportamental</h4><p>${esc(jd.perfil_comp)}</p>` : '',
    jd.perfil_tec ? `<h4>Perfil técnico</h4><p>${esc(jd.perfil_tec)}</p>` : '',
    metas ? `<h4>Metas por nível</h4>${metas}` : '',
    escolaridade ? `<h4>Escolaridade</h4>${escolaridade}` : '',
    jd.conhecimentos.length > 0
      ? `<h4>Conhecimentos e competências</h4>${lista(jd.conhecimentos)}`
      : '',
    jd.dia_a_dia.length > 0 ? `<h4>No dia a dia</h4>${lista(jd.dia_a_dia)}` : '',
    '</section>',
  ]
    .filter((p) => p !== '')
    .join('')
}

const FOLHA = `
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .folha { width: 100%; border-collapse: collapse; }
  .folha > thead td, .folha > tfoot td { padding: 0; border: 0; }
  .folha > thead td { height: 31mm; }
  .folha > tfoot td { height: 28mm; }
  .folha.sem-timbre > thead td { height: 14mm; }
  .folha.sem-timbre > tfoot td { height: 14mm; }
  .folha > tbody > tr > td { padding: 0 12mm; border: 0; vertical-align: top; }
  body {
    font-family: Arial, Helvetica, sans-serif;
    color: #1f2a44;
    margin: 0;
    font-size: 10.5px;
    line-height: 1.5;
  }
  h1 { font-size: 20px; margin: 0; letter-spacing: -.01em; }
  .sub { color: #5b5f6b; font-size: 11px; margin: 3px 0 0; }
  .capa { border-bottom: 2px solid #26356e; padding-bottom: 12px; margin-bottom: 18px; }
  h2 {
    font-size: 13px;
    margin: 0 0 10px;
    padding: 7px 11px;
    background: #26356e;
    color: #fff;
    border-radius: 6px;
    letter-spacing: .04em;
    text-transform: uppercase;
  }
  h3 { font-size: 12.5px; margin: 0 0 6px; color: #26356e; }
  h4 {
    font-size: 10px;
    margin: 10px 0 3px;
    text-transform: uppercase;
    letter-spacing: .07em;
    color: #5b5f6b;
  }
  p { margin: 0 0 4px; }
  .missao { font-style: italic; color: #3a4252; }
  ul { margin: 2px 0 0 16px; padding: 0; }
  li { margin-bottom: 2px; }
  table { width: 100%; border-collapse: collapse; margin-top: 3px; }
  th, td { border: 1px solid #dde1ea; padding: 4px 6px; text-align: left; vertical-align: top; }
  th { background: #eef2fa; font-size: 9.5px; text-transform: uppercase; letter-spacing: .05em; }
  .chip {
    display: inline-block;
    padding: 2px 9px;
    margin: 0 4px 4px 0;
    border-radius: 20px;
    background: #eef2fa;
    border: 1px solid #d3dcef;
    font-size: 9.5px;
    font-weight: 700;
    color: #26356e;
  }
  .quem { margin: 2px 0 6px; }
  .ninguem { color: #8a8f9c; font-size: 9.5px; font-style: italic; margin: 0 0 6px; }
  .faixa { border: 1px solid #dde1ea; border-radius: 8px; margin-bottom: 8px; overflow: hidden; }
  .faixa-h {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 10px;
    padding: 5px 10px;
    background: #f6f8fc;
    border-bottom: 1px solid #dde1ea;
    font-size: 10px;
  }
  .faixa-h b { color: #26356e; letter-spacing: .04em; }
  .faixa-h span { color: #5b5f6b; font-size: 9.5px; white-space: nowrap; }
  .faixa-c { padding: 8px 10px 5px; }
  .vazio { color: #8a8f9c; font-size: 9.5px; font-style: italic; }
  h2 { break-after: avoid; }
  .dept { margin-bottom: 4px; }
  .cargo { break-inside: avoid; margin-bottom: 14px; }
  .faixa { break-inside: avoid; }
  @media print { .dica { display: none; } }
  .dica {
    margin: 0 0 16px;
    padding: 8px 11px;
    background: #fff8e1;
    border: 1px solid #f3d9a6;
    border-radius: 7px;
    font-size: 11px;
  }
`

const TINTA_CLARA_DO_TEMA_ESCURO = ['#e8ebf6', '#b4bcd4']
const TINTA_DO_PAPEL = '#222629'

export function timbreParaPapelBranco(svg: string): string {
  let claro = svg
  for (const cor of TINTA_CLARA_DO_TEMA_ESCURO) {
    claro = claro.split(cor).join(TINTA_DO_PAPEL)
  }
  return claro
}

export interface RelatorioJdDados {
  catalogo: readonly JobDescription[]
  pessoas: readonly PessoaDoCargo[]
  hojeIso: string
  timbre?: string
}

export function nomeDoArquivoDoJd(hojeIso: string): string {
  return `Job Description BRL - ${hojeIso}.pdf`
}

export function montarRelatorioJd({
  catalogo,
  pessoas,
  hojeIso,
  timbre = '',
}: RelatorioJdDados): string {
  const porCargo = pessoasPorCargo(catalogo, pessoas)
  const areas = pessoasPorArea(catalogo, pessoas)
  const grupos = agruparPorDept([...catalogo])

  const corpo = grupos
    .map(
      (g) =>
        `<div class="dept"><h2>${esc(g.dept)}</h2>` +
        faixaDaArea(g.dept, areas.find((a) => a.dept === g.dept)?.pessoas ?? []) +
        g.itens.map((jd) => blocoDoCargo(jd, porCargo[jd.id] ?? [])).join('') +
        '</div>',
    )
    .join('')

  const quadro = areas.map((a) => faixaDaArea(a.dept, a.pessoas)).join('')

  const papel =
    timbre === '' ? '' : `<style>${fundoDoTimbre(timbreParaPapelBranco(timbre))}</style>`

  const miolo = [
    '<div class="capa">',
    '<h1>Job Description · BRL Educação</h1>',
    `<p class="sub">Catálogo completo de descrições de cargo — ${catalogo.length} cargos em ${grupos.length} áreas · ${esc(hojeIso)}</p>`,
    '</div>',
    '<p class="dica">Para salvar em PDF: no diálogo de impressão, escolha “Salvar como PDF” em Destino.</p>',
    '<h2>Quem trabalha em cada área</h2>',
    quadro,
    corpo,
  ].join('')

  return [
    '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">',
    `<title>${esc(nomeDoArquivoDoJd(hojeIso).replace(/[.]pdf$/, ''))}</title>`,
    `<style>${FOLHA}</style>`,
    papel,
    '</head><body>',
    `<table class="folha${timbre === '' ? ' sem-timbre' : ''}">`,
    '<thead><tr><td></td></tr></thead>',
    '<tfoot><tr><td></td></tr></tfoot>',
    `<tbody><tr><td>${miolo}</td></tr></tbody>`,
    '</table>',
    '</body></html>',
  ].join('')
}
