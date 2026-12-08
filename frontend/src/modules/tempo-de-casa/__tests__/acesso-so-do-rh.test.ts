import { describe, expect, it } from 'vitest'
import { MODULES, moduloVisivel } from '../../../shared/lib/modules'
import { FUNCOES, ROLES } from '../../../shared/lib/roles'

const modulo = MODULES.find((m) => m.id === 'tempo-de-casa')

describe('o módulo Tempo de casa', () => {
  it('existe no registro central, que é de onde a barra lateral e o roteador derivam', () => {
    expect(modulo).toBeDefined()
    expect(modulo?.label).toBe('Tempo de casa')
    expect(modulo?.path).toBe('/tempo-de-casa')
  })

  it('abre para o RH, dono do programa de reconhecimento', () => {
    expect(moduloVisivel(modulo!, 'rh')).toBe(true)
  })

  it('não abre para nenhum outro papel — o cronograma é a trajetória do quadro inteiro', () => {
    for (const papel of ROLES.filter((r) => r !== 'rh')) {
      expect(moduloVisivel(modulo!, papel), papel).toBe(false)
    }
  })

  it('não abre para função específica nenhuma', () => {
    for (const funcao of FUNCOES) {
      expect(moduloVisivel(modulo!, funcao), funcao).toBe(false)
    }
  })

  it('aparece na barra lateral, e não só no endereço', () => {
    expect(modulo?.ocultoNaSidebar).toBeUndefined()
    expect(modulo?.group).toBe('Pessoas')
  })
})
