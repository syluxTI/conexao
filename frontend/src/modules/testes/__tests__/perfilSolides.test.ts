import { describe, expect, it } from 'vitest'
import { solidesParaResultado, type SolidesPerfil } from '../lib'

/**
 * O radar do card "Profile" a partir da linha de `solides_perfil`.
 *
 * O que está em jogo: em 31 dos 40 relatórios reais o perfil é COMPOSTO
 * ("Comunicador Executor"), porque os perfis vieram equalizados. A coluna
 * guarda a string inteira, por fidelidade ao laudo.
 */

function linha(over: Partial<SolidesPerfil> = {}): SolidesPerfil {
  return {
    user_id: 'u-1',
    perfil: 'Executor',
    fator_executor: 33,
    fator_comunicador: 24,
    fator_planejador: 21,
    fator_analista: 22,
    talento: 'Competidor',
    aderentes: null,
    atualizado_em: '2026-05-05',
    arquivo_path: null,
    ...over,
  }
}

describe('solidesParaResultado', () => {
  it('usa o perfil declarado quando ele vem simples', () => {
    expect(solidesParaResultado(linha({ perfil: 'Executor' }))?.top).toBe('Executor')
  })

  it('usa o primeiro perfil quando o relatório traz perfis equalizados', () => {
    // "Comunicador Executor" não é nenhum dos 4 nomes, então a comparação
    // literal falhava e o `top` caía no maior fator por acidente. Aqui o maior
    // fator é o Comunicador, e o resultado tem que ser Comunicador POR DESENHO.
    const r = solidesParaResultado(
      linha({ perfil: 'Comunicador Executor', fator_executor: 28, fator_comunicador: 34 }),
    )
    expect(r?.top).toBe('Comunicador')
  })

  it('respeita o perfil declarado mesmo quando ele não é o maior fator', () => {
    // Prova que o `top` vem do perfil e não de um argmax por acaso: se um dia
    // o Sólides declarar um dominante diferente do maior percentual, mandamos
    // no que o laudo DIZ.
    const r = solidesParaResultado(
      linha({ perfil: 'Planejador Analista', fator_executor: 90, fator_planejador: 5 }),
    )
    expect(r?.top).toBe('Planejador')
  })

  it('cai no maior fator quando não há perfil declarado', () => {
    const r = solidesParaResultado(linha({ perfil: null, fator_analista: 99 }))
    expect(r?.top).toBe('Analista')
  })

  it('leva os quatro fatores para o radar', () => {
    expect(solidesParaResultado(linha())?.vals).toEqual({
      Executor: 33,
      Comunicador: 24,
      Planejador: 21,
      Analista: 22,
    })
  })

  it('devolve nulo quando o colaborador não tem diagnóstico', () => {
    expect(solidesParaResultado(null)).toBeNull()
  })
})
