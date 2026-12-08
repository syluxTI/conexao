/**
 * People Analytics — APRESENTAÇÃO do relatório.
 *
 * A matemática NÃO mora aqui: o modelo agregado vem pronto do backend
 * (`GET /api/people/relatorio`), porque o relatório é da empresa inteira e as
 * fontes são escopadas por RLS — ver backend/src/modules/people/agregacao.ts.
 * Este arquivo só transforma o modelo em HTML, e as MESMAS strings servem à
 * página (via <RawSvg />) e ao PDF (window.print).
 */

import { escAtributo, alvoDeDetalhe, areaSVG, barH, barsV, dadosDePessoas, donutSVG, esc, legend } from './charts'
import type { BarraVertical, ItemGrafico, PontoSerie } from './charts'

/* ───────────────────────── Modelo agregado do relatório ─────────────────── */

/**
 * Uma pizza da entrevista de desligamento: as opções na ordem do formulário e
 * os votos de cada uma por mês ('AAAA-MM' da resposta).
 */
export interface PizzaSaida {
  titulo: string
  opcoes: string[]
  porMes: Record<string, Record<string, number>>
  /**
   * Quem respondeu a pergunta em cada mês, e o que marcou — a resposta INTEIRA
   * da pessoa (ver `PizzaSaida` em backend/src/modules/people/agregacao.ts). É
   * o que o clique no cartão do "Resumo das respostas" abre. Opcional: um
   * backend anterior a este campo não o manda, e aí o cartão não promete clique.
   */
  pessoasPorMes?: Record<string, PessoaDaResposta[]>
}

/** Uma pessoa que respondeu a pergunta, e o que ela marcou nela. */
export interface PessoaDaResposta {
  nome: string
  opcoes: string[]
}

export interface AnaliseDesligamento {
  entrevistasPorMes: Record<string, number>
  respostas: PizzaSaida[]
  anotacoes: PizzaSaida[]
}

/** Os períodos do seletor das pizzas — sempre terminando no mês analisado. */
export const PERIODOS_SAIDA = [
  { valor: 'mes', rotulo: 'Só o mês analisado', meses: 1 },
  { valor: '3m', rotulo: 'Últimos 3 meses', meses: 3 },
  { valor: '6m', rotulo: 'Últimos 6 meses', meses: 6 },
  { valor: '12m', rotulo: 'Últimos 12 meses', meses: 12 },
  { valor: 'tudo', rotulo: 'Desde o início', meses: null },
] as const

export type PeriodoSaida = (typeof PERIODOS_SAIDA)[number]['valor']

/** O 'AAAA-MM' de `n` meses antes de `mes`. */
function mesesAntes(mes: string, n: number): string {
  const [a, m] = mes.split('-').map(Number)
  const k = a * 12 + (m - 1) - n
  return `${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, '0')}`
}

/**
 * O mês 'AAAA-MM' cai no período? O período termina no mês analisado (`fim`)
 * e volta `meses - 1` meses; "desde o início" não tem começo.
 */
export function noPeriodo(mes: string, fim: string, periodo: PeriodoSaida): boolean {
  if (mes > fim) return false
  const meses = PERIODOS_SAIDA.find((p) => p.valor === periodo)?.meses ?? null
  return meses == null || mes >= mesesAntes(fim, meses - 1)
}

/** As cores das fatias, na ordem das opções do formulário. */
const CORES_DA_PIZZA = [
  '#2A4E8C', '#E67E22', '#2F8F57', '#C0392B', '#8E44AD', '#16A085',
  '#C79A2E', '#5B6472', '#D6336C', '#7A9E1E', '#3A66C4', '#9A5510',
  '#26356E', '#AEB9E0',
]

/** Uma pizza somada no período: as fatias com voto, na ordem do formulário. */
function fatiasNoPeriodo(p: PizzaSaida, fim: string, periodo: PeriodoSaida): ItemGrafico[] {
  const votos = new Map<string, number>()
  for (const [mes, porOpcao] of Object.entries(p.porMes)) {
    if (!noPeriodo(mes, fim, periodo)) continue
    for (const [opcao, n] of Object.entries(porOpcao)) votos.set(opcao, (votos.get(opcao) ?? 0) + n)
  }
  return p.opcoes
    .map((opcao, i) => ({
      label: opcao,
      value: votos.get(opcao) ?? 0,
      color: CORES_DA_PIZZA[i % CORES_DA_PIZZA.length],
    }))
    .filter((f) => f.value > 0)
}

function cartaoDePizza(p: PizzaSaida, fim: string, periodo: PeriodoSaida, numero: string): string {
  const fatias = fatiasNoPeriodo(p, fim, periodo)
  const corpo =
    fatias.length === 0
      ? '<p class="pa-sub">Sem respostas no período.</p>'
      : `<div class="pa-donutrow">${donutSVG(fatias)}<div style="flex:1;min-width:150px">${legend(fatias)}</div></div>`
  return `<div class="pa-card"><h3>${numero}${esc(p.titulo)}</h3>${corpo}</div>`
}

/**
 * A ENTREVISTA DE DESLIGAMENTO EM ROSCAS — uma por pergunta de escolha, e uma
 * por campo das anotações do RH, somando os meses do período escolhido.
 *
 * Na múltipla seleção cada opção marcada é um voto: o total da rosca passa do
 * número de entrevistas, e o subtítulo diz isso.
 *
 * `pergunta` é a `ordem` escolhida no seletor da tela, como texto; `''` traz
 * todas. O filtro passou a valer AQUI quando o "Resumo das respostas" saiu do
 * PDF: era ele que respeitava a escolha, e sem isso quem isolasse uma pergunta
 * na tela receberia as 27 roscas de volta no papel. As ANOTAÇÕES do RH ficam
 * fora do filtro — elas não entram no seletor.
 */
export function secaoDesligamentosHtml(
  d: AnaliseDesligamento,
  fim: string,
  periodo: PeriodoSaida,
  comTitulo: boolean,
  pergunta = '',
): string {
  const rotulo = PERIODOS_SAIDA.find((p) => p.valor === periodo)?.rotulo ?? ''
  const entrevistas = Object.entries(d.entrevistasPorMes)
    .filter(([mes]) => noPeriodo(mes, fim, periodo))
    .reduce((s, [, n]) => s + n, 0)
  let h = comTitulo ? `<div class="pa-h4">Entrevista de desligamento · ${esc(rotulo.toLowerCase())}</div>` : ''
  h += `<p class="pa-sub" style="margin:0 0 8px">${entrevistas} ${entrevistas === 1 ? 'entrevista respondida' : 'entrevistas respondidas'} pelo link de desligamento no período, até ${esc(rotuloMesCheio(fim))}. Nas perguntas de várias opções, cada opção marcada conta um voto.</p>`
  if (entrevistas === 0 && d.anotacoes.every((p) => fatiasNoPeriodo(p, fim, periodo).length === 0)) {
    return h + '<div class="pa-card full"><p class="pa-sub">Nenhuma entrevista de desligamento no período escolhido.</p></div>'
  }
  if (entrevistas > 0) {
    h += '<div class="pa-grid">'
    d.respostas.forEach((p, i) => {
      // O número impresso é a ORDEM NO FORMULÁRIO, não a posição na grade: com
      // uma pergunta isolada, "12." continua dizendo qual pergunta é aquela.
      const ordem = i + 1
      if (pergunta !== '' && String(ordem) !== pergunta) return
      h += cartaoDePizza(p, fim, periodo, `${ordem}. `)
    })
    h += '</div>'
  }
  /* O bloco das anotações só existe quando HÁ anotações: com a lista vazia
     saíam um rótulo de seção e uma grade sem nada dentro — meia polegada de
     papel para dizer nada, que é exatamente o que a compactação veio cortar. */
  if (d.anotacoes.length > 0) {
    h += '<div class="pa-h4" style="margin-top:6px">Anotações do RH</div><div class="pa-grid">'
    for (const p of d.anotacoes) h += cartaoDePizza(p, fim, periodo, '')
    h += '</div>'
  }
  return h
}

/* ──────────── Resumo das respostas: o ranking ponderado por pergunta ────── */

/**
 * O RANKING DAS OPÇÕES — a mesma entrevista das pizzas acima, lida de outro
 * jeito: as opções de cada pergunta ordenadas da mais para a menos marcada.
 *
 * A pizza responde "como se distribuiu"; o ranking responde "o que pesou mais",
 * que é a pergunta que o RH faz primeiro quando abre o relatório. As duas
 * saem do MESMO `AnaliseDesligamento` que o backend já manda — não há leitura
 * nova, e trocar o período ou a pergunta não pede nada ao servidor.
 */

/** Uma opção no ranking de uma pergunta. */
export interface OpcaoRanqueada {
  label: string
  /** Quantas vezes a opção foi marcada no período. */
  votos: number
  /**
   * A PONDERAÇÃO, em %: a participação da opção no total de marcações DESTA
   * pergunta. Soma 100% dentro da pergunta — e é por isso que o percentual de
   * uma múltipla seleção não se lê como "% de quem saiu": lá cada pessoa marca
   * várias, e o denominador são as marcações, não as entrevistas.
   */
  pct: number
  cor: string
  /**
   * Quem marcou esta opção no período, com a resposta inteira de cada um, em
   * ordem alfabética. Vazio quando o backend não mandou `pessoasPorMes`.
   */
  pessoas: PessoaDaResposta[]
}

export interface PerguntaRanqueada {
  /**
   * A posição da pergunta no formulário, 1-based — e a CHAVE DO SELETOR.
   *
   * Não é o índice dentro do ranking: pergunta sem marcação no período fica de
   * fora, e um índice de lista mudaria de dono a cada troca de período, levando
   * o seletor a apontar para outra pergunta sem que ninguém tenha tocado nele.
   */
  ordem: number
  titulo: string
  /** Marcações no período — na múltipla seleção, passa do nº de entrevistas. */
  total: number
  /** As opções com voto, da mais para a menos marcada. */
  opcoes: OpcaoRanqueada[]
}

/**
 * As cores do ranking, atribuídas POR COLOCAÇÃO (1º azul, 2º verde, 3º âmbar) e
 * não por opção: aqui a ordem é o assunto, e a mesma cor na mesma posição é o
 * que deixa duas perguntas comparáveis de relance. Nas pizzas é o contrário —
 * lá a cor é da fatia, para a legenda achá-la.
 */
const CORES_DO_RANKING = [
  '#2A4E8C', '#2F8F57', '#E67E22', '#C0392B', '#8E44AD', '#16A085',
  '#C79A2E', '#5B6472', '#D6336C', '#7A9E1E', '#3A66C4', '#9A5510',
  '#26356E', '#AEB9E0',
]

/** Quem respondeu a pergunta no período, em ordem alfabética. */
function pessoasNoPeriodo(p: PizzaSaida, fim: string, periodo: PeriodoSaida): PessoaDaResposta[] {
  const todas: PessoaDaResposta[] = []
  for (const [mes, pessoas] of Object.entries(p.pessoasPorMes ?? {})) {
    if (noPeriodo(mes, fim, periodo)) todas.push(...pessoas)
  }
  return todas.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
}

/** Uma pergunta ranqueada no período. Empate mantém a ordem do formulário. */
export function ranquearPergunta(
  p: PizzaSaida,
  fim: string,
  periodo: PeriodoSaida,
): Omit<PerguntaRanqueada, 'ordem'> {
  // `fatiasNoPeriodo` já soma os meses e devolve na ordem do formulário, só as
  // que têm voto. O `sort` do JS é estável desde o ES2019: no empate, quem vem
  // antes no formulário vem antes aqui.
  const comVoto = fatiasNoPeriodo(p, fim, periodo)
  const total = comVoto.reduce((s, f) => s + f.value, 0)
  const pessoas = pessoasNoPeriodo(p, fim, periodo)
  return {
    titulo: p.titulo,
    total,
    opcoes: [...comVoto]
      .sort((a, b) => b.value - a.value)
      .map((f, i) => ({
        label: f.label,
        votos: f.value,
        pct: total === 0 ? 0 : (f.value / total) * 100,
        cor: CORES_DO_RANKING[i % CORES_DO_RANKING.length],
        pessoas: pessoas.filter((x) => x.opcoes.includes(f.label)),
      })),
  }
}

/** As perguntas de escolha COM marcação no período, na ordem do formulário. */
export function ranquearRespostas(
  d: AnaliseDesligamento,
  fim: string,
  periodo: PeriodoSaida,
): PerguntaRanqueada[] {
  return d.respostas
    .map((p, i) => ({ ordem: i + 1, ...ranquearPergunta(p, fim, periodo) }))
    .filter((q) => q.total > 0)
}

/** '27 perguntas · 6 opções por pergunta' — a linha sob o título da seção. */
export function resumoDasRespostasSub(ranking: PerguntaRanqueada[]): string {
  const n = ranking.length
  const opcoes = ranking.reduce((s, q) => s + q.opcoes.length, 0)
  const media = n === 0 ? 0 : Math.round(opcoes / n)
  return (
    `${n} ${n === 1 ? 'pergunta' : 'perguntas'} · ` +
    `${media} ${media === 1 ? 'opção' : 'opções'} por pergunta`
  )
}

/** O que o clique numa opção do ranking abre: a pergunta, a opção e quem a marcou. */
export interface DetalheDaOpcao {
  /** '12. Principal motivo da saída' — com a ordem, como no cartão. */
  pergunta: string
  opcao: string
  pessoas: PessoaDaResposta[]
}

/**
 * Procura a opção clicada no ranking já montado. `null` quando a pergunta ou a
 * opção não estão no período, ou quando ninguém a marcou — não há o que abrir.
 */
export function detalheDaOpcao(
  ranking: PerguntaRanqueada[],
  ordem: number,
  opcao: string,
): DetalheDaOpcao | null {
  const q = ranking.find((p) => p.ordem === ordem)
  const o = q?.opcoes.find((x) => x.label === opcao)
  if (q == null || o == null || o.pessoas.length === 0) return null
  return { pergunta: `${q.ordem}. ${q.titulo}`, opcao: o.label, pessoas: o.pessoas }
}

/**
 * A opção vira ALVO DE CLIQUE quando há alguém para mostrar: `data-pa-ordem` e
 * `data-pa-opcao` são o que `PaginasResumo` lê por delegação e devolve à
 * página, que procura no ranking (`detalheDaOpcao`). Sem ninguém — backend
 * antigo, sem `pessoasPorMes` — o item fica como sempre foi, sem mãozinha.
 */
function alvoDaOpcao(o: OpcaoRanqueada, ordem: number): string {
  if (o.pessoas.length === 0) return ''
  return (
    ` role="button" tabindex="0" data-pa-ordem="${ordem}"` +
    ` data-pa-opcao="${escAtributo(o.label)}" title="Toque para ver quem marcou"`
  )
}

function itemDoRanking(o: OpcaoRanqueada, ordem: number): string {
  /*
   * O PISO DE 2% na LARGURA DA BARRA, e só nela: o número ao lado segue exato.
   * Com `border-radius` de pílula, uma barra de 0,4% não vira um fiapo — vira
   * uma bolinha achatada, que se lê como defeito de desenho e não como "quase
   * ninguém marcou". O piso preserva a leitura "existe, e é pouco".
   */
  const largura = Math.max(o.pct, 2).toFixed(1)
  const alvo = alvoDaOpcao(o, ordem)
  return (
    `<div class="pa-rr-item${alvo === '' ? '' : ' pa-rr-clicavel'}"${alvo}>` +
    `<div class="pa-rr-top"><i class="pa-rr-dot" style="background:${o.cor}"></i>` +
    `<span class="pa-rr-lbl">${esc(o.label)}</span></div>` +
    `<div class="pa-rr-pct">${fmt1(o.pct)}%</div>` +
    `<div class="pa-rr-trk"><div class="pa-rr-fil" style="width:${largura}%;background:${o.cor}"></div></div>` +
    `<div class="pa-rr-n">(${o.votos})</div>` +
    '</div>'
  )
}

function cartaoDoRanking(q: PerguntaRanqueada): string {
  return (
    '<div class="pa-card full pa-rr">' +
    `<h3>${q.ordem}. ${esc(q.titulo)}</h3>` +
    `<p class="pa-sub">${q.total} ${q.total === 1 ? 'marcação' : 'marcações'} no período · ` +
    'percentual dentro desta pergunta</p>' +
    q.opcoes.map((o) => itemDoRanking(o, q.ordem)).join('') +
    '</div>'
  )
}

/** O aviso de seção vazia — o mesmo no PDF e na tela. */
export const AVISO_SEM_RESPOSTA = 'Nenhuma resposta de escolha no período escolhido.'

/** Um cartão do resumo: a pergunta e o HTML pronto do ranking dela. */
export interface CartaoResumo {
  /** A `ordem` da pergunta no formulário — a chave do seletor e do slide. */
  ordem: number
  titulo: string
  /** O cartão montado, pronto para a tela. */
  html: string
}

/**
 * OS CARTÕES DO RESUMO, um por pergunta — a lista que a paginação da tela
 * reparte em páginas de seis.
 *
 * SÓ A TELA passa por aqui. O ranking em barras também ia ao PDF, embaixo das
 * roscas, dizendo em barras o que elas já diziam em fatias; o papel ficou com
 * as roscas e o ranking ficou onde ele é interativo (ver
 * `construirRelatorioHtml`).
 *
 * `pergunta` é a `ordem` escolhida no seletor, como texto; `''` traz todas.
 * Uma `ordem` fora do ranking do período devolve lista vazia de propósito:
 * quem decide o que fazer com isso é a tela, que reverte para "todas as
 * perguntas" (ver `perguntaResumo` em PeoplePage).
 */
export function cartoesDoResumo(
  d: AnaliseDesligamento,
  fim: string,
  periodo: PeriodoSaida,
  pergunta: string,
): CartaoResumo[] {
  const ranking = ranquearRespostas(d, fim, periodo)
  const escolhidas = pergunta === '' ? ranking : ranking.filter((q) => String(q.ordem) === pergunta)
  return escolhidas.map((q) => ({ ordem: q.ordem, titulo: q.titulo, html: cartaoDoRanking(q) }))
}

export interface PeopleModelo {
  periodoLabel: string
  emitidoEm: string
  /**
   * O mês analisado ('AAAA-MM'), se ele é o corrente e os meses que o seletor
   * oferece. OPCIONAIS: a função publicada antes do seletor não os manda, e a
   * tela segue como era — o mês corrente, sem seletor.
   */
  mes?: string
  mesAtual?: boolean
  mesesDisponiveis?: string[]
  /**
   * A entrevista de desligamento em pizzas, com os votos por mês — a tela
   * escolhe o período. Opcional pelo mesmo motivo acima.
   */
  desligamentos?: AnaliseDesligamento
  /** Quadro no início do mês vigente e hoje. */
  hc0: number
  hcN: number
  dHc: number
  dHcPct: string
  /** Admissões e desligamentos do MÊS VIGENTE — o período do relatório. */
  admPer: number
  exitPer: number
  /**
   * Os nomes por trás dos dois números, que o clique no card abre.
   *
   * OPCIONAIS porque a tela pode chegar à produção antes da função: a Netlify
   * publica o frontend sozinha e o deploy do Supabase é outro. Sem eles, o card
   * só não vira botão.
   */
  admNomes?: string[]
  exitNomes?: string[]
  /** Turnover mensal em %, com uma casa (saídas do mês ÷ quadro médio do mês). */
  taxaTurn: number
  tenAvg: number
  serie: PontoSerie[]
  setItems: ItemGrafico[]
  perfItems: ItemGrafico[]
  perfN: number
  genItems: ItemGrafico[]
  idadeMedia: number | null
  grauItems: ItemGrafico[]
  nLideres: number
  nLiderados: number
  leadItems: ItemGrafico[]
  spanLid: number
  /** Turnover mensal (`v`, em %) dos últimos 12 meses. */
  turnMonths: BarraVertical[]
  /** Desligamentos do mês vigente. */
  totalDesligados: number
  motItems: ItemGrafico[]
  faixaItems: ItemGrafico[]
  /**
   * Soma da folha. `null` = OMITIDO por papel (o líder não recebe dinheiro do
   * backend); `0` = autorizado, mas nenhuma ficha tem valor informado. É a
   * ausência do dado que esconde a seção — não há flag separada para esquecer.
   */
  folhaTotal: number | null
  folhaN: number
  folhaSet: ItemGrafico[]
  vagasAbertas: number
  vagasFechadas: number
  candidaturas: number
  diasPreenchimento: number | null
  etapaItems: ItemGrafico[]
  funilItems: ItemGrafico[]
  metasTotal: number
  metasCumpridas: number
  metasTaxa: number | null
  pdiTotal: number
  pdiConcluidas: number
  profilers: number
  pesquisasAtivas: number
  respostasTotal: number
  participantes: number
  adesao: number
  /** null quando não há pergunta de escala 0–10 respondida (mostrar '—'). */
  enps: number | null
  mediaEscalas: number | null
}


const MESES_CHEIOS = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
]

/** '2026-08' → 'agosto de 2026' (as opções do seletor de mês). */
export function rotuloMesCheio(mes: string): string {
  const [ano, m] = mes.split('-')
  return `${MESES_CHEIOS[Number(m) - 1] ?? m} de ${ano}`
}

/** 'AAAA-MM' válido? O `?mes=` do link chega do endereço, e é texto livre. */
export function ehMesIso(valor: string | null | undefined): valor is string {
  return valor != null && /^\d{4}-(0[1-9]|1[0-2])$/.test(valor)
}

/* ─────────── Helpers de formatação usados pelo HTML ─────────── */

/** 3500 → 'R$ 3.500,00'. null → '—'. */
export function formatarBRL(valor: number | null | undefined): string {
  if (valor == null) return '—'
  return Number(valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

/** '2026-07-24' → '24/07/2026' (sem passar por Date, evita fuso). */
export function formatarData(iso: string | null | undefined): string {
  if (!iso) return '—'
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

function fmt1(n: number): string {
  return n.toFixed(1).replace('.', ',')
}

/* ───────────────────────── HTML das seções (página + PDF) ───────────────── */

/** Cartão de KPI (protótipo `kpi`). */
function kpi(valor: string, rotulo: string, delta = '', cls = ''): string {
  return (
    `<div class="pa-kpi"><b>${valor}</b><span>${esc(rotulo)}</span>` +
    (delta ? `<div class="pa-delta ${cls}">${esc(delta)}</div>` : '') +
    '</div>'
  )
}

/**
 * O card cujo número abre a lista de nomes — admissões e desligamentos do mês.
 *
 * Usa os MESMOS ganchos das fatias dos gráficos (`pa-alvo`, `data-pa-grupo`,
 * `role`/`tabindex`): quem abre o modal é o `PeoplePage`, por delegação, e os
 * nomes saem do bloco escondido que `dadosDePessoas` monta dentro de `.pa-kpis`.
 * Sem nomes (zero no mês, ou a função ainda sem os campos), é o card de sempre.
 */
function kpiComNomes(valor: string, rotulo: string, nomes: string[] | undefined): string {
  const alvo = alvoDeDetalhe(rotulo, nomes)
  if (alvo === '') return kpi(valor, rotulo)
  return (
    `<div class="pa-kpi pa-alvo" role="button" tabindex="0"${alvo} title="Ver os nomes">` +
    `<b>${valor}</b><span>${esc(rotulo)}</span></div>`
  )
}

/**
 * Monta o corpo do relatório (nota, KPIs, callouts e todos os cards), na ordem
 * e visual do protótipo. A MESMA string alimenta a página (via <RawSvg />) e o
 * PDF (`construirRelatorioHtml`).
 */
export function montarSecoesHtml(m: PeopleModelo): string {
  /**
   * Mês PASSADO escolhido no seletor. Aí o quadro é o do fim daquele mês, mas
   * vagas abertas, PDIs vigentes e pesquisas ativas não têm histórico no banco
   * e continuam a foto de hoje — os rótulos dizem "hoje" para não parecerem do
   * mês. Ausente (função antiga) é o mês corrente.
   */
  const passado = m.mesAtual === false
  const hoje = passado ? ' hoje' : ''
  let h = ''

  h += passado
    ? '<div class="pa-note">Relatório consolidado de RH para a liderança, de um <b>mês já encerrado</b>. Admissões, desligamentos, turnover, recrutamento, metas e pesquisas contam só o que aconteceu naquele mês. O quadro e a composição são os do <b>último dia do mês</b>, reconstruídos pelas datas de admissão e desligamento — com setor, cargo, gênero e valor mensal de hoje, porque o portal não guarda o histórico deles. Vagas abertas, PDIs ativos e pesquisas ativas são a foto de hoje. Os gráficos de evolução vão até o mês escolhido.</div>'
    : '<div class="pa-note">Relatório consolidado de RH para a liderança. Os dados vêm dos módulos do portal (cadastro, fichas e desligamentos, vagas e candidaturas, testes comportamentais, metas, PDI e pesquisas internas). Os indicadores são do <b>mês vigente</b>, sem acumular meses anteriores: admissões, desligamentos, turnover, recrutamento, metas e pesquisas contam só o que aconteceu no mês; quadro, composição e custo são a foto de hoje. Os gráficos de evolução mostram o histórico mês a mês, para contexto.</div>'

  /* KPIs principais. */
  h +=
    '<div class="pa-kpis">' +
    kpiComNomes(String(m.admPer), 'Admissões no mês', m.admNomes) +
    kpiComNomes(String(m.exitPer), 'Desligamentos no mês', m.exitNomes) +
    kpi(`${fmt1(m.taxaTurn)}%`, 'Turnover mensal') +
    kpi(`${m.tenAvg} m`, 'Tempo médio de casa') +
    (m.folhaTotal != null ? kpi(formatarBRL(m.folhaTotal), 'Custo de folha (base)') : '') +
    kpi(String(m.vagasAbertas), `Vagas abertas${hoje}`) +
    kpi(m.metasTaxa != null ? `${m.metasTaxa}%` : '—', 'Metas do mês cumpridas') +
    // Os nomes dos dois primeiros cards, escondidos — o modal os lê no clique.
    dadosDePessoas([
      { label: 'Admissões no mês', pessoas: m.admNomes },
      { label: 'Desligamentos no mês', pessoas: m.exitNomes },
    ]) +
    '</div>'

  const engajamento =
    m.enps != null
      ? `eNPS das pesquisas internas no mês em <b>${m.enps > 0 ? '+' : ''}${m.enps}</b>, com ${m.adesao}% de adesão do quadro.`
      : `Pesquisas internas com ${m.respostasTotal} respostas no mês (${m.adesao}% de adesão do quadro${m.mediaEscalas != null ? `; média das escalas ${fmt1(m.mediaEscalas)}` : ''}).`
  h +=
    '<div class="pa-callout">' +
    `<div class="pa-co"><b>Evolução do quadro.</b> O time começou o mês com <b>${m.hc0}</b> e ${passado ? 'terminou' : 'está'} com <b>${m.hcN}</b></div>` +
    `<div class="pa-co"><b>Movimentação.</b> ${m.admPer} admissões e ${m.exitPer} desligamentos no mês; turnover mensal de ${fmt1(m.taxaTurn)}% sobre o quadro médio do mês.</div>` +
    `<div class="pa-co"><b>Engajamento.</b> ${engajamento}</div>` +
    '</div>'

  /* Evolução do headcount. */
  h += `<div class="pa-card full"><h3>Evolução do quadro de colaboradores</h3><p class="pa-sub">Histórico: colaboradores ativos ao fim de cada mês, considerando admissões (data de contrato) e desligamentos</p>${areaSVG(m.serie)}</div>`

  /* Composição por setor + perfil comportamental. */
  h += '<div class="pa-grid">'
  h += `<div class="pa-card"><h3>Composição por setor</h3><p class="pa-sub">Distribuição do quadro ativo</p><div class="pa-donutrow">${donutSVG(m.setItems)}<div style="flex:1;min-width:150px">${legend(m.setItems)}</div></div></div>`
  h += `<div class="pa-card"><h3>Perfil comportamental (Sólides)</h3><p class="pa-sub">${m.perfN} colaboradores ativos com perfil aplicado</p><div class="pa-donutrow">${donutSVG(m.perfItems)}<div style="flex:1;min-width:150px">${legend(m.perfItems)}</div></div></div>`
  h += '</div>'

  /* Demografia: gênero, grau hierárquico e liderança. */
  h += '<div class="pa-h4">Perfil demográfico do quadro</div>'
  h += '<div class="pa-grid">'
  h += `<div class="pa-card"><h3>Colaboradores por gênero</h3><p class="pa-sub">Distribuição do quadro ativo de colaboradores${m.idadeMedia != null ? ` · idade média de ${m.idadeMedia} anos` : ''}</p><div class="pa-donutrow">${donutSVG(m.genItems)}<div style="flex:1;min-width:150px">${legend(m.genItems)}</div></div></div>`
  h += `<div class="pa-card"><h3>Colaboradores por grau hierárquico</h3><p class="pa-sub">Nível do cargo no quadro ativo. Liderança = C-Level, Gerência e Coordenação (${m.nLideres} líderes)</p>${barH(m.grauItems)}</div>`
  h += `<div class="pa-card"><h3>Liderança do quadro</h3><p class="pa-sub">Líderes (C-Level, Gerência e Coordenação) e liderados, média de ${fmt1(m.spanLid)} liderados por líder</p><div class="pa-donutrow">${donutSVG(m.leadItems)}<div style="flex:1;min-width:150px">${legend(m.leadItems)}</div></div></div>`
  h += '</div>'

  /* Turnover e retenção. */
  const semDeslig = '<p class="pa-sub">Nenhum desligamento no mês.</p>'
  h += '<div class="pa-h4">Turnover e retenção</div>'
  h += `<div class="pa-card full"><h3>Turnover mensal</h3><p class="pa-sub">Desligamentos do mês sobre o quadro médio do mês, nos últimos 12 meses</p>${barsV(m.turnMonths, 'pct')}</div>`
  h += '<div class="pa-grid">'
  h += `<div class="pa-card"><h3>Motivo de saída</h3><p class="pa-sub">Distribuição dos ${m.totalDesligados} desligamentos do mês</p>${m.motItems.length ? barH(m.motItems) : semDeslig}</div>`
  h += `<div class="pa-card"><h3>Tempo de casa na saída</h3><p class="pa-sub">Quanto tempo ficaram os que saíram no mês</p>${m.totalDesligados ? barH(m.faixaItems) : semDeslig}</div>`
  h += '</div>'

  /* Custo de pessoal — ausente para quem não recebe os números de folha. */
  if (m.folhaTotal != null) {
    h += '<div class="pa-h4">Custo de pessoal</div>'
    h += `<div class="pa-card full"><h3>Custo por setor (base dos contratos)</h3><p class="pa-sub">Soma do valor mensal contratado dos ativos${passado ? ' ao fim do mês, pelo valor de hoje' : ''}, total ${formatarBRL(m.folhaTotal)} · ${m.folhaN} colaboradores com valor informado</p>${m.folhaSet.length ? barH(m.folhaSet, 'money') : '<p class="pa-sub">Nenhuma ficha com valor mensal informado.</p>'}</div>`
  }

  /* Recrutamento. */
  h += '<div class="pa-h4">Recrutamento</div>'
  h +=
    '<div class="pa-kpis">' +
    kpi(String(m.vagasAbertas), `Vagas abertas${hoje}`) +
    kpi(String(m.vagasFechadas), 'Vagas fechadas no mês') +
    kpi(String(m.candidaturas), 'Candidaturas no mês') +
    kpi(m.diasPreenchimento != null ? `${m.diasPreenchimento} d` : '—', 'Preenchimento médio (fechadas no mês)') +
    '</div>'
  h += '<div class="pa-grid">'
  h += `<div class="pa-card"><h3>Vagas abertas por etapa</h3><p class="pa-sub">Pipeline atual de recrutamento</p>${m.etapaItems.length ? barH(m.etapaItems, undefined, 'vaga') : '<p class="pa-sub">Nenhuma vaga aberta.</p>'}</div>`
  h += `<div class="pa-card"><h3>Candidaturas por vaga</h3><p class="pa-sub">Vagas com mais candidatos no mês</p>${m.funilItems.length ? barH(m.funilItems) : '<p class="pa-sub">Nenhuma candidatura recebida no mês.</p>'}</div>`
  h += '</div>'

  /* Desenvolvimento e clima. */
  h += '<div class="pa-h4">Desenvolvimento e clima</div>'
  h +=
    '<div class="pa-kpis">' +
    kpi(String(m.metasTotal), 'Metas com prazo no mês') +
    kpi(String(m.metasCumpridas), 'Metas cumpridas') +
    kpi(m.metasTaxa != null ? `${m.metasTaxa}%` : '—', 'Taxa de cumprimento') +
    kpi(`${m.pdiConcluidas}/${m.pdiTotal}`, `Metas de PDI concluídas (PDIs ativos${hoje})`) +
    kpi(String(m.profilers), 'Profilers aplicados no mês') +
    kpi(String(m.pesquisasAtivas), `Pesquisas ativas${hoje}`) +
    kpi(String(m.respostasTotal), 'Respostas no mês') +
    kpi(`${m.adesao}%`, 'Adesão às pesquisas no mês') +
    kpi(m.mediaEscalas != null ? fmt1(m.mediaEscalas) : '—', 'Média das escalas') +
    kpi(m.enps != null ? `${m.enps > 0 ? '+' : ''}${m.enps}` : '—', 'eNPS (escala 0–10)') +
    '</div>'

  h +=
    '<p class="pa-note" style="margin-top:8px">Relatório somente leitura, gerado no navegador a partir dos dados atuais do portal. Turnover mensal = desligamentos do mês ÷ quadro médio do mês, (início + fim) ÷ 2. eNPS calculado a partir das respostas do mês às perguntas de escala 0–10 das pesquisas internas (promotores ≥ 9, detratores ≤ 6); quando não há pergunta 0–10 respondida no mês, mostra "—".</p>'

  return h
}

/* ─────────────────────────── Relatório em PDF ───────────────────────────── */

/**
 * A FOLHA DO PDF — o tema ESCURO do portal, no papel.
 *
 * Era uma folha clara ("cores fixas: papel branco") com as cores cravadas. Hoje
 * ela é o escuro do site, e as cores saem dos MESMOS tokens: o `:root` abaixo
 * repete os valores de `[data-tema='escuro']` do `index.css`, e
 * `relatorioEmPdf.test.ts` compara os dois arquivos para que não se separem na
 * próxima troca de cor. A janela do relatório é um documento à parte e não
 * conhece a folha do portal — é por isso que os tokens têm de ser redeclarados
 * aqui, e é o que faz os `var(--token, #corAntiga)` dos SVG (ver o CLAUDE.md)
 * caírem no valor escuro em vez de no segundo valor.
 *
 * `print-color-adjust: exact` NÃO é detalhe: sem ele o Chrome descarta fundo e
 * imagem na impressão, e um relatório de texto claro desenhado para fundo
 * escuro sairia branco no branco — ilegível, e sem nenhum aviso.
 *
 * DENSIDADE: as medidas de espaço encolheram (grades mais estreitas, menos
 * respiro, rosca de 118px) e as de TEXTO cresceram. É de propósito — o que
 * desperdiçava papel era o vão entre os blocos, não o tamanho da letra.
 *
 * ARREDONDAMENTO: 16–20px nos cartões, pílula em toda barra e bolinha em toda
 * legenda, inclusive o `stroke-linejoin` das fatias da rosca.
 *
 * O TIMBRE EM TODAS AS FOLHAS são duas peças, e nenhuma delas é óbvia:
 *
 *   1. O DESENHO vem como fundo da RAIZ, ladrilhado de 297 em 297mm
 *      (`background-repeat:repeat-y`). O fundo da raiz cobre o documento
 *      inteiro, então um ladrilho de exatamente uma folha cai alinhado em
 *      todas elas. É por isso que `@page` fica com `margin:0`: com margem, o
 *      Chrome pinta o fundo da raiz SÓ dentro da área de conteúdo, e as duas
 *      faixas do timbre — que vivem justamente na margem — são recortadas
 *      fora. (`position:fixed` foi a primeira tentativa e NÃO serve: o Chrome
 *      pinta o elemento fixo uma vez só, esticado pelo documento, e o timbre
 *      saía na folha 1 e some nas outras.)
 *
 *   2. O ESPAÇO é reservado por uma TABELA. `thead` e `tfoot` vazios se
 *      repetem em toda página impressa e empurram o conteúdo para o miolo —
 *      31mm em cima (a faixa amarela acaba em 27,5mm) e 28mm embaixo (a tarja
 *      começa em 273mm de 297). `padding` do `body` não serve: ele vale nas
 *      pontas do DOCUMENTO, não de cada folha, e da segunda página em diante o
 *      primeiro cartão nasceria por cima da marca.
 *
 * Sem timbre a tabela continua, com a reserva de sempre (11mm/12mm) — é a
 * mesma folha, só sem o papel por baixo.
 */
const CSS_IMPRESSAO = `<style>
@page{size:A4;margin:0}
:root{color-scheme:dark;--canvas:#0e1322;--card:#161d31;--campo:#1b2238;--line:#2b3450;--line-2:#3b4669;--ink:#e8ebf6;--biz:#b4bcd4;--muted:#8b93ad;--blue:#93a8f2;--navy:#c3cdf0;--blue-tint-2:#151b2d;--ok-ink:#a9d983;--erro-ink:#ff8f8b;--info-bg:rgb(110 140 230 / 16%);--info-ink:#a2b6f4;--info-line:rgb(110 140 230 / 34%);--neutro-bg:rgb(255 255 255 / 7%);--neutro-line:rgb(255 255 255 / 14%);--yellow:#ffcd01}
*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
html{background:var(--canvas)}
.folha{width:100%;border-collapse:collapse}
.folha>thead td,.folha>tfoot td{padding:0;border:0}
.folha>thead td{height:31mm}
.folha>tfoot td{height:28mm}
.folha.sem-timbre>thead td{height:11mm}
.folha.sem-timbre>tfoot td{height:12mm}
.folha>tbody>tr>td{padding:0 9mm;border:0;vertical-align:top}
body{margin:0;padding:0;background:transparent;font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text','Segoe UI',Inter,'Helvetica Neue',Arial,sans-serif;font-size:13.5px;line-height:1.45;color:var(--ink);-webkit-font-smoothing:antialiased}
h1{font-size:22px;margin:0;letter-spacing:-.015em;color:var(--ink)}
.hd{display:flex;align-items:center;gap:14px;background:var(--card);border:1px solid var(--line);border-radius:20px;padding:13px 16px;margin:0 0 11px}
.hd .hd-sub{color:var(--biz);font-size:12.5px;margin-top:3px;line-height:1.4}
.pa-period{font-size:13px;color:var(--biz);background:var(--neutro-bg);border:1px solid var(--neutro-line);border-radius:999px;padding:6px 14px}
.pa-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(132px,1fr));gap:7px;margin:0 0 10px}
.pa-kpi{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:10px 12px}
.pa-kpi b{font-size:24px;display:block;color:var(--ink);letter-spacing:-.025em;line-height:1.15}
.pa-kpi span{font-size:12.5px;color:var(--biz);line-height:1.3}
.pa-kpi .pa-delta{font-size:12px;font-weight:600;margin-top:2px}
.pa-up{color:var(--ok-ink)}
.pa-down{color:var(--erro-ink)}
.pa-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(296px,1fr));gap:10px;margin:0 0 10px}
.pa-card{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:12px 14px}
.pa-card.full{grid-column:1/-1}
.pa-card h3{margin:0 0 2px;font-size:15.5px;color:var(--ink);letter-spacing:-.01em}
.pa-card p.pa-sub{margin:0 0 9px;font-size:12.5px;color:var(--biz);line-height:1.35}
.pa-legend{display:flex;flex-wrap:wrap;gap:5px 12px;margin-top:7px}
.pa-lg{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;color:var(--biz)}
.pa-lg i{width:10px;height:10px;border-radius:999px;display:inline-block;flex:none}
.pa-lg-det{appearance:none;background:none;border:0;padding:0;margin:0;font:inherit;font-size:12.5px;color:var(--biz)}
.pa-dados{display:none}
.pa-donutrow{display:flex;gap:12px;align-items:center;flex-wrap:wrap}
.pa-donutrow svg{width:118px;height:118px;flex:none}
.pa-donutrow>div{flex:1;min-width:0!important}
.pa-donutrow svg path{stroke:var(--card);stroke-width:1;stroke-linejoin:round}
.pa-bh{display:flex;align-items:center;gap:9px;margin:5px 0}
.pa-bh-l{width:132px;max-width:40%;font-size:12.5px;color:var(--biz)}
.pa-bh-t{flex:1;height:9px;background:var(--blue-tint-2);border:1px solid var(--line);border-radius:999px;overflow:hidden}
.pa-bh-f{height:100%;border-radius:999px}
.pa-bh-v{min-width:58px;text-align:right;font-size:13.5px;font-weight:700;color:var(--ink)}
.pa-note{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:10px 13px;color:var(--biz);font-size:13px;line-height:1.5;margin:0 0 10px}
.pa-callout{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px;margin:0 0 11px}
.pa-co{background:var(--info-bg);border:1px solid var(--info-line);border-radius:16px;padding:10px 12px;font-size:13px;color:var(--info-ink);line-height:1.45}
.pa-co b{color:var(--ink)}
.pa-h4{font-size:11.5px;letter-spacing:.1em;text-transform:uppercase;color:var(--muted);font-weight:700;margin:14px 0 7px;break-after:avoid}
.pa-card,.pa-kpi,.pa-co{break-inside:avoid}
</style>`

/**
 * A REGRA QUE PÕE O TIMBRE NO FUNDO DE TODA FOLHA.
 *
 * O SVG vai como `data:` porque CSS não aceita markup solto. `encodeURIComponent`
 * e não `btoa`: base64 engorda um terço, e aqui são 104 KB. Ele também escapa
 * as duas coisas que quebrariam a regra calado — a ASPA, que fecharia a string
 * do `url()`, e a CERQUILHA de cada cor (`#ffcc28`), que o navegador leria como
 * início de fragmento e cortaria o resto do desenho fora.
 *
 * `background-size:100% 297mm` é o ladrilho de uma folha A4 exata; com
 * `repeat-y`, cada página recebe um. Mudou o tamanho do papel, muda aqui.
 */
export function fundoDoTimbre(svg: string): string {
  return (
    'html{background-image:url("data:image/svg+xml,' +
    encodeURIComponent(svg) +
    '");background-repeat:repeat-y;background-size:100% 297mm;background-position:top center}'
  )
}

/**
 * Documento HTML completo do relatório para impressão/PDF
 * (`window.open` + `document.write` + `print`, como no espelho de ponto).
 */
export function construirRelatorioHtml(
  m: PeopleModelo,
  periodoSaida: PeriodoSaida = 'tudo',
  perguntaResumo = '',
  timbre = '',
): string {
  /* O PDF imprime o que está à vista: o mesmo período e a mesma pergunta
     escolhidos na tela. Era assim com o período desde a 0113, e o seletor de
     pergunta entra pela mesma porta — um PDF que ignorasse o filtro devolveria
     27 perguntas a quem acabou de isolar uma.

     E A ENTREVISTA SAI UMA VEZ SÓ, em roscas. Saíam duas seções: as roscas e,
     embaixo, o "Resumo das respostas" com as mesmas respostas em barras. Era a
     mesma entrevista lida duas vezes, e a segunda levava metade do relatório —
     a rosca já responde "como se distribuiu", que é o que o papel precisa
     dizer. O ranking em barras continua na TELA, onde ele é interativo. */
  const saida =
    m.desligamentos != null && m.mes != null
      ? secaoDesligamentosHtml(m.desligamentos, m.mes, periodoSaida, true, perguntaResumo)
      : ''
  /* O timbre é OPCIONAL de propósito: ele é um módulo de 104 KB carregado por
     import dinâmico (ver `baixarPdf`), e um relatório sem ele é melhor do que
     um botão de PDF que não responde porque o pedido do timbre falhou. */
  const papel = timbre === '' ? '' : `<style>${fundoDoTimbre(timbre)}</style>`
  const corpo =
    '<div class="hd"><div><h1>People Analytics · Relatório de RH</h1>' +
    `<div class="hd-sub">Conexão RH · para a liderança · período ${esc(m.periodoLabel)} · emitido em ${esc(m.emitidoEm)}</div>` +
    '</div></div>' +
    montarSecoesHtml(m) +
    saida
  return (
    '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">' +
    '<title>People Analytics · Conexão RH</title>' +
    CSS_IMPRESSAO +
    papel +
    '</head><body>' +
    `<table class="folha${timbre === '' ? ' sem-timbre' : ''}">` +
    '<thead><tr><td></td></tr></thead>' +
    '<tfoot><tr><td></td></tr></tfoot>' +
    `<tbody><tr><td>${corpo}</td></tr></tbody>` +
    '</table>' +
    '</body></html>'
  )
}
