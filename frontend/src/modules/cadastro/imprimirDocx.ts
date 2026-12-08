function escaparHtml(texto: string): string {
  return texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function tamanhoDaFolha(corpo: string): string {
  const secao = /<section[^>]*class="[^"]*\bdocx\b[^"]*"[^>]*style="([^"]*)"/i.exec(corpo)
  const estilo = secao?.[1] ?? ''
  const largura = /(?:^|;)\s*width:\s*([\d.]+pt)/i.exec(estilo)?.[1]
  const altura = /min-height:\s*([\d.]+pt)/i.exec(estilo)?.[1]
  return largura != null && altura != null ? `${largura} ${altura}` : 'A4'
}

export function construirPaginaDeImpressao({
  titulo,
  estilos,
  corpo,
}: {
  titulo: string
  estilos: string
  corpo: string
}): string {
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<title>${escaparHtml(titulo)}</title>
${estilos}
<style>
@page { size: ${tamanhoDaFolha(corpo)}; margin: 0; }
html, body { margin: 0; padding: 0; background: #e9ebf0; }
body { display: flex; flex-direction: column; align-items: center; gap: 24px; padding: 24px 0 48px; font-family: system-ui, sans-serif; }
section.docx { position: relative; background: #fff; margin: 0; overflow: visible; box-shadow: 0 8px 28px rgba(0, 0, 0, .18); break-after: page; page-break-after: always; }
section.docx:last-of-type { break-after: auto; page-break-after: auto; }
.papel-timbrado { position: absolute; top: 0; left: 0; z-index: 0; pointer-events: none; }
.papel-timbrado img { display: block; width: 100%; height: 100%; }
table.folha { position: relative; z-index: 1; width: 100%; border-collapse: collapse; }
table.folha > thead > tr > td, table.folha > tfoot > tr > td { padding: 0; }
table.folha > tbody > tr > td { vertical-align: top; }
.no-print { position: fixed; top: 16px; right: 16px; padding: 10px 16px; border: 0; border-radius: 10px; background: #1d4ed8; color: #fff; font: 600 13px system-ui, sans-serif; cursor: pointer; box-shadow: 0 6px 18px rgba(0, 0, 0, .2); }
@media print {
  html, body { background: #fff; }
  body { display: block; padding: 0; gap: 0; }
  section.docx { box-shadow: none; }
  .papel-timbrado { position: fixed; }
  .no-print { display: none; }
}
</style>
</head>
<body>
<button class="no-print" type="button" onclick="window.print()">Baixar em PDF</button>
${corpo}
<script>window.addEventListener('load', function () { window.setTimeout(function () { window.print() }, 150) })</script>
</body>
</html>`
}

export function abrirJanelaDeImpressao(titulo: string): Window {
  const janela = window.open('', '_blank')
  if (janela == null) {
    throw new Error('O navegador bloqueou a janela do PDF. Permita pop-ups para este site.')
  }
  janela.document.write(
    `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${escaparHtml(titulo)}</title></head>` +
      '<body style="font-family: system-ui, sans-serif; color: #333; padding: 32px">Preparando o PDF…</body></html>',
  )
  janela.document.close()
  return janela
}

/** '595.3pt' → 595.3; qualquer outra unidade → null. */
function emPontos(valor: string): number | null {
  const m = /^\s*([\d.]+)pt\s*$/.exec(valor)
  return m ? Number(m[1]) : null
}

/** O endereço da imagem: o `src` do <img>, ou o `href` do <image> dentro do <svg>. */
function fonteDaImagem(el: Element): string | null {
  if (el instanceof HTMLImageElement) return el.src || null
  const imagem = el.querySelector('image')
  return imagem?.getAttribute('href') ?? imagem?.getAttribute('xlink:href') ?? null
}

/**
 * O PAPEL TIMBRADO VAI PARA O FUNDO DE TODAS AS PÁGINAS.
 *
 * Nos modelos da BRL (contrato, NDA, distrato) o timbrado é UMA imagem do
 * tamanho da folha, ancorada no cabeçalho "atrás do texto". O docx-preview não
 * sabe pôr imagem atrás do texto: desenhava-a como bloco, que ocupava a página 1
 * inteira e empurrava o documento para a página 2 — sem timbrado e com o texto
 * colado no topo, porque a margem da seção só vale no começo e no fim dela.
 *
 * Aqui a imagem sai do cabeçalho e vira um fundo `position: fixed` na
 * impressão, que o navegador repete em toda página. As margens do .docx vão
 * para uma tabela: `thead` e `tfoot` também se repetem em toda página impressa,
 * e é isso que dá a margem de cima e a de baixo a cada folha, e não só à
 * primeira e à última. (`@page` com margem não serve: ele recorta o fundo.)
 *
 * Só mexe na seção cujo cabeçalho/rodapé tem imagem do tamanho da folha. O
 * mínimo garantido e o recesso têm cabeçalho de texto e saem como antes.
 */
function papelTimbradoNoFundo(corpo: HTMLElement): void {
  const fundosUsados = new Set<string>()
  for (const secao of corpo.querySelectorAll<HTMLElement>('section.docx')) {
    const largura = emPontos(secao.style.width)
    const altura = emPontos(secao.style.minHeight)
    if (largura == null || altura == null) continue

    // Dois formatos: o desenho moderno vira <img>; o VML antigo (o do NDA) vira
    // <svg> com um <image> dentro — esse já era absoluto e não empurrava o
    // texto, mas também só aparecia na primeira página.
    const timbrado = [
      ...secao.querySelectorAll<HTMLElement | SVGSVGElement>('header img, footer img, header svg, footer svg'),
    ].find((el) => {
      const w = emPontos(el.style.width)
      const h = emPontos(el.style.height)
      return w != null && h != null && w >= largura * 0.9 && h >= altura * 0.9 && fonteDaImagem(el) != null
    })
    const fonte = timbrado == null ? null : fonteDaImagem(timbrado)
    if (timbrado == null || fonte == null) continue

    // Tira a imagem e, se o cabeçalho/rodapé ficou vazio, ele inteiro: sobrar
    // a caixa vazia ainda empurraria o texto para baixo.
    const embrulho = timbrado.parentElement
    timbrado.remove()
    if (embrulho != null && embrulho.childNodes.length === 0 && embrulho.tagName === 'DIV') embrulho.remove()
    for (const parte of secao.querySelectorAll<HTMLElement>(':scope > header, :scope > footer')) {
      if ((parte.textContent ?? '').trim() === '' && parte.querySelector('img, svg') == null) parte.remove()
    }

    const { paddingTop, paddingRight, paddingBottom, paddingLeft } = secao.style
    const tabela = document.createElement('table')
    tabela.className = 'folha'
    tabela.innerHTML =
      `<thead><tr><td style="height: ${paddingTop || '0'}"></td></tr></thead>` +
      `<tfoot><tr><td style="height: ${paddingBottom || '0'}"></td></tr></tfoot>` +
      `<tbody><tr><td style="padding: 0 ${paddingRight || '0'} 0 ${paddingLeft || '0'}"></td></tr></tbody>`
    tabela.querySelector('tbody td')?.append(...secao.childNodes)
    secao.style.padding = '0'

    // Fixo na impressão, ele se repete em TODAS as páginas do documento — duas
    // seções com o mesmo timbrado empilhariam duas cópias, então vai uma só.
    if (!fundosUsados.has(fonte)) {
      fundosUsados.add(fonte)
      const fundo = document.createElement('div')
      fundo.className = 'papel-timbrado'
      fundo.style.width = `${largura}pt`
      fundo.style.height = `${altura}pt`
      const imagem = document.createElement('img')
      imagem.src = fonte
      imagem.alt = ''
      fundo.append(imagem)
      secao.append(fundo)
    }
    secao.append(tabela)
  }
}

async function docxParaHtml(bytes: Uint8Array): Promise<{ estilos: string; corpo: string }> {
  const { renderAsync } = await import('docx-preview')
  const abrigo = document.createElement('div')
  abrigo.style.cssText = 'position:fixed;left:-100000px;top:0;width:0;height:0;overflow:hidden'
  const estilos = document.createElement('div')
  const corpo = document.createElement('div')
  abrigo.append(estilos, corpo)
  document.body.appendChild(abrigo)
  try {
    await renderAsync(bytes, corpo, estilos, {
      inWrapper: false,
      breakPages: true,
      renderHeaders: true,
      renderFooters: true,
      useBase64URL: true,
    })
    papelTimbradoNoFundo(corpo)
    return { estilos: estilos.innerHTML, corpo: corpo.innerHTML }
  } finally {
    abrigo.remove()
  }
}

export async function imprimirDocxNaJanela(bytes: Uint8Array, janela: Window, titulo: string): Promise<void> {
  const { estilos, corpo } = await docxParaHtml(bytes)
  janela.document.open()
  janela.document.write(construirPaginaDeImpressao({ titulo, estilos, corpo }))
  janela.document.close()
  janela.focus()
}
