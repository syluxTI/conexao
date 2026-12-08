import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { Field } from '../Field'
import { Select } from '../Select'

/**
 * A LISTA SUSPENSA DO PORTAL.
 *
 * O dropdown de um `<select>` nativo é desenhado pelo sistema operacional:
 * `border-radius`, `box-shadow` e cor de fundo não chegam nele. Um formulário
 * inteiro no estilo do portal abria, ao clicar, uma caixa cinza do Windows.
 *
 * O que estes testes seguram é o ARRANJO que resolve isso sem perder nada:
 * a lista bonita é para o mouse, e o `<select>` nativo CONTINUA no DOM — é ele
 * que tem o `id` do `<label>`, que o teclado e o leitor de tela usam, e que
 * sustenta os testes das telas que já existiam. Se alguém trocá-lo por `<div>`
 * um dia, dezenas de testes de formulário caem junto — e aqui fica vermelho
 * primeiro, dizendo por quê.
 */

const CORES = [
  { valor: 'azul', label: 'Azul' },
  { valor: 'verde', label: 'Verde' },
]

/** Mais opções do que a lista comporta na altura máxima — ela rola. */
const MUITAS = Array.from({ length: 30 }, (_, i) => ({
  valor: `p${i}`,
  label: `Pessoa ${i}`,
}))

/** O componente é controlado; o estado mora em quem o usa. */
function Campo({ inicial = '', aoTrocar }: { inicial?: string; aoTrocar?: (v: string) => void }) {
  const [cor, setCor] = useState(inicial)
  return (
    <Field label="Cor" htmlFor="cor">
      <Select
        id="cor"
        value={cor}
        onChange={(v) => {
          setCor(v)
          aoTrocar?.(v)
        }}
        opcoes={CORES}
        placeholder="Selecione…"
      />
    </Field>
  )
}

function CampoLongo() {
  const [quem, setQuem] = useState('')
  return (
    <Field label="Pessoa" htmlFor="pessoa">
      <Select id="pessoa" value={quem} onChange={setQuem} opcoes={MUITAS} placeholder="Selecione…" />
    </Field>
  )
}

describe('o controle nativo continua sendo o campo', () => {
  it('o `<label>` aponta para um `<select>` de verdade', () => {
    render(<Campo />)
    expect(screen.getByLabelText('Cor').tagName).toBe('SELECT')
  })

  it('o nativo leva as opções — é quem o teclado e o leitor de tela usam', () => {
    render(<Campo />)
    const nativo = screen.getByLabelText('Cor')
    expect(nativo).toHaveValue('')
    expect(screen.getByRole('option', { name: 'Azul' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Verde' })).toBeInTheDocument()
  })

  it('mexer no nativo avisa quem controla o campo', () => {
    const aoTrocar = vi.fn()
    render(<Campo aoTrocar={aoTrocar} />)
    fireEvent.change(screen.getByLabelText('Cor'), { target: { value: 'verde' } })
    expect(aoTrocar).toHaveBeenCalledWith('verde')
  })
})

describe('a lista bonita, para o mouse', () => {
  it('fica fechada até alguém clicar', () => {
    const { container } = render(<Campo />)
    expect(container.querySelector('.dd-gatilho')).toBeTruthy()
    expect(document.querySelector('.dd-menu')).toBeNull()
  })

  it('abre ao clicar no gatilho e mostra as opções', () => {
    const { container } = render(<Campo />)
    fireEvent.click(container.querySelector('.dd-gatilho') as HTMLElement)
    const menu = document.querySelector('.dd-menu')
    expect(menu).toBeTruthy()
    expect(menu?.textContent).toContain('Azul')
    expect(menu?.textContent).toContain('Verde')
  })

  it('escolher uma opção fecha a lista e grava o valor no nativo', () => {
    const { container } = render(<Campo />)
    fireEvent.click(container.querySelector('.dd-gatilho') as HTMLElement)
    const verde = [...document.querySelectorAll('.dd-opcao')].find(
      (b) => b.textContent === 'Verde',
    ) as HTMLElement
    fireEvent.click(verde)
    expect(document.querySelector('.dd-menu')).toBeNull()
    expect(screen.getByLabelText('Cor')).toHaveValue('verde')
  })

  it('o gatilho mostra o rótulo do escolhido, e o placeholder quando não há', () => {
    const { container } = render(<Campo inicial="azul" />)
    expect(container.querySelector('.dd-gatilho')?.textContent).toContain('Azul')
    fireEvent.change(screen.getByLabelText('Cor'), { target: { value: '' } })
    expect(container.querySelector('.dd-gatilho')?.textContent).toContain('Selecione…')
  })

  it('a lista e o gatilho são presentacionais: `aria-hidden`, fora da tabulação', () => {
    // Sem isso, o leitor de tela anunciaria cada campo duas vezes — uma pelo
    // `<select>` nativo, outra pela cópia visível.
    const { container } = render(<Campo />)
    const gatilho = container.querySelector('.dd-gatilho') as HTMLElement
    expect(gatilho).toHaveAttribute('aria-hidden', 'true')
    expect(gatilho).toHaveAttribute('tabindex', '-1')
    fireEvent.click(gatilho)
    expect(document.querySelector('.dd-menu')).toHaveAttribute('aria-hidden', 'true')
  })

  it('Escape fecha sem escolher nada', () => {
    const { container } = render(<Campo />)
    fireEvent.click(container.querySelector('.dd-gatilho') as HTMLElement)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(document.querySelector('.dd-menu')).toBeNull()
    expect(screen.getByLabelText('Cor')).toHaveValue('')
  })

  it('clicar fora fecha', () => {
    const { container } = render(<Campo />)
    fireEvent.click(container.querySelector('.dd-gatilho') as HTMLElement)
    fireEvent.mouseDown(document.body)
    expect(document.querySelector('.dd-menu')).toBeNull()
  })

  /*
   * ROLAR DENTRO DA LISTA NÃO FECHA A LISTA.
   *
   * O listener que fecha ao rolar é de CAPTURA (`addEventListener(..., true)`),
   * e captura pega o `scroll` de qualquer descendente — inclusive o da própria
   * lista. O `<select>` de colaborador tem o cadastro inteiro: a lista abria
   * com barra de rolagem e fechava no primeiro giro da rodinha, o que fazia
   * parecer que ela não rolava.
   */
  it('rolar dentro da lista não fecha ela', () => {
    const { container } = render(<CampoLongo />)
    fireEvent.click(container.querySelector('.dd-gatilho') as HTMLElement)
    const menu = document.querySelector('.dd-menu') as HTMLElement
    fireEvent.scroll(menu)
    expect(document.querySelector('.dd-menu')).toBeTruthy()
  })

  it('rolar a PÁGINA fecha — a posição foi medida na abertura', () => {
    // O outro lado da regra: a lista é `fixed` e ficaria parada no ar, longe do
    // campo a que pertence.
    const { container } = render(<CampoLongo />)
    fireEvent.click(container.querySelector('.dd-gatilho') as HTMLElement)
    fireEvent.scroll(document)
    expect(document.querySelector('.dd-menu')).toBeNull()
  })

  /*
   * ONDE A LISTA CABE.
   *
   * Ela é `fixed`: o que não couber na janela fica INALCANÇÁVEL, porque não há
   * rolagem de página que chegue lá. Com o campo perto do rodapé, abrir para
   * baixo deixava a lista pela metade — e a metade de fora era a que a rolagem
   * por dentro deveria alcançar.
   */
  // A janela forjada é GLOBAL: sem devolvê-la, o teste seguinte mediria o
  // espaço livre de uma tela que não existe mais.
  const JANELA = window.innerHeight
  afterEach(() => {
    window.innerHeight = JANELA
  })

  /** `altura` é a da JANELA — jsdom abre em 768, e a apertada é outro caso. */
  function abrirCom(rect: Partial<DOMRect>, altura = 768) {
    window.innerHeight = altura
    const { container } = render(<CampoLongo />)
    const gatilho = container.querySelector('.dd-gatilho') as HTMLElement
    // jsdom devolve tudo zero em `getBoundingClientRect`; sem forjar a medida,
    // não há como exercitar a decisão.
    gatilho.getBoundingClientRect = () =>
      ({ top: 0, bottom: 0, left: 0, width: 240, ...rect }) as DOMRect
    fireEvent.click(gatilho)
    return document.querySelector('.dd-menu') as HTMLElement
  }

  it('campo com folga embaixo: a lista abre para baixo', () => {
    // Janela de 768px no jsdom; o campo termina em 100px.
    const menu = abrirCom({ top: 70, bottom: 100 })
    expect(menu.style.top).toBe('106px')
    expect(menu.style.bottom).toBe('')
  })

  it('campo perto do rodapé: a lista abre para CIMA, e não fora da tela', () => {
    const menu = abrirCom({ top: 700, bottom: 730 })
    expect(menu.style.top).toBe('')
    // Ancorada pelo `bottom`, acima do campo: 768 - 700 + 6.
    expect(menu.style.bottom).toBe('74px')
  })

  it('a altura máxima é o espaço livre, não um número fixo', () => {
    // Janela de 400px, campo terminando em 150: sobram 232px embaixo (e só 102
    // em cima, então é para baixo mesmo). 232 é menos que o teto de 264 — e é
    // o 232 que vale, senão a lista passaria da borda da janela.
    const menu = abrirCom({ top: 120, bottom: 150 }, 400)
    expect(menu.style.maxHeight).toBe('232px')
  })

  it('não encolhe abaixo de um piso utilizável', () => {
    // Janela apertada dos DOIS lados (62px embaixo, 72 em cima): uma lista de
    // 62px não serve para nada. Ela passa um pouco da borda e rola por dentro,
    // que é melhor do que caber e não mostrar nada.
    const menu = abrirCom({ top: 90, bottom: 120 }, 200)
    expect(menu.style.maxHeight).toBe('120px')
  })

  /*
   * A lista vai para o `document.body` (portal) e em `position: fixed`, e é o
   * detalhe que faz ela existir: o card do formulário e o da tabela rolam por
   * dentro, e `overflow` recortaria um menu `absolute`. Mesmo motivo do menu de
   * situação da rescisão no Financeiro.
   */
  it('a lista nasce fora do campo, no corpo da página', () => {
    const { container } = render(<Campo />)
    fireEvent.click(container.querySelector('.dd-gatilho') as HTMLElement)
    const menu = document.querySelector('.dd-menu') as HTMLElement
    expect(container.contains(menu)).toBe(false)
    expect(menu.parentElement).toBe(document.body)
  })
})

/*
 * DENTRO DE UM MODAL, A LISTA SOBE ACIMA DELE.
 *
 * O menu vai para o `document.body` com z-index ABAIXO do modal, de propósito:
 * na página, um modal que se abre por cima precisa cobrir a lista. Dentro do
 * modal a conta se inverte — a lista é DO modal, e abaixo dele ela abria
 * escondida atrás do diálogo (o "Estado na entrega" do Controle de
 * equipamentos). O componente marca o menu, e o CSS dá a ele o andar de cima —
 * a metade do CSS é conferida em `select-acima-do-modal.test.ts`.
 */
describe('a lista dentro de um modal', () => {
  it('dentro de um modal, o menu é marcado para ficar acima dele', () => {
    const { container } = render(
      <div className="modal open">
        <Campo />
      </div>,
    )
    fireEvent.click(container.querySelector('.dd-gatilho') as HTMLElement)
    expect(document.querySelector('.dd-menu')?.classList.contains('dd-menu-em-modal')).toBe(true)
  })

  it('fora de modal, o menu segue abaixo dele', () => {
    const { container } = render(<Campo />)
    fireEvent.click(container.querySelector('.dd-gatilho') as HTMLElement)
    expect(document.querySelector('.dd-menu')?.classList.contains('dd-menu-em-modal')).toBe(false)
  })

})

/*
 * A PESQUISA DENTRO DA LISTA.
 *
 * Com o cadastro inteiro num campo só, rolar 120 nomes com a rodinha é o que
 * havia — e o `<select>` nativo já deixa digitar para achar, mas só o nativo,
 * que o mouse nunca vê. O campo de pesquisa é da lista bonita, então ele
 * filtra o que o MOUSE vê: o nativo continua levando todas as opções, porque é
 * dele que o teclado e o leitor de tela vivem.
 */
const PESSOAS = [
  { valor: 'u-ana', label: 'Ana Prado' },
  { valor: 'u-bruno', label: 'Bruno Lima' },
  { valor: 'u-ines', label: 'Inês Gonçalves' },
]

function CampoComBusca({ aoTrocar }: { aoTrocar?: (v: string) => void }) {
  const [quem, setQuem] = useState('')
  return (
    <Field label="Colaborador" htmlFor="quem">
      <Select
        id="quem"
        value={quem}
        onChange={(v) => {
          setQuem(v)
          aoTrocar?.(v)
        }}
        opcoes={PESSOAS}
        placeholder="Escolha…"
        buscavel
        placeholderDaBusca="Pesquisar pelo nome…"
        vazioDaBusca="Nenhum colaborador com esse nome."
      />
    </Field>
  )
}

function abrirComBusca(aoTrocar?: (v: string) => void) {
  const tela = render(<CampoComBusca aoTrocar={aoTrocar} />)
  fireEvent.click(tela.container.querySelector('.dd-gatilho') as HTMLElement)
  return screen.getByPlaceholderText('Pesquisar pelo nome…')
}

/** Os nomes que a lista bonita está mostrando, na ordem. */
function naLista() {
  return [...document.querySelectorAll('.dd-opcao')].map((b) => b.textContent)
}

describe('a pesquisa dentro da lista', () => {
  it('só existe quando o campo pede: sem `buscavel` a lista não tem pesquisa', () => {
    const { container } = render(<Campo />)
    fireEvent.click(container.querySelector('.dd-gatilho') as HTMLElement)
    expect(document.querySelector('.dd-busca')).toBeNull()
  })

  it('abre com a pesquisa em branco e a lista inteira', () => {
    const busca = abrirComBusca()
    expect(busca).toHaveValue('')
    expect(naLista()).toEqual(['Escolha…', 'Ana Prado', 'Bruno Lima', 'Inês Gonçalves'])
  })

  it('digitar filtra os nomes da lista', () => {
    const busca = abrirComBusca()
    fireEvent.change(busca, { target: { value: 'bru' } })
    expect(naLista()).toEqual(['Bruno Lima'])
  })

  it('a pesquisa ignora acento e caixa — quem digita no teclado não acentua', () => {
    const busca = abrirComBusca()
    fireEvent.change(busca, { target: { value: 'INES GONCALVES' } })
    expect(naLista()).toEqual(['Inês Gonçalves'])
  })

  it('filtrando, o "Escolha…" sai da lista: ele não é um nome', () => {
    const busca = abrirComBusca()
    fireEvent.change(busca, { target: { value: 'a' } })
    expect(naLista()).not.toContain('Escolha…')
  })

  it('nome que não existe mostra o aviso, e nenhuma opção', () => {
    const busca = abrirComBusca()
    fireEvent.change(busca, { target: { value: 'zzz' } })
    expect(naLista()).toEqual([])
    expect(screen.getByText('Nenhum colaborador com esse nome.')).toBeInTheDocument()
  })

  it('Enter escolhe o primeiro da lista filtrada e fecha', () => {
    const aoTrocar = vi.fn()
    const busca = abrirComBusca(aoTrocar)
    fireEvent.change(busca, { target: { value: 'lima' } })
    fireEvent.keyDown(busca, { key: 'Enter' })
    expect(aoTrocar).toHaveBeenCalledWith('u-bruno')
    expect(document.querySelector('.dd-menu')).toBeNull()
    expect(screen.getByLabelText('Colaborador')).toHaveValue('u-bruno')
  })

  it('Enter sem nenhum resultado não escolhe nada e mantém a lista aberta', () => {
    const aoTrocar = vi.fn()
    const busca = abrirComBusca(aoTrocar)
    fireEvent.change(busca, { target: { value: 'zzz' } })
    fireEvent.keyDown(busca, { key: 'Enter' })
    expect(aoTrocar).not.toHaveBeenCalled()
    expect(document.querySelector('.dd-menu')).toBeTruthy()
  })

  it('clicar no campo de pesquisa não fecha a lista', () => {
    const busca = abrirComBusca()
    fireEvent.mouseDown(busca)
    expect(document.querySelector('.dd-menu')).toBeTruthy()
  })

  it('reabrir começa de novo: a pesquisa anterior não fica guardada', () => {
    const { container } = render(<CampoComBusca />)
    const gatilho = container.querySelector('.dd-gatilho') as HTMLElement
    fireEvent.click(gatilho)
    fireEvent.change(screen.getByPlaceholderText('Pesquisar pelo nome…'), {
      target: { value: 'bru' },
    })
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(gatilho)
    expect(screen.getByPlaceholderText('Pesquisar pelo nome…')).toHaveValue('')
    expect(naLista()).toHaveLength(PESSOAS.length + 1)
  })

  it('o nativo continua com TODAS as opções mesmo com a lista filtrada', () => {
    const busca = abrirComBusca()
    fireEvent.change(busca, { target: { value: 'bru' } })
    const nativo = screen.getByLabelText('Colaborador')
    expect(within(nativo).getAllByRole('option')).toHaveLength(PESSOAS.length + 1)
  })
})
