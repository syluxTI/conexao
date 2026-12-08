import { describe, expect, it } from 'vitest'
import { lerLinhasDaComissao, valorDaPlanilha } from '../planilhaComissao'

/**
 * O LEITOR DA PLANILHA DE COMISSÃO (§5).
 *
 * A regra vive aqui e no backend, como a tabela de diárias — só o frontend tem
 * suíte, e é aqui que ela é medida. O que o backend faz a mais é ABRIR o
 * arquivo (xlsx/csv → matriz de células); a interpretação da matriz é esta.
 *
 * A decisão que estes testes protegem: a planilha precisa trazer CPF ou
 * e-mail. Casar por nome erra calado, e comissão não paga não reclama sozinha.
 */

/** Matriz como o leitor de arquivo entrega: linha 0 é o cabeçalho. */
const CABECALHO = ['Nome', 'CPF', 'Valor da comissão']

describe('valor em português', () => {
  it('lê o formato do Excel brasileiro', () => {
    expect(valorDaPlanilha('1.234,56')).toBe(1234.56)
  })

  it('lê valor com símbolo de moeda', () => {
    expect(valorDaPlanilha('R$ 1.234,56')).toBe(1234.56)
  })

  it('lê número puro, que é como o xlsx costuma entregar', () => {
    expect(valorDaPlanilha(1234.56)).toBe(1234.56)
  })

  it('lê o formato americano quando não há milhar ambíguo', () => {
    expect(valorDaPlanilha('1234.56')).toBe(1234.56)
  })

  it('não confunde separador de milhar com decimal', () => {
    // '1.234' no Excel brasileiro é mil duzentos e trinta e quatro, não 1,234.
    expect(valorDaPlanilha('1.234')).toBe(1234)
  })

  it('recusa o que não é número', () => {
    expect(valorDaPlanilha('a combinar')).toBeNull()
    expect(valorDaPlanilha('')).toBeNull()
    expect(valorDaPlanilha(null)).toBeNull()
  })

  it('recusa zero e negativo — comissão não é desconto', () => {
    expect(valorDaPlanilha('0')).toBeNull()
    expect(valorDaPlanilha('-100')).toBeNull()
  })
})

describe('cabeçalho', () => {
  it('acha as colunas por nome, em qualquer ordem', () => {
    const r = lerLinhasDaComissao([
      ['Valor', 'E-mail', 'Nome'],
      ['500', 'ana@brl.com', 'Ana'],
    ])
    expect(r.linhas[0]).toMatchObject({ email: 'ana@brl.com', valor: 500 })
  })

  it('ignora acento e caixa no cabeçalho', () => {
    const r = lerLinhasDaComissao([
      ['NOME', 'C.P.F.', 'VALOR DA COMISSÃO'],
      ['Ana', '70437003108', '500'],
    ])
    expect(r.linhas).toHaveLength(1)
  })

  it('reclama quando não há coluna de valor', () => {
    const r = lerLinhasDaComissao([
      ['Nome', 'CPF'],
      ['Ana', '70437003108'],
    ])
    expect(r.erroGeral).toMatch(/valor/i)
    expect(r.linhas).toHaveLength(0)
  })

  it('reclama quando não há CPF nem e-mail', () => {
    // O nome sozinho não identifica ninguém — é a decisão do §5.
    const r = lerLinhasDaComissao([
      ['Nome', 'Valor'],
      ['Ana', '500'],
    ])
    expect(r.erroGeral).toMatch(/CPF|e-mail/i)
  })

  it('aceita planilha só com e-mail, sem CPF', () => {
    const r = lerLinhasDaComissao([
      ['E-mail', 'Valor'],
      ['ana@brl.com', '500'],
    ])
    expect(r.erroGeral).toBeNull()
    expect(r.linhas[0].email).toBe('ana@brl.com')
  })

  it('recusa planilha vazia', () => {
    expect(lerLinhasDaComissao([]).erroGeral).toMatch(/vazia/i)
  })

  it('recusa planilha só com cabeçalho', () => {
    expect(lerLinhasDaComissao([CABECALHO]).erroGeral).toMatch(/nenhuma linha/i)
  })
})

describe('linhas', () => {
  it('normaliza o CPF para só dígitos', () => {
    // A planilha traz mascarado; o banco guarda só dígitos (ver 0026).
    const r = lerLinhasDaComissao([CABECALHO, ['Ana', '704.370.031-08', '500']])
    expect(r.linhas[0].cpf).toBe('70437003108')
  })

  it('tira o ".0" que o Excel gruda em CPF numérico', () => {
    // O mesmo estrago que `shared/lib/documento.ts` já documenta.
    const r = lerLinhasDaComissao([CABECALHO, ['Ana', '70437003108.0', '500']])
    expect(r.linhas[0].cpf).toBe('70437003108')
  })

  it('normaliza o e-mail para minúsculas e sem espaço', () => {
    const r = lerLinhasDaComissao([
      ['E-mail', 'Valor'],
      ['  Ana@BRL.com  ', '500'],
    ])
    expect(r.linhas[0].email).toBe('ana@brl.com')
  })

  it('pula linha totalmente vazia sem reclamar', () => {
    // Planilha real tem linha em branco no fim; isso não é erro.
    const r = lerLinhasDaComissao([CABECALHO, ['Ana', '70437003108', '500'], ['', '', '']])
    expect(r.linhas).toHaveLength(1)
    expect(r.erros).toHaveLength(0)
  })

  it('reporta a linha sem identificador, com o número da linha do Excel', () => {
    const r = lerLinhasDaComissao([CABECALHO, ['Ana', '', '500']])
    expect(r.linhas).toHaveLength(0)
    expect(r.erros[0]).toMatchObject({ linha: 2 })
    expect(r.erros[0].problema).toMatch(/CPF|e-mail/i)
  })

  it('reporta a linha com valor inválido', () => {
    const r = lerLinhasDaComissao([CABECALHO, ['Ana', '70437003108', 'a combinar']])
    expect(r.erros[0]).toMatchObject({ linha: 2 })
    expect(r.erros[0].problema).toMatch(/valor/i)
  })

  it('numera a linha como o Excel numera, para o usuário achar', () => {
    // Cabeçalho é a linha 1; a terceira linha de dados é a 4. CPFs distintos
    // de propósito: com dois iguais, o primeiro erro seria o de repetição.
    const r = lerLinhasDaComissao([
      CABECALHO,
      ['Ana', '70437003108', '500'],
      ['Bia', '11144477735', '500'],
      ['Cae', '', '500'],
    ])
    expect(r.erros[0].linha).toBe(4)
  })

  it('lê as boas mesmo havendo linha ruim — quem decide é quem chama', () => {
    const r = lerLinhasDaComissao([
      CABECALHO,
      ['Ana', '70437003108', '500'],
      ['Bia', '', '500'],
    ])
    expect(r.linhas).toHaveLength(1)
    expect(r.erros).toHaveLength(1)
  })

  it('acusa o mesmo CPF duas vezes na planilha', () => {
    // Duas linhas para a mesma pessoa é quase sempre engano de quem montou —
    // e, se não for, o Financeiro soma antes de subir.
    const r = lerLinhasDaComissao([
      CABECALHO,
      ['Ana', '704.370.031-08', '500'],
      ['Ana', '70437003108', '300'],
    ])
    expect(r.erros.some((e) => /repetid/i.test(e.problema))).toBe(true)
  })
})
