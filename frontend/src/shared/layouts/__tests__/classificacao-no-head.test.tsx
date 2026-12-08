import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

/**
 * O CHIP DO USUÁRIO NO HEAD DIZIA "COLABORADOR" PARA O CFO.
 *
 * O RELATO: "ao logar no perfil não mostra a classificação" — o CFO, o
 * Financeiro e o CRO liam "Colaborador" ao lado do próprio nome.
 *
 * A CAUSA: o chip mostrava `VISAO_LABEL[realRole]`, e `realRole` é o PAPEL
 * (`profiles.papel`). A função específica mora em outra coluna
 * (`funcao_especifica`), e é ela que carrega a classificação de trabalho dessas
 * pessoas — todas elas são `colaborador` de papel, porque função ESPECÍFICA é
 * acesso adicional ao papel e nunca substituta (o `check` do banco nem aceita
 * 'aprovador_financeiro' na coluna `papel`).
 *
 * Então o chip estava tecnicamente correto e praticamente inútil: dizia a
 * verdade menos informativa das duas, e a pessoa não tinha onde ler o acesso
 * que de fato tem. A pílula "Você está como" não resolvia — ela só aparece
 * quando a URL traz `?acesso=`, que a sidebar deixou de escrever.
 *
 * O CONSERTO mostra OS DOIS, nessa ordem: o papel, que é quem a pessoa é no
 * portal, e a função, que é o acesso que ela exerce. Nenhum dos dois some.
 */

const { quem } = vi.hoisted(() => ({
  quem: {
    role: 'colaborador' as string | null,
    realRole: 'colaborador' as string | null,
    funcao: null as string | null,
    viewAsRole: null as string | null,
  },
}))

vi.mock('../../../modules/auth/useAuth', () => ({
  useAuth: () => ({
    profile: { nome: 'Anderson Lucas' },
    session: { user: { id: 'u1', email: 'a@b.c' } },
    role: quem.role,
    realRole: quem.realRole,
    funcao: quem.funcao,
    viewAsRole: quem.viewAsRole,
    setViewAs: vi.fn(),
    signOut: vi.fn(),
  }),
}))

vi.mock('../../../modules/auth/useVisaoDaRota', () => ({
  PARAM_ACESSO: 'acesso',
  useVisaoDaRota: () => ({ modulo: null, acesso: null, visao: quem.role }),
}))

vi.mock('../ViewAsSwitcher', () => ({ ViewAsSwitcher: () => null }))

const { Topbar } = await import('../Topbar')

function montar() {
  return render(
    <MemoryRouter>
      <Topbar menuAberto={false} aoAlternarMenu={vi.fn()} />
    </MemoryRouter>,
  )
}

/** O `<span>` de classificação, que fica sob o nome dentro do chip `.un`. */
function classificacao(container: HTMLElement): string {
  return container.querySelector('.un span')?.textContent?.trim() ?? ''
}

beforeEach(() => {
  quem.role = 'colaborador'
  quem.realRole = 'colaborador'
  quem.funcao = null
  quem.viewAsRole = null
})

describe('a classificação que o head mostra', () => {
  it('mostra a FUNÇÃO ao lado do papel — era o que faltava para o CFO', () => {
    quem.funcao = 'aprovador_financeiro'
    const { container } = montar()
    expect(classificacao(container)).toContain('CFO')
  })

  it('o papel não some: quem a pessoa é continua escrito', () => {
    quem.funcao = 'aprovador_financeiro'
    const { container } = montar()
    expect(classificacao(container)).toContain('Colaborador')
  })

  it('vale para as três funções', () => {
    for (const [funcao, rotulo] of [
      ['financeiro', 'Financeiro'],
      ['aprovador_financeiro', 'CFO'],
      ['aprovador_cro', 'CRO'],
    ] as const) {
      quem.funcao = funcao
      const { container, unmount } = montar()
      expect(classificacao(container)).toContain(rotulo)
      unmount()
    }
  })

  it('sem função, o chip continua exatamente como era', () => {
    const { container } = montar()
    expect(classificacao(container)).toBe('Colaborador')
  })

  it('o papel rh/cfo aparece sozinho, sem repetição', () => {
    quem.role = 'cfo'
    quem.realRole = 'cfo'
    const { container } = montar()
    expect(classificacao(container)).toBe('C-Level')
  })

  it('quem ainda não tem papel continua avisado', () => {
    quem.realRole = null
    const { container } = montar()
    expect(classificacao(container)).toBe('Sem papel definido')
  })

  it('o nome da pessoa continua sendo o que o chip destaca', () => {
    quem.funcao = 'aprovador_cro'
    montar()
    expect(screen.getByText('Anderson Lucas')).toBeInTheDocument()
  })

  it('em PRÉVIA o chip não ganha a função de quem confere', () => {
    /*
     * O chip diz quem a pessoa É, e a prévia não muda isso — a pílula
     * "Visualizando como" é que conta a prévia. Mas um RH que também tivesse
     * função veria aqui um acesso que, dentro da prévia, ele não está
     * exercendo: dois avisos contraditórios na mesma barra.
     */
    quem.realRole = 'rh'
    quem.funcao = 'financeiro'
    quem.viewAsRole = 'lider'
    const { container } = montar()
    expect(classificacao(container)).toBe('RH')
  })
})
