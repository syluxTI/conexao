/**
 * Gráficos SVG do People Analytics — porte fiel do protótipo (template.html,
 * seção "People Analytics"). Todas as funções RETORNAM STRING (SVG/HTML) para
 * que as MESMAS strings sejam renderizadas na página (via <RawSvg />) e
 * reusadas no relatório em PDF (window.print).
 */

/** Item de gráfico de composição (donut, barras horizontais, legenda). */
export interface ItemGrafico {
  label: string
  value: number
  color?: string
  /**
   * A lista que o clique na fatia abre: os nomes de quem está nela ou, no
   * pipeline de vagas por etapa, o cargo de cada vaga aberta (ver
   * `UnidadeDaLista`). Ausente nos gráficos que não têm o que listar
   * (dinheiro, candidatura) — e aí a fatia não vira alvo de clique.
   */
  pessoas?: string[]
}

/**
 * O QUE a lista de uma fatia enumera. Quase sempre gente; no "Vagas abertas
 * por etapa" é vaga, e aí o tooltip e o modal não podem falar em "pessoas" —
 * a lista é a mesma (`pessoas`), muda o vocabulário em volta dela.
 */
export type UnidadeDaLista = 'pessoa' | 'vaga'

const VOCABULARIO: Record<UnidadeDaLista, { um: string; varios: string; dica: string }> = {
  pessoa: { um: 'pessoa', varios: 'pessoas', dica: 'toque para ver os nomes' },
  vaga: { um: 'vaga', varios: 'vagas', dica: 'toque para ver as vagas' },
}

/** '3 pessoas', '1 vaga' — o subtítulo do modal da fatia. */
export function rotuloDaLista(quantos: number, unidade: UnidadeDaLista = 'pessoa'): string {
  const v = VOCABULARIO[unidade]
  return `${quantos} ${quantos === 1 ? v.um : v.varios}`
}

/** Lê a unidade gravada no markup (`data-pa-unidade`); ausente = pessoa. */
export function unidadeDoAtributo(valor: string | null | undefined): UnidadeDaLista {
  return valor === 'vaga' ? 'vaga' : 'pessoa'
}

/** Ponto da série mensal do gráfico de área (evolução do headcount). */
export interface PontoSerie {
  label: string
  v: number
}

/** Barra do gráfico de colunas verticais (turnover mensal, em %). */
export interface BarraVertical {
  label: string
  v: number
  color?: string
  /** Quem saiu naquele mês. */
  pessoas?: string[]
}

/** Escapa HTML em rótulos vindos do banco (setor, cargo, motivo…). */
export function esc(valor: string | number | null | undefined): string {
  return String(valor ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

/**
 * Escapa um valor que vai DENTRO DE UM ATRIBUTO, aspas duplas incluídas.
 *
 * O `esc` acima cuida de texto entre tags e não toca em aspas — o que basta
 * para conteúdo, e não basta aqui. Setor, motivo de saída e nome de vaga são
 * texto livre do Cadastro: um rótulo com `"` fecharia o atributo no meio e o
 * resto do markup viraria atributo solto.
 */
export function escAtributo(valor: string | number | null | undefined): string {
  return esc(valor).replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

/**
 * O grupo vira ALVO DE CLIQUE: os atributos que a página usa para abrir o modal
 * com os nomes. Vazio quando o gráfico não conta gente — sem isso, o cursor
 * viraria mãozinha sobre uma fatia que não tem o que mostrar.
 *
 * `data-pa-grupo` é a chave; quem a lê é o `PeoplePage`, por delegação de
 * evento, porque a página inteira do People é UMA string injetada de uma vez e
 * não há componente onde pendurar um handler por fatia.
 */
export function alvoDeDetalhe(label: string, pessoas: string[] | undefined): string {
  if (pessoas == null || pessoas.length === 0) return ''
  return ` data-pa-grupo="${escAtributo(label)}"`
}

/**
 * `<title>` do SVG: o nome acessível da fatia, e a dica de que ela abre algo.
 *
 * NÃO carrega mais a lista de nomes. Ela saía daqui como tooltip nativo, que é
 * exatamente o que não funciona em toque — e, como `<title>` viaja no SVG, os
 * nomes iam junto no PDF que circula fora do portal.
 */
export function tituloDaFatia(
  label: string,
  pessoas: string[] | undefined,
  unidade: UnidadeDaLista = 'pessoa',
): string {
  if (pessoas == null || pessoas.length === 0) return ''
  return `<title>${esc(label)} (${pessoas.length}) — ${VOCABULARIO[unidade].dica}</title>`
}

/**
 * O bloco ESCONDIDO com os nomes de cada grupo do card, que o modal lê no
 * clique. Um por card: a fatia do donut, o item da legenda e a coluna do mês
 * procuram pelo `data-pa-grupo` dentro do `.pa-card` mais próximo.
 *
 * Por que no markup, e não num estado de React: o relatório é montado como
 * string para servir à página E ao PDF a partir da MESMA fonte. Manter um
 * segundo caminho em JS só para a tela abriria a porta para os dois
 * divergirem — foi para isso que `montarSecoesHtml` existe.
 *
 * Fica `hidden` e também escondido pelo CSS de impressão: a lista de nomes é da
 * tela, e o PDF circula fora do portal.
 *
 * `unidade` vai gravada no bloco (`data-pa-unidade`) quando não é gente: é de
 * lá que o modal descobre que deve dizer "2 vagas", e não "2 pessoas".
 */
export function dadosDePessoas(
  items: { label: string; pessoas?: string[] }[],
  unidade: UnidadeDaLista = 'pessoa',
): string {
  const grupos = items.filter((item) => item.pessoas != null && item.pessoas.length > 0)
  if (grupos.length === 0) return ''
  const marcaUnidade = unidade === 'pessoa' ? '' : ` data-pa-unidade="${unidade}"`
  return (
    `<span class="pa-dados"${marcaUnidade} hidden>` +
    grupos
      .map(
        (item) =>
          `<span data-pa-grupo="${escAtributo(item.label)}">` +
          // A lista vai INTEIRA. O teto de 14 nomes existia porque a caixa de
          // tooltip virava cortina por cima do próprio gráfico; o modal tem
          // rolagem própria, e "e mais 9" era justamente a parte que o RH ia
          // buscar no Cadastro.
          (item.pessoas ?? []).map((nome) => `<span>${esc(nome)}</span>`).join('') +
          '</span>',
      )
      .join('') +
    '</span>'
  )
}

/** Mesma formatação de `formatarBRL` do lib (cópia local: evita import circular). */
function moedaBRL(valor: number): string {
  return Number(valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

/** 28.6 → '28,6%' (uma casa, pt-BR). */
function pct1(valor: number): string {
  return `${valor.toFixed(1).replace('.', ',')}%`
}

/**
 * Donut com total ao centro (composição por setor, gênero, perfil, liderança).
 *
 * A FATIA DE 100% É UM ANEL, e não um `<path>` — ver o `if (frac >= 1)` lá
 * embaixo. Fatia é desenhada com dois arcos, do ângulo inicial ao final; numa
 * fatia única o ângulo final é o inicial mais 2π, isto é, O MESMO PONTO, e a
 * especificação do SVG manda IGNORAR arco que começa e termina no mesmo lugar.
 * O gráfico saía vazio — com legenda, título e o total no meio, sem desenho
 * nenhum, sem erro e sem aviso.
 *
 * Aparecia na entrevista de desligamento: com poucas entrevistas, a maior parte
 * das perguntas tem todo mundo na mesma opção, e era justamente essa pergunta
 * — a unânime, a mais fácil de ler — que não desenhava nada.
 */
export function donutSVG(items: ItemGrafico[], size = 156): string {
  const total = items.reduce((soma, item) => soma + item.value, 0)
  const tot = total || 1
  const r = size / 2 - 4
  const cx = size / 2
  const cy = size / 2
  const inner = r * 0.6
  let a0 = -Math.PI / 2
  let s = `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">`
  for (const item of items) {
    if (item.value <= 0) continue
    const frac = item.value / tot
    const a1 = a0 + frac * 2 * Math.PI
    const lg = frac > 0.5 ? 1 : 0
    const P = (a: number, rr: number): string =>
      `${(cx + rr * Math.cos(a)).toFixed(1)} ${(cy + rr * Math.sin(a)).toFixed(1)}`
    const titulo = tituloDaFatia(item.label, item.pessoas)
    // `role`/`tabindex` só na fatia que tem o que abrir: anunciar como botão
    // algo que não responde ao Enter é pior que não anunciar nada.
    const alvo = alvoDeDetalhe(item.label, item.pessoas)
    const gancho = alvo ? ` class="pa-alvo" role="button" tabindex="0"${alvo}` : ''
    const cor = item.color ?? '#2A4E8C'
    if (frac >= 1) {
      /* O ANEL INTEIRO: um círculo no raio do meio da rosca, traçado com a
         espessura dela. Dois arcos de meia volta dariam o mesmo desenho e
         voltariam a depender de ângulo — aqui não há ângulo nenhum para
         degenerar. */
      const meio = ((r + inner) / 2).toFixed(1)
      s += `<circle${gancho} cx="${cx}" cy="${cy}" r="${meio}" fill="none" stroke="${cor}" stroke-width="${(r - inner).toFixed(1)}">${titulo}</circle>`
      a0 = a1
      continue
    }
    s += `<path${gancho} d="M${P(a0, r)} A${r} ${r} 0 ${lg} 1 ${P(a1, r)} L${P(a1, inner)} A${inner} ${inner} 0 ${lg} 0 ${P(a0, inner)} Z" fill="${cor}">${titulo}</path>`
    a0 = a1
  }
  s += `<text x="${cx}" y="${cy - 2}" font-size="20" font-weight="800" style="fill:var(--ink,#1f2a44)" text-anchor="middle">${total}</text>`
  s += `<text x="${cx}" y="${cy + 14}" font-size="9" style="fill:var(--muted,#9aa4b2)" text-anchor="middle">total</text></svg>`
  return s
}

/**
 * Legenda de quadradinhos coloridos (só itens com valor > 0).
 *
 * O item que sabe quem são suas pessoas é um `<button>` DE VERDADE, e não um
 * span com `tabindex`: foco, Enter, Espaço e o anúncio de "botão" no leitor de
 * tela vêm de graça, e antes cada um deles precisava de uma linha própria.
 *
 * Leva junto o bloco escondido de nomes do card (`dadosDePessoas`) — é dele que
 * o modal lê, e a fatia do donut ao lado procura o mesmo bloco.
 */
export function legend(items: ItemGrafico[]): string {
  const visiveis = items.filter((item) => item.value > 0)
  return (
    `<div class="pa-legend">${visiveis
      .map((item) => {
        const alvo = alvoDeDetalhe(item.label, item.pessoas)
        const miolo = `<i style="background:${item.color ?? '#2A4E8C'}"></i>${esc(item.label)} (${item.value})`
        if (!alvo) return `<span class="pa-lg">${miolo}</span>`
        return (
          `<button type="button" class="pa-lg pa-lg-det" aria-haspopup="dialog"${alvo}>` +
          `${miolo}</button>`
        )
      })
      .join('')}</div>` + dadosDePessoas(visiveis)
  )
}

/**
 * Barras horizontais com rótulo e valor (unit 'money' → formata em BRL).
 *
 * A linha inteira vira alvo de clique quando o item tem `pessoas` — mesmo
 * gancho das demais (`alvoDeDetalhe`), e o bloco de nomes vai anexado ao
 * final, como em `barsV`. `unidade` = 'vaga' no pipeline por etapa, onde a
 * lista é de cargos e o tooltip não pode prometer "nomes".
 */
export function barH(items: ItemGrafico[], unit?: 'money', unidade: UnidadeDaLista = 'pessoa'): string {
  const max = Math.max(...items.map((item) => item.value), 0) || 1
  return (
    items
      .map((item) => {
        const alvo = alvoDeDetalhe(item.label, item.pessoas)
        const gancho = alvo ? ` class="pa-bh pa-alvo" role="button" tabindex="0"${alvo}` : ' class="pa-bh"'
        const titulo = alvo
          ? ` title="${escAtributo(item.label)} (${(item.pessoas ?? []).length}) — ${VOCABULARIO[unidade].dica}"`
          : ''
        return (
          `<div${gancho}${titulo}><span class="pa-bh-l">${esc(item.label)}</span>` +
          `<div class="pa-bh-t"><div class="pa-bh-f" style="width:${Math.round((item.value / max) * 100)}%;background:${item.color ?? '#2A4E8C'}"></div></div>` +
          `<span class="pa-bh-v">${unit === 'money' ? moedaBRL(item.value) : item.value}</span></div>`
        )
      })
      .join('') + dadosDePessoas(items, unidade)
  )
}

/** Gráfico de área da série mensal (evolução do quadro de colaboradores). */
export function areaSVG(series: PontoSerie[]): string {
  const w = 640
  const h = 200
  const pl = 34
  const pr = 12
  const pt = 14
  const pb = 28
  const iw = w - pl - pr
  const ih = h - pt - pb
  const n = series.length
  let maxv = Math.max(...series.map((p) => p.v), 0) || 1
  maxv = Math.max(1, Math.ceil(maxv * 1.12))
  const X = (i: number): number => pl + (n <= 1 ? iw / 2 : (i * iw) / (n - 1))
  const Y = (v: number): number => pt + ih - (v / maxv) * ih
  const line = series.map((p, i) => `${X(i).toFixed(1)},${Y(p.v).toFixed(1)}`).join(' ')
  let s = `<svg viewBox="0 0 ${w} ${h}" width="100%" style="max-width:${w}px">`
  for (const g of [0, 0.5, 1]) {
    const yy = pt + ih - g * ih
    s += `<line x1="${pl}" y1="${yy.toFixed(1)}" x2="${w - pr}" y2="${yy.toFixed(1)}" style="stroke:var(--line,#eef1f6)"/>`
    s += `<text x="${pl - 5}" y="${(yy + 3).toFixed(1)}" font-size="9" style="fill:var(--muted,#9aa4b2)" text-anchor="end">${Math.round(g * maxv)}</text>`
  }
  if (n > 0) {
    s += `<polygon points="${X(0).toFixed(1)},${(pt + ih).toFixed(1)} ${line} ${X(n - 1).toFixed(1)},${(pt + ih).toFixed(1)}" fill="rgba(42,78,140,.12)"/>`
    s += `<polyline points="${line}" fill="none" style="stroke:var(--blue,#2A4E8C)" stroke-width="2.2"/>`
  }
  const step = Math.max(1, Math.round(n / 7))
  series.forEach((p, i) => {
    s += `<circle cx="${X(i).toFixed(1)}" cy="${Y(p.v).toFixed(1)}" r="2.4" style="fill:var(--blue,#2A4E8C)"/>`
    if (i % step === 0 || i === n - 1) {
      s += `<text x="${X(i).toFixed(1)}" y="${h - 9}" font-size="8.5" style="fill:var(--muted,#9aa4b2)" text-anchor="middle">${esc(p.label)}</text>`
    }
  })
  s += '</svg>'
  return s
}

/**
 * Colunas verticais com valor no topo (turnover mensal, 12 meses).
 * unit 'pct' → o valor sai como taxa, '28,6%'.
 */
export function barsV(items: BarraVertical[], unit?: 'pct'): string {
  const w = 640
  const h = 190
  const pl = 28
  const pr = 10
  const pt = 12
  const pb = 28
  const iw = w - pl - pr
  const ih = h - pt - pb
  const n = items.length || 1
  let maxv = Math.max(...items.map((item) => item.v), 0) || 1
  maxv = Math.max(1, Math.ceil(maxv * 1.15))
  const bw = (iw / n) * 0.6
  let s = `<svg viewBox="0 0 ${w} ${h}" width="100%" style="max-width:${w}px">`
  items.forEach((item, i) => {
    const x = pl + (i * iw) / n + (iw / n - bw) / 2
    const bh = (item.v / maxv) * ih
    const y = pt + ih - bh
    const valor = unit === 'pct' ? pct1(item.v) : String(item.v)
    const titulo = tituloDaFatia(item.label, item.pessoas)
    const alvo = alvoDeDetalhe(item.label, item.pessoas)
    const gancho = alvo ? ` role="button" tabindex="0"${alvo}` : ''
    // Área de toque transparente do alto da coluna até a base: a barra de valor
    // zero não tem altura, e sem ela o mês vazio seria o único do gráfico que
    // não responde ao toque.
    s += `<rect class="pa-hit${alvo ? ' pa-alvo' : ''}"${gancho} x="${x.toFixed(1)}" y="${pt}" width="${bw.toFixed(1)}" height="${ih}" fill="transparent">${titulo || `<title>${esc(item.label)}: ${valor}</title>`}</rect>`
    s += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(0, bh).toFixed(1)}" rx="2" fill="${item.color ?? '#2A4E8C'}" pointer-events="none"/>`
    if (item.v) {
      s += `<text x="${(x + bw / 2).toFixed(1)}" y="${(y - 3).toFixed(1)}" font-size="9" style="fill:var(--biz,#5b6472)" text-anchor="middle">${valor}</text>`
    }
    s += `<text x="${(x + bw / 2).toFixed(1)}" y="${h - 9}" font-size="8" style="fill:var(--muted,#9aa4b2)" text-anchor="middle">${esc(item.label)}</text>`
  })
  s += '</svg>'
  // O card de desligamentos não tem legenda: quem carrega os nomes aqui é o
  // próprio gráfico.
  return s + dadosDePessoas(items.map((item) => ({ label: item.label, pessoas: item.pessoas })))
}

/**
 * Renderiza uma string SVG/HTML gerada pelas funções acima.
 * Seguro: as strings são montadas localmente (com `esc` nos rótulos do banco),
 * nunca a partir de input livre do usuário.
 */
export function RawSvg({ markup }: { markup: string }) {
  return <span dangerouslySetInnerHTML={{ __html: markup }} />
}
