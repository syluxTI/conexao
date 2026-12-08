import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { modelo } from './modeloDeTeste'

/**
 * O MODAL DE NOMES DOS GRÁFICOS.
 *
 * O que existia aqui era um tooltip revelado por `:hover`, em CSS puro — a
 * página do People é uma string de HTML injetada de uma vez, e não havia
 * componente por fatia onde pendurar um handler.
 *
 * Ele nunca funcionou em produção, e não por falta de CSS: a regra
 * `.pa-lg-tip:hover` está no bundle publicado. `:hover` é que não existe em
 * toque, e é no tablet e no celular que a liderança abre o relatório. O mesmo
 * valia para o `<title>` nativo do SVG.
 *
 * O caminho novo é clique + modal, resolvido por DELEGAÇÃO num contêiner só.
 * Estes testes cobrem justamente a emenda que o teste de markup não alcança:
 * do evento até os nomes na tela.
 */

const { apiFetch, dados } = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  dados: { papel: 'rh' as string },
}))

vi.mock('../../../shared/services/api', () => ({ apiFetch }))

vi.mock('../../auth/useAuth', () => ({
  useAuth: () => ({ role: dados.papel, realRole: dados.papel, funcao: null, session: null }),
}))

const { default: PeoplePage } = await import('../pages/PeoplePage')

/** Abre a página já carregada e devolve o escopo do modal. */
async function abrir() {
  render(<PeoplePage />)
  // O card de "Liderança do quadro" é o que o modelo de teste preenche.
  await screen.findByRole('button', { name: /Líderes/ })
  return within(screen.getByRole('dialog'))
}

describe('modal de quem está na fatia', () => {
  beforeEach(() => {
    dados.papel = 'rh'
    apiFetch.mockReset()
    apiFetch.mockResolvedValue({ modelo: modelo() })
  })

  it('não mostra nome nenhum antes do clique', async () => {
    const dialogo = await abrir()
    // Os nomes ESTÃO no documento — vão no markup, escondidos, para o modal
    // ler. O que não pode é estarem no modal, que é o que a pessoa vê.
    expect(dialogo.queryByText('Ana Prado')).toBeNull()
  })

  it('abre com os nomes ao clicar no item da legenda', async () => {
    const dialogo = await abrir()
    fireEvent.click(screen.getByRole('button', { name: /Líderes/ }))
    for (const nome of ['Ana Prado', 'Bruno Lima', 'Carla Dias']) {
      expect(dialogo.getByText(nome)).toBeInTheDocument()
    }
  })

  it('diz de quem é a lista e quantas pessoas são', async () => {
    const dialogo = await abrir()
    fireEvent.click(screen.getByRole('button', { name: /Líderes/ }))
    expect(dialogo.getByRole('heading', { name: 'Líderes' })).toBeInTheDocument()
    expect(dialogo.getByText('3 pessoas')).toBeInTheDocument()
  })

  /**
   * A FATIA do donut, e não o item da legenda.
   *
   * Pelo papel não dá para distinguir os dois: o `<title>` da fatia começa com
   * o mesmo "Líderes (3)" do texto do botão, e um `getByRole` com esse nome
   * devolveria o botão — foi o que fez este teste passar medindo a legenda.
   *
   * A TAG varia: `path` na rosca de várias fatias e `circle` quando uma opção
   * leva 100% — o caso deste modelo, de três líderes e nenhum liderado. O anel
   * existe porque arco de 100% começa e termina no mesmo ponto e o SVG não o
   * desenha (ver `donutSVG`), e o alvo de clique foi junto: a delegação procura
   * `[data-pa-grupo]`, não a tag.
   */
  function fatiaDoDonut(container: HTMLElement) {
    const fatia = container.querySelector('path[data-pa-grupo], circle[data-pa-grupo]')
    if (fatia == null) throw new Error('a fatia do donut não virou alvo de clique')
    return fatia
  }

  it('abre também pela fatia do donut, que não é um botão de verdade', async () => {
    // A fatia tem role="button" sem ser <button>: quem a faz responder ao
    // clique é a delegação no contêiner, o mesmo handler da legenda.
    const { container } = render(<PeoplePage />)
    await screen.findByRole('button', { name: /Líderes/ })
    fireEvent.click(fatiaDoDonut(container))
    const dialogo = within(screen.getByRole('dialog'))
    expect(dialogo.getByText('Ana Prado')).toBeInTheDocument()
  })

  it('a fatia do donut também abre pelo Enter', async () => {
    // Ela não é <button>, então o navegador não converte a tecla em clique —
    // sem o `onKeyDown` do contêiner, o donut ficaria fora do alcance de quem
    // não usa mouse.
    const { container } = render(<PeoplePage />)
    await screen.findByRole('button', { name: /Líderes/ })
    fireEvent.keyDown(fatiaDoDonut(container), { key: 'Enter' })
    const dialogo = within(screen.getByRole('dialog'))
    expect(dialogo.getByText('Ana Prado')).toBeInTheDocument()
  })

  it('fecha e esquece a lista, para o próximo clique não herdar a anterior', async () => {
    const dialogo = await abrir()
    fireEvent.click(screen.getByRole('button', { name: /Líderes/ }))
    expect(dialogo.getByText('Ana Prado')).toBeInTheDocument()
    fireEvent.click(dialogo.getByRole('button', { name: 'Fechar' }))
    expect(dialogo.queryByText('Ana Prado')).toBeNull()
  })

  it('clicar no meio do card, fora de um grupo, não abre nada', async () => {
    const dialogo = await abrir()
    fireEvent.click(screen.getByText('Liderança do quadro'))
    expect(dialogo.queryByText('Ana Prado')).toBeNull()
  })

  it('a barra de "Vagas abertas por etapa" abre o cargo das vagas, e não fala em pessoas', async () => {
    // Mesmo gancho dos gráficos de gente, com outro vocabulário: o que está na
    // lista é a vaga (pelo cargo), e o modal não pode anunciar "2 pessoas".
    apiFetch.mockResolvedValue({
      modelo: modelo({
        vagasAbertas: 2,
        etapaItems: [{ label: 'Triagem', value: 2, pessoas: ['Analista de Dados', 'Designer'] }],
      }),
    })
    render(<PeoplePage />)
    const barra = await screen.findByRole('button', { name: /Triagem/ })
    expect(barra).toHaveAttribute('title', 'Triagem (2) — toque para ver as vagas')
    fireEvent.click(barra)
    const dialogo = within(screen.getByRole('dialog'))
    expect(dialogo.getByRole('heading', { name: 'Triagem' })).toBeInTheDocument()
    expect(dialogo.getByText('2 vagas')).toBeInTheDocument()
    expect(dialogo.getByText('Analista de Dados')).toBeInTheDocument()
    expect(dialogo.getByText('Designer')).toBeInTheDocument()
    expect(dialogo.queryByText(/pessoas/)).toBeNull()
  })

  it('o gráfico que não conta gente não vira botão', async () => {
    // Composição por setor sem `pessoas`: cursor de mãozinha e anúncio de
    // "botão" num alvo que não abre nada é promessa falsa.
    apiFetch.mockResolvedValue({
      modelo: modelo({ setItems: [{ label: 'Comercial', value: 4 }], leadItems: [] }),
    })
    render(<PeoplePage />)
    expect(await screen.findByText(/Comercial \(4\)/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Comercial/ })).toBeNull()
  })
})
