// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { unzipSync, strFromU8 } from 'fflate'
import { BLOCOS_RELATORIO, planilhaDoRelatorio } from '../relatorio'
import type { Ficha, Prestador } from '../lib'

/**
 * O ARQUIVO, e não só as células.
 *
 * `relatorio.test.ts` prende o CONTEÚDO de cada célula. Este aqui prende a única
 * coisa que aquele não vê: que a grade atravessa o `write-excel-file` e vira um
 * .xlsx que abre. Um cabeçalho a mais que célula, ou um tipo que a biblioteca
 * recuse, só aparece na hora de escrever — e aí o RH clica em baixar e não
 * acontece nada.
 *
 * Ambiente `node` no topo: em jsdom o resolvedor escolhe a variante de browser
 * do `write-excel-file`, que devolve `Blob` para download em vez de bytes.
 */

const ANA = {
  id: 'a', nome: 'Ana Souza', cargo: 'Consultora', setor: 'Comercial',
  papel: 'lider', funcao_especifica: null, gestor_id: null, data_contrato: '2024-03-11',
} as unknown as Prestador

/* Uma ficha CHEIA: é com todos os blocos marcados que a planilha fica mais larga. */
const FICHA = {
  user_id: 'a', email_pessoal: 'ana@ex.com', nascimento: '1991-07-14', genero: 'Feminino',
  rg: '12.345.678-X', cpf: '01234567890', cnpj: null, valor_mensal: 8200, tipo_contrato: 'clt',
  banco: '341 - Itaú Unibanco', agencia: '0001', conta: '12345-6', pix: 'ana@ex.com',
  pix_tipo: 'email', celular: '11987654321', fixo: null, emergencia: 'Maria (mãe) 11 99999-0000',
  endereco: 'Rua A, 100', bairro: 'Centro', cidade: 'São Paulo', estado: 'SP', cep: '01001000',
  familia: 'sim, 2 filhos', restricao_alimentar: 'Nenhuma', recomendacao_medica: 'Nenhuma',
  medicacao: 'Não', tam_calca: '40', num_calcado: '37', tam_blusa: 'M',
  hobbys: 'Correr, ler, cozinhar', indispensavel: 'Respeito', nao_admite: 'Fofoca',
} as unknown as Ficha

async function gerar(blocos: Parameters<typeof planilhaDoRelatorio>[0]['blocos']) {
  const { linhas, larguras } = planilhaDoRelatorio({
    lista: [ANA], fichas: { a: FICHA }, porId: { a: ANA }, blocos, hoje: '2026-08-31',
  })
  const { default: writeXlsxFile } = await import('write-excel-file/node')
  const bytes = new Uint8Array(
    await writeXlsxFile(linhas, { columns: larguras, sheet: 'Prestadores ativos', stickyRowsCount: 1 }).toBuffer(),
  )
  return { bytes, colunas: linhas[0].length }
}

describe('o .xlsx que o RH baixa', () => {
  it('o cadastro completo vira um arquivo que abre, com todos os cabeçalhos dentro', async () => {
    const { bytes, colunas } = await gerar(BLOCOS_RELATORIO.map((b) => b.id))

    // Um .xlsx é um ZIP: se não voltar a abrir, não abre no Excel também.
    const pacote = unzipSync(bytes)
    expect(Object.keys(pacote)).toContain('xl/worksheets/sheet1.xml')

    // Os textos do arquivo vivem no dicionário compartilhado do formato.
    const dicionario = strFromU8(pacote['xl/sharedStrings.xml'])
    for (const bloco of BLOCOS_RELATORIO) {
      for (const c of bloco.colunas) {
        expect(dicionario, `cabeçalho "${c.header}" não chegou ao arquivo`).toContain(c.header)
      }
    }
    // Nada de coluna repetida: 'Cidade' é declarada em Contato E em Endereço.
    expect(colunas).toBe(new Set(BLOCOS_RELATORIO.flatMap((b) => b.colunas.map((c) => c.header))).size)
  })

  it('a planilha enxuta também vira arquivo — o caminho de todo dia', async () => {
    const { bytes, colunas } = await gerar([])
    expect(Object.keys(unzipSync(bytes))).toContain('xl/worksheets/sheet1.xml')
    expect(colunas).toBe(8)
  })
})
