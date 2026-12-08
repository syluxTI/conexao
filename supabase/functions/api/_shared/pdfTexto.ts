import { getDocumentProxy } from 'unpdf'
import type { ItemTexto, PaginaPdf } from '../modules/testes/solidesProfiler.ts'

/**
 * Adaptador pdf.js → `PaginaPdf[]`. É o ÚNICO lugar do sistema que toca numa
 * biblioteca de PDF; todo o resto trabalha sobre a estrutura geométrica que
 * este arquivo produz, e por isso é testável sem PDF nenhum.
 *
 * ESPELHO: supabase/functions/api/_shared/pdfTexto.ts é a cópia literal deste
 * arquivo (só os imports mudam — `.ts` nos caminhos e `npm:unpdf`).
 *   diff <(sed 1,2d backend/src/lib/pdfTexto.ts) \
 *        <(sed 1,2d supabase/functions/api/_shared/pdfTexto.ts)
 *
 * POR QUE `unpdf` E NÃO `pdf-parse` OU `pdfjs-dist` DIRETO:
 *   - `pdf-parse` devolve uma string plana, SEM coordenada — exatamente o que
 *     não serve aqui (ver o cabeçalho do solidesProfiler.ts). Além disso lê um
 *     arquivo de teste do disco na importação e depende de `fs`.
 *   - `pdfjs-dist` pelo entry npm arrasta a camada de display (DOMMatrix,
 *     Path2D, canvas) e exige polyfill frágil em Deno.
 *   - `unpdf` é o próprio pdfjs-dist reempacotado para serverless: ESM puro,
 *     roda igual em Node e Deno, e mantém `getTextContent()` com o `transform`
 *     de cada item, que é a coordenada de que o parser depende.
 */

/** Teto de páginas: o relatório REGULAR tem 7. Acima disso não é ele. */
const MAX_PAGINAS = 20

export class PdfIlegivel extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PdfIlegivel'
  }
}

interface ItemPdfJs {
  str?: string
  width?: number
  height?: number
  transform?: number[]
}

/**
 * Extrai a geometria do texto de cada página.
 *
 * As opções não são cosméticas: carregar fontes é o grosso do custo de abrir
 * um PDF e é inútil para extrair texto — e isto roda numa Edge Function com
 * orçamento de CPU curto. Nada de `render()` em lugar nenhum.
 */
export async function paginasDoPdf(bytes: Uint8Array): Promise<PaginaPdf[]> {
  // O pdf.js RECUSA o `Buffer` do Node ("Please provide binary data as
  // Uint8Array, rather than Buffer"), mesmo o Buffer sendo um Uint8Array. Como
  // o multer entrega Buffer e o Deno entrega Uint8Array, normalizar aqui — na
  // fronteira com a biblioteca — é o que mantém os dois espelhos idênticos.
  const dados = new Uint8Array(bytes)

  let doc
  try {
    doc = await getDocumentProxy(dados, {
      disableFontFace: true,
      useSystemFonts: false,
      isEvalSupported: false,
    } as never)
  } catch (e) {
    throw new PdfIlegivel(
      `Não consegui abrir o PDF: ${e instanceof Error ? e.message : String(e)}`,
    )
  }

  if (doc.numPages > MAX_PAGINAS) {
    throw new PdfIlegivel(
      `O PDF tem ${doc.numPages} páginas; o Relatório Comportamental tem 7. Confira o arquivo.`,
    )
  }

  const paginas: PaginaPdf[] = []
  for (let n = 1; n <= doc.numPages; n++) {
    const pagina = await doc.getPage(n)
    if (pagina.rotate % 360 !== 0) {
      throw new PdfIlegivel(
        `A página ${n} está rotacionada (${pagina.rotate}°), e a leitura depende da posição do texto.`,
      )
    }
    const { width, height } = pagina.getViewport({ scale: 1 })
    const conteudo = await pagina.getTextContent()

    const itens: ItemTexto[] = []
    for (const bruto of conteudo.items as ItemPdfJs[]) {
      // U+0000 é como o pdf.js sinaliza um glifo que ele não conseguiu mapear
      // de volta para texto — nestes relatórios, a ligadura "fi" de "Perfil" e
      // "Profiler". Vira U+FFFD, o caractere de substituição: um buraco
      // VISÍVEL, que o parser reconstrói contra catálogo fechado onde dá para
      // provar qual era a palavra, e sinaliza onde não dá. Descartar ou trocar
      // por espaço produziria "Per l Técnico" achando que está tudo bem.
      const texto = (bruto.str ?? '').replace(/\u0000/g, '\uFFFD')
      if (texto === '') continue
      const transform = bruto.transform
      if (transform == null || transform.length < 6) continue
      const altura = bruto.height ?? 0
      itens.push({
        texto,
        x: transform[4],
        // O pdf.js põe a origem embaixo-à-esquerda e mede pela LINHA DE BASE;
        // o parser trabalha com a origem no topo. Sem esta inversão, "acima" e
        // "abaixo" trocam de lugar e o nome do colaborador vira o e-mail.
        y: height - (transform[5] + altura),
        largura: bruto.width ?? 0,
        altura,
      })
    }
    paginas.push({ numero: n, largura: width, altura: height, itens })
  }

  return paginas
}
