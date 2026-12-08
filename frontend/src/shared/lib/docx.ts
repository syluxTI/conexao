/**
 * PREENCHER UM .docx A PARTIR DE UM MODELO.
 *
 * Um .docx é um ZIP. O texto do documento vive num arquivo só,
 * `word/document.xml`; o papel timbrado vive em `word/header*.xml` e nas
 * imagens de `word/media/`. Preencher um modelo é, portanto, reescrever UM
 * arquivo de dentro do pacote e devolver todo o resto como estava.
 *
 * POR QUE NÃO `docxtemplater`: o que ele resolve de verdade é marcador partido
 * entre runs do Word e laços. Não há laço aqui, e nos dois modelos da BRL
 * conferi que cada `{{CAMPO}}` cabe inteiro num único `<w:t>`. O que sobra —
 * trocar texto em XML — é simples e testável. O que era genuinamente arriscado
 * no sistema antigo era o CONTAINER (ele remontava o ZIP à mão, com CRC32 e
 * central directory próprios), e é exatamente isso que o `fflate` resolve, em
 * 8 KB.
 *
 * A APOSTA DE "NÃO HÁ MARCADOR PARTIDO" TEM REDE. Se um dia alguém reeditar o
 * modelo no Word e ele quebrar um marcador em dois runs, a substituição falha
 * — e aqui isso vira ERRO, não um contrato impresso com `{{CPF}}` no meio.
 */

/** O único arquivo do pacote que este motor toca. */
const ARQUIVO_TEXTO = 'word/document.xml'

/** Qualquer coisa entre chaves duplas — para detectar o que sobrou. */
const MARCADOR = /\{\{[^{}]{0,60}\}\}/g

/**
 * Escape de XML. O `&` vem primeiro, senão ele escaparia o `&` que os outros
 * dois acabaram de escrever. Nome de empresa com "&" é comum ("Alves & Cia"),
 * e sem isto o Word recusa o arquivo inteiro como corrompido.
 */
export function escaparXml(valor: string): string {
  return valor.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** Uma lista que vira vários parágrafos: texto do banco + XML nosso. */
export type ListaDeItens = {
  /** Texto, vindo de onde vier. SEMPRE escapado. */
  itens: string[]
  /** XML escrito por nós, nunca pelo usuário. Entra cru. */
  separador: string
}

export async function preencherDocx(
  modelo: Uint8Array,
  /** Marcador → valor. Passa pelo escape de XML. */
  valores: Record<string, string>,
  /**
   * Marcador → LISTA, para a cláusula de atribuições do contrato: cada item
   * precisa ser um parágrafo próprio, e isso exige injetar XML entre eles.
   *
   * A porta recebe os itens SEPARADOS do separador, e não uma string já
   * montada, por causa de um bug real (o contrato da Cibele, 28/08/2026). Antes
   * ela recebia XML pronto e não escapava nada, apoiada na ideia de que "o que
   * o usuário digita nunca entra por aqui". Entrava: os itens saem de
   * `job_descriptions.dia_a_dia`, que é texto digitado, e um "T&D" numa
   * descrição de cargo bastou para gerar contratos que abriam só até a metade.
   *
   * Separados, o motor escapa o texto e concatena o XML — e quem chama não
   * precisa lembrar de nada.
   */
  listas: Record<string, ListaDeItens> = {},
): Promise<Uint8Array> {
  // Import dinâmico, como o `write-excel-file` do espelho de ponto: a
  // biblioteca só pesa no bundle de quem clica em gerar.
  const { unzipSync, zipSync, strFromU8, strToU8 } = await import('fflate')

  const pacote = unzipSync(modelo)
  const documento = pacote[ARQUIVO_TEXTO]
  if (documento == null) {
    throw new Error(`O modelo não parece um .docx: não tem ${ARQUIVO_TEXTO} dentro.`)
  }

  let xml = strFromU8(documento)
  // `split().join()` em vez de `replace()`: troca TODAS as ocorrências sem
  // precisar de regex, e o valor pode conter `$`, que num `replace` viraria
  // referência de captura ("R$ 5.000" perderia o cifrão).
  for (const [marcador, valor] of Object.entries(valores)) {
    xml = xml.split(marcador).join(escaparXml(valor))
  }
  for (const [marcador, lista] of Object.entries(listas)) {
    xml = xml.split(marcador).join(lista.itens.map(escaparXml).join(lista.separador))
  }

  const sobraram = [...new Set(xml.match(MARCADOR) ?? [])]
  if (sobraram.length > 0) {
    throw new Error(
      `O documento não foi gerado: ${sobraram.join(', ')} ficou sem valor. ` +
        'Confira a ficha do prestador ou o modelo.',
    )
  }

  /*
   * O XML TEM DE ESTAR VÁLIDO — a rede irmã da de cima.
   *
   * Marcador sobrando é uma falha barulhenta: sai "{{CPF}}" impresso e alguém
   * vê. XML inválido é a silenciosa: o Word e o LibreOffice abrem o arquivo em
   * recuperação, mostram até o ponto do erro e ENGOLEM o resto sem avisar. Um
   * contrato de onze páginas sai com quatro, e o download parece ter dado
   * certo. Foi o que aconteceu em 28/08/2026.
   *
   * Conferir aqui custa um parse por documento gerado e cobre qualquer buraco
   * de escape futuro, inclusive num modelo novo que o RH ponha na pasta.
   */
  const conferencia = new DOMParser().parseFromString(xml, 'application/xml')
  if (conferencia.getElementsByTagName('parsererror').length > 0) {
    throw new Error(
      'O documento não foi gerado: o XML saiu mal formado e o arquivo abriria ' +
        'pela metade. Confira se o modelo tem caracteres estranhos.',
    )
  }

  // O espalhamento preserva a ORDEM das entradas do pacote original — o
  // `[Content_Types].xml` continua sendo o primeiro, como o formato espera.
  // Os demais arquivos vão de volta com o mesmo conteúdo que entrou: é isso
  // que mantém o papel timbrado e as imagens intactos.
  return zipSync({ ...pacote, [ARQUIVO_TEXTO]: strToU8(xml) })
}
