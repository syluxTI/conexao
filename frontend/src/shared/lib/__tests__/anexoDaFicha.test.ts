import { describe, expect, it } from 'vitest'
import { ANEXO_MAX, problemaNoAnexo } from '../anexoDaFicha'

/**
 * A REGRA DOS ANEXOS DO AUTOCADASTRO.
 *
 * RG/CNH e comprovante de residência passaram a ser obrigatórios no convite,
 * porque "o RH cobra depois" às vezes não acontece — e um prestador entrou sem
 * eles.
 *
 * A diferença para `problemaNaFoto` é o ponto todo: documento também vem em
 * PDF. Conta de luz baixada do site da distribuidora é PDF, e RG escaneado no
 * trabalho costuma ser PDF.
 */

/** Um `File` de mentira, que é o que o navegador entrega. */
function arquivo(nome: string, tipo: string, bytes: number): File {
  const f = new File(['x'], nome, { type: tipo })
  Object.defineProperty(f, 'size', { value: bytes })
  return f
}

const COMO = 'o RG ou a CNH'

describe('o que passa', () => {
  it('aceita foto do documento tirada com o celular', () => {
    expect(problemaNoAnexo(arquivo('rg.jpg', 'image/jpeg', 2_000_000), COMO)).toBeNull()
  })

  it('aceita PDF, que é como a conta de luz sai do site', () => {
    expect(problemaNoAnexo(arquivo('conta.pdf', 'application/pdf', 500_000), COMO)).toBeNull()
  })

  it('aceita Word, porque a régua do servidor aceita', () => {
    // Duas réguas para o mesmo destino significam que a frouxa é a que vale.
    // Esta espelha `MIMETYPES_DOC` do backend de propósito.
    const docx = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    expect(problemaNoAnexo(arquivo('rg.docx', docx, 100_000), COMO)).toBeNull()
  })

  it('aceita exatamente no teto', () => {
    expect(problemaNoAnexo(arquivo('rg.pdf', 'application/pdf', ANEXO_MAX), COMO)).toBeNull()
  })
})

describe('o que não passa', () => {
  it('diz QUAL anexo faltou, e não "envie o arquivo"', () => {
    // A tela tem dois campos: uma mensagem genérica manda a pessoa procurar.
    expect(problemaNoAnexo(null, 'o comprovante de residência')).toContain(
      'o comprovante de residência',
    )
    expect(problemaNoAnexo(undefined, COMO)).toContain('RG')
  })

  it('recusa formato que o RH não consegue abrir', () => {
    for (const [nome, tipo] of [
      ['tudo.zip', 'application/zip'],
      ['notas.txt', 'text/plain'],
    ]) {
      expect(problemaNoAnexo(arquivo(nome, tipo, 1000), COMO)).toMatch(/formato inválido/i)
    }
  })

  it('recusa arquivo de zero byte', () => {
    // É o que o navegador entrega quando a leitura falha — acontece com arquivo
    // ainda sincronizando na nuvem do celular. Enviar assim grava um objeto
    // vazio, e a pessoa fica sem documento, sem erro nenhum.
    expect(problemaNoAnexo(arquivo('rg.jpg', 'image/jpeg', 0), COMO)).toMatch(/vazio/i)
  })

  it('recusa acima do teto', () => {
    expect(problemaNoAnexo(arquivo('rg.pdf', 'application/pdf', ANEXO_MAX + 1), COMO)).toMatch(
      /grande|máximo/i,
    )
  })
})
