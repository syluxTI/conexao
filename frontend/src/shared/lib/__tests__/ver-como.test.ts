import { describe, expect, it } from 'vitest'
import { ROLES, podeVerComoOutroPapel } from '../roles'

/**
 * A prévia "ver como" é do RH e de mais ninguém — é o que o original faz
 * (`sw.hidden = (u.acesso !== 'rh')`). O teste fixa a regra num lugar só,
 * porque ela vale em dois: o seletor na topbar e o `setViewAs` do contexto.
 */
describe('podeVerComoOutroPapel', () => {
  it('libera para o RH', () => {
    expect(podeVerComoOutroPapel('rh')).toBe(true)
  })

  it('não libera para o C-Level, que enxerga o relatório mas não a prévia', () => {
    expect(podeVerComoOutroPapel('cfo')).toBe(false)
  })

  it('não libera para líder nem colaborador', () => {
    expect(podeVerComoOutroPapel('lider')).toBe(false)
    expect(podeVerComoOutroPapel('colaborador')).toBe(false)
  })

  it('não libera para quem ainda não tem papel', () => {
    expect(podeVerComoOutroPapel(null)).toBe(false)
  })

  it('libera para exatamente um papel — nenhum outro entra por descuido', () => {
    expect(ROLES.filter(podeVerComoOutroPapel)).toEqual(['rh'])
  })
})
