import { describe, expect, it } from 'vitest'
import { zipSync, strToU8, unzipSync, strFromU8 } from 'fflate'
import { blocosDoCatalogo } from '../blocosDoCatalogo'
import { corpoDoCatalogo, montarDocxDoCatalogo, nomeDoDocxDoCatalogo } from '../docxDoCatalogo'
import type { JobDescription } from '../lib'

/**
 * O .docx do catálogo existe por um motivo prático: o OnlyOffice é nativo em
 * DOCX, e o PDF do jsPDF não abre lá. Ele NÃO é um documento novo — reaproveita
 * o modelo timbrado da BRL e troca só o corpo, de modo que o cabeçalho com o
 * papel timbrado, as margens e a referência de header vêm de graça.
 *
 * É daí que vem o teste mais importante daqui: o que o modelo traz (header,
 * mídia, `sectPr`) tem de SOBREVIVER à troca. Perder o `sectPr` tira o timbre
 * e as margens sem erro nenhum — o arquivo abre, só sai errado.
 */

function jd(over: Partial<JobDescription> & { id: string; cargo: string }): JobDescription {
  return {
    dept: 'MARKETING',
    missao: null,
    perfil_comp: null,
    perfil_tec: null,
    metas: [],
    escolaridade: [],
    conhecimentos: [],
    dia_a_dia: [],
    anuncio: null,
    ordem: 0,
    criado_por: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...over,
  }
}

const DADOS = {
  catalogo: [
    jd({
      id: 'ti',
      cargo: 'Desenvolvedor Full Stack',
      dept: 'TECNOLOGIA DA INFORMAÇÃO (TI)',
      missao: 'Construir e manter os sistemas — T&D incluído.',
      metas: [{ nivel: 'Pleno', salario: 'R$ 7.000', meta: 'Entregar o sprint' }],
      dia_a_dia: ['Revisar PR <urgente>'],
    }),
  ],
  pessoas: [
    { id: '1', nome: 'Luis Henrique', cargo: 'Desenvolvedor Full Stack', setor: 'Tecnologia' },
    { id: '2', nome: 'Victor Hugo', cargo: 'Desenvolvedor Full Stack', setor: 'TI' },
  ],
  hojeIso: '2026-12-04',
}

const SECTPR =
  '<w:sectPr><w:headerReference w:type="default" r:id="rIdHeader1"/>' +
  '<w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1760" w:bottom="1500"/></w:sectPr>'

function modeloFalso(): Uint8Array {
  const documento =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<w:body><w:p><w:r><w:t>texto do modelo que sai fora</w:t></w:r></w:p>${SECTPR}</w:body></w:document>`
  return zipSync({
    '[Content_Types].xml': strToU8('<Types/>'),
    'word/document.xml': strToU8(documento),
    'word/header1.xml': strToU8('<w:hdr/>'),
    'word/media/image1.png': new Uint8Array([1, 2, 3]),
  })
}

function xmlDoResultado(saida: Uint8Array): string {
  return strFromU8(unzipSync(saida)['word/document.xml'])
}

describe('corpoDoCatalogo', () => {
  it('sai um XML bem formado, que é o que separa arquivo aberto de arquivo pela metade', () => {
    const corpo = corpoDoCatalogo(blocosDoCatalogo(DADOS))
    const doc = new DOMParser().parseFromString(
      `<raiz xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${corpo}</raiz>`,
      'application/xml',
    )
    expect(doc.getElementsByTagName('parsererror')).toHaveLength(0)
  })

  it('escapa o que veio do banco — o "&" e o "<" que já quebraram contrato aqui', () => {
    const corpo = corpoDoCatalogo(blocosDoCatalogo(DADOS))
    expect(corpo).toContain('T&amp;D')
    expect(corpo).toContain('&lt;urgente&gt;')
    expect(corpo).not.toContain('T&D')
  })

  it('diz a mesma coisa que o PDF, porque sai dos MESMOS blocos', () => {
    const corpo = corpoDoCatalogo(blocosDoCatalogo(DADOS))
    expect(corpo).toContain('Job Description')
    expect(corpo).toContain('Desenvolvedor Full Stack')
    expect(corpo).toContain('Luis Henrique')
    expect(corpo).toContain('Victor Hugo')
    expect(corpo).toContain('R$ 7.000')
  })

  it('a área sem ninguém fala, em vez de sair em branco', () => {
    const corpo = corpoDoCatalogo(
      blocosDoCatalogo({ ...DADOS, pessoas: [] }),
    )
    expect(corpo).toContain('Nenhum colaborador ativo nesta área')
  })
})

describe('montarDocxDoCatalogo', () => {
  it('devolve um .docx que abre: ZIP válido e XML bem formado', async () => {
    const saida = await montarDocxDoCatalogo(modeloFalso(), DADOS)
    const xml = xmlDoResultado(saida)
    const doc = new DOMParser().parseFromString(xml, 'application/xml')
    expect(doc.getElementsByTagName('parsererror')).toHaveLength(0)
  })

  it('PRESERVA o sectPr do modelo — é ele que amarra o timbre e as margens', async () => {
    const xml = xmlDoResultado(await montarDocxDoCatalogo(modeloFalso(), DADOS))
    expect(xml).toContain('<w:headerReference w:type="default" r:id="rIdHeader1"/>')
    expect(xml).toContain('w:pgMar')
    expect((xml.match(/<w:sectPr/g) ?? [])).toHaveLength(1)
  })

  it('preserva as outras partes do pacote: cabeçalho e imagem do papel timbrado', async () => {
    const partes = Object.keys(unzipSync(await montarDocxDoCatalogo(modeloFalso(), DADOS)))
    expect(partes).toContain('word/header1.xml')
    expect(partes).toContain('word/media/image1.png')
    expect(partes).toContain('[Content_Types].xml')
  })

  it('o texto do modelo sai fora — entra o catálogo no lugar', async () => {
    const xml = xmlDoResultado(await montarDocxDoCatalogo(modeloFalso(), DADOS))
    expect(xml).not.toContain('texto do modelo que sai fora')
    expect(xml).toContain('Desenvolvedor Full Stack')
  })

  it('arquivo que não é .docx vira erro com nome, e não um download quebrado', async () => {
    const naoDocx = zipSync({ 'leia-me.txt': strToU8('nada aqui') })
    await expect(montarDocxDoCatalogo(naoDocx, DADOS)).rejects.toThrow(/word\/document\.xml/)
  })

  it('modelo sem corpo no formato esperado também vira erro', async () => {
    const torto = zipSync({ 'word/document.xml': strToU8('<w:document/>') })
    await expect(montarDocxDoCatalogo(torto, DADOS)).rejects.toThrow(/corpo no formato esperado/)
  })
})

describe('nomeDoDocxDoCatalogo', () => {
  it('leva a data no nome, como o PDF', () => {
    expect(nomeDoDocxDoCatalogo('2026-12-04')).toBe('Job Description BRL - 2026-12-04.docx')
  })
})
