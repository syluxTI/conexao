import { describe, expect, it } from 'vitest'
import { FUNCOES, ROLES, VISAO_LABEL, acessoValido, funcoesDisponiveis, isFuncao, isRole, opcoesDeVisao } from '../roles'

/**
 * VISÃO = o que desenha a tela. Pode ser um PAPEL (o principal, um só) ou uma
 * FUNÇÃO ESPECÍFICA (adicional, e o portal ainda não tem duas).
 *
 * O teste que mais importa aqui é o da disjunção: papel e função vivem em
 * colunas diferentes, com `check` diferente, e nenhum valor pode atravessar de
 * um vocabulário para o outro. É essa separação que impede uma concessão de
 * função de ser lida como concessão de papel — no `<select>` de "Perfil de
 * liberação", no `requireAcesso` e nas policies.
 */
describe('papéis e funções são vocabulários disjuntos', () => {
  it('a função financeiro não é um papel — ninguém vira financeiro por promoção', () => {
    expect(isRole('financeiro')).toBe(false)
    expect(ROLES).not.toContain('financeiro')
  })

  it('nenhum papel é aceito como função específica', () => {
    for (const papel of ROLES) expect(isFuncao(papel)).toBe(false)
  })

  it('toda visão tem rótulo de tela — nada aparece como "undefined"', () => {
    for (const v of [...ROLES, ...FUNCOES]) {
      expect(VISAO_LABEL[v]).toBeTruthy()
    }
  })
})

/*
 * O SELETOR DA TOPBAR SÓ FAZ PRÉVIA AGORA.
 *
 * A função saiu daqui: ela deixou de ser algo que se escolhe no topo e passou a
 * ser resolvida pela rota (ver `acesso-da-rota.test.ts`). O que sobra é a
 * prévia do RH — global, deliberada, e que mostra a sidebar encolhida porque é
 * esse o serviço que ela presta.
 */
describe('opcoesDeVisao', () => {
  it('o colaborador comum não tem visão para escolher', () => {
    expect(opcoesDeVisao('colaborador')).toEqual(['colaborador'])
  })

  it('ter função não devolve opção de seletor — o acesso dela vive na sidebar', () => {
    expect(opcoesDeVisao('colaborador')).toEqual(['colaborador'])
    expect(opcoesDeVisao('lider')).toEqual(['lider'])
  })

  it('o RH pré-visualiza os quatro papéis e também as funções que ele atribui', () => {
    expect(opcoesDeVisao('rh')).toEqual([...ROLES, ...FUNCOES])
  })

  it('o C-Level continua fora da prévia, como no original', () => {
    expect(opcoesDeVisao('cfo')).toEqual(['cfo'])
  })

  it('quem ainda não tem papel não escolhe nada', () => {
    expect(opcoesDeVisao(null)).toEqual([])
  })

  it('a prévia do RH não repete opção', () => {
    const opcoes = opcoesDeVisao('rh')
    expect(opcoes).toEqual([...new Set(opcoes)])
  })
})

/*
 * OS ACESSOS ADICIONAIS QUE A PESSOA ALCANÇA — outra pergunta, outra função.
 * `opcoesDeVisao` responde "o que o seletor oferece"; esta responde "que
 * acessos a sidebar pode listar".
 */
describe('funcoesDisponiveis', () => {
  it('quem não tem função não tem acesso adicional nenhum', () => {
    expect(funcoesDisponiveis('colaborador', null)).toEqual([])
  })

  it('quem tem função alcança a dela, e só a dela', () => {
    expect(funcoesDisponiveis('colaborador', 'financeiro')).toEqual(['financeiro'])
    expect(funcoesDisponiveis('lider', 'aprovador_financeiro')).toEqual(['aprovador_financeiro'])
  })

  it('o RH alcança as duas, porque é ele quem as concede', () => {
    expect(funcoesDisponiveis('rh', null)).toEqual([...FUNCOES])
  })

  it('o C-Level não entra em acesso que não é dele', () => {
    expect(funcoesDisponiveis('cfo', null)).toEqual([])
  })
})

describe('acessoValido', () => {
  it('devolve a função quando a pessoa realmente a tem', () => {
    expect(acessoValido('financeiro', 'colaborador', 'financeiro')).toBe('financeiro')
  })

  it('recusa a função de outra pessoa', () => {
    expect(acessoValido('financeiro', 'colaborador', null)).toBeNull()
    expect(acessoValido('aprovador_financeiro', 'colaborador', 'financeiro')).toBeNull()
  })

  it('nenhum papel passa por aqui: ?acesso=rh não promove ninguém', () => {
    expect(acessoValido('rh', 'colaborador', 'financeiro')).toBeNull()
  })

  it('não normaliza caixa nem aceita lixo de query string', () => {
    for (const cru of ['FINANCEIRO', ' financeiro', '', null, undefined, 7, ['financeiro']]) {
      expect(acessoValido(cru, 'colaborador', 'financeiro')).toBeNull()
    }
  })
})
