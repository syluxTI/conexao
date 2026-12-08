import { describe, expect, it } from 'vitest'
import { construirPaginaDeImpressao } from '../imprimirDocx'

const ESTILOS = '<style>.docx p { margin: 0 }</style>'
const CORPO = '<section class="docx" style="width: 595.3pt; min-height: 841.9pt;"><p>Olá</p></section>'

describe('construirPaginaDeImpressao', () => {
  it('o título da janela é o nome do arquivo: é ele que o "Salvar como PDF" usa', () => {
    const html = construirPaginaDeImpressao({ titulo: 'Contrato - Ana & Souza', estilos: ESTILOS, corpo: CORPO })
    expect(html).toContain('<title>Contrato - Ana &amp; Souza</title>')
  })

  it('leva os estilos e o corpo renderizados do .docx', () => {
    const html = construirPaginaDeImpressao({ titulo: 'x', estilos: ESTILOS, corpo: CORPO })
    expect(html).toContain(ESTILOS)
    expect(html).toContain(CORPO)
  })

  it('o papel do PDF é o do documento, lido da primeira seção', () => {
    const html = construirPaginaDeImpressao({ titulo: 'x', estilos: ESTILOS, corpo: CORPO })
    expect(html).toContain('@page { size: 595.3pt 841.9pt; margin: 0; }')
  })

  it('sem medida na seção cai para A4 em vez de deixar o navegador decidir', () => {
    const html = construirPaginaDeImpressao({ titulo: 'x', estilos: ESTILOS, corpo: '<section class="docx"></section>' })
    expect(html).toContain('@page { size: A4; margin: 0; }')
  })

  it('a página não esconde texto que passe da altura da folha', () => {
    const html = construirPaginaDeImpressao({ titulo: 'x', estilos: ESTILOS, corpo: CORPO })
    expect(html).toMatch(/section\.docx\s*\{[^}]*overflow:\s*visible/)
  })

  it('dispara a impressão ao carregar e deixa um botão para repetir', () => {
    const html = construirPaginaDeImpressao({ titulo: 'x', estilos: ESTILOS, corpo: CORPO })
    expect(html).toContain('window.print()')
    expect(html).toMatch(/<button class="no-print"[^>]*>Baixar em PDF<\/button>/)
  })
})
