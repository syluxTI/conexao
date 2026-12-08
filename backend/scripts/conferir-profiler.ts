/**
 * Confere o parser do Sólides Profiler contra os PDFs de verdade.
 *
 * USO (de dentro de `backend/`):
 *   PROFILER_DIR="~/Downloads/testes comportamentais" npx tsx scripts/conferir-profiler.ts
 *
 * NÃO ESCREVE NADA. Nem no banco, nem em arquivo. É só leitura e relatório —
 * por isso não tem `--aplicar` como o importar-pessoas.ts.
 *
 * POR QUE ESTE SCRIPT EXISTE:
 *   A suíte do Vitest conhece só a fixture sintética, e uma fixture nunca
 *   descobre o que ela mesma não previu — quando rodei este script pela
 *   primeira vez, ele achou dois bugs que os 39 testes verdes não achavam
 *   (marcador de duas palavras não existe dentro de um item quando o extrator
 *   fragmenta por palavra; e os números do gráfico de quadrantes grudam na
 *   linha de 4 das 13 áreas de talento).
 *
 *   A conferência é CRUZADA: além de rodar o parser, extrai os 20 níveis de
 *   competência por um segundo método totalmente independente — ordem de
 *   leitura pura do `pdftotext`, sem geometria nenhuma — e exige que os dois
 *   concordem. Dois extratores independentes batendo em 800 competências é a
 *   evidência que a fixture não consegue dar.
 *
 * PRIVACIDADE: imprime só o nome do ARQUIVO. Nunca o nome nem o e-mail de
 * ninguém — perfil comportamental é dado sensível do art. 11 (ARCHITECTURE §8),
 * e a saída deste script acaba colada em PR e em chat.
 *
 * DEPENDE do `pdftotext` (pacote poppler-utils), que não é dependência do
 * projeto: é ferramenta de conferência, de fora da aplicação, e é justamente
 * por ser de fora que ela serve de segunda opinião.
 */

import { execFileSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import {
  derivarCompetencias,
  derivarPerfil,
  interpretarProfiler,
  type ItemTexto,
  type PaginaPdf,
} from '../src/modules/testes/solidesProfiler'

const DIR = process.env.PROFILER_DIR
if (!DIR) {
  console.error(
    '\nFalta a variável PROFILER_DIR.\n\n' +
      'Exemplo:\n' +
      '  PROFILER_DIR="~/Downloads/testes comportamentais" npx tsx scripts/conferir-profiler.ts\n\n' +
      'A pasta NÃO entra no repositório: são laudos comportamentais de gente real.\n',
  )
  process.exit(1)
}

function pdftotext(args: string[]): string {
  return execFileSync('pdftotext', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
}

const RE_PAGINA = /<page width="([\d.]+)" height="([\d.]+)">([\s\S]*?)<\/page>/g
const RE_PALAVRA =
  /<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([\s\S]*?)<\/word>/g

function desescapar(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

/**
 * XML do `pdftotext -bbox-layout` → PaginaPdf[], montado a partir das PALAVRAS.
 *
 * Palavra é mais fragmentado que o pdf.js, que costuma entregar a linha inteira
 * num item só. É de propósito: se o parser aguenta a fragmentação máxima, ele
 * aguenta a real.
 */
function paginasDoPdf(caminho: string): PaginaPdf[] {
  const xml = pdftotext(['-bbox-layout', caminho, '-'])
  const paginas: PaginaPdf[] = []
  let mp: RegExpExecArray | null
  RE_PAGINA.lastIndex = 0
  while ((mp = RE_PAGINA.exec(xml)) != null) {
    const itens: ItemTexto[] = []
    let mw: RegExpExecArray | null
    RE_PALAVRA.lastIndex = 0
    while ((mw = RE_PALAVRA.exec(mp[3])) != null) {
      const texto = desescapar(mw[5])
      if (texto.trim() === '') continue
      itens.push({
        texto,
        x: Number(mw[1]),
        y: Number(mw[2]),
        largura: Number(mw[3]) - Number(mw[1]),
        altura: Number(mw[4]) - Number(mw[2]),
      })
    }
    paginas.push({
      numero: paginas.length + 1,
      largura: Number(mp[1]),
      altura: Number(mp[2]),
      itens,
    })
  }
  return paginas
}

/**
 * Segundo método, INDEPENDENTE: ordem de leitura pura, sem coordenada nenhuma.
 * Na seção de indicadores os 20 nomes saem em bloco e os 20 níveis em outro,
 * na mesma ordem — dá para parear por índice. Só serve como conferência.
 */
function niveisPorOrdemDeLeitura(caminho: string): string[] {
  const texto = pdftotext([caminho, '-'])
  const bloco = /INDICADORES DE COMPET[ÊE]NCIAS([\s\S]*?)(?:GRÁFICO DE ÁREA|$)/.exec(texto)
  if (bloco == null) return []
  const re = /^\s*((?:EXTREMAMENTE |MUITO |NORMAL )?(?:ALTA|ALTO|BAIXA|BAIXO))\s*$/gm
  return [...bloco[1].matchAll(re)].map((m) => m[1])
}

const arquivos = readdirSync(DIR)
  .filter((f) => f.toLowerCase().endsWith('.pdf'))
  .sort()

console.log(`\n${'═'.repeat(104)}`)
console.log(`  CONFERÊNCIA DO PARSER — ${arquivos.length} relatórios em ${DIR}`)
console.log(`  Nada é escrito. Só o nome do arquivo é impresso.`)
console.log('═'.repeat(104))
console.log(
  '\n' +
    'arquivo'.padEnd(50) +
    'perfil'.padEnd(34) +
    'Σfat'.padEnd(8) +
    'cmp tal frç atn cruz',
)
console.log('─'.repeat(104))

const problemas: string[] = []
let lidos = 0

for (const arquivo of arquivos) {
  try {
    const extraido = interpretarProfiler(paginasDoPdf(join(DIR, arquivo)))
    const perfil = derivarPerfil(extraido)
    const competencias = derivarCompetencias(extraido)
    const soma = Object.values(extraido.fatoresExatos).reduce((a, b) => a + b, 0)

    // Cruzamento com o segundo extrator.
    const outros = niveisPorOrdemDeLeitura(join(DIR, arquivo))
    const meus = extraido.competencias.map((c) => c.nivel)
    const cruza = outros.length === meus.length && meus.every((n, i) => n === outros[i])
    if (!cruza) {
      problemas.push(`${arquivo}: geometria e ordem de leitura discordam nos níveis`)
      meus.forEach((n, i) => {
        if (n !== outros[i]) {
          problemas.push(
            `    ${i + 1} ${extraido.competencias[i].nome}: geometria="${n}" ordem="${outros[i] ?? '—'}"`,
          )
        }
      })
    }

    // O primeiro token do perfil tem que ser o maior fator. Nos 40 relatórios
    // de 2026 isso vale sempre; se um dia não valer, é sinal de que o Sólides
    // mudou o relatório e o parser precisa de outra leitura.
    const maior = Object.entries(extraido.fatoresExatos).sort((a, b) => b[1] - a[1])[0][0]
    if (extraido.perfilDominante !== maior) {
      problemas.push(
        `${arquivo}: perfil dominante "${extraido.perfilDominante}" não é o maior fator ("${maior}")`,
      )
    }
    if (soma < 99 || soma > 101) problemas.push(`${arquivo}: fatores somam ${soma.toFixed(2)}`)
    if (perfil.talento == null) problemas.push(`${arquivo}: sem área de talento no topo`)

    console.log(
      arquivo.slice(0, 48).padEnd(50) +
        extraido.perfil.slice(0, 32).padEnd(34) +
        soma.toFixed(2).padEnd(8) +
        String(extraido.competencias.length).padStart(3) +
        String(extraido.talentos.length).padStart(4) +
        String(competencias.filter((c) => c.eh_forca).length).padStart(4) +
        String(competencias.filter((c) => c.eh_gap_critico).length).padStart(4) +
        (cruza ? '   ok' : '  ✗✗'),
    )
    lidos++
  } catch (e) {
    console.log(arquivo.slice(0, 48).padEnd(50) + 'NÃO LIDO')
    problemas.push(`${arquivo}: ${e instanceof Error ? e.message : String(e)}`)
  }
}

console.log('─'.repeat(104))
console.log(`\nLidos: ${lidos}/${arquivos.length}`)
if (problemas.length > 0) {
  console.log(`\nPROBLEMAS (${problemas.length}):`)
  for (const p of problemas) console.log(`  ✗ ${p}`)
  process.exitCode = 1
} else {
  console.log('Nenhum problema: todos os relatórios lidos, e os dois extratores concordam.\n')
}
