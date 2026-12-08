/**
 * O organograma como imagem para baixar (PNG).
 *
 * A imagem é DESENHADA a partir do modelo — não é uma captura da tela. Capturar
 * o DOM exigiria html2canvas, uma dependência a mais para reproduzir com erro um
 * layout que já temos em dados: fontes que não carregam, `box-shadow` que sai
 * chapado, área rolável que sai cortada. Desenhando daqui, o arquivo é igual em
 * qualquer navegador, e o desenho fica testável sem DOM nenhum — os testes leem
 * o SVG antes de ele virar bitmap.
 *
 * O caminho até o arquivo é o mesmo das artes de RH (`modules/criativos/svg.ts`):
 * string SVG → Blob → Image → canvas → `toBlob('image/png')` → `<a download>`.
 * Nada é buscado de fora, então o canvas nunca fica "tainted".
 */

import { SETOR_COR, totalDePessoas } from './organograma'
import type { AreaOrganograma, Organograma, PessoaOrganograma } from './organograma'

/* ─────────────────────────────── Geometria ──────────────────────────────── */

const MARGEM = 34
const LARGURA_AREA = 244
const ESPACO = 16
/** Altura da faixa colorida com o nome da área. */
const ALTURA_CABECALHO = 30
/** Altura do bloco do líder, quando a área tem um. */
const ALTURA_LIDER = 36
/** Altura de cada linha de membro. */
const ALTURA_MEMBRO = 17
const ALTURA_CAIXA_TOPO = 58
/** Quantas colunas de cartões cabem lado a lado numa coluna de C-level. */
const SUBCOLUNAS: Record<string, number> = { cro: 2 }

const COR_TINTA = '#1F2A44'
const COR_APOIO = '#5B5F6B'
const COR_LINHA = '#DDE1EA'
const COR_FUNDO = '#FFFFFF'

/** Escapa o que veio do banco: nome e cargo são texto livre do Cadastro. */
function esc(valor: string | null | undefined): string {
  return String(valor ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * Corta o texto que não cabe na largura do cartão.
 *
 * O SVG não quebra linha sozinho: sem o corte, um cargo comprido escorre por
 * cima do cartão vizinho e a imagem sai ilegível justo onde há mais gente.
 */
function cortar(texto: string, maximo: number): string {
  const limpo = texto.trim()
  return limpo.length <= maximo ? limpo : `${limpo.slice(0, maximo - 1).trimEnd()}…`
}

function alturaDaArea(area: AreaOrganograma): number {
  return (
    ALTURA_CABECALHO +
    (area.lider != null ? ALTURA_LIDER : 0) +
    area.membros.length * ALTURA_MEMBRO +
    10
  )
}

/** O nome como ele aparece — a pessoa sem nome cadastrado não pode sumir. */
function nomeDe(p: PessoaOrganograma): string {
  return (p.nome ?? '').trim() || 'Sem nome'
}

/* ──────────────────────────────── Desenho ───────────────────────────────── */

function texto(
  x: number,
  y: number,
  conteudo: string,
  opcoes: { tamanho?: number; cor?: string; peso?: number; ancora?: string } = {},
): string {
  const { tamanho = 11, cor = COR_TINTA, peso = 400, ancora = 'start' } = opcoes
  return (
    `<text x="${x}" y="${y}" font-size="${tamanho}" font-weight="${peso}" ` +
    `fill="${cor}" text-anchor="${ancora}">${esc(conteudo)}</text>`
  )
}

function cartaoDaArea(area: AreaOrganograma, x: number, y: number): string {
  const cor = SETOR_COR[area.setor] ?? '#5B5F6B'
  const altura = alturaDaArea(area)
  let s =
    `<rect x="${x}" y="${y}" width="${LARGURA_AREA}" height="${altura}" rx="10" ` +
    `fill="${COR_FUNDO}" stroke="${COR_LINHA}"/>`
  // A faixa do cabeçalho: retângulo arredondado por cima, quadrado por baixo —
  // dois `rect` sobrepostos, que é como se faz isso em SVG sem `clip-path`.
  s += `<path d="M${x} ${y + 10} a10 10 0 0 1 10 -10 h${LARGURA_AREA - 20} a10 10 0 0 1 10 10 v${ALTURA_CABECALHO - 10} h-${LARGURA_AREA} Z" fill="${cor}"/>`
  s += texto(x + 12, y + 20, cortar(area.setor, 28), { tamanho: 12, peso: 700, cor: '#FFFFFF' })
  s += texto(x + LARGURA_AREA - 12, y + 20, String(area.total), {
    tamanho: 12,
    peso: 700,
    cor: '#FFFFFF',
    ancora: 'end',
  })

  let linha = y + ALTURA_CABECALHO
  if (area.lider != null) {
    s += `<rect x="${x + 1}" y="${linha}" width="${LARGURA_AREA - 2}" height="${ALTURA_LIDER}" fill="#F6F8FC"/>`
    s += texto(x + 12, linha + 15, cortar(nomeDe(area.lider), 30), { tamanho: 11.5, peso: 700 })
    s += texto(x + 12, linha + 28, cortar(area.lider.cargo ?? '', 34), {
      tamanho: 10,
      cor: COR_APOIO,
    })
    linha += ALTURA_LIDER
  }

  area.membros.forEach((m, i) => {
    const cargo = (m.cargo ?? '').trim()
    const rotulo = cargo === '' ? nomeDe(m) : `${nomeDe(m)} · ${cargo}`
    s += texto(x + 12, linha + 13 + i * ALTURA_MEMBRO, cortar(rotulo, 38), {
      tamanho: 10.5,
      cor: COR_APOIO,
    })
  })

  return s
}

/** Distribui as áreas entre as subcolunas, sempre na mais curta. */
function distribuir(areas: AreaOrganograma[], quantas: number): AreaOrganograma[][] {
  const colunas: AreaOrganograma[][] = Array.from({ length: quantas }, () => [])
  const alturas = new Array<number>(quantas).fill(0)
  for (const area of areas) {
    const menor = alturas.indexOf(Math.min(...alturas))
    colunas[menor].push(area)
    alturas[menor] += alturaDaArea(area) + ESPACO
  }
  return colunas
}

export interface SvgDoOrganograma {
  svg: string
  largura: number
  altura: number
}

/**
 * Monta o SVG inteiro do organograma: título, CEO, colunas de C-level e um
 * cartão por área — EXATAMENTE as mesmas colunas que a tela desenha.
 */
export function montarSvgDoOrganograma(org: Organograma): SvgDoOrganograma {
  const colunas = org.colunas.map((c) => ({
    rotulo: c.rotulo,
    nome: c.nome,
    areas: c.areas,
    subcolunas: SUBCOLUNAS[c.chave] ?? 1,
  }))

  const larguraDaColuna = (subcolunas: number): number =>
    subcolunas * LARGURA_AREA + (subcolunas - 1) * ESPACO

  const largura =
    MARGEM * 2 +
    Math.max(
      560,
      colunas.reduce((soma, c, i) => soma + larguraDaColuna(c.subcolunas) + (i > 0 ? 28 : 0), 0),
    )

  const yTitulo = MARGEM + 6
  const yCeo = yTitulo + 34
  const yColunas = yCeo + (org.ceo != null ? ALTURA_CAIXA_TOPO + 26 : 0)

  let corpo = ''
  let maiorColuna = 0
  let x = MARGEM

  for (const coluna of colunas) {
    const larguraCol = larguraDaColuna(coluna.subcolunas)

    corpo +=
      `<rect x="${x}" y="${yColunas}" width="${larguraCol}" height="${ALTURA_CAIXA_TOPO}" rx="10" ` +
      `fill="#EEF2FA" stroke="#D3DCEF"/>`
    corpo += texto(x + larguraCol / 2, yColunas + 23, coluna.rotulo, {
      tamanho: 10.5,
      cor: COR_APOIO,
      peso: 700,
      ancora: 'middle',
    })
    corpo += texto(x + larguraCol / 2, yColunas + 41, coluna.nome, {
      tamanho: 13,
      peso: 700,
      ancora: 'middle',
    })

    const yAreas = yColunas + ALTURA_CAIXA_TOPO + ESPACO
    distribuir(coluna.areas, coluna.subcolunas).forEach((sub, i) => {
      let y = yAreas
      for (const area of sub) {
        corpo += cartaoDaArea(area, x + i * (LARGURA_AREA + ESPACO), y)
        y += alturaDaArea(area) + ESPACO
      }
      maiorColuna = Math.max(maiorColuna, y)
    })

    x += larguraCol + 28
  }

  const altura = Math.max(maiorColuna, yColunas + ALTURA_CAIXA_TOPO) + MARGEM

  let svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${largura} ${altura}" ` +
    `width="${largura}" height="${altura}" font-family="Arial, Helvetica, sans-serif">`
  svg += `<rect width="${largura}" height="${altura}" fill="${COR_FUNDO}"/>`
  svg += texto(MARGEM, yTitulo + 8, 'Organograma · BRL Educação', { tamanho: 19, peso: 700 })
  svg += texto(MARGEM, yTitulo + 26, 'Como a empresa se organiza — por área, com a liderança de cada uma', {
    tamanho: 11,
    cor: COR_APOIO,
  })

  const total = totalDePessoas(org)
  const largCaixa = 104
  const altCaixa = 56
  const xCaixa = largura - MARGEM - largCaixa
  svg +=
    `<rect x="${xCaixa}" y="${yTitulo - 6}" width="${largCaixa}" height="${altCaixa}" rx="13" ` +
    `fill="${COR_FUNDO}" stroke="${COR_LINHA}"/>`
  svg += texto(xCaixa + largCaixa / 2, yTitulo + 23, String(total), {
    tamanho: 27,
    peso: 800,
    cor: '#314898',
    ancora: 'middle',
  })
  svg += texto(
    xCaixa + largCaixa / 2,
    yTitulo + 39,
    total === 1 ? 'COLABORADOR' : 'COLABORADORES',
    { tamanho: 8, peso: 700, cor: COR_APOIO, ancora: 'middle' },
  )

  if (org.ceo != null) {
    const largCeo = 260
    const xCeo = (largura - largCeo) / 2
    svg +=
      `<rect x="${xCeo}" y="${yCeo}" width="${largCeo}" height="${ALTURA_CAIXA_TOPO}" rx="10" ` +
      `fill="#26356E"/>`
    svg += texto(largura / 2, yCeo + 23, 'CEO', {
      tamanho: 10.5,
      cor: '#BFC9E6',
      peso: 700,
      ancora: 'middle',
    })
    svg += texto(largura / 2, yCeo + 42, nomeDe(org.ceo), {
      tamanho: 14,
      cor: '#FFFFFF',
      peso: 700,
      ancora: 'middle',
    })
    svg += `<line x1="${largura / 2}" y1="${yCeo + ALTURA_CAIXA_TOPO}" x2="${largura / 2}" y2="${yColunas}" stroke="${COR_LINHA}" stroke-width="2"/>`
  }

  svg += corpo
  svg += '</svg>'

  return { svg, largura, altura }
}

/* ─────────────────────────────── Download ───────────────────────────────── */

/** `Organograma BRL - 2026-09-23.png` — a data separa dois downloads do mesmo dia a dia. */
export function nomeDoArquivoDoOrganograma(hojeIso: string): string {
  return `Organograma BRL - ${hojeIso}.png`
}

/**
 * Gera o PNG e dispara o download.
 *
 * Multiplica por 2 na hora de rasterizar: o organograma é feito para projetar
 * em reunião, e um PNG na escala 1 fica borrado no telão.
 */
export function baixarOrganogramaPng(org: Organograma, nomeArquivo: string): Promise<void> {
  const { svg, largura, altura } = montarSvgDoOrganograma(org)
  const escala = 2

  return new Promise<void>((resolve, reject) => {
    const falhar = () => reject(new Error('Não foi possível gerar a imagem do organograma.'))
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }))
    const img = new Image()

    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = largura * escala
      canvas.height = altura * escala
      const ctx = canvas.getContext('2d')
      if (ctx == null) {
        URL.revokeObjectURL(url)
        falhar()
        return
      }
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      URL.revokeObjectURL(url)
      try {
        canvas.toBlob((png) => {
          if (png == null) {
            falhar()
            return
          }
          const destino = URL.createObjectURL(png)
          const a = document.createElement('a')
          a.href = destino
          a.download = nomeArquivo
          document.body.appendChild(a)
          a.click()
          document.body.removeChild(a)
          window.setTimeout(() => URL.revokeObjectURL(destino), 4000)
          resolve()
        }, 'image/png')
      } catch {
        falhar()
      }
    }

    img.onerror = () => {
      URL.revokeObjectURL(url)
      falhar()
    }
    img.src = url
  })
}
