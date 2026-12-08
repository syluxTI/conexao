import { describe, expect, it } from 'vitest'
import { barsV, dadosDePessoas, donutSVG, legend } from '../charts'
import { construirRelatorioHtml, montarSecoesHtml } from '../lib'
import { LIDERES, modelo } from './modeloDeTeste'

/**
 * Os gráficos dizem QUEM são as pessoas de cada fatia — agora por CLIQUE.
 *
 * O relatório respondia "cinco líderes" e parava aí; para saber quem, o RH ia
 * ao Cadastro filtrar cargo a cargo. A primeira resposta foi um tooltip de
 * `:hover` em CSS puro, porque a página inteira é uma string de HTML injetada
 * de uma vez e não há componente por fatia onde pendurar um handler.
 *
 * O TOOLTIP NUNCA APARECEU EM PRODUÇÃO, e não por falta de CSS — a regra
 * `.pa-lg-tip:hover` está no bundle publicado. `:hover` é que não existe em
 * toque, e é no tablet e no celular que a liderança abre o relatório. O
 * `<title>` nativo do SVG tinha o mesmo teto.
 *
 * O que ficou no lugar: cada grupo é um ALVO DE CLIQUE (`data-pa-grupo`) e os
 * nomes vão num bloco escondido dentro do mesmo card, que a página lê para
 * abrir o modal. Estes testes medem o markup; o modal em si tem teste próprio
 * em `PeoplePage.detalhe.test.tsx`.
 *
 * O MESMO markup alimenta o PDF, e é por isso que o CSS de impressão precisa
 * esconder a lista explicitamente — sem essa regra, os nomes virariam um bloco
 * solto no meio do documento impresso, que circula fora do portal.
 */

describe('legend — o item vira alvo de clique', () => {
  it('leva os nomes da fatia no bloco escondido do card', () => {
    const html = legend([{ label: 'Líderes', value: 3, pessoas: LIDERES }])
    for (const nome of LIDERES) expect(html).toContain(nome)
    expect(html).toContain('class="pa-dados" hidden')
  })

  it('é um <button>, e não um span com tabindex', () => {
    // Foco, Enter, Espaço e o anúncio de "botão" no leitor de tela saem de
    // graça do elemento certo; no span, cada um deles custava uma linha.
    const html = legend([{ label: 'Líderes', value: 3, pessoas: LIDERES }])
    expect(html).toContain('<button type="button"')
    expect(html).toContain('data-pa-grupo="Líderes"')
    expect(html).not.toContain('tabindex')
  })

  it('o item sem lista de pessoas não vira botão nem ganha bloco de dados', () => {
    // Nem todo gráfico manda gente (os de dinheiro e de vaga, por exemplo).
    // Cursor de mãozinha sobre uma fatia que não abre nada é promessa falsa.
    const html = legend([{ label: 'Comercial', value: 4 }])
    expect(html).toContain('Comercial (4)')
    expect(html).not.toContain('<button')
    expect(html).not.toContain('pa-dados')
  })

  it('leva a lista INTEIRA, sem o teto de nomes do tooltip', () => {
    // O teto de 14 existia porque a caixa de hover virava cortina por cima do
    // gráfico. O modal rola; "e mais 6" era justamente o que o RH ia buscar no
    // Cadastro.
    const muitos = Array.from({ length: 20 }, (_, i) => `Pessoa ${i + 1}`)
    const html = legend([{ label: 'Comercial', value: 20, pessoas: muitos }])

    expect(html).toContain('Pessoa 1')
    expect(html).toContain('Pessoa 20')
    expect(html).not.toMatch(/e mais \d+/)
  })

  it('escapa o nome — o Cadastro aceita texto livre', () => {
    const html = legend([{ label: 'TI', value: 1, pessoas: ['<b>Ana</b>'] }])
    expect(html).not.toContain('<b>Ana</b>')
    expect(html).toContain('&lt;b&gt;Ana&lt;/b&gt;')
  })

  it('escapa as ASPAS do rótulo, que vão dentro de um atributo', () => {
    // `esc` cuida de texto entre tags e não toca em aspas. Um setor batizado
    // "Vendas \"A\"" fecharia o atributo no meio, e o resto do markup viraria
    // atributo solto.
    const html = legend([{ label: 'Vendas "A"', value: 1, pessoas: ['Ana'] }])
    expect(html).toContain('data-pa-grupo="Vendas &quot;A&quot;"')
  })
})

describe('dadosDePessoas — o bloco escondido que o modal lê', () => {
  it('agrupa os nomes por rótulo', () => {
    const html = dadosDePessoas([
      { label: 'Líderes', pessoas: ['Ana Prado'] },
      { label: 'Liderados', pessoas: ['Bruno Lima'] },
    ])
    expect(html).toContain('<span data-pa-grupo="Líderes"><span>Ana Prado</span></span>')
    expect(html).toContain('<span data-pa-grupo="Liderados"><span>Bruno Lima</span></span>')
  })

  it('não desenha bloco nenhum quando nenhum grupo tem gente', () => {
    expect(dadosDePessoas([{ label: 'Comercial' }, { label: 'TI', pessoas: [] }])).toBe('')
  })
})

describe('donutSVG — a fatia vira alvo de clique', () => {
  it('a fatia aponta para o grupo e se anuncia como botão', () => {
    const svg = donutSVG([{ label: 'Líderes', value: 3, pessoas: LIDERES }])
    expect(svg).toContain('data-pa-grupo="Líderes"')
    expect(svg).toContain('role="button"')
    expect(svg).toContain('tabindex="0"')
  })

  it('o <title> deixou de carregar os nomes — ele viaja no SVG até o PDF', () => {
    const svg = donutSVG([{ label: 'Líderes', value: 3, pessoas: LIDERES }])
    expect(svg).toContain('<title>Líderes (3)')
    expect(svg).not.toContain('Ana Prado')
  })

  it('fatia sem pessoas não vira botão nem ganha título vazio', () => {
    const svg = donutSVG([{ label: 'Líderes', value: 3 }])
    expect(svg).not.toContain('<title>')
    expect(svg).not.toContain('role="button"')
  })
})

describe('barsV — a coluna do mês vira alvo de clique', () => {
  it('a coluna aponta para o mês e leva quem saiu no bloco do card', () => {
    const svg = barsV([{ label: 'mar/26', v: 2, pessoas: ['Ana Prado', 'Bruno Lima'] }])
    expect(svg).toContain('data-pa-grupo="mar/26"')
    expect(svg).toContain('<span>Ana Prado</span>')
    expect(svg).toContain('<span>Bruno Lima</span>')
  })

  it('o mês sem desligamento continua alcançável, e não abre modal vazio', () => {
    // A barra de valor zero não tem altura: sem uma área de toque própria, o
    // mês vazio seria o único do gráfico que não responde ao toque. Mas ele
    // não tem nomes, então também não pode virar botão.
    const svg = barsV([{ label: 'abr/26', v: 0 }])
    expect(svg).toContain('pa-hit')
    expect(svg).not.toContain('role="button"')
  })
})

describe('o relatório impresso', () => {
  it('leva os nomes no markup, mas o CSS de impressão os esconde', () => {
    // O PDF circula fora do portal. A lista está no HTML porque é a mesma
    // string da tela; quem garante que ela não vaza para o papel é esta regra.
    const html = construirRelatorioHtml(modelo())
    expect(montarSecoesHtml(modelo())).toContain('pa-dados')
    expect(html).toContain('.pa-dados{display:none}')
  })

  it('o item da legenda não sai com cara de botão no papel', () => {
    // Ele virou <button> por causa do clique na tela. Sem este reset, o PDF
    // sairia com a borda e o fundo de botão do navegador em cada legenda.
    expect(construirRelatorioHtml(modelo())).toContain('.pa-lg-det{')
  })
})
