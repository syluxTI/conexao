import { describe, expect, it } from 'vitest'
import {
  MAX_DIGITOS,
  cabeNaMascara,
  contarSignificativos,
  formatarCep,
  formatarCnpj,
  formatarCpf,
  formatarMascara,
  formatarMilhar,
  formatarSeCompleto,
  formatarTelefone,
  normalizarMascara,
  posicaoAposDigitos,
  somenteDigitos,
  somenteRg,
} from '../mascaras'

/**
 * O contrato do módulo, que estes testes existem para travar: o ARMAZENAMENTO é
 * canônico (só dígitos) e a máscara é só exibição — sem nunca apagar o dado em
 * texto livre que as fichas antigas guardam.
 */
describe('mascaras', () => {
  describe('formatarTelefone', () => {
    it('separa depois do 4º dígito no fixo e do 5º no celular', () => {
      // Única decisão de negócio do arquivo: `corte = resto.length > 8 ? 5 : 4`.
      expect(formatarTelefone('1134567890')).toBe('(11) 3456-7890')
      expect(formatarTelefone('11934567890')).toBe('(11) 93456-7890')
    })

    it('formata o que já foi digitado sem inventar separador cedo demais', () => {
      // Roda a cada tecla: pôr ')' ou '-' antes da hora faz o caret saltar.
      expect(formatarTelefone('')).toBe('')
      expect(formatarTelefone('1')).toBe('(1')
      expect(formatarTelefone('11')).toBe('(11')
      expect(formatarTelefone('113')).toBe('(11) 3')
      expect(formatarTelefone('113456')).toBe('(11) 3456')
    })
  })

  describe('truncamento', () => {
    it('cada máscara para no seu MAX_DIGITOS e ignora o excedente', () => {
      // O `.slice()` está repetido em 5 funções; esquecer numa é invisível na
      // tela e vira dado sujo no banco.
      expect(formatarCpf('123456789012345')).toBe('123.456.789-01')
      expect(formatarCnpj('12345678000195999')).toBe('12.345.678/0001-95')
      expect(formatarCep('013109301234')).toBe('01310-930')
      expect(somenteDigitos(formatarTelefone('11934567890999'))).toHaveLength(MAX_DIGITOS.telefone)
    })
  })

  describe('somenteRg', () => {
    it('preserva o X final paulista e descarta letras de órgão emissor', () => {
      // O X é dígito verificador legítimo em SP — por isso RG não usa
      // somenteDigitos.
      expect(somenteRg('12.345.678-X')).toBe('12345678X')
      expect(somenteRg('12345678x')).toBe('12345678X')
      expect(somenteRg('MG14523698')).toBe('14523698')
    })

    it('descarta X no meio — só o final é dígito verificador', () => {
      expect(somenteRg('12X34')).toBe('1234')
    })

    it('o X não conta para o limite de dígitos', () => {
      // Documenta o comportamento: o slice(0, 9) roda ANTES de reanexar o X,
      // então o resultado pode ter 10 caracteres.
      expect(somenteRg('123456789X')).toBe('123456789X')
    })
  })

  describe('cabeNaMascara', () => {
    it('rejeita texto livre e aceita valor já formatado', () => {
      // É o guarda-costas contra apagar dado legado: ficha antiga guarda
      // 'a combinar' num telefone e 'M' num tamanho de calça.
      expect(cabeNaMascara('telefone', 'a combinar')).toBe(false)
      expect(cabeNaMascara('rg', 'MG14523698')).toBe(false)
      expect(cabeNaMascara('digitos', 'M')).toBe(false)

      expect(cabeNaMascara('telefone', '(11) 3456-7890')).toBe(true)
      expect(cabeNaMascara('cpf', '123.456.789-01')).toBe(true)
      expect(cabeNaMascara('cpf', '12345678901')).toBe(true)
      expect(cabeNaMascara('rg', '12.345.678-X')).toBe(true)
    })

    it('valor vazio e máscara nenhuma sempre cabem', () => {
      expect(cabeNaMascara('cpf', '')).toBe(true)
      expect(cabeNaMascara('cpf', null)).toBe(true)
      expect(cabeNaMascara('nenhuma', 'qualquer coisa!')).toBe(true)
    })
  })

  describe('formatarSeCompleto', () => {
    it('devolve texto legado intacto em vez de apagá-lo', () => {
      // É a promessa escrita no docstring do módulo.
      expect(formatarSeCompleto('telefone', 'a combinar')).toBe('a combinar')
      expect(formatarSeCompleto('cpf', 'a definir')).toBe('a definir')
      expect(formatarSeCompleto('milhar', 'a combinar')).toBe('a combinar')
    })

    it('formata só quando o valor está completo', () => {
      expect(formatarSeCompleto('cpf', '12345678901')).toBe('123.456.789-01')
      expect(formatarSeCompleto('cpf', '123.456.789-01')).toBe('123.456.789-01')
      expect(formatarSeCompleto('cpf', '123456')).toBe('123456')
    })

    it('aceita telefone de 10 e de 11 dígitos, e recusa 9', () => {
      // Único ponto que não usa MAX_DIGITOS e sim um `||` explícito.
      expect(formatarSeCompleto('telefone', '1134567890')).toBe('(11) 3456-7890')
      expect(formatarSeCompleto('telefone', '11934567890')).toBe('(11) 93456-7890')
      expect(formatarSeCompleto('telefone', '113456789')).toBe('113456789')
    })
  })

  describe('formatarMilhar', () => {
    it('agrupa de três em três e remove zeros à esquerda', () => {
      expect(formatarMilhar('1')).toBe('1')
      expect(formatarMilhar('999')).toBe('999')
      expect(formatarMilhar('1000')).toBe('1.000')
      expect(formatarMilhar('1234567')).toBe('1.234.567')
      expect(formatarMilhar('007')).toBe('7')
    })

    it('preserva o zero sozinho', () => {
      // A regex usa lookahead (/^0+(?=\d)/); trocar por /^0+/ quebraria só isto.
      expect(formatarMilhar('0')).toBe('0')
      expect(formatarMilhar('000')).toBe('0')
      expect(formatarMilhar('')).toBe('')
    })
  })

  describe('posicaoAposDigitos', () => {
    it('põe o caret depois do N-ésimo caractere significativo', () => {
      // É o que impede o cursor de saltar para o fim ao editar no meio.
      expect(posicaoAposDigitos('123.456.789-01', 0)).toBe(0)
      expect(posicaoAposDigitos('123.456.789-01', 3)).toBe(3)
      expect(posicaoAposDigitos('123.456.789-01', 4)).toBe(5) // pulou o ponto
      expect(posicaoAposDigitos('123.456.789-01', 11)).toBe(14)
    })

    it('conta o X do RG como significativo', () => {
      expect(posicaoAposDigitos('12.345.678-X', 9)).toBe(12)
      expect(contarSignificativos('12.345.678-X')).toBe(9)
    })
  })

  describe('normalizarMascara', () => {
    it('devolve o valor canônico que vai para o banco', () => {
      expect(normalizarMascara('cpf', '123.456.789-01')).toBe('12345678901')
      expect(normalizarMascara('milhar', '1.000')).toBe('1000')
      expect(normalizarMascara('milhar', '0007')).toBe('7')
      expect(normalizarMascara('rg', '12.345.678-X')).toBe('12345678X')
      expect(normalizarMascara('nenhuma', 'chave-pix-aleatoria')).toBe('chave-pix-aleatoria')
    })
  })

  describe('formatarMascara', () => {
    it('despacha para a máscara pedida', () => {
      expect(formatarMascara('cpf', '12345678901')).toBe('123.456.789-01')
      expect(formatarMascara('cnpj', '12345678000195')).toBe('12.345.678/0001-95')
      expect(formatarMascara('cep', '01310930')).toBe('01310-930')
      expect(formatarMascara('digitos', '4a0')).toBe('40')
      expect(formatarMascara('nenhuma', 'qualquer')).toBe('qualquer')
    })
  })
})

describe('a máscara de moeda', () => {
  /*
   * DINHEIRO SE DIGITA DA DIREITA PARA A ESQUERDA.
   *
   * O campo antes era de reais INTEIROS: um ',00' decorativo fixo à direita e só
   * a parte inteira digitável. Contrato de R$ 3.500,50 não tinha como ser
   * cadastrado — e o RH tem esses valores.
   *
   * Agora os dígitos são CENTAVOS: o primeiro cai na casa dos centavos e os
   * seguintes empurram o número para a esquerda, que é como todo campo de
   * dinheiro se comporta e como a calculadora e a maquininha funcionam.
   */
  it('o primeiro dígito é centavo, e os seguintes empurram para a esquerda', () => {
    expect(formatarMascara('moeda', '1')).toBe('0,01')
    expect(formatarMascara('moeda', '12')).toBe('0,12')
    expect(formatarMascara('moeda', '123')).toBe('1,23')
    expect(formatarMascara('moeda', '1234')).toBe('12,34')
    expect(formatarMascara('moeda', '350050')).toBe('3.500,50')
  })

  it('separa o milhar só da parte inteira', () => {
    expect(formatarMascara('moeda', '123456789')).toBe('1.234.567,89')
  })

  it('vazio continua vazio — senão o campo nasce com 0,00 e some o placeholder', () => {
    expect(formatarMascara('moeda', '')).toBe('')
  })

  it('zero à esquerda não vira parte do número', () => {
    // Digitar 0, 0, 1, 2, 3 não pode gravar '00123' no banco.
    expect(formatarMascara('moeda', '00123')).toBe('1,23')
  })

  it('cabe o que a coluna aguenta: numeric(12,2) são 10 inteiros + 2 centavos', () => {
    expect(MAX_DIGITOS.moeda).toBe(12)
    expect(normalizarMascara('moeda', '9'.repeat(20))).toHaveLength(12)
  })

  it('normaliza para dígitos, e é isso que o input guarda', () => {
    expect(normalizarMascara('moeda', 'R$ 3.500,50')).toBe('350050')
  })

  it('formatarSeCompleto não desfigura texto legado de ficha antiga', () => {
    // A mesma regra do cabeNaMascara: 'a combinar' num valor não vira ''.
    expect(formatarSeCompleto('moeda', 'a combinar')).toBe('a combinar')
    expect(formatarSeCompleto('moeda', '350050')).toBe('3.500,50')
  })
})
