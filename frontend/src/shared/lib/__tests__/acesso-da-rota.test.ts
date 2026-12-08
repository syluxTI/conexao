import { describe, expect, it } from 'vitest'
import { resolverVisao } from '../visaoDaRota'
import { MODULES } from '../modules'
import type { ModuleDef } from '../modules'

/**
 * QUAL VISÃO DESENHA CADA TELA.
 *
 * O acesso da função deixou de ser um modo global e passou a ser derivado do
 * módulo aberto. Estes testes seguram as duas metades disso:
 *
 * 1. O ACESSO SÓ ABRE PORTA, nunca fecha. Era o bug: com o acesso ativo, a
 *    pessoa perdia acesso às telas do próprio papel — inclusive as folgas dela.
 * 2. NINGUÉM SE PROMOVE PELA URL. O pedido vem de query string, que é texto de
 *    fora, e passa por validação antes de valer qualquer coisa.
 */

function modulo(id: string): ModuleDef {
  const m = MODULES.find((x) => x.id === id)
  if (m == null) throw new Error(`módulo "${id}" não existe mais em MODULES`)
  return m
}

/** O Financeiro real da casa: colaborador de papel, com a função. */
const FINANCEIRO = { papelReal: 'colaborador', funcao: 'financeiro', viewAsRole: null } as const

function resolver(over: Partial<Parameters<typeof resolverVisao>[0]>) {
  return resolverVisao({
    modulo: null,
    acessoPedido: undefined,
    viewAsRole: null,
    papelReal: 'colaborador',
    funcao: null,
    ...over,
  })
}

describe('a visão de cada rota', () => {
  it('sem módulo na rota, a visão é o papel — o Início não tem acesso', () => {
    const r = resolver({ ...FINANCEIRO, modulo: null, acessoPedido: 'financeiro' })
    expect(r.visao).toBe('colaborador')
    expect(r.acesso).toBeNull()
  })

  it('quem ainda não tem papel não tem visão nenhuma', () => {
    expect(resolver({ papelReal: null }).visao).toBeNull()
  })

  it('o acesso só vale para a função que a pessoa realmente tem', () => {
    const r = resolver({
      papelReal: 'colaborador',
      funcao: null,
      modulo: modulo('cadastro'),
      acessoPedido: 'financeiro',
    })
    expect(r.acesso).toBeNull()
    expect(r.visao).toBe('colaborador')
  })

  it('nenhum papel entra por query string: ?acesso=rh não promove ninguém', () => {
    const r = resolver({ ...FINANCEIRO, modulo: modulo('cadastro'), acessoPedido: 'rh' })
    expect(r.visao).not.toBe('rh')
  })

  /*
   * O CASO QUE DEU ORIGEM À MUDANÇA. Com o acesso como modo, quem tinha a
   * função do financeiro clicava no atalho de Folgas do Início e batia em
   * "Acesso restrito" — perdendo a tela de folgas do próprio papel.
   *
   * FOLGAS MUDOU DE LADO desde então: o módulo passou a declarar `funcoes`,
   * porque o financeiro decide as ausências. Então o pedido explícito agora é
   * ATENDIDO, como já era no módulo Financeiro. O que este caso segura deixou
   * de ser "o pedido é ignorado" e passou a ser o que sempre importou de
   * verdade: nenhuma porta fecha. Sem query nenhuma a pessoa entra pelo papel,
   * e com query ela entra pela função — as duas telas existem, e é o
   * `RoleRoute` deixando as duas passarem que conserta o "Acesso restrito".
   */
  it('o acesso não fecha porta: sem query, Folgas continua sendo a do papel', () => {
    const r = resolver({ ...FINANCEIRO, modulo: modulo('folgas'), acessoPedido: undefined })
    expect(r.visao).toBe('colaborador')
    expect(r.acesso).toBeNull()
  })

  it('e com o acesso pedido, Folgas abre sob a função — não mais em Acesso restrito', () => {
    const r = resolver({ ...FINANCEIRO, modulo: modulo('folgas'), acessoPedido: 'financeiro' })
    expect(r.visao).toBe('financeiro')
    expect(r.acesso).toBe('financeiro')
  })

  it('quem alcança o Cadastro só pela função entra nele sem query string nenhuma', () => {
    const r = resolver({ ...FINANCEIRO, modulo: modulo('cadastro'), acessoPedido: undefined })
    expect(r.visao).toBe('financeiro')
    expect(r.acesso).toBe('financeiro')
  })

  it('no módulo que os dois alcançam, sem pedido explícito quem manda é o papel', () => {
    const r = resolver({ ...FINANCEIRO, modulo: modulo('financeiro'), acessoPedido: undefined })
    expect(r.visao).toBe('colaborador')
    expect(r.acesso).toBeNull()
  })

  it('no módulo que os dois alcançam, o pedido explícito escolhe a função', () => {
    const r = resolver({ ...FINANCEIRO, modulo: modulo('financeiro'), acessoPedido: 'financeiro' })
    expect(r.visao).toBe('financeiro')
    expect(r.acesso).toBe('financeiro')
  })

  it('quem não alcança o módulo por nenhum dos dois continua barrado', () => {
    const r = resolver({ ...FINANCEIRO, modulo: modulo('people'), acessoPedido: 'financeiro' })
    // Devolve o papel para o RoleRoute negar — e aí a negação é verdadeira.
    expect(r.visao).toBe('colaborador')
    expect(r.acesso).toBeNull()
  })

  it('um pedido vazio, repetido ou em caixa alta não abre nada', () => {
    for (const cru of ['', 'FINANCEIRO', 'financeiro,financeiro', null, undefined, 42]) {
      const r = resolver({ ...FINANCEIRO, modulo: modulo('financeiro'), acessoPedido: cru })
      expect(r.acesso).toBeNull()
    }
  })

  it('a prévia de papel do RH compõe com o acesso, em vez de brigar com ele', () => {
    // O RH vendo "como líder" abre Vagas: quem desenha é o líder da prévia.
    const r = resolver({
      papelReal: 'rh',
      funcao: null,
      viewAsRole: 'lider',
      modulo: modulo('vagas'),
    })
    expect(r.visao).toBe('lider')
  })

  it('a prévia de FUNÇÃO do RH continua sendo global — é ferramenta de conferência', () => {
    const r = resolver({
      papelReal: 'rh',
      funcao: null,
      viewAsRole: 'financeiro',
      modulo: modulo('folgas'),
    })
    expect(r.visao).toBe('financeiro')
  })
})
