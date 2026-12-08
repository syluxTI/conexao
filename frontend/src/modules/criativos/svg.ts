import logoIcon from '../../assets/logo_icon.png'
import { nomeCurto } from '../../shared/lib/nomes'

/**
 * Geradores das artes de RH da BRL (porte FIEL do protótipo Conexão RH):
 * boas-vindas (1080×1350), em ascensão (1080×1350) e aniversário (1080×1080).
 *
 * IMPORTANTE (canvas "tainted"): o LOGO e a FOTO entram no SVG sempre como
 * dataURL — nunca como URL externa/asset path. Assim o `<canvas>` usado no
 * downloadPNG continua "limpo" e o `toBlob()` funciona. O logo é convertido
 * uma única vez (carregarLogoDataUrl); a foto do colaborador chega como
 * dataURL (ver carregarFoto em lib.ts) ou null — aí o photoBlock cai no
 * placeholder com as iniciais.
 */

export type TipoArte = 'welcome' | 'ascensao' | 'birthday'

/* ─────────────────────────── Logo como dataURL ─────────────────────────────── */

let logoDataUrlPromise: Promise<string> | null = null

/** Converte um Blob em dataURL (base64) via FileReader. */
export function blobParaDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error ?? new Error('Não foi possível ler o arquivo.'))
    reader.readAsDataURL(blob)
  })
}

/** dataURL do logo BRL (convertido do asset uma única vez e cacheado). */
export function carregarLogoDataUrl(): Promise<string> {
  if (logoDataUrlPromise == null) {
    logoDataUrlPromise = fetch(logoIcon)
      .then((r) => r.blob())
      .then(blobParaDataUrl)
  }
  return logoDataUrlPromise
}

/* ────────────────────────────── Helpers de texto ───────────────────────────── */

function esc(s: string | null | undefined): string {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

/** Iniciais (primeiro + último nome) para o placeholder da foto. */
export function initials(n: string | null | undefined): string {
  const p = (n ?? '').trim().split(/\s+/)
  return (((p[0] || '')[0] || '') + ((p.length > 1 ? p[p.length - 1] || '' : '')[0] || '')).toUpperCase()
}

/** Font-size que faz o texto caber na largura (aproximação do protótipo). */
function fit(text: string, maxW: number, base: number, factor?: number): number {
  const l = (text || '').length || 1
  return Math.max(18, Math.min(base, Math.floor(maxW / (l * (factor ?? 0.6)))))
}

/* ─────────────────────────── Blocos reutilizados ───────────────────────────── */

/** Bloco da foto: imagem real (clip) ou placeholder com iniciais. */
function photoBlock(
  nome: string,
  foto: string | null,
  x: number,
  y: number,
  w: number,
  h: number,
  cid: string,
  initSize?: number,
): string {
  let s = `<clipPath id="${cid}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6"/></clipPath>`
  if (foto) {
    s += `<image xlink:href="${foto}" x="${x}" y="${y}" width="${w}" height="${h}" clip-path="url(#${cid})" preserveAspectRatio="xMidYMid slice"/>`
  } else {
    s +=
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" fill="#2b2f39"/>` +
      `<text x="${x + w / 2}" y="${y + h / 2 + (initSize ?? 96) * 0.34}" font-family="Arial,sans-serif" font-weight="800" font-size="${initSize ?? 96}" fill="#8b93a5" text-anchor="middle">${esc(initials(nome))}</text>`
  }
  return s
}

const SVGH = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" '

/** Assinatura "✳ Brl Educação" no rodapé da arte. */
function logoBottom(icon: string, cx: number, y: number, color: string): string {
  return (
    `<image xlink:href="${icon}" x="${cx - 118}" y="${y - 34}" width="46" height="46"/>` +
    `<text x="${cx - 64}" y="${y}" font-family="Arial,sans-serif" font-weight="800" font-size="34" fill="${color}">Brl</text>` +
    `<text x="${cx - 16}" y="${y}" font-family="Arial,sans-serif" font-weight="400" font-size="34" fill="${color}">Educação</text>`
  )
}

/* ────────────────────────────────── Templates ──────────────────────────────── */

/** Arte de boas-vindas (1080×1350, fundo escuro + polaroid amarela). */
export function svgWelcome(nome: string, cargo: string, icon: string, foto: string | null): string {
  const nm = nomeCurto(nome).toUpperCase()
  const cg = (cargo || '').toUpperCase()
  return (
    SVGH +
    'viewBox="0 0 1080 1350" width="1080" height="1350">' +
    '<rect width="1080" height="1350" fill="#141414"/>' +
    '<text x="70" y="180" font-family="Impact,\'Arial Narrow\',sans-serif" font-size="150" fill="#fff" letter-spacing="2">SEJA</text>' +
    // BEM VINDO(A): o "(A)" é o que faz a arte servir a elas também.
    //
    // `textLength` prende a linha nos mesmos 860px que "BEM VINDO" ocupava, e
    // não é preciosismo: medido no navegador, "BEM VINDO(A)" a 150px ocupa
    // 1066px na fonte de fallback e termina em 1136 — 56px FORA da arte de
    // 1080. A Impact é condensada e caberia, mas ela não existe em toda
    // máquina, e quem desenha a imagem é o navegador de quem clica em baixar.
    //
    // `spacingAndGlyphs`, e não `spacing`: ajustando só o espaçamento, a fonte
    // larga precisaria de espaço NEGATIVO e as letras se sobreporiam.
    '<text x="70" y="320" font-family="Impact,\'Arial Narrow\',sans-serif" font-size="150" fill="#fff" letter-spacing="2" textLength="860" lengthAdjust="spacingAndGlyphs">BEM VINDO(A)</text>' +
    '<g transform="rotate(4 560 740)"><rect x="360" y="430" width="440" height="560" rx="16" fill="#F5C518"/></g>' +
    `<image xlink:href="${icon}" x="740" y="850" width="200" height="200"/>` +
    '<g transform="rotate(-3 540 720)"><rect x="300" y="410" width="470" height="590" rx="10" fill="#fdfdfb"/>' +
    photoBlock(nome, foto, 326, 436, 418, 470, 'wcClip', 110) +
    `<text x="535" y="960" font-family="Arial,sans-serif" font-weight="900" font-style="italic" font-size="${fit(nm, 400, 50, 0.62)}" fill="#141414" text-anchor="middle">${esc(nm)}</text></g>` +
    '<rect x="250" y="1090" width="580" height="96" rx="16" fill="#F5C518"/>' +
    `<text x="540" y="1152" font-family="Arial,sans-serif" font-weight="900" font-style="italic" font-size="${fit(cg, 540, 44, 0.7)}" fill="#141414" text-anchor="middle">${esc(cg)}</text>` +
    logoBottom(icon, 540, 1280, '#fff') +
    '</svg>'
  )
}

/** Arte "Em ascensão" (1080×1350, fundo claro + polaroid). */
export function svgAscensao(nome: string, cargo: string, icon: string, foto: string | null): string {
  const nm = nomeCurto(nome).toUpperCase()
  const cg = (cargo || '').toUpperCase()
  return (
    SVGH +
    'viewBox="0 0 1080 1350" width="1080" height="1350">' +
    '<rect width="1080" height="1350" fill="#F2EFE9"/>' +
    '<text x="70" y="175" font-family="Impact,\'Arial Narrow\',sans-serif" font-size="150" fill="#141414" letter-spacing="2">EM</text>' +
    '<text x="70" y="315" font-family="Impact,\'Arial Narrow\',sans-serif" font-size="150" fill="#141414" letter-spacing="2">ASCENSÃO</text>' +
    `<image xlink:href="${icon}" x="-40" y="560" width="230" height="230"/>` +
    `<image xlink:href="${icon}" x="890" y="700" width="230" height="230"/>` +
    '<g transform="rotate(-2 540 700)"><rect x="300" y="400" width="480" height="640" rx="10" fill="#fdfdfb"/>' +
    photoBlock(nome, foto, 328, 428, 424, 470, 'ascClip', 110) +
    `<text x="540" y="980" font-family="Arial,sans-serif" font-weight="900" font-style="italic" font-size="${fit(nm, 420, 52, 0.62)}" fill="#141414" text-anchor="middle">${esc(nm)}</text></g>` +
    '<rect x="230" y="1110" width="620" height="110" rx="18" fill="#F5C518"/>' +
    `<text x="540" y="1180" font-family="Arial,sans-serif" font-weight="900" font-style="italic" font-size="${fit(cg, 580, 44, 0.68)}" fill="#141414" text-anchor="middle">${esc(cg)}</text>` +
    logoBottom(icon, 540, 1300, '#141414') +
    '</svg>'
  )
}

/** Arte de aniversário (1080×1080, fundo amarelo). */
export function svgBirthday(nome: string, icon: string, foto: string | null): string {
  const nm = nomeCurto(nome)
  return (
    SVGH +
    'viewBox="0 0 1080 1080" width="1080" height="1080">' +
    '<rect width="1080" height="1080" fill="#F5C518"/>' +
    `<g stroke="#141414" stroke-width="10" fill="none" opacity="0.55"><image xlink:href="${icon}" x="30" y="40" width="200" height="200" opacity="0.9"/></g>` +
    '<circle cx="930" cy="150" r="70" fill="#e9b800"/><circle cx="1010" cy="300" r="60" fill="#e9b800"/><circle cx="60" cy="880" r="70" fill="#e9b800"/><circle cx="150" cy="1000" r="55" fill="#e9b800"/>' +
    '<g transform="rotate(2 540 480)"><rect x="300" y="200" width="480" height="560" rx="14" fill="#fdfdfb"/>' +
    photoBlock(nome, foto, 326, 226, 428, 470, 'bdClip', 110) +
    '</g>' +
    '<text x="540" y="880" font-family="Impact,\'Arial Narrow\',sans-serif" font-size="96" fill="#141414" text-anchor="middle" letter-spacing="1">FELIZ ANIVERSÁRIO</text>' +
    `<text x="540" y="960" font-family="Arial,sans-serif" font-weight="600" font-size="${fit(nm, 900, 48, 0.5)}" fill="#141414" text-anchor="middle">${esc(nm)}</text>` +
    logoBottom(icon, 540, 1040, '#141414') +
    '</svg>'
  )
}

/** Despacha para o template do tipo. */
export function buildSVG(
  type: TipoArte,
  nome: string,
  cargo: string,
  icon: string,
  foto: string | null,
): string {
  return type === 'welcome'
    ? svgWelcome(nome, cargo, icon, foto)
    : type === 'ascensao'
      ? svgAscensao(nome, cargo, icon, foto)
      : svgBirthday(nome, icon, foto)
}

/** [largura, altura] da arte do tipo. */
export function dims(type: TipoArte): [number, number] {
  return type === 'birthday' ? [1080, 1080] : [1080, 1350]
}

/* ──────────────────────────────── Downloads ────────────────────────────────── */

/** Dispara o download de um href (dataURL/objectURL) com o nome dado. */
function baixarHref(href: string, nomeArquivo: string): void {
  const a = document.createElement('a')
  a.href = href
  a.download = nomeArquivo
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
}

/** Remove caracteres inválidos de nome de arquivo. */
function nomeSeguro(nome: string): string {
  return nome.replace(/[\\/:*?"<>|]/g, ' ').trim()
}

/**
 * Gera a arte em PNG e baixa: SVG string → Blob → Image → canvas →
 * toBlob('image/png') → <a download>. Como logo e foto são dataURLs, o canvas
 * NÃO fica tainted. Lança Error pt-BR se algo falhar (o chamador dá o toast).
 */
export function downloadPNG(
  type: TipoArte,
  nome: string,
  cargo: string,
  pref: string,
  fotoDataUrl: string | null,
): Promise<void> {
  return carregarLogoDataUrl().then(
    (icon) =>
      new Promise<void>((resolve, reject) => {
        const falhar = () => reject(new Error('Não foi possível gerar a imagem.'))
        const d = dims(type)
        const svg = buildSVG(type, nome, cargo, icon, fotoDataUrl)
        const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        const img = new Image()
        img.onload = () => {
          const c = document.createElement('canvas')
          c.width = d[0]
          c.height = d[1]
          const ctx = c.getContext('2d')
          if (!ctx) {
            URL.revokeObjectURL(url)
            falhar()
            return
          }
          ctx.drawImage(img, 0, 0, d[0], d[1])
          URL.revokeObjectURL(url)
          try {
            c.toBlob((b) => {
              if (!b) {
                falhar()
                return
              }
              const u2 = URL.createObjectURL(b)
              baixarHref(u2, `${pref} - ${nomeSeguro(nome)}.png`)
              window.setTimeout(() => URL.revokeObjectURL(u2), 4000)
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
      }),
  )
}

/**
 * Baixa a FOTO original do colaborador (dataURL) com extensão derivada do mime.
 * Lança Error pt-BR se não houver foto.
 */
export function downloadFoto(nome: string, fotoDataUrl: string | null): void {
  if (!fotoDataUrl) {
    throw new Error('Este colaborador ainda não tem foto anexada.')
  }
  const mime = (fotoDataUrl.match(/^data:(image\/[a-z0-9.+-]+)/i) || [])[1] || 'image/png'
  const ext = mime.split('/')[1].replace('jpeg', 'jpg').replace('svg+xml', 'svg')
  baixarHref(fotoDataUrl, `Foto - ${nomeSeguro(nome)}.${ext}`)
}
