import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { MODULES, moduloVisivel } from '../../lib/modules'

/**
 * OS MÓDULOS QUE SAÍRAM DA BARRA LATERAL (11/10/2026).
 *
 * Documentos e Destaques do mês deixaram o menu por pedido. Nenhum dos dois
 * saiu do registro de módulos, e é isso que estes casos protegem: apagá-los de
 * `MODULES` levaria junto o gate das abas de Destaques, que hoje vivem dentro
 * de Folgas & recessos.
 *
 * O Blog RH saiu junto com eles e VOLTOU ao menu em 20/10/2026, também por
 * pedido; o caso do fim desta suíte é quem guarda a volta.
 *
 * O caminho de volta é curto — basta alguém tirar o `ocultoNaSidebar` —, e por
 * isso a medida é a TELA, e não o campo: o que o pedido proíbe é a linha no
 * menu, e é a linha no menu que estes casos procuram.
 */

const OCULTOS = ['documentos', 'destaques']

const { visao } = vi.hoisted(() => ({
  visao: { role: 'rh' as string | null, funcao: null as string | null },
}))

vi.mock('../../../modules/auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.role,
    realRole: visao.role,
    funcao: visao.funcao,
    // `clt: false` de propósito: "Meu ponto" não é módulo e não interessa aqui.
    profile: { clt: false },
    session: { user: { id: 'u1' } },
  }),
}))

vi.mock('../../../modules/auth/useVisaoDaRota', () => ({
  PARAM_ACESSO: 'acesso',
  useVisaoDaRota: () => ({ modulo: null, acesso: null, visao: visao.role }),
}))

const { Sidebar } = await import('../Sidebar')

function montar() {
  const { container } = render(
    <MemoryRouter initialEntries={['/']}>
      <Sidebar />
    </MemoryRouter>,
  )
  return container
}

/** Os `href` de todo link do menu, com a query (o acesso adicional a usa). */
function enderecos(container: HTMLElement): string[] {
  return [...container.querySelectorAll('a')].map((a) => a.getAttribute('href') ?? '')
}

describe('os módulos fora da barra lateral', () => {
  it.each(OCULTOS)('"%s" não tem linha no menu do RH, que alcança os três', (id) => {
    visao.role = 'rh'
    visao.funcao = null
    const modulo = MODULES.find((m) => m.id === id)
    if (modulo == null) throw new Error(`módulo "${id}" saiu de MODULES — o gate foi com ele`)
    // A premissa do caso: o RH ALCANÇA o módulo. Sem isto o teste passaria por
    // falta de permissão, medindo outra coisa.
    expect(moduloVisivel(modulo, 'rh')).toBe(true)
    const container = montar()
    expect(screen.queryByText(modulo.label)).toBeNull()
    expect(enderecos(container)).not.toContain(modulo.path)
  })

  it('o menu do líder perde Destaques e mantém o resto', () => {
    visao.role = 'lider'
    visao.funcao = null
    const container = montar()
    expect(screen.queryByText('Destaques do mês')).toBeNull()
    for (const label of ['Folgas & recessos', 'Feedback & PDI', 'Vagas']) {
      expect(screen.getByText(label)).toBeInTheDocument()
    }
    expect(enderecos(container)).toContain('/folgas')
  })

  /*
   * O REGISTRO FICA. Este é o caso que explica por que `ocultoNaSidebar` existe
   * em vez de um `MODULES.filter` com três ids apagados: `moduloVisivel` é o
   * gate do `RoleRoute` e das abas de Destaques dentro de Folgas, e um módulo
   * apagado devolve `false` para todo mundo — em silêncio.
   */
  it.each(OCULTOS)('"%s" continua no registro, com o gate de papel de pé', (id) => {
    const modulo = MODULES.find((m) => m.id === id)
    if (modulo == null) throw new Error(`módulo "${id}" saiu de MODULES — o gate foi com ele`)
    expect(modulo.roles.length).toBeGreaterThan(0)
    expect(modulo.ocultoNaSidebar).toBe(true)
  })

  /*
   * A VOLTA DO BLOG (20/10/2026). O módulo é de `ALL`, então a linha tem de
   * aparecer para qualquer papel — não só para o RH, que publica.
   */
  it.each(['rh', 'lider', 'colaborador'])('o Blog RH tem linha no menu do %s', (papel) => {
    visao.role = papel
    visao.funcao = null
    const container = montar()
    expect(screen.getByText('Blog RH')).toBeInTheDocument()
    expect(enderecos(container)).toContain('/blog')
  })
})
