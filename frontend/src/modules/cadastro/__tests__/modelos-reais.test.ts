import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { preencherDocx } from '../../../shared/lib/docx'
import { valoresDoContrato, valoresDoDistrato, valoresDoNda } from '../documentos'
import type { Desligamento, Ficha, Prestador } from '../lib'

/**
 * OS MODELOS DE VERDADE, e não um .docx de mentirinha.
 *
 * `docx.test.ts` monta o próprio pacote mínimo — bom para prender as regras do
 * motor. Este aqui pega os TRÊS ARQUIVOS que o RH vai baixar e gera com eles,
 * porque metade dos defeitos reais nasceu no binário, não no código: marcador
 * partido pelo Word ao salvar, parágrafo mal fechado, caractere solto.
 *
 * Nasceu de um incidente (28/08/2026). A descrição do cargo da Cibele dizia
 * "alinhando o T&D às competências", aquele `&` foi cru para dentro do XML, e o
 * contrato saiu com as primeiras páginas e nada depois — sem erro nenhum na
 * tela. Este teste falha antes de o arquivo chegar ao RH.
 */

const modelo = (nome: string) => new Uint8Array(readFileSync(`src/modules/cadastro/modelos/${nome}.docx`))

/**
 * REABRE O PACOTE GRAVADO e faz o que o Word faz: ou o XML é válido, ou o
 * documento abre pela metade. Confere o que foi ESCRITO no zip, e não o que a
 * função devolveu na memória.
 */
async function paragrafosDe(bytes: Uint8Array): Promise<number> {
  const { unzipSync, strFromU8 } = await import('fflate')
  const xml = strFromU8(unzipSync(bytes)['word/document.xml'])
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  expect(doc.getElementsByTagName('parsererror').length, 'XML mal formado').toBe(0)
  // Um documento truncado tem parágrafo de menos: contar é o que separa
  // "abriu" de "abriu inteiro".
  return doc.getElementsByTagName('w:p').length
}

const PRESTADOR = {
  id: 'p1', nome: 'Cibele Lima e Silva', cargo: 'Coordenadora de RH', setor: 'RH',
  papel: 'rh', funcao_especifica: null, gestor_id: null, data_contrato: '2025-01-06',
} as unknown as Prestador

const FICHA = {
  user_id: 'p1', cpf: '03172234290', cnpj: '63678224000177',
  endereco: 'Quadra 3 Lote 39', cep: '72865015', valor_mensal: 4500,
  bairro: 'Jardim Nova Jerusalém', cidade: 'Valparaíso de Goiás', estado: 'GO',
} as unknown as Ficha

/* O `&` é o ponto. Uma descrição de cargo de verdade tem "T&D", "P&D", "Alves & Cia". */
const JDS = [{
  cargo: 'Coordenadora de RH',
  dia_a_dia: [
    'Planejar a estratégia de treinamento, alinhando o T&D às metas da empresa.',
    'Revisar as políticas <internas> de RH, garantindo clareza e equidade.',
    'Acompanhar indicadores de RH (turnover, absenteísmo, eNPS).',
  ],
}]

const HOJE = '2026-08-28'

describe('geração com os modelos reais do repositório', () => {
  it('o contrato sai inteiro mesmo com "&" na descrição do cargo', async () => {
    const { valores, listas } = valoresDoContrato({ prestador: PRESTADOR, ficha: FICHA, jds: JDS, hoje: HOJE })
    // Se o XML saísse inválido, `preencherDocx` recusaria — é o que prende o bug.
    const saida = await preencherDocx(modelo('contrato'), valores, listas)
    // O modelo tem 189 parágrafos; cada uma das três atribuições vira um a mais.
    expect(await paragrafosDe(saida)).toBe(await paragrafosDe(modelo('contrato')) + 2)

    const { strFromU8, unzipSync } = await import('fflate')
    const xml = strFromU8(unzipSync(saida)['word/document.xml'])
    expect(xml).toContain('T&amp;D')
    expect(xml).toContain('&lt;internas&gt;')
    // E chegou até o fim: a assinatura é a última coisa do documento.
    expect(xml).toContain('Cibele Lima e Silva')
  })

  it('o NDA sai inteiro', async () => {
    const { valores } = valoresDoNda({ prestador: PRESTADOR, ficha: FICHA, numero: 7, ano: 2026, hoje: HOJE })
    expect(await paragrafosDe(await preencherDocx(modelo('nda'), valores)))
      .toBe(await paragrafosDe(modelo('nda')))
  })

  it('o distrato sai inteiro', async () => {
    const desligamento = { user_id: 'p1', data: '2026-08-15', motivo: 'a_pedido_prestador' } as unknown as Desligamento
    const { valores } = valoresDoDistrato({ prestador: PRESTADOR, ficha: FICHA, desligamento, hoje: HOJE })
    expect(await paragrafosDe(await preencherDocx(modelo('distrato'), valores)))
      .toBe(await paragrafosDe(modelo('distrato')))
  })
})
