import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

/**
 * A SEÇÃO "ACESSO ADICIONAL" DA SIDEBAR.
 *
 * O primeiro `it()` daqui é o teste de regressão do incômodo que motivou esta
 * mudança: com o acesso como MODO, quem tinha a função do financeiro via o menu
 * encolher de 20 módulos para 2, e clicar em qualquer atalho do Início caía em
 * "Acesso restrito". Agora o menu do papel fica inteiro o tempo todo, e o que a
 * função concede vive numa seção à parte.
 *
 * A seção saiu da lateral em 30/09 (8694e8b) e VOLTOU — para a função
 * FINANCEIRO, só com o CADASTRO, e para o CFO, com todos os módulos da função
 * dele. RH e CRO não a veem: chegam às telas deles pelo item do papel e pelos
 * avisos do Início.
 */

const { visao } = vi.hoisted(() => ({
  visao: {
    role: 'colaborador' as string | null,
    realRole: 'colaborador' as string | null,
    funcao: null as string | null,
    acesso: null as string | null,
    modulo: null as { id: string } | null,
  },
}))

vi.mock('../../../modules/auth/useAuth', () => ({
  useAuth: () => ({
    role: visao.role,
    realRole: visao.realRole,
    funcao: visao.funcao,
    session: { user: { id: 'u1' } },
  }),
}))

vi.mock('../../../modules/auth/useVisaoDaRota', () => ({
  PARAM_ACESSO: 'acesso',
  useVisaoDaRota: () => ({ modulo: visao.modulo, acesso: visao.acesso, visao: visao.role }),
}))

const { Sidebar } = await import('../Sidebar')

/*
 * `rota` importa nos casos de "atual": sem ela o MemoryRouter começa em '/', e
 * o link fixo do Início — que é o único que ainda usa o `active` automático —
 * conta como ativo e estraga a contagem.
 */
function montar(rota = '/') {
  const { container } = render(
    <MemoryRouter initialEntries={[rota]}>
      <Sidebar />
    </MemoryRouter>,
  )
  return container
}

/** O bloco da seção nova, achado pelo título. */
function secaoAdicional(container: HTMLElement): HTMLElement[] {
  const titulos = [...container.querySelectorAll('.grp')].filter(
    (g) => g.textContent === 'Acesso adicional',
  )
  const links: HTMLElement[] = []
  for (const t of titulos) {
    let n = t.nextElementSibling
    while (n != null && !n.classList.contains('grp')) {
      if (n.tagName === 'A') links.push(n as HTMLElement)
      n = n.nextElementSibling
    }
  }
  return links
}

describe('acesso adicional na sidebar', () => {
  /*
   * O TESTE DE REGRESSÃO. `colaborador` alcança Folgas, NR-1, Testes… e ter a
   * função do financeiro não pode tirar nada disso — era exatamente o que
   * acontecia antes.
   *
   * Documentos e Destaques deixaram a barra lateral por pedido (11/10/2026);
   * quem mede a ausência deles é `sidebar-oculta-modulos.test.tsx`. O Blog saiu
   * junto e voltou ao menu em 20/10/2026.
   */
  it('o menu do papel continua inteiro para quem tem função', () => {
    visao.role = 'colaborador'
    visao.realRole = 'colaborador'
    visao.funcao = 'financeiro'
    const container = montar()
    for (const label of ['Cultura organizacional', 'Folgas & recessos', 'Testes comportamentais']) {
      expect(screen.getByText(label)).toBeInTheDocument()
    }
    expect(secaoAdicional(container).length).toBeGreaterThan(0)
  })

  /*
   * A SEÇÃO TEM O CADASTRO E O CONTROLE DE EQUIPAMENTOS. A folha se abre pelo
   * item "Financeiro" do papel, que já soma as abas da função (ver
   * `FinanceiroPage`). Sem o Controle aqui, o Financeiro — `colaborador` no
   * papel — não teria link nenhum para ele.
   */
  it('a seção mostra o Cadastro e o Controle de equipamentos, com o nome do acesso', () => {
    visao.role = 'colaborador'
    visao.realRole = 'colaborador'
    visao.funcao = 'financeiro'
    const container = montar()
    const textos = secaoAdicional(container).map((a) => a.textContent)
    expect(textos).toEqual(['Cadastro (Financeiro)', 'Controle de equipamentos (Financeiro)'])
  })

  it('o link do acesso adicional leva o acesso na URL', () => {
    visao.role = 'colaborador'
    visao.realRole = 'colaborador'
    visao.funcao = 'financeiro'
    const container = montar()
    const hrefs = secaoAdicional(container).map((a) => a.getAttribute('href'))
    expect(hrefs).toEqual(['/cadastro?acesso=financeiro', '/equipamentos?acesso=financeiro'])
  })

  it('o Financeiro aparece uma vez só, pelo papel', () => {
    visao.role = 'colaborador'
    visao.realRole = 'colaborador'
    visao.funcao = 'financeiro'
    const container = montar()
    const todos = [...container.querySelectorAll('a')].filter((a) =>
      a.getAttribute('href')?.startsWith('/financeiro'),
    )
    expect(todos.map((a) => a.getAttribute('href'))).toEqual(['/financeiro'])
  })

  /*
   * Quem tem papel que já alcança o Cadastro (RH, C-Level) E a função vê o
   * Cadastro nos dois lugares. O `active` do NavLink compara só o pathname: sem
   * o cálculo manual, os DOIS itens acenderiam a barrinha.
   */
  it('só um dos dois itens do mesmo módulo fica marcado como atual', () => {
    // `role` é o do PAPEL mesmo com o acesso ativo: a sidebar fica fora do
    // AcessoProvider justamente para o menu não encolher.
    visao.role = 'cfo'
    visao.realRole = 'cfo'
    visao.funcao = 'financeiro'
    visao.modulo = { id: 'cadastro' }
    visao.acesso = 'financeiro'
    const container = montar('/cadastro?acesso=financeiro')
    const ativos = [...container.querySelectorAll('a.active')]
    expect(ativos).toHaveLength(1)
    expect(ativos[0].getAttribute('href')).toBe('/cadastro?acesso=financeiro')
    visao.modulo = null
    visao.acesso = null
  })

  it('sem o acesso na URL, quem fica marcado é o item do papel', () => {
    visao.role = 'colaborador'
    visao.realRole = 'colaborador'
    visao.funcao = 'financeiro'
    visao.modulo = { id: 'financeiro' }
    visao.acesso = null
    const container = montar('/financeiro')
    const ativos = [...container.querySelectorAll('a.active')]
    expect(ativos).toHaveLength(1)
    expect(ativos[0].getAttribute('href')).toBe('/financeiro')
    visao.modulo = null
  })

  it('quem não tem função não vê a seção', () => {
    visao.role = 'colaborador'
    visao.realRole = 'colaborador'
    visao.funcao = null
    const container = montar()
    expect(secaoAdicional(container)).toHaveLength(0)
    expect(screen.queryByText('Acesso adicional')).toBeNull()
  })

  it('o título aparece uma vez só', () => {
    visao.role = 'colaborador'
    visao.realRole = 'colaborador'
    visao.funcao = 'financeiro'
    const container = montar()
    const titulos = [...container.querySelectorAll('.grp')].filter(
      (g) => g.textContent === 'Acesso adicional',
    )
    expect(titulos).toHaveLength(1)
  })

  /*
   * O CFO VÊ OS MÓDULOS DA FUNÇÃO DELE QUE AINDA APARECEM NO MENU: Financeiro e
   * Folgas. Cadastro fica de fora porque não é módulo da função dele — o link
   * cairia em "Acesso restrito".
   *
   * DESTAQUES SAIU DA LISTA em 11/10/2026, e não porque o acesso dele mudou: o
   * módulo continua em `funcoes`, e é de lá que as abas novas de Folgas tiram o
   * gate. O que mudou é que as abas moram DENTRO de Folgas — um segundo item
   * apontando para a mesma tela faria os dois acenderem a barrinha de "atual",
   * que é o defeito que `marcar()` existe para evitar.
   */
  it('o CFO vê os módulos da função dele que estão no menu, com o nome do acesso', () => {
    visao.role = 'colaborador'
    visao.realRole = 'colaborador'
    visao.funcao = 'aprovador_financeiro'
    const container = montar()
    const links = secaoAdicional(container)
    expect(links.map((a) => a.textContent)).toEqual([
      'Financeiro (CFO)',
      'Folgas & recessos (CFO)',
    ])
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/financeiro?acesso=aprovador_financeiro',
      '/folgas?acesso=aprovador_financeiro',
    ])
  })

  /*
   * O CRO continua com o acesso dele — o item Financeiro do papel já soma as
   * abas da função, e o aviso do Início leva `?acesso=` —, só não ganha a seção.
   */
  it('o CRO não vê a seção', () => {
    visao.role = 'colaborador'
    visao.realRole = 'colaborador'
    visao.funcao = 'aprovador_cro'
    const container = montar()
    expect(screen.queryByText('Acesso adicional')).toBeNull()
    expect(secaoAdicional(container)).toHaveLength(0)
    const comAcesso = [...container.querySelectorAll('a')].filter((a) =>
      a.getAttribute('href')?.includes('?acesso='),
    )
    expect(comAcesso).toHaveLength(0)
  })

  it('o RH não vê a seção — o Cadastro dele já está no menu do papel', () => {
    visao.role = 'rh'
    visao.realRole = 'rh'
    visao.funcao = null
    const container = montar()
    expect(screen.queryByText('Acesso adicional')).toBeNull()
    expect(secaoAdicional(container)).toHaveLength(0)
  })
})

/*
 * O SELETOR "VER COMO" SOME PARA QUEM TEM FUNÇÃO.
 *
 * Era ele que fazia o acesso ser um modo — e clicar nele apagava 18 dos 20
 * módulos da lateral. Quem tem função passa a alcançar o que a função concede
 * pela seção acima, sem trocar de visão e sem sair do próprio papel.
 */
describe('o seletor "Ver como"', () => {
  it('some para quem tem função — o acesso dela vive na sidebar agora', async () => {
    const { ViewAsSwitcher } = await import('../ViewAsSwitcher')
    visao.role = 'colaborador'
    visao.realRole = 'colaborador'
    visao.funcao = 'financeiro'
    const { container } = render(<ViewAsSwitcher />)
    expect(container.querySelector('.view-as')).toBeNull()
  })

  it('continua de pé para o RH, que o usa para conferir o que concedeu', async () => {
    const { ViewAsSwitcher } = await import('../ViewAsSwitcher')
    visao.role = 'rh'
    visao.realRole = 'rh'
    visao.funcao = null
    const { container } = render(<ViewAsSwitcher />)
    expect(container.querySelector('.view-as')).not.toBeNull()
  })
})
