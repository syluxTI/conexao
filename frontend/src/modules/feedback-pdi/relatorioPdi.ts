import type { CategoriaMetaPdi, PdiCheckin, PdiMeta, PdiPlano, StatusMetaPdi } from './lib'
import {
  ETAPA_PDI_LABEL,
  MARCOS_CHECKIN,
  STATUS_META_PDI_LABEL,
  STATUS_PDI_LABEL,
  TRILHA_LABEL,
  formatarData,
} from './lib'

/**
 * Relatório de um ciclo de PDI — o documento que o histórico abre.
 *
 * Ele tem dois destinos e um só modelo: o modal da tela, para a conversa de
 * fechamento com o colaborador, e a folha impressa, para o arquivo do RH. Por
 * isso o que está aqui é MODELO, não JSX — `montarModeloDoPdi` devolve os dados
 * já rotulados e formatados, e cada destino só decide como desenhá-los. Divergir
 * os dois seria ter um relatório na tela e outro no papel.
 *
 * O HTML sai por `window.open` + `print`, o mesmo caminho do relatório de metas
 * (`relatorioMetas.ts`), do People Analytics e do espelho de ponto — nenhuma
 * biblioteca de PDF.
 */

export interface LinhaMetaPdi {
  categoria: CategoriaMetaPdi
  descricao: string
  pontoAtencao: string
  trilha: string
  status: StatusMetaPdi
  statusLabel: string
}

export interface LinhaCheckinPdi {
  marco: string
  data: string
  texto: string
  /** Alguém registrou este marco? Data OU texto já conta. */
  preenchido: boolean
}

export interface ModeloRelatorioPdi {
  emitidoEm: string
  nome: string
  ciclo: string
  cargo: string
  perfil: string
  dataInicio: string
  etapa: string
  status: string
  atualizadoEm: string
  comportamentais: LinhaMetaPdi[]
  tecnicas: LinhaMetaPdi[]
  checkins: LinhaCheckinPdi[]
  /** Quantos dos seis marcos têm registro — o denominador é sempre 6. */
  checkinsFeitos: number
  avaliacao: {
    entregas: string
    desenvolvimento: string
    recomendacao: string
    comentario: string
  }
}

/** Campo vazio vira travessão: PDI antigo não tem etapa nem início (0027). */
function ou(valor: string | null | undefined): string {
  const t = (valor ?? '').trim()
  return t === '' ? '—' : t
}

export function montarModeloDoPdi(entrada: {
  plano: PdiPlano
  metas: PdiMeta[]
  checkins: PdiCheckin[]
  nome: string
}): ModeloRelatorioPdi {
  const { plano, metas, checkins, nome } = entrada

  /*
   * A ordem é a que o líder gravou, não a que o PostgREST devolveu. Meta sem
   * `ordem` (as de antes da coluna) vai para o fim, em vez de embaralhar as que
   * têm — daí o Infinity, e não 0.
   */
  const ordenadas = [...metas].sort((a, b) => (a.ordem ?? Infinity) - (b.ordem ?? Infinity))

  const linhas = (categoria: CategoriaMetaPdi): LinhaMetaPdi[] =>
    ordenadas
      .filter((m) => m.categoria === categoria)
      .map((m) => ({
        categoria,
        descricao: m.descricao,
        pontoAtencao: ou(m.ponto_atencao),
        trilha: m.trilha != null ? TRILHA_LABEL[m.trilha] : '—',
        status: m.status,
        statusLabel: STATUS_META_PDI_LABEL[m.status],
      }))

  const porMarco = new Map(checkins.map((c) => [c.marco, c]))
  /*
   * Os seis marcos SEMPRE, mesmo os que ninguém preencheu. Mostrar só o que foi
   * registrado deixaria o relatório com cara de completo tendo metade do
   * acompanhamento em falta — e é exatamente esse buraco que a conversa de
   * fechamento precisa enxergar.
   */
  const linhasCheckin: LinhaCheckinPdi[] = MARCOS_CHECKIN.map((marco) => {
    const c = porMarco.get(marco)
    const data = (c?.data ?? '').trim()
    const texto = (c?.texto ?? '').trim()
    return {
      marco,
      data: data === '' ? '—' : formatarData(data),
      texto: texto === '' ? '—' : texto,
      preenchido: data !== '' || texto !== '',
    }
  })

  return {
    emitidoEm: new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }),
    nome,
    ciclo: ou(plano.ciclo),
    cargo: ou(plano.cargo),
    perfil: ou(plano.perfil),
    dataInicio: plano.data_inicio ? formatarData(plano.data_inicio) : '—',
    etapa: plano.etapa != null ? ETAPA_PDI_LABEL[plano.etapa] : '—',
    status: STATUS_PDI_LABEL[plano.status],
    atualizadoEm: formatarData(plano.updated_at ?? plano.created_at),
    comportamentais: linhas('comportamental'),
    tecnicas: linhas('tecnica'),
    checkins: linhasCheckin,
    checkinsFeitos: linhasCheckin.filter((c) => c.preenchido).length,
    avaliacao: {
      entregas: ou(plano.aval_entregas),
      desenvolvimento: ou(plano.aval_desenvolvimento),
      recomendacao: ou(plano.aval_recomendacao),
      comentario: ou(plano.comentario_colaborador),
    },
  }
}

/**
 * Escape de HTML. Descrição de meta e texto de check-in são digitados pelo
 * líder: sem isto, um `<img onerror>` numa meta viraria script na janela de
 * impressão — que é aberta por `window.open` e enxerga o `opener`.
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
  cinza: '#5B5F6B',
  tinta: '#2B2B2B',
  linha: '#DDE1EA',
}

const CSS = `<style>
*{box-sizing:border-box}
body{font-family:Arial,Helvetica,sans-serif;color:${COR.tinta};padding:26px;background:#fff;margin:0}
.hd{border-bottom:3px solid ${COR.navy};padding-bottom:14px;margin-bottom:18px}
.hd h1{font-size:21px;margin:0;color:${COR.navy}}
.hd .sub{color:${COR.cinza};font-size:12px;margin-top:4px}
.ficha{display:grid;grid-template-columns:repeat(3,1fr);gap:10px 16px;margin-bottom:20px;
  border:1px solid ${COR.linha};border-left:5px solid ${COR.azul};border-radius:10px;padding:14px 16px}
.ficha div span{display:block;font-size:10.5px;text-transform:uppercase;letter-spacing:.05em;
  color:${COR.cinza};font-weight:700;margin-bottom:2px}
.ficha div b{font-size:13.5px;color:${COR.navy};font-weight:700}
h2{font-size:12px;letter-spacing:.09em;text-transform:uppercase;color:${COR.cinza};
  margin:22px 0 10px;font-weight:700}
table{width:100%;border-collapse:collapse;font-size:12.5px}
th{text-align:left;background:${COR.tint};color:${COR.navy};font-size:11px;text-transform:uppercase;
  letter-spacing:.05em;padding:8px 10px;border-bottom:1px solid ${COR.linha}}
td{padding:8px 10px;border-bottom:1px solid ${COR.linha};vertical-align:top}
tr:nth-child(even) td{background:#FAFBFD}
td.vazio{color:${COR.cinza};font-style:italic}
.pill{display:inline-block;font-size:11px;font-weight:700;border-radius:999px;padding:2px 9px;white-space:nowrap}
.pill.concluida{background:#EAF5DC;color:#4D7A1E}
.pill.em_andamento{background:#FDEEDC;color:#A55A0E}
.pill.a_iniciar{background:#EEF0F4;color:#5B5F6B}
.vaga{font-size:12.5px;color:${COR.cinza};font-style:italic;margin:0 0 4px}
.campo{border:1px solid ${COR.linha};border-radius:10px;padding:12px 14px;margin-bottom:10px}
.campo span{display:block;font-size:10.5px;text-transform:uppercase;letter-spacing:.05em;
  color:${COR.cinza};font-weight:700;margin-bottom:5px}
.campo p{margin:0;font-size:13px;line-height:1.55;white-space:pre-wrap}
.campo.fala{border-color:${COR.peri};background:${COR.tint}}
.rodape{margin-top:22px;padding-top:10px;border-top:1px solid ${COR.linha};font-size:11px;color:${COR.cinza}}
.faixa{height:4px;background:${COR.amarelo};margin-bottom:14px;border-radius:2px}
table,.campo,.ficha{break-inside:avoid}
tr{break-inside:avoid}
@media print{body{padding:0}}
</style>`

function tabelaDeMetas(linhas: LinhaMetaPdi[], vazio: string): string {
  if (linhas.length === 0) return `<p class="vaga">${esc(vazio)}</p>`
  return (
    '<table><thead><tr><th>Meta</th><th>Ponto de atenção</th><th>Horizonte</th>' +
    '<th>Situação</th></tr></thead><tbody>' +
    linhas
      .map(
        (l) =>
          `<tr><td>${esc(l.descricao)}</td><td>${esc(l.pontoAtencao)}</td>` +
          `<td>${esc(l.trilha)}</td>` +
          `<td><span class="pill ${l.status}">${esc(l.statusLabel)}</span></td></tr>`,
      )
      .join('') +
    '</tbody></table>'
  )
}

function campo(rotulo: string, valor: string, classe = 'campo'): string {
  return `<div class="${classe}"><span>${esc(rotulo)}</span><p>${esc(valor)}</p></div>`
}

export function construirRelatorioPdiHtml(m: ModeloRelatorioPdi): string {
  const ficha =
    '<div class="ficha">' +
    `<div><span>Ciclo</span><b>${esc(m.ciclo)}</b></div>` +
    `<div><span>Cargo no ciclo</span><b>${esc(m.cargo)}</b></div>` +
    `<div><span>Perfil</span><b>${esc(m.perfil)}</b></div>` +
    `<div><span>Início</span><b>${esc(m.dataInicio)}</b></div>` +
    `<div><span>Etapa do ciclo</span><b>${esc(m.etapa)}</b></div>` +
    `<div><span>Situação do plano</span><b>${esc(m.status)}</b></div>` +
    '</div>'

  const checkins =
    '<table><thead><tr><th>Marco</th><th>Data</th><th>Registro da conversa</th></tr></thead><tbody>' +
    m.checkins
      .map(
        (c) =>
          `<tr><td><b>${esc(c.marco)}</b></td><td>${esc(c.data)}</td>` +
          `<td${c.preenchido ? '' : ' class="vazio"'}>` +
          `${esc(c.preenchido ? c.texto : 'Sem registro')}</td></tr>`,
      )
      .join('') +
    '</tbody></table>'

  return (
    '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">' +
    `<title>PDI · ${esc(m.nome)} · ${esc(m.ciclo)}</title>` +
    CSS +
    '</head><body>' +
    '<div class="faixa"></div>' +
    '<div class="hd"><h1>Plano de Desenvolvimento Individual</h1>' +
    `<div class="sub">${esc(m.nome)} · Conexão RH · BRL Educação · ` +
    `emitido em ${esc(m.emitidoEm)} · última atualização do plano em ${esc(m.atualizadoEm)}</div></div>` +
    ficha +
    '<h2>Metas comportamentais</h2>' +
    tabelaDeMetas(m.comportamentais, 'Nenhuma meta comportamental registrada neste ciclo.') +
    '<h2>Metas técnicas</h2>' +
    tabelaDeMetas(m.tecnicas, 'Nenhuma meta técnica registrada neste ciclo.') +
    `<h2>Check-ins do ciclo · ${m.checkinsFeitos} de ${m.checkins.length} registrados</h2>` +
    checkins +
    '<h2>Avaliação final do ciclo</h2>' +
    campo('Entregas do ciclo', m.avaliacao.entregas) +
    campo('Desenvolvimento observado', m.avaliacao.desenvolvimento) +
    campo('Recomendação', m.avaliacao.recomendacao) +
    campo('Comentários do colaborador', m.avaliacao.comentario, 'campo fala') +
    '<div class="rodape">Conexão RH · BRL Educação · documento interno, gerado sob demanda. ' +
    'Contém avaliação de desempenho — trate como confidencial.</div>' +
    '</body></html>'
  )
}
