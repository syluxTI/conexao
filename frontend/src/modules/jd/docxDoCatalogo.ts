import { escaparXml } from '../../shared/lib/docx'
import { blocosDoCatalogo } from './blocosDoCatalogo'
import type { BlocoPdf, DadosDoCatalogo } from './blocosDoCatalogo'

const ARQUIVO_TEXTO = 'word/document.xml'
const MARCA = '26356E'
const APOIO = '5B5F6B'
const TINTA = '1F2A44'
const FRACO = '8A8F9C'
const CHIP = 'EEF2FA'

function run(texto: string, props: string): string {
  return `<w:r><w:rPr>${props}</w:rPr><w:t xml:space="preserve">${escaparXml(texto)}</w:t></w:r>`
}

function paragrafo(conteudo: string, props = ''): string {
  return `<w:p>${props === '' ? '' : `<w:pPr>${props}</w:pPr>`}${conteudo}</w:p>`
}

function celula(texto: string, largura: number, negrito: boolean): string {
  return (
    `<w:tc><w:tcPr><w:tcW w:w="${largura}" w:type="dxa"/>` +
    `${negrito ? `<w:shd w:val="clear" w:color="auto" w:fill="${CHIP}"/>` : ''}</w:tcPr>` +
    paragrafo(
      run(texto, `${negrito ? '<w:b/>' : ''}<w:sz w:val="15"/><w:color w:val="${negrito ? APOIO : TINTA}"/>`),
      '<w:spacing w:before="20" w:after="20"/>',
    ) +
    '</w:tc>'
  )
}

const LARGURAS = [1500, 1500, 6000]

function tabela(cabecalho: readonly string[], linhas: readonly string[][]): string {
  const bordas =
    '<w:tblBorders>' +
    ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
      .map((l) => `<w:${l} w:val="single" w:sz="4" w:space="0" w:color="DDE1EA"/>`)
      .join('') +
    '</w:tblBorders>'
  const cab =
    cabecalho.length === 0
      ? ''
      : `<w:tr>${cabecalho.map((c, i) => celula(c.toUpperCase(), LARGURAS[i], true)).join('')}</w:tr>`
  const corpo = linhas
    .map((linha) => `<w:tr>${linha.map((c, i) => celula(c, LARGURAS[i], false)).join('')}</w:tr>`)
    .join('')
  return `<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/>${bordas}</w:tblPr>${cab}${corpo}</w:tbl>`
}

export function corpoDoCatalogo(blocos: readonly BlocoPdf[]): string {
  const saida: string[] = []

  for (const b of blocos) {
    switch (b.tipo) {
      case 'capa':
        saida.push(
          paragrafo(
            run(b.titulo, `<w:b/><w:sz w:val="36"/><w:color w:val="${MARCA}"/>`),
            '<w:spacing w:after="60"/>',
          ),
        )
        saida.push(
          paragrafo(
            run(b.sub, `<w:sz w:val="17"/><w:color w:val="${APOIO}"/>`),
            `<w:spacing w:after="240"/><w:pBdr><w:bottom w:val="single" w:sz="12" w:space="4" w:color="${MARCA}"/></w:pBdr>`,
          ),
        )
        break

      case 'secao':
        saida.push(
          paragrafo(
            run(b.texto.toUpperCase(), '<w:b/><w:sz w:val="19"/><w:color w:val="FFFFFF"/>'),
            `<w:shd w:val="clear" w:color="auto" w:fill="${MARCA}"/>` +
              '<w:spacing w:before="240" w:after="120"/><w:ind w:left="80" w:right="80"/>',
          ),
        )
        break

      case 'faixa':
        saida.push(
          paragrafo(
            run(b.dept.toUpperCase(), `<w:b/><w:sz w:val="16"/><w:color w:val="${MARCA}"/>`) +
              run(`   ${b.contagem}`, `<w:sz w:val="15"/><w:color w:val="${APOIO}"/>`),
            '<w:spacing w:before="60" w:after="20"/>',
          ),
        )
        saida.push(
          paragrafo(
            b.nomes.length === 0
              ? run('Nenhum colaborador ativo nesta área', `<w:i/><w:sz w:val="15"/><w:color w:val="${FRACO}"/>`)
              : run(b.nomes.join('  ·  '), `<w:sz w:val="16"/><w:color w:val="${MARCA}"/>`),
            `<w:shd w:val="clear" w:color="auto" w:fill="${CHIP}"/><w:spacing w:after="120"/><w:ind w:left="80" w:right="80"/>`,
          ),
        )
        break

      case 'cargo':
        saida.push(
          paragrafo(
            run(b.texto, `<w:b/><w:sz w:val="24"/><w:color w:val="${MARCA}"/>`),
            '<w:spacing w:before="200" w:after="40"/><w:keepNext/>',
          ),
        )
        break

      case 'chips':
        saida.push(
          paragrafo(
            run(b.nomes.join('  ·  '), `<w:sz w:val="16"/><w:color w:val="${MARCA}"/>`),
            `<w:shd w:val="clear" w:color="auto" w:fill="${CHIP}"/><w:spacing w:after="80"/><w:ind w:left="80" w:right="80"/>`,
          ),
        )
        break

      case 'vazio':
        saida.push(
          paragrafo(
            run(b.texto, `<w:i/><w:sz w:val="15"/><w:color w:val="${FRACO}"/>`),
            '<w:spacing w:after="80"/>',
          ),
        )
        break

      case 'rotulo':
        saida.push(
          paragrafo(
            run(b.texto.toUpperCase(), `<w:b/><w:sz w:val="14"/><w:color w:val="${APOIO}"/>`),
            '<w:spacing w:before="140" w:after="40"/><w:keepNext/>',
          ),
        )
        break

      case 'paragrafo':
        saida.push(
          paragrafo(
            run(b.texto, `${b.italico ? '<w:i/>' : ''}<w:sz w:val="18"/><w:color w:val="${TINTA}"/>`),
            '<w:spacing w:after="60"/><w:jc w:val="both"/>',
          ),
        )
        break

      case 'lista':
        for (const item of b.itens) {
          saida.push(
            paragrafo(
              run(`•  ${item}`, `<w:sz w:val="18"/><w:color w:val="${TINTA}"/>`),
              '<w:spacing w:after="30"/><w:ind w:left="283" w:hanging="170"/>',
            ),
          )
        }
        break

      case 'tabela':
        saida.push(tabela(b.cabecalho, b.linhas))
        break
    }
  }

  return saida.join('')
}

export async function montarDocxDoCatalogo(
  modelo: Uint8Array,
  dados: DadosDoCatalogo,
): Promise<Uint8Array> {
  const { unzipSync, zipSync, strFromU8, strToU8 } = await import('fflate')

  const pacote = unzipSync(modelo)
  const documento = pacote[ARQUIVO_TEXTO]
  if (documento == null) {
    throw new Error(`O modelo não parece um .docx: não tem ${ARQUIVO_TEXTO} dentro.`)
  }

  const xml = strFromU8(documento)
  const abre = xml.indexOf('<w:body>')
  const sec = xml.indexOf('<w:sectPr')
  if (abre < 0 || sec < 0 || sec < abre) {
    throw new Error('O modelo .docx não tem o corpo no formato esperado.')
  }

  const novo =
    xml.slice(0, abre + '<w:body>'.length) + corpoDoCatalogo(blocosDoCatalogo(dados)) + xml.slice(sec)

  const conferencia = new DOMParser().parseFromString(novo, 'application/xml')
  if (conferencia.getElementsByTagName('parsererror').length > 0) {
    throw new Error(
      'O catálogo não foi gerado: o XML saiu mal formado e o arquivo abriria pela metade.',
    )
  }

  return zipSync({ ...pacote, [ARQUIVO_TEXTO]: strToU8(novo) }, { level: 6 })
}

export function nomeDoDocxDoCatalogo(hojeIso: string): string {
  return `Job Description BRL - ${hojeIso}.docx`
}
