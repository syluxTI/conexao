import { describe, expect, it } from 'vitest'

import {
  ETAPAS,
  STATUS_ADIANTAMENTO,
  aposAprovar,
  classificarNaFolha,
  decisorDaEtapa,
  etapaAntesDaRecusa,
  etapaDe,
  opcoesDeStatus,
  podeDecidir,
  podeAlternarStatusFinal,
  podeRetroceder,
} from '../etapasDoAdiantamento'

/**
 * AS DUAS ETAPAS DO ADIANTAMENTO (28/10/2026).
 *
 * O pedido nasce na mesa do CFO e termina na do Financeiro, que é quem paga.
 * Cada etapa tem UM decisor, e são duas pessoas diferentes de propósito: é o
 * que faz a segunda assinatura valer alguma coisa. Reprovar encerra em
 * `recusado` nas duas. O Financeiro mexe no fim — por ele, e só por ele: a
 * paga volta a reprovada, e a reprovada DEPOIS do CFO volta a paga.
 *
 * ERAM TRÊS (0127): o CRO assinava primeiro. O pedido de 28/10 o tirou do
 * fluxo — ele lê a fila e não tem ação nenhuma nela.
 *
 * ⚠️ ESTE ARQUIVO É A ESPECIFICAÇÃO. A mesma máquina existe nos dois backends
 *    (`backend/src` e `supabase/functions/api`), que é quem de fato grava; a
 *    versão testável mora aqui, como o catálogo de prêmios e o relógio das 48h.
 *    Mudou a regra, mudou nos três — e `npm run paridade` mostra o par.
 */

describe('a trilha das duas etapas', () => {
  it('a ordem é CFO, depois Financeiro — o CRO saiu', () => {
    expect([...ETAPAS]).toEqual(['aguardando_cfo', 'aprovado_para_pagamento'])
    expect(ETAPAS as readonly string[]).not.toContain('aguardando_cro')
  })

  it('aprovar empurra uma etapa, e a última vira paga', () => {
    expect(aposAprovar('aguardando_cfo')).toBe('aprovado_para_pagamento')
    expect(aposAprovar('aprovado_para_pagamento')).toBe('paga')
  })

  it('cada etapa tem UM decisor, e os dois são diferentes', () => {
    expect(decisorDaEtapa('aguardando_cfo')).toBe('cfo')
    expect(decisorDaEtapa('aprovado_para_pagamento')).toBe('financeiro')
  })
})

describe('quem decide cada etapa', () => {
  const CRO = { papel: 'colaborador', funcao: 'aprovador_cro' } as const
  const CFO = { papel: 'colaborador', funcao: 'aprovador_financeiro' } as const
  const FIN = { papel: 'colaborador', funcao: 'financeiro' } as const

  it('o CFO decide a primeira, e só ela', () => {
    expect(podeDecidir('aguardando_cfo', CFO)).toBe(true)
    expect(podeDecidir('aprovado_para_pagamento', CFO)).toBe(false)
  })

  it('o FINANCEIRO não decide a etapa do CFO — é o ponto das duas etapas', () => {
    /*
     * A 0101 deu à função `financeiro` os acessos do CFO, e um teste de
     * propriedade guarda isso em toda guarda de ROTA. Aqui é outra coisa: a
     * rota segue aberta aos dois, e é esta função que separa as etapas. Sem
     * isso o Financeiro aprovaria a etapa do CFO e depois a própria, levando um
     * pedido de `aguardando_cfo` até `paga` sem segunda assinatura.
     */
    expect(podeDecidir('aguardando_cfo', FIN)).toBe(false)
    expect(podeDecidir('aprovado_para_pagamento', FIN)).toBe(true)
  })

  it('o CRO não decide etapa nenhuma — ele saiu do fluxo (28/10/2026)', () => {
    for (const etapa of ETAPAS) expect(podeDecidir(etapa, CRO)).toBe(false)
  })

  it('o C-Level (papel cfo) não decide nenhuma — ele contabiliza', () => {
    // O decisor da etapa do CFO é a FUNÇÃO `aprovador_financeiro`. O papel
    // `cfo` é o C-Level inteiro, e o C-Level inteiro não assina pagamento.
    const cLevel = { papel: 'cfo', funcao: null } as const
    for (const etapa of ETAPAS) expect(podeDecidir(etapa, cLevel)).toBe(false)
  })

  it('o RH não é o DONO de nenhuma etapa — ele manda em qualquer status por outro caminho', () => {
    // `podeDecidir` responde "de quem é a etapa"; o RH entra pelo
    // `mandaEmQualquerStatus`, que o `opcoesDeStatus` consulta antes.
    const rh = { papel: 'rh', funcao: null } as const
    for (const etapa of ETAPAS) expect(podeDecidir(etapa, rh)).toBe(false)
  })

  it('o colaborador sem função nenhuma não decide nada', () => {
    const ninguem = { papel: 'colaborador', funcao: null } as const
    for (const etapa of ETAPAS) expect(podeDecidir(etapa, ninguem)).toBe(false)
  })
})

describe('retroceder devolve a linha à etapa de onde ela foi recusada', () => {
  it('reprovada pelo CFO volta para a mesa do CFO', () => {
    // Sem o carimbo dele: ela nunca passou da primeira.
    expect(etapaAntesDaRecusa({ aprovado_cfo_em: null })).toBe('aguardando_cfo')
  })

  it('reprovada pelo Financeiro volta para aguardando pagamento', () => {
    expect(etapaAntesDaRecusa({ aprovado_cfo_em: '2026-10-22T12:00:00Z' })).toBe(
      'aprovado_para_pagamento',
    )
  })

  it('os três retrocedem, e só a linha recusada', () => {
    // RH, CFO e Financeiro: o mais permissivo, para a fila não travar.
    for (const quem of [
      { papel: 'rh', funcao: null },
      { papel: 'colaborador', funcao: 'aprovador_financeiro' },
      { papel: 'colaborador', funcao: 'financeiro' },
    ] as const) {
      expect(podeRetroceder('recusado', quem)).toBe(true)
      // Retroceder não é desfazer pagamento: a linha paga não volta.
      expect(podeRetroceder('paga', quem)).toBe(false)
      expect(podeRetroceder('aguardando_cfo', quem)).toBe(false)
    }
  })

  it('o CRO, o líder e o colaborador não retrocedem nada', () => {
    for (const quem of [
      { papel: 'colaborador', funcao: 'aprovador_cro' },
      { papel: 'colaborador', funcao: null },
      { papel: 'lider', funcao: null },
    ] as const) {
      expect(podeRetroceder('recusado', quem)).toBe(false)
    }
  })
})

/**
 * O QUE O MENU DA CÉLULA DE STATUS OFERECE (28/10/2026).
 *
 * O decisor da etapa abre o chip e vê "Aprovar" e "Reprovar", e mais nada.
 * Quem não decide aquela etapa não recebe menu nenhum — chip de leitura, sem
 * cursor de clique: a tela não finge interatividade para quem levaria 403.
 *
 * O FINANCEIRO É O CASO ESPECIAL do fim: "pode mudar o estado do status mesmo
 * após aprovado", e a reprovada POR ELE "pode mudar para aprovado quando
 * quiser, somente pelo perfil financeiro".
 *
 * ⚠️ `podeAlternarStatusFinal` É UMA TRAVA DE DINHEIRO, não de tela. Uma linha
 *    reprovada pelo CFO não tem o carimbo dele, e promovê-la a `paga` pagaria o
 *    adiantamento sem a assinatura que a primeira etapa existe para exigir.
 *    Quem diz onde a reprovação aconteceu é o carimbo, por `etapaAntesDaRecusa`.
 */
describe('o menu da célula de status', () => {
  const CRO = { papel: 'colaborador', funcao: 'aprovador_cro' } as const
  const CFO_FUNCAO = { papel: 'colaborador', funcao: 'aprovador_financeiro' } as const
  const FIN = { papel: 'colaborador', funcao: 'financeiro' } as const
  const RH = { papel: 'rh', funcao: null } as const
  const CLEVEL = { papel: 'cfo', funcao: null } as const

  /** Uma linha parada num status, com o carimbo do CFO coerente com ele. */
  function linha(status: string, cfoEm: string | null = null) {
    return { status, aprovado_cfo_em: cfoEm }
  }
  const CARIMBO_CFO = '2026-10-22T12:00:00Z'

  it('o decisor da etapa recebe aprovar e recusar, e só os dois', () => {
    expect(opcoesDeStatus(linha('aguardando_cfo'), CFO_FUNCAO)).toEqual(['aprovar', 'recusar'])
    expect(opcoesDeStatus(linha('aprovado_para_pagamento', CARIMBO_CFO), FIN)).toEqual([
      'aprovar',
      'recusar',
    ])
  })

  it('quem não decide a etapa não recebe menu nenhum', () => {
    // O Financeiro na etapa do CFO é o caso que importa: a 0101 lhe deu os
    // acessos do CFO, e sem esta linha ele levaria o pedido a `paga` sozinho.
    expect(opcoesDeStatus(linha('aguardando_cfo'), FIN)).toEqual([])
    expect(opcoesDeStatus(linha('aprovado_para_pagamento', CARIMBO_CFO), CFO_FUNCAO)).toEqual([])
  })

  it('o CFO perde a linha de vista depois de decidir: aprovada ou reprovada, só leitura', () => {
    expect(opcoesDeStatus(linha('aprovado_para_pagamento', CARIMBO_CFO), CFO_FUNCAO)).toEqual([])
    expect(opcoesDeStatus(linha('paga', CARIMBO_CFO), CFO_FUNCAO)).toEqual([])
    // Reprovada por ele mesmo: nem para voltar atrás.
    expect(opcoesDeStatus(linha('recusado'), CFO_FUNCAO)).toEqual([])
    // Reprovada pelo Financeiro: também não é dele.
    expect(opcoesDeStatus(linha('recusado', CARIMBO_CFO), CFO_FUNCAO)).toEqual([])
  })

  it('o CRO não recebe menu em lugar nenhum — ele só lê a fila', () => {
    for (const status of ['aguardando_cfo', 'aprovado_para_pagamento', 'paga', 'recusado']) {
      expect(opcoesDeStatus(linha(status, CARIMBO_CFO), CRO)).toEqual([])
    }
    // Nem no legado que esperava por ele: essa mesa não existe mais.
    expect(opcoesDeStatus(linha('aguardando_cro'), CRO)).toEqual([])
  })

  it('o RH tem menu na fila inteira, com os três outros estados (06/11/2026)', () => {
    for (const status of ['aguardando_cfo', 'aprovado_para_pagamento', 'paga', 'recusado']) {
      expect(opcoesDeStatus(linha(status, CARIMBO_CFO), RH)).toHaveLength(3)
    }
  })

  it('o C-Level só contabiliza: não recebe menu em etapa nem no fim', () => {
    expect(opcoesDeStatus(linha('aguardando_cfo'), CLEVEL)).toEqual([])
    expect(opcoesDeStatus(linha('paga', CARIMBO_CFO), CLEVEL)).toEqual([])
    expect(opcoesDeStatus(linha('recusado', CARIMBO_CFO), CLEVEL)).toEqual([])
  })

  it('a reprovada pelo Financeiro oferece a ele voltar a aprovar, e nada mais', () => {
    expect(podeAlternarStatusFinal(linha('recusado', CARIMBO_CFO), FIN)).toBe(true)
    expect(opcoesDeStatus(linha('recusado', CARIMBO_CFO), FIN)).toEqual(['marcar_paga'])
  })

  it('a paga oferece ao Financeiro reprovar, e nada mais — ele mexe no fim mesmo depois de aprovar', () => {
    // Pedido de 28/10/2026 (segundo): "mesmo após aprovado". Da paga só se
    // oferece o outro lado; voltar a "Pagar" não existe.
    expect(podeAlternarStatusFinal(linha('paga', CARIMBO_CFO), FIN)).toBe(true)
    expect(opcoesDeStatus(linha('paga', CARIMBO_CFO), FIN)).toEqual(['marcar_recusado'])
  })

  it("o legado 'agendado' é a mesa do Financeiro: lê como Pagar e oferece aprovar e reprovar", () => {
    // "Agendar" era a liberação do CFO com a data; a 0130 carimba essas
    // linhas, e elas esperam o Financeiro marcar "Pago".
    expect(etapaDe('agendado')).toBe('aprovado_para_pagamento')
    expect(opcoesDeStatus(linha('agendado', CARIMBO_CFO), FIN)).toEqual(['aprovar', 'recusar'])
    expect(opcoesDeStatus(linha('agendado', CARIMBO_CFO), CFO_FUNCAO)).toEqual([])
    // O RH tem os três outros estados, como em toda linha (06/11/2026).
    expect(opcoesDeStatus(linha('agendado', CARIMBO_CFO), RH)).toHaveLength(3)
  })

  it('a reprovada pelo CFO não vira paga pelo Financeiro — falta a assinatura do CFO', () => {
    /*
     * ⚠️ É A TRAVA DE DINHEIRO. Reprovada na primeira etapa, ela não tem o
     *    carimbo do CFO: promovê-la a `paga` daria o dinheiro sem a assinatura
     *    dele. O caminho de volta dela é `retroceder`, que a devolve à mesa do
     *    CFO para ser decidida de novo.
     */
    expect(podeAlternarStatusFinal(linha('recusado'), FIN)).toBe(false)
    expect(opcoesDeStatus(linha('recusado'), FIN)).toEqual([])
  })

  it('carimbo ausente conta como carimbo vazio — o lado seguro', () => {
    // A lista "Meus adiantamentos" não traz o carimbo; sem prova da assinatura
    // do CFO, a reprovada não volta a ser aprovável.
    expect(podeAlternarStatusFinal({ status: 'recusado' }, FIN)).toBe(false)
  })

  it('só o Financeiro alterna o fim pela régua — nem o CFO, nem o C-Level, nem o CRO (o RH entra por fora dela)', () => {
    for (const quem of [RH, CFO_FUNCAO, CLEVEL, CRO]) {
      expect(podeAlternarStatusFinal(linha('recusado', CARIMBO_CFO), quem)).toBe(false)
      expect(podeAlternarStatusFinal(linha('paga', CARIMBO_CFO), quem)).toBe(false)
    }
  })

  it('status que ainda espera decisão não é fim para alternar', () => {
    for (const etapa of ETAPAS) {
      expect(podeAlternarStatusFinal(linha(etapa, CARIMBO_CFO), FIN)).toBe(false)
    }
  })
})

describe('o dado legado continua legível', () => {
  /*
   * As linhas anteriores a 28/10/2026 podem estar em 'aguardando_cro' (0127) e
   * as anteriores a 25/10 em 'solicitado' e 'agendado'. A 0129 converte as
   * duas primeiras em 'aguardando_cfo' — é o mesmo estado, "ninguém decidiu
   * ainda", e a mesa seguinte é a do CFO —, mas 'agendado' FICA: ele carrega
   * data de pagamento e competência, e é o que a folha desconta.
   */
  it('os três status legados continuam no catálogo', () => {
    expect(STATUS_ADIANTAMENTO).toContain('aguardando_cro')
    expect(STATUS_ADIANTAMENTO).toContain('solicitado')
    expect(STATUS_ADIANTAMENTO).toContain('agendado')
  })

  it("'aguardando_cro' e 'solicitado' que tenham sobrado são lidos como a mesa do CFO", () => {
    // A migration roda ANTES do deploy das funções, então há uma janela em que
    // a função antiga ainda grava 'aguardando_cro'. Lê-lo como etapa nenhuma
    // deixaria essa linha sem botão em tela nenhuma, parada para sempre.
    expect(etapaDe('aguardando_cro')).toBe('aguardando_cfo')
    expect(etapaDe('solicitado')).toBe('aguardando_cfo')
    expect(etapaDe('aguardando_cfo')).toBe('aguardando_cfo')
  })

  it('status que não é etapa nenhuma devolve null', () => {
    expect(etapaDe('paga')).toBeNull()
    expect(etapaDe('recusado')).toBeNull()
  })
})

describe('o que a folha desconta', () => {
  const COMP = '2026-10-01'

  it('a paga com competência do mês desconta', () => {
    expect(classificarNaFolha({ status: 'paga', competencia_desconto: COMP }, COMP)).toBe('desconta')
  })

  it("a legada 'agendado' continua descontando — é dinheiro já liberado, mesmo lendo Pagar", () => {
    /*
     * ⚠️ É O TESTE QUE PRENDE A ORDEM de `classificarNaFolha`. Desde 28/10
     *    `etapaDe('agendado')` é a mesa do Financeiro; se a folha perguntasse
     *    por etapa primeiro, todo adiantamento antigo viraria 'pendente' e
     *    pararia de descontar — sem erro e sem log.
     */
    expect(classificarNaFolha({ status: 'agendado', competencia_desconto: COMP }, COMP)).toBe(
      'desconta',
    )
    expect(classificarNaFolha({ status: 'agendado', competencia_desconto: '2026-11-01' }, COMP)).toBe(
      'fora',
    )
    expect(classificarNaFolha({ status: 'agendado', competencia_desconto: null }, COMP)).toBe('fora')
  })

  it('as etapas são pendentes: ninguém terminou de decidir', () => {
    /*
     * PENDENTE NÃO DESCONTA. Descontar antes da decisão erra a favor da
     * empresa. O legado que esperava o CRO também é pendente: ele vai para a
     * mesa do CFO, e não para a folha.
     */
    for (const etapa of [...ETAPAS, 'aguardando_cro']) {
      expect(classificarNaFolha({ status: etapa, competencia_desconto: null }, COMP)).toBe(
        'pendente',
      )
    }
  })

  it('a recusada fica fora, e a paga de outro mês também', () => {
    expect(classificarNaFolha({ status: 'recusado', competencia_desconto: null }, COMP)).toBe('fora')
    expect(classificarNaFolha({ status: 'paga', competencia_desconto: '2026-11-01' }, COMP)).toBe(
      'fora',
    )
  })

  it('status desconhecido fica FORA — o padrão seguro é não mexer no dinheiro', () => {
    expect(classificarNaFolha({ status: 'inventado', competencia_desconto: COMP }, COMP)).toBe(
      'fora',
    )
  })

  it('paga SEM competência fica fora, e não desconta num mês qualquer', () => {
    expect(classificarNaFolha({ status: 'paga', competencia_desconto: null }, COMP)).toBe('fora')
  })
})
