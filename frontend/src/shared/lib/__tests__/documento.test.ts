import { describe, expect, it } from 'vitest'
import { senhaDeNascimento, validarCnpj, validarCpf } from '../documento'

describe('validarCpf', () => {
  it('aceita um CPF com dígito verificador correto', () => {
    expect(validarCpf('52998224725')).toBe(true)
  })

  it('aceita com pontuação, porque é assim que a pessoa digita', () => {
    expect(validarCpf('529.982.247-25')).toBe(true)
  })

  it('recusa um dígito trocado', () => {
    // O caso que motiva existir esta função: o documento é a chave de login,
    // então um CPF errado vira uma conta que nunca mais entra.
    expect(validarCpf('52998224726')).toBe(false)
  })

  it('recusa os onze dígitos iguais', () => {
    // 111.111.111-11 passa na conta do DV, mas não é CPF de ninguém.
    for (const d of '0123456789') {
      expect(validarCpf(d.repeat(11)), d.repeat(11)).toBe(false)
    }
  })

  it('recusa quantidade de dígitos diferente de onze', () => {
    expect(validarCpf('5299822472')).toBe(false)
    expect(validarCpf('529982247250')).toBe(false)
    expect(validarCpf('')).toBe(false)
  })
})

describe('validarCnpj', () => {
  it('aceita um CNPJ com dígito verificador correto', () => {
    expect(validarCnpj('11222333000181')).toBe(true)
  })

  it('aceita com pontuação', () => {
    expect(validarCnpj('11.222.333/0001-81')).toBe(true)
  })

  it('recusa um dígito trocado', () => {
    expect(validarCnpj('11222333000182')).toBe(false)
  })

  it('recusa os quatorze dígitos iguais', () => {
    expect(validarCnpj('11111111111111')).toBe(false)
  })

  it('recusa quantidade de dígitos diferente de quatorze', () => {
    expect(validarCnpj('1122233300018')).toBe(false)
    expect(validarCnpj('')).toBe(false)
  })
})

describe('senhaDeNascimento', () => {
  it('vira DDMMAAAA a partir da data ISO da ficha', () => {
    expect(senhaDeNascimento('1990-03-15')).toBe('15031990')
  })

  it('preserva o zero à esquerda do dia e do mês', () => {
    // '5031990' teria 7 dígitos e não bateria com o que a pessoa digita.
    expect(senhaDeNascimento('1990-03-05')).toBe('05031990')
  })

  it('devolve null quando não há data de nascimento', () => {
    // Sem nascimento não há credencial provisória — quem cria a senha é o RH.
    expect(senhaDeNascimento(null)).toBeNull()
    expect(senhaDeNascimento('')).toBeNull()
  })

  it('devolve null para data que não é ISO', () => {
    expect(senhaDeNascimento('15/03/1990')).toBeNull()
  })
})
