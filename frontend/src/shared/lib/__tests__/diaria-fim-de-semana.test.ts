import { describe, expect, it } from 'vitest'
import { contextoEfetivo, valorDaDiaria } from '../diarias'

/**
 * SÁBADO E DOMINGO NÃO SÃO DIA ÚTIL.
 *
 * A tabela do §8 sempre teve as duas linhas — "espaço interno, dia útil" e
 * "fora do espaço OU FIM DE SEMANA" —, mas quem lançava escolhia a linha num
 * `<select>`, e a data do fato nunca era consultada. Uma diária de domingo
 * marcada como "dia útil" pagava R$ 125 em vez de R$ 250, e o servidor aceitava:
 * o valor saía do par (categoria, contexto), e o contexto vinha do navegador.
 *
 * A regra é do calendário, não de quem preenche o formulário.
 *
 * ⚠️ A tabela e esta regra existem em TRÊS lugares: aqui, no `backend/` e na
 * edge function. Mudou uma, mude as outras — os testes ficam aqui.
 */

const SEXTA = '2026-09-04'
const SABADO = '2026-09-05'
const DOMINGO = '2026-09-06'
const SEGUNDA = '2026-09-07'

describe('o contexto efetivo de uma diária', () => {
  it('em dia de semana, vale o que foi escolhido', () => {
    expect(contextoEfetivo('interno_dia_util', SEXTA)).toBe('interno_dia_util')
    expect(contextoEfetivo('interno_dia_util', SEGUNDA)).toBe('interno_dia_util')
  })

  it('no sábado e no domingo, "dia útil" deixa de existir', () => {
    expect(contextoEfetivo('interno_dia_util', SABADO)).toBe('externo_ou_fds')
    expect(contextoEfetivo('interno_dia_util', DOMINGO)).toBe('externo_ou_fds')
  })

  it('viagem no fim de semana continua viagem — a regra é piso, não teto', () => {
    // Viagem paga MAIS que fim de semana (600 x 300 na liderança). Rebaixar
    // para "externo_ou_fds" tiraria dinheiro de quem viajou no sábado.
    expect(contextoEfetivo('viagem', SABADO)).toBe('viagem')
  })

  it('quem já escolheu fim de semana não é mexido', () => {
    expect(contextoEfetivo('externo_ou_fds', DOMINGO)).toBe('externo_ou_fds')
    expect(contextoEfetivo('externo_ou_fds', SEXTA)).toBe('externo_ou_fds')
  })

  it('sem data, devolve o que veio — quem valida a data é quem chama', () => {
    expect(contextoEfetivo('interno_dia_util', '')).toBe('interno_dia_util')
  })
})

describe('o valor da diária, agora com a data', () => {
  it('a operação recebe 125 na sexta e 250 no sábado', () => {
    // Os dois números que o RH confere. 125 em dia útil está certo desde sempre.
    expect(valorDaDiaria('operacao', 'interno_dia_util', SEXTA)).toBe(125)
    expect(valorDaDiaria('operacao', 'interno_dia_util', SABADO)).toBe(250)
    expect(valorDaDiaria('operacao', 'interno_dia_util', DOMINGO)).toBe(250)
  })

  it('a regra vale para as quatro categorias, e não só para a operação', () => {
    expect(valorDaDiaria('lideranca', 'interno_dia_util', DOMINGO)).toBe(300)
    expect(valorDaDiaria('producao', 'interno_dia_util', DOMINGO)).toBe(500)
    expect(valorDaDiaria('limpeza', 'interno_dia_util', DOMINGO)).toBe(200)
  })

  it('viagem no domingo continua 450, e não cai para 250', () => {
    expect(valorDaDiaria('operacao', 'viagem', DOMINGO)).toBe(450)
  })

  it('par fora da tabela continua devolvendo null, e nunca zero', () => {
    // Zero passaria por diária válida de graça.
    expect(valorDaDiaria('inventada', 'interno_dia_util', SEXTA)).toBeNull()
    expect(valorDaDiaria('operacao', 'inventado', SEXTA)).toBeNull()
  })

  it('o dia da semana sai do calendário, e não do fuso de quem abriu a tela', () => {
    /*
     * 'AAAA-MM-DD' lido com `new Date(...).getDay()` devolve o dia ANTERIOR em
     * fuso negativo: um sábado vira sexta em Brasília, e a diária volta a
     * pagar 125. É o mesmo cuidado que `diasNaCompetencia` e `dataBr` tomam.
     */
    expect(valorDaDiaria('operacao', 'interno_dia_util', SABADO)).toBe(250)
    expect(valorDaDiaria('operacao', 'interno_dia_util', SEGUNDA)).toBe(125)
  })
})
