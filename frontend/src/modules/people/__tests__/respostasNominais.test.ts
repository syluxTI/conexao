import { describe, expect, it } from 'vitest'
import { ENTREVISTA_DESLIGAMENTO_ID, analisarDesligamentos } from '../../../../../backend/src/modules/people/agregacao'
import type { SaidaFontes } from '../../../../../backend/src/modules/people/agregacao'

/**
 * A ENTREVISTA DE DESLIGAMENTO É NOMINAL, e o relatório pode dizer quem marcou
 * o quê: ela entra pelo link de saída da pessoa, com login, e o RH já a lê por
 * pessoa na aba Saída do Cadastro. (Clima e eNPS são outra história — anônimos,
 * e ficam de fora deste arquivo de propósito.)
 *
 * O que se segura aqui: por mês, cada pessoa que respondeu a pergunta aparece
 * UMA vez, com a lista do que marcou — na múltipla seleção, todas as opções.
 */

const PERGUNTA_UNICA = 'q-unica'
const PERGUNTA_MULTIPLA = 'q-multipla'

function fontes(): SaidaFontes {
  return {
    convites: [
      { id: 'c1', pesquisa_id: ENTREVISTA_DESLIGAMENTO_ID, user_id: 'u-ana', respondido_em: '2026-08-10T12:00:00Z' },
      { id: 'c2', pesquisa_id: ENTREVISTA_DESLIGAMENTO_ID, user_id: 'u-bruno', respondido_em: '2026-09-02T12:00:00Z' },
    ],
    respostas: [
      { id: 'r1', pesquisa_id: ENTREVISTA_DESLIGAMENTO_ID, user_id: 'u-ana' },
      { id: 'r2', pesquisa_id: ENTREVISTA_DESLIGAMENTO_ID, user_id: 'u-bruno' },
    ],
    perguntas: [
      { id: PERGUNTA_UNICA, pesquisa_id: ENTREVISTA_DESLIGAMENTO_ID, texto: 'Principal motivo', ordem: 1, tipo: 'selecao', opcoes: ['Remuneração', 'Liderança'], escala_min: null, escala_max: null },
      { id: PERGUNTA_MULTIPLA, pesquisa_id: ENTREVISTA_DESLIGAMENTO_ID, texto: 'O que menos gostou', ordem: 2, tipo: 'selecao_multipla', opcoes: ['Sobrecarga', 'Comunicação'], escala_min: null, escala_max: null },
    ],
    itens: [
      { resposta_id: 'r1', pergunta_id: PERGUNTA_UNICA, valor_num: null, valor_opcao: 'Liderança', valor_opcoes: null },
      { resposta_id: 'r1', pergunta_id: PERGUNTA_MULTIPLA, valor_num: null, valor_opcao: null, valor_opcoes: ['Sobrecarga', 'Comunicação'] },
      { resposta_id: 'r2', pergunta_id: PERGUNTA_UNICA, valor_num: null, valor_opcao: 'Remuneração', valor_opcoes: null },
    ],
    anotacoes: [],
  }
}

const NOMES = new Map([
  ['u-ana', 'Ana Prado'],
  ['u-bruno', 'Bruno Lima'],
])

describe('analisarDesligamentos — quem respondeu o quê', () => {
  it('lista, por mês, cada pessoa com o que marcou', () => {
    const { respostas } = analisarDesligamentos(fontes(), NOMES)
    expect(respostas[0].pessoasPorMes).toEqual({
      '2026-08': [{ nome: 'Ana Prado', opcoes: ['Liderança'] }],
      '2026-09': [{ nome: 'Bruno Lima', opcoes: ['Remuneração'] }],
    })
  })

  it('na múltipla seleção a pessoa aparece uma vez, com todas as opções', () => {
    const { respostas } = analisarDesligamentos(fontes(), NOMES)
    expect(respostas[1].pessoasPorMes).toEqual({
      '2026-08': [{ nome: 'Ana Prado', opcoes: ['Sobrecarga', 'Comunicação'] }],
    })
  })

  it('os votos continuam os mesmos — os nomes são um acréscimo, não outra conta', () => {
    const { respostas } = analisarDesligamentos(fontes(), NOMES)
    expect(respostas[1].porMes).toEqual({ '2026-08': { Sobrecarga: 1, Comunicação: 1 } })
  })

  it('perfil sem nome vira "Sem nome", como nos outros gráficos', () => {
    const { respostas } = analisarDesligamentos(fontes(), new Map())
    expect(respostas[0].pessoasPorMes?.['2026-08']).toEqual([{ nome: 'Sem nome', opcoes: ['Liderança'] }])
  })
})
