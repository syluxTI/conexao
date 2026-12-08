import { blocosDoCatalogo } from './blocosDoCatalogo'
import { timbreParaPapelBranco } from './relatorioJd'
import type { BlocoPdf, DadosDoCatalogo } from './blocosDoCatalogo'

const LARGURA = 210
const ALTURA = 297
const LADO = 16
const TOPO_COM_TIMBRE = 34
const PE_COM_TIMBRE = 32
const SEM_TIMBRE = 16

const TINTA = '#1f2a44'
const APOIO = '#5b5f6b'
const MARCA = '#26356e'
const CHIP_FUNDO = '#eef2fa'
const CHIP_LINHA = '#d3dcef'
const LINHA = '#dde1ea'
const FRACO = '#8a8f9c'

const ALTURA_CHIP = 4.6
const PASSO_CHIP = 5.8

export interface Doc {
  setFont: (nome: string, estilo?: string) => void
  setFontSize: (t: number) => void
  setTextColor: (cor: string) => void
  setDrawColor: (cor: string) => void
  setFillColor: (cor: string) => void
  setLineWidth: (l: number) => void
  text: (texto: string | string[], x: number, y: number, opcoes?: object) => void
  splitTextToSize: (texto: string, largura: number) => string[]
  getTextWidth: (texto: string) => number
  rect: (x: number, y: number, l: number, a: number, estilo?: string) => void
  roundedRect: (
    x: number,
    y: number,
    l: number,
    a: number,
    rx: number,
    ry: number,
    estilo?: string,
  ) => void
  addPage: () => void
  save: (nome: string) => void
  output: (tipo: string) => ArrayBuffer
  getNumberOfPages: () => number
}

export interface Carregadores {
  jsPdf: () => Promise<{ jsPDF: new (o: object) => Doc }>
  svg2pdf: () => Promise<{ svg2pdf: (el: Element, doc: unknown, o: object) => Promise<unknown> }>
}

const PADRAO: Carregadores = {
  jsPdf: () => import('jspdf') as unknown as Promise<{ jsPDF: new (o: object) => Doc }>,
  svg2pdf: () =>
    import('svg2pdf.js') as unknown as Promise<{
      svg2pdf: (el: Element, doc: unknown, o: object) => Promise<unknown>
    }>,
}

function elementoDoSvg(svg: string): Element | null {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
  const raiz = doc.documentElement
  return raiz.nodeName === 'svg' ? raiz : null
}

export function partirBlocos(blocos: readonly BlocoPdf[]): BlocoPdf[] {
  const saida: BlocoPdf[] = []
  for (const b of blocos) {
    if (b.tipo === 'lista') {
      for (const item of b.itens) saida.push({ tipo: 'lista', itens: [item] })
    } else if (b.tipo === 'tabela') {
      saida.push({ tipo: 'tabela', cabecalho: b.cabecalho, linhas: [] })
      for (const linha of b.linhas) {
        saida.push({ tipo: 'tabela', cabecalho: [], linhas: [linha] })
      }
    } else {
      saida.push(b)
    }
  }
  return saida
}

export async function gerarPdfDoCatalogo(
  dados: DadosDoCatalogo,
  timbre = '',
  carregar: Carregadores = PADRAO,
): Promise<{ salvar: (nome: string) => void; bytes: () => ArrayBuffer; paginas: number; comTimbre: boolean }> {
  const { jsPDF } = await carregar.jsPdf()
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })

  const papel = timbre === '' ? null : elementoDoSvg(timbreParaPapelBranco(timbre))
  const svg2pdf =
    papel == null
      ? null
      : await carregar
          .svg2pdf()
          .then((m) => m.svg2pdf)
          .catch(() => null)

  const comTimbre = svg2pdf != null && papel != null
  const topo = comTimbre ? TOPO_COM_TIMBRE : SEM_TIMBRE
  const limite = ALTURA - (comTimbre ? PE_COM_TIMBRE : SEM_TIMBRE)
  const util = LARGURA - LADO * 2
  const colunas = [26, 26, util - 52]

  let y = topo

  async function pintarPapel() {
    if (svg2pdf == null || papel == null) return
    await svg2pdf(papel.cloneNode(true) as Element, doc, {
      x: 0,
      y: 0,
      width: LARGURA,
      height: ALTURA,
    })
  }

  function fonte(tamanho: number, cor: string, estilo = 'normal') {
    doc.setFont('helvetica', estilo)
    doc.setFontSize(tamanho)
    doc.setTextColor(cor)
  }

  function linhasDe(conteudo: string, tamanho: number, largura: number, estilo: string): string[] {
    doc.setFont('helvetica', estilo)
    doc.setFontSize(tamanho)
    return doc.splitTextToSize(conteudo, largura)
  }

  function alturaDeTexto(linhas: number, tamanho: number): number {
    return linhas * tamanho * 0.42
  }

  function linhasDeChips(nomes: readonly string[]): number {
    if (nomes.length === 0) return 1
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(7.5)
    let linhas = 1
    let cx = 0
    for (const nome of nomes) {
      const largura = doc.getTextWidth(nome) + 5
      if (cx > 0 && cx + largura > util) {
        linhas += 1
        cx = 0
      }
      cx += largura + 1.6
    }
    return linhas
  }

  function medir(b: BlocoPdf): number {
    switch (b.tipo) {
      case 'capa':
        return (
          alturaDeTexto(linhasDe(b.titulo, 17, util, 'bold').length, 17) +
          1 +
          alturaDeTexto(linhasDe(b.sub, 8.5, util, 'normal').length, 8.5) +
          6.5
        )
      case 'secao':
        return 10
      case 'faixa':
        return (
          5 +
          (b.nomes.length === 0
            ? alturaDeTexto(1, 7.5) + 2
            : linhasDeChips(b.nomes) * PASSO_CHIP + 2) +
          3.5
        )
      case 'cargo':
        return alturaDeTexto(linhasDe(b.texto, 11, util, 'bold').length, 11) + 0.5
      case 'chips':
        return linhasDeChips(b.nomes) * PASSO_CHIP + 2
      case 'vazio':
        return alturaDeTexto(1, 7.5) + 1.5
      case 'rotulo':
        return 2 + alturaDeTexto(1, 7) + 0.5
      case 'paragrafo':
        return (
          alturaDeTexto(
            linhasDe(b.texto, 8.5, util, b.italico ? 'italic' : 'normal').length,
            8.5,
          ) + 1.5
        )
      case 'lista':
        return (
          b.itens.reduce(
            (soma, item) =>
              soma + alturaDeTexto(linhasDe(item, 8.5, util - 3.5, 'normal').length, 8.5) + 0.6,
            0,
          ) + 1.5
        )
      case 'tabela': {
        if (b.cabecalho.length > 0) return 5
        const linha = b.linhas[0] ?? []
        const partes = linha.map((celula, i) =>
          linhasDe(celula, 7.5, colunas[i] - 3.2, 'normal'),
        )
        return Math.max(1, ...partes.map((p) => p.length)) * 3.4 + 2
      }
    }
  }

  function chips(nomes: readonly string[]) {
    fonte(7.5, MARCA, 'bold')
    let cx = LADO
    for (const nome of nomes) {
      const largura = doc.getTextWidth(nome) + 5
      if (cx > LADO && cx + largura > LADO + util) {
        y += PASSO_CHIP
        cx = LADO
      }
      doc.setFillColor(CHIP_FUNDO)
      doc.setDrawColor(CHIP_LINHA)
      doc.setLineWidth(0.2)
      doc.roundedRect(cx, y, largura, ALTURA_CHIP, 2.2, 2.2, 'FD')
      doc.setTextColor(MARCA)
      doc.text(nome, cx + 2.5, y + 3.1)
      cx += largura + 1.6
    }
    y += PASSO_CHIP + 2
  }

  function escrever(conteudo: string, x: number, tamanho: number, cor: string, estilo: string, largura: number) {
    const linhas = linhasDe(conteudo, tamanho, largura, estilo)
    doc.setTextColor(cor)
    doc.text(linhas, x, y + tamanho * 0.32)
    y += alturaDeTexto(linhas.length, tamanho)
  }

  function desenhar(b: BlocoPdf) {
    switch (b.tipo) {
      case 'capa':
        escrever(b.titulo, LADO, 17, MARCA, 'bold', util)
        y += 1
        escrever(b.sub, LADO, 8.5, APOIO, 'normal', util)
        y += 1.5
        doc.setDrawColor(MARCA)
        doc.setLineWidth(0.6)
        doc.rect(LADO, y, util, 0, 'S')
        y += 5
        break

      case 'secao':
        doc.setFillColor(MARCA)
        doc.roundedRect(LADO, y, util, 7.2, 1.6, 1.6, 'F')
        fonte(9, '#ffffff', 'bold')
        doc.text(b.texto.toUpperCase(), LADO + 3.5, y + 4.9)
        y += 10
        break

      case 'faixa':
        fonte(8, MARCA, 'bold')
        doc.text(b.dept.toUpperCase(), LADO, y + 2.6)
        fonte(7.5, APOIO, 'normal')
        doc.text(b.contagem, LARGURA - LADO, y + 2.6, { align: 'right' })
        y += 5
        if (b.nomes.length === 0) {
          escrever('Nenhum colaborador ativo nesta área', LADO, 7.5, FRACO, 'italic', util)
          y += 2
        } else {
          chips(b.nomes)
        }
        doc.setDrawColor(LINHA)
        doc.setLineWidth(0.2)
        doc.rect(LADO, y, util, 0, 'S')
        y += 3.5
        break

      case 'cargo':
        escrever(b.texto, LADO, 11, MARCA, 'bold', util)
        y += 0.5
        break

      case 'chips':
        chips(b.nomes)
        break

      case 'vazio':
        escrever(b.texto, LADO, 7.5, FRACO, 'italic', util)
        y += 1.5
        break

      case 'rotulo':
        y += 2
        escrever(b.texto.toUpperCase(), LADO, 7, APOIO, 'bold', util)
        y += 0.5
        break

      case 'paragrafo':
        escrever(b.texto, LADO, 8.5, TINTA, b.italico ? 'italic' : 'normal', util)
        y += 1.5
        break

      case 'lista':
        for (const item of b.itens) {
          const antes = y
          escrever(item, LADO + 3.5, 8.5, TINTA, 'normal', util - 3.5)
          doc.setFillColor(APOIO)
          doc.rect(LADO + 0.9, antes + 1.5, 0.9, 0.9, 'F')
          y += 0.6
        }
        y += 1.5
        break

      case 'tabela':
        if (b.cabecalho.length > 0) {
          doc.setFillColor(CHIP_FUNDO)
          doc.rect(LADO, y, util, 5, 'F')
          fonte(7, APOIO, 'bold')
          b.cabecalho.forEach((c, i) => {
            const x = LADO + colunas.slice(0, i).reduce((s, v) => s + v, 0)
            doc.text(c.toUpperCase(), x + 1.6, y + 3.4)
          })
          y += 5
          break
        }
        {
          const linha = b.linhas[0] ?? []
          const partes = linha.map((celula, i) =>
            linhasDe(celula, 7.5, colunas[i] - 3.2, 'normal'),
          )
          const altura = Math.max(1, ...partes.map((p) => p.length)) * 3.4 + 2
          doc.setDrawColor(LINHA)
          doc.setLineWidth(0.15)
          doc.rect(LADO, y, util, altura, 'S')
          doc.setTextColor(TINTA)
          partes.forEach((p, i) => {
            const x = LADO + colunas.slice(0, i).reduce((s, v) => s + v, 0)
            doc.text(p, x + 1.6, y + 3.2)
          })
          y += altura
        }
        break
    }
  }

  await pintarPapel()
  for (const bloco of partirBlocos(blocosDoCatalogo(dados))) {
    if (y + medir(bloco) > limite) {
      doc.addPage()
      y = topo
      await pintarPapel()
    }
    desenhar(bloco)
  }

  return {
    salvar: (nome: string) => doc.save(nome),
    bytes: () => doc.output('arraybuffer'),
    paginas: doc.getNumberOfPages(),
    comTimbre,
  }
}
