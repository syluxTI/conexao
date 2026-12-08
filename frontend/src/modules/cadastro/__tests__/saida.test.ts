import { describe, expect, it } from 'vitest'

/**
 * A CONTA DO OFFBOARDING.
 *
 * Duas perguntas que a tela faz o tempo todo e que nada mais responde:
 * "quanto falta desta saída?" e "o que ainda está na mão de quem saiu?".
 *
 * As duas têm uma armadilha em comum: um estado que PARECE resolvido e não é,
 * e um que parece pendente e já foi decidido. 'nao_aplica' fecha a etapa;
 * 'nao_devolvido' NÃO fecha o equipamento. É esta assimetria que os testes
 * daqui seguram — ela é o motivo de as duas tabelas serem separadas na 0079.
 */

import {
  equipamentosEmAberto,
  progressoDaSaida,
  type EquipamentoSaida,
  type ItemSaida,
} from '../saida'

/** Um item de checklist completo; cada teste sobrescreve o que lhe interessa. */
function item(over: Partial<ItemSaida> = {}): ItemSaida {
  return {
    id: 'i1',
    user_id: 'u1',
    modelo_id: 'm1',
    ordem: 10,
    titulo: 'Revogar acessos e contas',
    descricao: null,
    responsavel: 'ti',
    obrigatorio: true,
    status: 'pendente',
    observacao: null,
    concluido_por: null,
    concluido_em: null,
    created_at: '2026-09-01T12:00:00Z',
    ...over,
  }
}

function equipamento(over: Partial<EquipamentoSaida> = {}): EquipamentoSaida {
  return {
    id: 'e1',
    user_id: 'u1',
    descricao: 'Notebook Dell',
    quantidade: 1,
    numero_serie: null,
    valor: null,
    entregue_em: '2026-01-10',
    status: 'em_uso',
    observacao: null,
    devolvido_em: null,
    estado_devolucao: null,
    registrado_por: 'rh1',
    created_at: '2026-09-01T12:00:00Z',
    ...over,
  }
}

describe('o progresso de uma saída', () => {
  it('"não se aplica" conta como resolvido — é uma decisão, não uma pendência', () => {
    const progresso = progressoDaSaida([
      item({ id: 'a', status: 'concluido' }),
      item({ id: 'b', status: 'nao_aplica' }),
      item({ id: 'c', status: 'pendente' }),
    ])
    expect(progresso.resolvidos).toBe(2)
    expect(progresso.total).toBe(3)
  })

  it('só a etapa OBRIGATÓRIA pendente segura a saída', () => {
    const progresso = progressoDaSaida([
      item({ id: 'a', status: 'concluido' }),
      item({ id: 'b', status: 'pendente', obrigatorio: false }),
    ])
    expect(progresso.pendentesObrigatorios).toBe(0)
    expect(progresso.concluida).toBe(true)
  })

  it('uma obrigatória em aberto impede dar a saída por encerrada', () => {
    const progresso = progressoDaSaida([
      item({ id: 'a', status: 'concluido' }),
      item({ id: 'b', status: 'pendente', obrigatorio: true }),
    ])
    expect(progresso.pendentesObrigatorios).toBe(1)
    expect(progresso.concluida).toBe(false)
  })

  it('checklist que nunca foi aberto não é uma saída concluída', () => {
    // Zero obrigatória pendente de zero item é verdade vazia, e dizer
    // "concluída" aqui esconderia do RH a saída que ele esqueceu de abrir.
    const progresso = progressoDaSaida([])
    expect(progresso.total).toBe(0)
    expect(progresso.concluida).toBe(false)
  })
})

describe('os equipamentos em aberto', () => {
  it('"não devolvido" continua em aberto — é dívida, não etapa encerrada', () => {
    const emAberto = equipamentosEmAberto([
      equipamento({ id: 'a', status: 'devolvido' }),
      equipamento({ id: 'b', status: 'nao_devolvido', descricao: 'Crachá' }),
      equipamento({ id: 'c', status: 'em_uso', descricao: 'Celular' }),
    ])
    expect(emAberto.map((e) => e.descricao)).toEqual(['Crachá', 'Celular'])
  })

  it('conta as UNIDADES, e não as linhas — dois monitores são dois', () => {
    const emAberto = equipamentosEmAberto([equipamento({ quantidade: 2 })])
    expect(emAberto).toHaveLength(1)
    expect(emAberto[0].quantidade).toBe(2)
  })

  it('tudo devolvido devolve lista vazia', () => {
    expect(equipamentosEmAberto([equipamento({ status: 'devolvido' })])).toEqual([])
  })
})
