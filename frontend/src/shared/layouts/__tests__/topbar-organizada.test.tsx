import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

/**
 * A BARRA DE CIMA CABE NA TELA — em qualquer largura.
 *
 * O QUE QUEBRAVA: a barra é `flex` de altura fixa e era a única parte da tela
 * sem limite de largura. Para o RH ela carregava SETE botões de "Ver como"
 * (quatro papéis + três funções) numa fileira `nowrap`, mais a pílula de
 * acesso, mais o nome com a classificação, mais o "Sair". Num notebook de
 * 1366px isso não cabe, e o que não cabe num flex não quebra linha: vaza para
 * fora e empurra a página inteira para o lado.
 *
 * O DESENHO QUE FICOU, e é o que estes testes prendem:
 *
 *   • UM BLOCO SÓ à direita, e ele não encolhe. O ☰ fica sozinho à esquerda e
 *     mais nada anda solto na barra: é o que garante que o "Sair" não tenha
 *     como ser empurrado para fora da tela.
 *   • O "Ver como" tem DUAS FORMAS — pílulas lado a lado onde cabem, lista
 *     suspensa onde não. Sete botões em fileira `nowrap` eram o que vazava, e
 *     o CSS antigo "resolvia" escondendo o seletor inteiro no celular.
 *   • Ícone sem rótulo continua tendo NOME: no celular o CSS esconde a palavra
 *     "Sair", e sem `aria-label` o botão viraria um botão sem nome.
 */

const { quem, rota } = vi.hoisted(() => ({
  quem: {
    role: 'rh' as string | null,
    realRole: 'rh' as string | null,
    funcao: null as string | null,
    viewAsRole: null as string | null,
  },
  rota: {
    modulo: null as { path: string; label: string } | null,
    acesso: null as string | null,
  },
}))

const setViewAs = vi.fn()

vi.mock('../../../modules/auth/useAuth', () => ({
  useAuth: () => ({
    profile: { nome: 'Anderson Lucas' },
    session: { user: { id: 'u1', email: 'a@b.c' } },
    role: quem.role,
    realRole: quem.realRole,
    funcao: quem.funcao,
    viewAsRole: quem.viewAsRole,
    setViewAs,
    signOut: vi.fn(),
  }),
}))

vi.mock('../../../modules/auth/useVisaoDaRota', () => ({
  PARAM_ACESSO: 'acesso',
  useVisaoDaRota: () => ({ modulo: rota.modulo, acesso: rota.acesso, visao: quem.role }),
}))

const { Topbar } = await import('../Topbar')
const { ViewAsSwitcher } = await import('../ViewAsSwitcher')

function montarBarra(rotaAtual = '/') {
  return render(
    <MemoryRouter initialEntries={[rotaAtual]}>
      <Topbar menuAberto={false} aoAlternarMenu={vi.fn()} />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  quem.role = 'rh'
  quem.realRole = 'rh'
  quem.funcao = null
  quem.viewAsRole = null
  rota.modulo = null
  rota.acesso = null
  setViewAs.mockClear()
})

describe('as zonas da barra de cima', () => {
  it('só o ☰ e o bloco da direita — nada anda solto na barra', () => {
    const { container } = montarBarra()
    const barra = container.querySelector('.topbar') as HTMLElement

    expect(barra.querySelector(':scope > .tb-menu')).not.toBeNull()
    expect(barra.querySelector(':scope > .tb-dir')).not.toBeNull()
    // Dois filhos, e mais nada. Cada elemento solto na barra é uma largura a
    // mais disputando os mesmos 60px de altura.
    expect([...barra.children].filter((el) => !el.classList.contains('pp-fio'))).toHaveLength(2)
  })

  it('o nome, a classificação e o Sair moram todos no bloco da direita', () => {
    const { container } = montarBarra()
    const direita = container.querySelector('.tb-dir') as HTMLElement

    expect(direita.querySelector('.user')).not.toBeNull()
    expect(direita.querySelector('.un span')?.textContent).toBe('RH')
    expect(direita.querySelector('.tb-btn')?.getAttribute('aria-label')).toBe('Sair')
  })

  it('o Sair tem nome mesmo quando o celular esconde a palavra', () => {
    montarBarra()
    expect(screen.getByRole('button', { name: 'Sair' })).toBeTruthy()
  })
})

/*
 * A PÍLULA DO ACESSO é o único aviso de sob qual acesso a tela abriu — a
 * migalha, que trazia o mesmo num selo, saiu da barra. Por isso o nome do
 * acesso fica FORA da frase: na barra apertada o CSS esconde "Você está como"
 * e precisa sobrar "CFO". Escondendo o `<span>` inteiro, como o CSS fazia,
 * sobrava um olho amarelo sem dizer de que acesso se tratava — e no telefone
 * não há `title` que se leia.
 */
describe('a pílula do acesso', () => {
  it('põe o nome do acesso fora da frase, que é o que o celular esconde', () => {
    rota.modulo = { path: '/financeiro', label: 'Financeiro' }
    rota.acesso = 'aprovador_financeiro'
    const { container } = montarBarra('/financeiro')
    const pilula = container.querySelector('.view-as-pill') as HTMLElement

    expect(pilula.querySelector('.vp-frase')?.textContent).toBe('Você está como')
    expect(pilula.querySelector('b')?.textContent).toBe('CFO')
    expect(pilula.querySelector('.vp-frase b')).toBeNull()
  })

  it('a saída do acesso é um link para o módulo sem a query', () => {
    rota.modulo = { path: '/financeiro', label: 'Financeiro' }
    rota.acesso = 'aprovador_financeiro'
    const { container } = montarBarra('/financeiro?acesso=aprovador_financeiro')
    const saida = container.querySelector('.view-as-pill a') as HTMLAnchorElement
    expect(saida.getAttribute('href')).toBe('/financeiro')
  })

  it('sem acesso na rota, não há pílula', () => {
    const { container } = montarBarra()
    expect(container.querySelector('.view-as-pill')).toBeNull()
  })
})

/**
 * O jsdom não implementa `matchMedia`, e `useTelaEstreita` então devolve
 * `false` — tela larga, que é o padrão certo. Estes testes dizem a largura
 * explicitamente, porque é ela que escolhe a FORMA do seletor.
 */
function janela(estreita: boolean) {
  window.matchMedia = ((consulta: string) => ({
    matches: estreita,
    media: consulta,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
}

describe('o seletor "Ver como" na tela larga', () => {
  it('mostra as sete visões lado a lado, em pílulas, sem nada a abrir', () => {
    janela(false)
    const { container } = render(<ViewAsSwitcher />)

    expect(container.querySelector('select')).toBeNull()
    const pilulas = [...container.querySelectorAll('.va-pilulas span')]
    expect(pilulas.map((p) => p.textContent)).toEqual([
      'Colaborador',
      'Líder',
      'RH',
      'C-Level',
      'Financeiro',
      'CFO',
      'CRO',
    ])
  })

  /*
   * A ESCOLHIDA É A MARCADA, e isto não é detalhe de implementação: borda e
   * fundo da pílula escolhida vêm de `input:checked + span` no CSS. Se o
   * estado morasse numa classe calculada em JS, a regra não teria onde pegar.
   */
  it('a visão em curso é a pílula marcada — é dela que a borda e o fundo saem', () => {
    janela(false)
    const { container } = render(<ViewAsSwitcher />)
    const marcadas = [...container.querySelectorAll<HTMLInputElement>('input:checked')]
    expect(marcadas).toHaveLength(1)
    expect(marcadas[0].value).toBe('rh')
  })

  it('o rádio fica navegável: um grupo, um `name`, e nenhum `display: none`', () => {
    janela(false)
    const { container } = render(<ViewAsSwitcher />)
    const radios = [...container.querySelectorAll<HTMLInputElement>('input[type="radio"]')]
    expect(radios).toHaveLength(7)
    expect(new Set(radios.map((r) => r.name))).toEqual(new Set(['view-as-role']))
  })

  it('clicar numa pílula troca a visão', () => {
    janela(false)
    const { container } = render(<ViewAsSwitcher />)
    const lider = container.querySelector<HTMLInputElement>('input[value="lider"]') as HTMLInputElement
    fireEvent.click(lider)
    expect(setViewAs).toHaveBeenCalledWith('lider')
  })
})

describe('o seletor "Ver como" quando a barra aperta', () => {
  it('vira a lista suspensa do portal — branca, arredondada, com sombra', () => {
    janela(true)
    const { container } = render(<ViewAsSwitcher />)

    expect(container.querySelectorAll('input[type="radio"]')).toHaveLength(0)
    expect(container.querySelector('.view-as .dd .dd-gatilho')).not.toBeNull()
  })

  it('a lista leva as mesmas sete visões, na mesma ordem', () => {
    janela(true)
    const { container } = render(<ViewAsSwitcher />)
    const campo = container.querySelector('select') as HTMLSelectElement
    expect([...campo.options].map((o) => o.textContent)).toEqual([
      'Colaborador',
      'Líder',
      'RH',
      'C-Level',
      'Financeiro',
      'CFO',
      'CRO',
    ])
  })

  it('escolher na lista troca a visão', () => {
    janela(true)
    const { container } = render(<ViewAsSwitcher />)
    const campo = container.querySelector('select') as HTMLSelectElement
    fireEvent.change(campo, { target: { value: 'lider' } })
    expect(setViewAs).toHaveBeenCalledWith('lider')
  })

  /*
   * UM CONTROLE SÓ NO DOM. As duas formas são controle de formulário: render
   * dos dois com um escondido por CSS deixaria dois controles de mesmo rótulo
   * alcançáveis pelo teclado, um deles invisível. É por isso que a forma é
   * escolhida em JS, e não com `display: none`.
   */
  it('nunca existem as duas formas ao mesmo tempo', () => {
    for (const estreita of [true, false]) {
      janela(estreita)
      const { container, unmount } = render(<ViewAsSwitcher />)
      const temLista = container.querySelector('.va-select') != null
      const temPilulas = container.querySelector('.va-pilulas') != null
      expect(temLista).not.toBe(temPilulas)
      unmount()
    }
  })
})

describe('o seletor "Ver como", nas duas formas', () => {
  it('continua sumindo para quem só tem a própria visão', () => {
    quem.role = 'colaborador'
    quem.realRole = 'colaborador'
    const { container } = render(<ViewAsSwitcher />)
    expect(container.querySelector('.view-as')).toBeNull()
  })

  /*
   * A PRÉVIA LIGADA PRECISA SE ANUNCIAR, e a classe é o que o CSS usa para
   * três coisas: pintar a pílula escolhida de amarelo, pintar o campo da lista
   * de amarelo, e deixar o seletor de pé no telefone — onde o seletor sem
   * prévia é escondido. A prévia mora no `sessionStorage` DA ABA: ligada ali,
   * este controle é a única saída, e nem recarregar resolve.
   */
  it('marca a prévia em curso nas duas formas', () => {
    quem.viewAsRole = 'lider'
    for (const estreita of [true, false]) {
      janela(estreita)
      const { container, unmount } = render(<ViewAsSwitcher />)
      expect(container.querySelector('.view-as.em-previa')).not.toBeNull()
      unmount()
    }
  })

  it('sem prévia não há marca — é o estado normal de quem só confere de vez em quando', () => {
    quem.viewAsRole = null
    const { container } = render(<ViewAsSwitcher />)
    expect(container.querySelector('.view-as')).not.toBeNull()
    expect(container.querySelector('.view-as.em-previa')).toBeNull()
  })
})
