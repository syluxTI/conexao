import { describe, expect, it } from 'vitest'
import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate'
import { preencherDocx } from '../docx'

/**
 * O MOTOR DE .docx.
 *
 * Um .docx é um ZIP. O texto vive em `word/document.xml`; o papel timbrado vive
 * em `word/header*.xml` e nas imagens de `word/media/`. Trocar os marcadores
 * significa reescrever UM arquivo de dentro do pacote e devolver o resto
 * intacto — é isso que estes testes prendem.
 *
 * O teste monta o próprio .docx mínimo, em vez de ler o modelo real. Assim ele
 * não depende de um binário de 135 KB no repositório e continua valendo quando
 * o RH trocar o modelo.
 */

/** Um .docx de mentirinha, com a mesma estrutura que importa. */
function docxDeTeste(corpo: string, extras: Record<string, Uint8Array> = {}) {
  return zipSync({
    '[Content_Types].xml': strToU8('<?xml version="1.0"?><Types/>'),
    'word/document.xml': strToU8(
      // O `xmlns:w` não é enfeite: sem ele o XML não é válido, e o motor
      // confere validade antes de fechar o pacote — como um .docx de verdade,
      // que declara o namespace na raiz.
      '<?xml version="1.0"?>' +
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
        `<w:body>${corpo}</w:body></w:document>`,
    ),
    'word/header1.xml': strToU8('<?xml version="1.0"?><w:hdr>TIMBRADO</w:hdr>'),
    'word/media/image1.png': new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    ...extras,
  })
}

/** O `<w:t>` é onde o Word guarda texto. */
const t = (texto: string) => `<w:r><w:t xml:space="preserve">${texto}</w:t></w:r>`

/** Um parágrafo. O separador de lista fecha um `<w:p>` e abre outro, então o
 *  marcador da lista precisa estar DENTRO de um — como está no modelo real. */
const p = (texto: string) => `<w:p>${t(texto)}</w:p>`

function textoDe(bytes: Uint8Array): string {
  return strFromU8(unzipSync(bytes)['word/document.xml'])
}

/** O que o Word faz ao abrir: ou o XML é válido, ou o documento sai pela metade. */
function bemFormado(xml: string): boolean {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  return doc.getElementsByTagName('parsererror').length === 0
}

describe('preencherDocx', () => {
  it('troca o marcador e devolve um zip que volta a abrir', async () => {
    const saida = await preencherDocx(docxDeTeste(t('Nome: {{NOME}}')), { '{{NOME}}': 'Ana Souza' })
    // Voltar a abrir é metade do teste: um zip mal remontado só falha no Word.
    const arquivos = unzipSync(saida)
    expect(Object.keys(arquivos).sort()).toEqual([
      '[Content_Types].xml',
      'word/document.xml',
      'word/header1.xml',
      'word/media/image1.png',
    ])
    expect(textoDe(saida)).toContain('Nome: Ana Souza')
    expect(textoDe(saida)).not.toContain('{{NOME}}')
  })

  it('preserva os outros arquivos do pacote byte a byte', async () => {
    // É ISTO que garante o papel timbrado. O cabeçalho e a imagem não têm
    // marcador nenhum; se o motor os recodificar, o timbrado some ou corrompe.
    const entrada = docxDeTeste(t('{{NOME}}'))
    const antes = unzipSync(entrada)
    const depois = unzipSync(await preencherDocx(entrada, { '{{NOME}}': 'Ana' }))
    for (const nome of ['word/header1.xml', 'word/media/image1.png', '[Content_Types].xml']) {
      expect(Array.from(depois[nome]), nome).toEqual(Array.from(antes[nome]))
    }
  })

  it('escapa & e < do valor, senão o Word recusa o arquivo', async () => {
    const saida = await preencherDocx(docxDeTeste(t('{{NOME}}')), {
      '{{NOME}}': 'Alves & Cia <ME>',
    })
    expect(textoDe(saida)).toContain('Alves &amp; Cia &lt;ME&gt;')
    expect(textoDe(saida)).not.toContain('<ME>')
  })

  it('substitui todas as ocorrências, e não só a primeira', async () => {
    // No contrato o nome aparece duas vezes: no qualificativo e na assinatura.
    const saida = await preencherDocx(docxDeTeste(t('{{NOME}}') + t('{{NOME}}')), {
      '{{NOME}}': 'Ana',
    })
    expect(textoDe(saida).match(/Ana/g)).toHaveLength(2)
  })

  it('a LISTA vira um parágrafo por item, com o separador entrando como XML', async () => {
    // `{{FUNCOES}}` é uma lista, e cada item precisa ser um PARÁGRAFO próprio —
    // ver o comentário de `SEPARADOR_ITEM` em `cadastro/documentos.ts`.
    const separador = '</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">'
    const saida = await preencherDocx(
      docxDeTeste(p('{{FUNCOES}}')),
      {},
      { '{{FUNCOES}}': { itens: ['• um', '• dois'], separador } },
    )
    const xml = textoDe(saida)
    expect(xml).toContain('• um')
    expect(xml).toContain('• dois')
    // O XML injetado é XML, e não texto: as tags têm que ter chegado cruas.
    expect(xml).not.toContain('&lt;/w:t&gt;')
    // E o documento continua balanceado — mesmo número de <w:p> abertos e fechados.
    expect((xml.match(/<w:p[ >]/g) ?? []).length).toBe((xml.match(/<\/w:p>/g) ?? []).length)
  })

  it('recusa gerar se sobrar marcador não substituído', async () => {
    // A REDE DE SEGURANÇA. Um contrato impresso com "{{CPF}}" no meio é muito
    // pior do que um botão que falha — e é o que aconteceria se um dia o Word
    // partisse um marcador entre dois runs ao salvar o modelo.
    await expect(
      preencherDocx(docxDeTeste(t('{{NOME}} — {{CPF}}')), { '{{NOME}}': 'Ana' }),
    ).rejects.toThrow(/\{\{CPF\}\}/)
  })

  it('a recusa nomeia TODOS os marcadores que sobraram', async () => {
    await expect(preencherDocx(docxDeTeste(t('{{A}}{{B}}')), {})).rejects.toThrow(/\{\{A\}\}.*\{\{B\}\}/)
  })

  it('um "&" no texto da lista não corrompe o documento', async () => {
    /*
     * O BUG DA CIBELE, 2026-08-28.
     *
     * A descrição do cargo dela dizia "alinhando o T&D às competências". Aquele
     * `&` foi para dentro do `word/document.xml` cru, e `&` cru é XML inválido.
     * O Word e o LibreOffice abrem assim mesmo, em recuperação, e mostram só
     * até o ponto do erro — o contrato saía com as primeiras páginas e nada
     * depois. Nenhum erro na tela: o arquivo baixava normalmente.
     *
     * A lista é a ÚNICA coisa que carrega texto do banco (`job_descriptions.
     * dia_a_dia`) até aqui. Por isso o escape é do motor, e não de quem chama:
     * quem chama não tem como lembrar.
     */
    const separador = '</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">'
    const saida = await preencherDocx(
      docxDeTeste(p('{{FUNCOES}}')),
      {},
      { '{{FUNCOES}}': { itens: ['• Alinhar o T&D às metas', '• Revisar <políticas>'], separador } },
    )
    const xml = textoDe(saida)
    expect(bemFormado(xml)).toBe(true)
    expect(xml).toContain('T&amp;D')
    expect(xml).toContain('&lt;políticas&gt;')
    // O separador é XML nosso e continua chegando cru: dois itens, dois parágrafos.
    expect((xml.match(/<w:p[ >]/g) ?? []).length).toBe((xml.match(/<\/w:p>/g) ?? []).length)
  })

  it('recusa gerar XML mal formado, em vez de entregar um arquivo que abre pela metade', async () => {
    /*
     * A REDE, irmã da que já barra `{{MARCADOR}}` sobrando. Documento inválido
     * não estoura: ele ABRE, mostra as primeiras páginas e engole o resto. É a
     * pior falha possível — parece que deu certo. Melhor não gerar.
     */
    await expect(
      preencherDocx(docxDeTeste(p('{{FUNCOES}}')), {}, {
        '{{FUNCOES}}': { itens: ['um', 'dois'], separador: '</w:p>' },
      }),
    ).rejects.toThrow(/mal formado|inválid/i)
  })

  it('recusa um pacote sem word/document.xml', async () => {
    const semDocumento = zipSync({ '[Content_Types].xml': strToU8('<Types/>') })
    await expect(preencherDocx(semDocumento, {})).rejects.toThrow(/document\.xml/)
  })
})
