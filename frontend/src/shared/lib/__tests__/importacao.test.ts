import { describe, expect, it } from 'vitest'
import {
  dataDaPlanilha,
  dataPtBr,
  emailValido,
  setorCanonico,
  valorMensal,
} from '../importacao'

describe('datas vindas da planilha (serial do Excel)', () => {
  it('converte o serial para AAAA-MM-DD', () => {
    expect(dataDaPlanilha(36321)).toBe('1999-06-10')
    expect(dataDaPlanilha(45784)).toBe('2025-05-07')
  })

  it('aceita o serial como texto, que é como o XLSX guarda', () => {
    expect(dataDaPlanilha('45784')).toBe('2025-05-07')
  })

  it('recusa o que não é serial de data plausível', () => {
    // 3500 seria 09/07/1909 — na planilha isso é VALOR na coluna "Contrato",
    // não data. Serial abaixo de 1990 não passa.
    expect(dataDaPlanilha(3500)).toBeNull()
    expect(dataDaPlanilha('')).toBeNull()
    expect(dataDaPlanilha('abc')).toBeNull()
    expect(dataDaPlanilha(null)).toBeNull()
  })
})

describe('datas vindas do protótipo (dd/mm/aaaa)', () => {
  it('converte para AAAA-MM-DD', () => {
    expect(dataPtBr('17/03/1989')).toBe('1989-03-17')
    expect(dataPtBr('28/11/2018')).toBe('2018-11-28')
  })

  it('aceita um dígito no dia ou no mês', () => {
    expect(dataPtBr('5/3/1990')).toBe('1990-03-05')
  })

  it('devolve nulo para o que não é data', () => {
    expect(dataPtBr('')).toBeNull()
    expect(dataPtBr('a combinar')).toBeNull()
    expect(dataPtBr('32/13/2020')).toBeNull()
  })
})

describe('valor mensal do contrato', () => {
  it('entende os formatos que aparecem nas fichas', () => {
    expect(valorMensal('4.500')).toEqual({ numero: 4500, observacao: null })
    expect(valorMensal('4.000,00')).toEqual({ numero: 4000, observacao: null })
    expect(valorMensal('R$3.000,00')).toEqual({ numero: 3000, observacao: null })
    expect(valorMensal('7000')).toEqual({ numero: 7000, observacao: null })
  })

  it('devolve o texto original quando ele diz mais que o número', () => {
    // `valor_mensal` é numeric: "+ comissão" não cabe lá. Em vez de somir com
    // a informação, ela volta como observação para o RH decidir.
    expect(valorMensal('3.500 + comissão')).toEqual({
      numero: 3500,
      observacao: '3.500 + comissão',
    })
    expect(valorMensal('R$ 5.000,00 Teste por (30 dias)')).toEqual({
      numero: 5000,
      observacao: 'R$ 5.000,00 Teste por (30 dias)',
    })
  })

  it('entende "7 mil"', () => {
    expect(valorMensal('7 mil')).toEqual({ numero: 7000, observacao: '7 mil' })
  })

  it('não inventa número quando não há nenhum', () => {
    expect(valorMensal('a combinar')).toEqual({ numero: null, observacao: 'a combinar' })
    expect(valorMensal('')).toEqual({ numero: null, observacao: null })
  })
})

describe('setor vindo da planilha', () => {
  it('expande "CS" para o nome que o resto do sistema usa', () => {
    // A squad Abelha é do setor "Customer Success". Importar "CS" deixaria as
    // 6 pessoas fora da squad e sem gestor, sem erro nenhum aparecer.
    expect(setorCanonico('CS')).toBe('Customer Success')
    expect(setorCanonico(' cs ')).toBe('Customer Success')
  })

  it('deixa como está o setor que já bate com o sistema', () => {
    expect(setorCanonico('Comercial')).toBe('Comercial')
    expect(setorCanonico('TI')).toBe('TI')
  })

  it('não inventa setor para o que não conhece', () => {
    // C-Level e Operacional existem de verdade e simplesmente não têm squad.
    expect(setorCanonico('C-Level')).toBe('C-Level')
    expect(setorCanonico('Operacional')).toBe('Operacional')
    expect(setorCanonico('')).toBeNull()
    expect(setorCanonico(null)).toBeNull()
  })
})

describe('e-mail vindo da planilha', () => {
  it('aceita e-mail de verdade, aparando espaço e quebra de linha', () => {
    // a planilha tem "bialencastre.brledu@gmail.com\n" com quebra no fim
    expect(emailValido(' bia@gmail.com\n')).toBe('bia@gmail.com')
  })

  it('recusa o que não é e-mail', () => {
    // Caio Borges de Jesus tem "46356" na coluna Email — um serial de data que
    // alguém digitou no campo errado. Sem esta checagem, o Supabase recusa a
    // conta no meio da importação e a pessoa fica de fora sem explicação.
    expect(emailValido('46356')).toBeNull()
    expect(emailValido('sem-arroba')).toBeNull()
    expect(emailValido('a@b')).toBeNull()
    expect(emailValido('')).toBeNull()
    expect(emailValido(null)).toBeNull()
  })

  it('baixa a caixa, porque login não diferencia maiúscula', () => {
    expect(emailValido('Bia@GMAIL.com')).toBe('bia@gmail.com')
  })
})
