import { describe, expect, it } from 'vitest'
import { findModuleByPath, MODULES, moduloVisivel } from '../../../shared/lib/modules'
import { resolverVisao } from '../../../shared/lib/visaoDaRota'

/**
 * QUEM ENXERGA O CONTROLE DE EQUIPAMENTOS: só C-Level, RH e Financeiro.
 *
 * O gate é o mesmo da sidebar e do `RoleRoute` (`moduloVisivel`), e a barreira
 * de verdade é o `requireAcesso` de `/api/equipamentos` — o mesmo conjunto.
 */

const modulo = MODULES.find((m) => m.id === 'equipamentos')!

describe('o Controle de equipamentos', () => {
  it('existe e mora em /equipamentos', () => {
    expect(modulo).toBeDefined()
    expect(findModuleByPath('/equipamentos')).toBe(modulo)
  })

  it('o RH, o C-Level e a função Financeiro enxergam', () => {
    expect(moduloVisivel(modulo, 'rh')).toBe(true)
    expect(moduloVisivel(modulo, 'cfo')).toBe(true)
    expect(moduloVisivel(modulo, 'financeiro')).toBe(true)
  })

  it('ninguém mais: nem colaborador, nem líder, nem as funções CFO e CRO', () => {
    for (const visao of ['colaborador', 'lider', 'aprovador_financeiro', 'aprovador_cro'] as const) {
      expect(moduloVisivel(modulo, visao)).toBe(false)
    }
  })

  it('o colaborador com a função Financeiro abre a tela pela função, sem query', () => {
    expect(
      resolverVisao({
        modulo,
        acessoPedido: null,
        viewAsRole: null,
        papelReal: 'colaborador',
        funcao: 'financeiro',
      }),
    ).toEqual({ visao: 'financeiro', acesso: 'financeiro' })
  })

  it('o colaborador sem função não abre', () => {
    expect(
      resolverVisao({
        modulo,
        acessoPedido: 'financeiro',
        viewAsRole: null,
        papelReal: 'colaborador',
        funcao: null,
      }).visao,
    ).toBe('colaborador')
  })
})
