import { describe, expect, it } from 'vitest'
import {
  nasceAprovada,
  podeCancelarAusencia,
  podeDecidirAusencia,
  vePainelDeAprovacoes,
  type AusenciaCancelavel,
  type ContextoDecisao,
  type FuncaoDecisao,
} from '../decisao'

/** Um contexto completo; cada teste muda só o que importa para ele. */
function ctx(parcial: Partial<ContextoDecisao> = {}): ContextoDecisao {
  return {
    meuPapel: 'lider',
    minhaFuncao: null,
    papelDono: 'colaborador',
    souGestorDoDono: true,
    donoTemGestor: true,
    ehMeuProprioPedido: false,
    ...parcial,
  }
}

/** As duas funções da mesa, para os testes que valem para ambas. */
const FUNCOES_DA_MESA: FuncaoDecisao[] = ['financeiro', 'aprovador_financeiro']

describe('podeDecidirAusencia · pedido de colaborador', () => {
  it('o gestor apontado decide', () => {
    expect(podeDecidirAusencia(ctx())).toBe(true)
  })

  it('líder que NÃO é o gestor daquela pessoa também decide', () => {
    // Era o coração do roteamento por gestor: o líder ficava preso aos
    // liderados dele. Saiu por pedido — ver o cabeçalho de `decisao.ts`.
    expect(podeDecidirAusencia(ctx({ souGestorDoDono: false }))).toBe(true)
  })

  it('o RH decide mesmo quando a pessoa TEM gestor apontado', () => {
    // O RH decidia só o pedido órfão; agora decide qualquer um.
    expect(podeDecidirAusencia(ctx({ meuPapel: 'rh', souGestorDoDono: false }))).toBe(true)
  })

  it('o RH decide quando a pessoa não tem gestor, como sempre decidiu', () => {
    expect(
      podeDecidirAusencia(
        ctx({ meuPapel: 'rh', souGestorDoDono: false, donoTemGestor: false }),
      ),
    ).toBe(true)
  })

  it('o C-Level decide mesmo sem ser o gestor da pessoa', () => {
    expect(podeDecidirAusencia(ctx({ meuPapel: 'cfo', souGestorDoDono: false }))).toBe(true)
  })

  for (const minhaFuncao of FUNCOES_DA_MESA) {
    it(`a função ${minhaFuncao} decide mesmo sendo colaborador de papel`, () => {
      expect(
        podeDecidirAusencia(
          ctx({ meuPapel: 'colaborador', minhaFuncao, souGestorDoDono: false }),
        ),
      ).toBe(true)
    })
  }

  it('outro colaborador não decide', () => {
    expect(
      podeDecidirAusencia(ctx({ meuPapel: 'colaborador', souGestorDoDono: false })),
    ).toBe(false)
  })
})

describe('podeDecidirAusencia · pedido de quem não é colaborador', () => {
  for (const papelDono of ['lider', 'rh', 'cfo'] as const) {
    it(`pedido de ${papelDono} é decidido pelo RH`, () => {
      expect(podeDecidirAusencia(ctx({ meuPapel: 'rh', papelDono }))).toBe(true)
    })

    it(`pedido de ${papelDono} também é decidido pelo C-Level`, () => {
      expect(podeDecidirAusencia(ctx({ meuPapel: 'cfo', papelDono }))).toBe(true)
    })

    it(`pedido de ${papelDono} também é decidido pelo CFO`, () => {
      expect(
        podeDecidirAusencia(
          ctx({ meuPapel: 'colaborador', minhaFuncao: 'aprovador_financeiro', papelDono }),
        ),
      ).toBe(true)
    })

    it(`pedido de ${papelDono} passou a ser decidido por qualquer líder`, () => {
      expect(
        podeDecidirAusencia(ctx({ meuPapel: 'lider', papelDono, souGestorDoDono: false })),
      ).toBe(true)
    })

    it(`pedido de ${papelDono} também é decidido pelo financeiro`, () => {
      expect(
        podeDecidirAusencia(
          ctx({ meuPapel: 'colaborador', minhaFuncao: 'financeiro', papelDono }),
        ),
      ).toBe(true)
    })
  }
})

describe('podeDecidirAusencia · o próprio pedido', () => {
  it('ninguém decide o próprio pedido — nem o gestor', () => {
    expect(podeDecidirAusencia(ctx({ ehMeuProprioPedido: true }))).toBe(false)
  })

  it('nem o RH no próprio pedido, que é o caso do RH único da empresa', () => {
    expect(
      podeDecidirAusencia(ctx({ meuPapel: 'rh', papelDono: 'rh', ehMeuProprioPedido: true })),
    ).toBe(false)
  })

  it('nem o C-Level, que agora decide todo o resto', () => {
    expect(
      podeDecidirAusencia(ctx({ meuPapel: 'cfo', papelDono: 'cfo', ehMeuProprioPedido: true })),
    ).toBe(false)
  })

  for (const minhaFuncao of FUNCOES_DA_MESA) {
    it(`nem a função ${minhaFuncao} — a mesa não homologa a folga dela mesma`, () => {
      expect(
        podeDecidirAusencia(ctx({ meuPapel: 'colaborador', minhaFuncao, ehMeuProprioPedido: true })),
      ).toBe(false)
    })
  }
})

/*
 * O QUE SOBROU DE BARREIRA.
 *
 * Depois que líder, RH, C-Level e financeiro passaram a decidir qualquer
 * pedido, restam duas — e são estas que este bloco segura, porque são as que
 * alguém pode derrubar sem perceber ao mexer na regra de novo.
 */
describe('podeDecidirAusencia · o que ainda barra alguém', () => {
  it('o colaborador sem função não decide o pedido de quem ele não gerencia', () => {
    expect(
      podeDecidirAusencia(ctx({ meuPapel: 'colaborador', souGestorDoDono: false })),
    ).toBe(false)
  })

  it('mas decide o de quem ele gerencia, mesmo sem papel de líder', () => {
    // Alguém pode ser apontado em `gestor_id` sem ser 'lider' no portal; sem
    // este caminho, esses pedidos ficariam sem o decisor natural deles.
    expect(
      podeDecidirAusencia(
        ctx({ meuPapel: 'colaborador', souGestorDoDono: true, donoTemGestor: true }),
      ),
    ).toBe(true)
  })

  it('o gestor de um líder não decide por isso — pedido de liderança não tem gestor', () => {
    expect(
      podeDecidirAusencia(
        ctx({ meuPapel: 'colaborador', papelDono: 'lider', souGestorDoDono: true }),
      ),
    ).toBe(false)
  })
})

describe('vePainelDeAprovacoes', () => {
  it('o líder e o RH veem a aba, como sempre viram', () => {
    expect(vePainelDeAprovacoes('lider', null)).toBe(true)
    expect(vePainelDeAprovacoes('rh', null)).toBe(true)
  })

  it('o C-Level passa a ver a aba', () => {
    expect(vePainelDeAprovacoes('cfo', null)).toBe(true)
  })

  for (const minhaFuncao of FUNCOES_DA_MESA) {
    it(`a função ${minhaFuncao} abre a aba mesmo com papel de colaborador`, () => {
      expect(vePainelDeAprovacoes('colaborador', minhaFuncao)).toBe(true)
    })
  }

  it('colaborador sem função nenhuma continua sem a aba', () => {
    expect(vePainelDeAprovacoes('colaborador', null)).toBe(false)
  })

  it('sem papel carregado não desenha aba — a tela não promete o que não sabe', () => {
    expect(vePainelDeAprovacoes(null, null)).toBe(false)
  })
})

describe('podeDecidirAusencia · sem papel carregado', () => {
  it('não decide nada — o backend revalida, mas a tela não promete botão', () => {
    expect(podeDecidirAusencia(ctx({ meuPapel: null, souGestorDoDono: false }))).toBe(false)
  })
})

/*
 * O PEDIDO DO RH NASCE APROVADO.
 *
 * Pedido explícito da empresa: quem é do RH não espera ninguém para tirar a
 * folga — o pedido é registrado já aprovado. A barreira do próprio pedido
 * (acima) continua de pé: ninguém DECIDE o que pediu. O que mudou é que, para
 * o RH, não sobra decisão a tomar.
 */
describe('nasceAprovada', () => {
  it('o pedido do RH já nasce aprovado', () => {
    expect(nasceAprovada('rh')).toBe(true)
  })

  for (const papel of ['colaborador', 'lider', 'cfo'] as const) {
    it(`o pedido de ${papel} continua esperando decisão`, () => {
      expect(nasceAprovada(papel)).toBe(false)
    })
  }

  it('sem papel carregado não promete aprovação', () => {
    expect(nasceAprovada(null)).toBe(false)
  })
})

describe('podeCancelarAusencia', () => {
  const EU = 'eu'
  function ausencia(parcial: Partial<AusenciaCancelavel> = {}): AusenciaCancelavel {
    return { user_id: EU, status: 'pendente', origem: 'colaborador', decidido_por: null, ...parcial }
  }

  it('o dono cancela o pedido pendente, como sempre', () => {
    expect(podeCancelarAusencia(ausencia(), EU)).toBe(true)
  })

  it('o RH cancela o pedido que nasceu aprovado — ninguém mais decidiu nada ali', () => {
    // Sem isto, o pedido do RH ficaria sem volta: nasce aprovado, e cancelar
    // era só para pendente. Errou a data, não tinha como desfazer.
    expect(podeCancelarAusencia(ausencia({ status: 'aprovada', decidido_por: EU }), EU)).toBe(true)
  })

  it('não cancela o que OUTRA pessoa aprovou — desfaria a decisão dela', () => {
    expect(podeCancelarAusencia(ausencia({ status: 'aprovada', decidido_por: 'gestor' }), EU)).toBe(
      false,
    )
  })

  it('não cancela o lançamento retroativo, que tem remoção própria', () => {
    expect(
      podeCancelarAusencia(
        ausencia({ status: 'aprovada', decidido_por: EU, origem: 'rh_retroativo' }),
        EU,
      ),
    ).toBe(false)
  })

  for (const status of ['recusada', 'cancelada'] as const) {
    it(`não cancela o pedido ${status}`, () => {
      expect(podeCancelarAusencia(ausencia({ status }), EU)).toBe(false)
    })
  }

  it('ninguém cancela o pedido de outra pessoa', () => {
    expect(podeCancelarAusencia(ausencia({ user_id: 'outra' }), EU)).toBe(false)
  })
})
