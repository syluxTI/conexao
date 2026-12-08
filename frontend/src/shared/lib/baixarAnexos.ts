/**
 * BAIXAR OS ANEXOS DE UMA LINHA — um arquivo vai direto; dois ou mais, num .zip.
 *
 * Era um download por anexo, disparado por cliques em âncoras em série. Com
 * muitos arquivos (um reembolso com 12 recibos), o navegador não deixa: o
 * Chrome pede "permitir vários downloads" ou descarta os que chegam em
 * sequência — depois do primeiro, os seguintes já não contam como gesto do
 * usuário. O financeiro clicava em "Baixar 12 arquivos" e recebia uma parte,
 * sem aviso de que faltava o resto.
 *
 * Num .zip é UM download, sempre permitido, e com todos dentro.
 *
 * A ORDEM DOS PASSOS: primeiro as URLs assinadas, todas, uma por chamada e na
 * ordem da lista — a rota assina um arquivo por vez, e continua assim —;
 * depois o conteúdo de cada uma; por último o .zip. O primeiro erro para tudo:
 * um .zip com onze de doze recibos, calado, é pior do que nenhum.
 *
 * O Storage responde com `access-control-allow-origin: *`, então o navegador
 * pode ler o conteúdo da URL assinada (e não só navegar até ela).
 */

export interface AnexoParaBaixar {
  /** O nome original — é o que o arquivo recebe dentro do .zip. */
  nome: string
}

/** Tira do nome o que não vale em nome de arquivo (e a barra, que viraria pasta no .zip). */
function nomeDeArquivo(nome: string, reserva: string): string {
  const limpo = nome.replace(/[\\/:*?"<>|]+/g, '-').trim()
  return limpo === '' ? reserva : limpo
}

/**
 * Nomes únicos dentro do .zip: dois "recibo.pdf" viram "recibo.pdf" e
 * "recibo (2).pdf". Com o mesmo nome, o segundo SOBRESCREVERIA o primeiro e o
 * .zip sairia com um arquivo a menos, sem erro nenhum.
 */
export function nomesUnicos(nomes: readonly string[]): string[] {
  const usados = new Set<string>()
  return nomes.map((bruto, i) => {
    const nome = nomeDeArquivo(bruto, `arquivo-${i + 1}`)
    const ponto = nome.lastIndexOf('.')
    const base = ponto > 0 ? nome.slice(0, ponto) : nome
    const ext = ponto > 0 ? nome.slice(ponto) : ''
    let candidato = nome
    for (let n = 2; usados.has(candidato.toLowerCase()); n++) candidato = `${base} (${n})${ext}`
    usados.add(candidato.toLowerCase())
    return candidato
  })
}

/** Salva por âncora. A URL assinada já vem com `Content-Disposition: attachment`. */
function salvarPorLink(href: string, nome: string): void {
  const link = document.createElement('a')
  link.href = href
  // `download` é dica, e cross-origin o navegador a ignora — quem manda é o
  // `Content-Disposition` da resposta assinada. Fica pelo caso de vir sem ele.
  link.download = nome
  link.rel = 'noopener noreferrer'
  document.body.appendChild(link)
  link.click()
  link.remove()
}

async function bytesDe(url: string, nome: string): Promise<Uint8Array> {
  const resposta = await fetch(url)
  if (!resposta.ok) {
    throw new Error(`Não foi possível baixar “${nome}” (HTTP ${resposta.status}). Nada foi salvo.`)
  }
  return new Uint8Array(await resposta.arrayBuffer())
}

export async function baixarAnexos(opcoes: {
  anexos: readonly AnexoParaBaixar[]
  /** A URL assinada do anexo de índice `i` — pedida na hora, uma por chamada. */
  urlDe: (indice: number) => Promise<string>
  /** O nome do .zip, quando há mais de um anexo. */
  nomeDoZip: string
}): Promise<void> {
  const { anexos, urlDe, nomeDoZip } = opcoes
  if (anexos.length === 0) return

  const urls: string[] = []
  for (let i = 0; i < anexos.length; i++) urls.push(await urlDe(i))

  if (anexos.length === 1) {
    salvarPorLink(urls[0], anexos[0].nome)
    return
  }

  const conteudos = await Promise.all(urls.map((url, i) => bytesDe(url, anexos[i].nome)))

  // Import dinâmico, como em `docx.ts`: a biblioteca só pesa no bundle de quem
  // clica. Nível 0 (só guardar): PDF e JPG já vêm comprimidos, e comprimir de
  // novo gastaria tempo para ganhar quase nada.
  const { zipSync } = await import('fflate')
  const nomes = nomesUnicos(anexos.map((a) => a.nome))
  const arquivos: Record<string, Uint8Array> = {}
  nomes.forEach((nome, i) => {
    arquivos[nome] = conteudos[i]
  })
  const zip = zipSync(arquivos, { level: 0 })

  const url = URL.createObjectURL(new Blob([zip as BlobPart], { type: 'application/zip' }))
  salvarPorLink(url, nomeDeArquivo(nomeDoZip, 'comprovantes.zip'))
  // Revogar na hora cancelaria o download em curso em alguns navegadores.
  window.setTimeout(() => URL.revokeObjectURL(url), 4000)
}
