import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { construirRelatorioHtml } from '../lib'
import { TIMBRE_SVG } from '../timbre'
import { modelo } from './modeloDeTeste'
import type { AnaliseDesligamento } from '../lib'

/**
 * O RELATÓRIO EM PDF do People Analytics.
 *
 * A janela do relatório é um DOCUMENTO À PARTE: `window.open` + `document.write`
 * com a folha própria (`CSS_IMPRESSAO`), que não conhece o `index.css` do
 * portal. Isso é o que torna o PDF fácil de quebrar sem ninguém ver — ele não
 * abre na suíte, não abre no CI e só se olha quando alguém clica em "Baixar
 * PDF". O que estes testes seguram são as três coisas que, quebradas, deixam o
 * papel ILEGÍVEL em vez de feio:
 *
 *   1. a entrevista sai UMA vez (as roscas), e não duas;
 *   2. o fundo escuro é impresso de fato (`print-color-adjust`);
 *   3. os tokens do escuro valem os MESMOS do site — lidos do `index.css`.
 */

/**
 * O `index.css` lido do disco, como em `tema.test.ts`: importá-lo no Vitest
 * passa pelo Tailwind e volta como módulo, não como texto. O caminho sai do
 * diretório de execução — a suíte roda de dentro de `frontend/` (ver o aviso no
 * CLAUDE.md), e a segunda opção cobre quem a chamar da raiz.
 */
const CSS_DO_PORTAL = (() => {
  for (const caminho of ['src/index.css', 'frontend/src/index.css']) {
    try {
      return readFileSync(resolve(process.cwd(), caminho), 'utf8')
    } catch {
      /* tenta o próximo */
    }
  }
  throw new Error('index.css não encontrado a partir de ' + process.cwd())
})()

/** Os `--token: valor` declarados num bloco de regra, pelo seletor. */
function tokensDoBloco(css: string, seletor: string): Record<string, string> {
  const abre = css.indexOf(seletor + ' {')
  if (abre < 0) throw new Error(`bloco ${seletor} não encontrado`)
  const corpo = css.slice(abre, css.indexOf('\n}', abre))
  const tokens: Record<string, string> = {}
  for (const [, nome, valor] of corpo.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    tokens[nome] = valor.trim()
  }
  return tokens
}

/** Duas perguntas de escolha, para a seção da entrevista existir no relatório. */
const DESLIGAMENTOS: AnaliseDesligamento = {
  entrevistasPorMes: { '2026-09': 2 },
  respostas: [
    {
      titulo: 'Principal motivo da saída',
      opcoes: ['Remuneração', 'Liderança'],
      porMes: { '2026-09': { Remuneração: 1, Liderança: 1 } },
    },
    {
      titulo: 'O que menos gostou',
      opcoes: ['Sobrecarga', 'Comunicação'],
      porMes: { '2026-09': { Sobrecarga: 2 } },
    },
  ],
  anotacoes: [],
}

function relatorio(pergunta = '', timbre = ''): string {
  return construirRelatorioHtml(
    modelo({ mes: '2026-09', mesAtual: true, desligamentos: DESLIGAMENTOS }),
    'tudo',
    pergunta,
    timbre,
  )
}

describe('a entrevista de desligamento sai uma vez só', () => {
  it('imprime as roscas e NÃO a seção "Resumo das respostas"', () => {
    // Saíam as duas: as roscas e, embaixo, o mesmo conteúdo em barras. A
    // segunda levava metade do relatório para dizer o que a rosca já diz.
    const html = relatorio()
    expect(html).toContain('Entrevista de desligamento')
    expect(html).toContain('pa-donutrow')
    expect(html).not.toContain('Resumo das respostas')
  })

  it('não leva as barras do ranking — a classe delas nem aparece', () => {
    const html = relatorio()
    expect(html).not.toContain('pa-rr-item')
    expect(html).not.toContain('pa-rr-trk')
  })

  it('honra a pergunta isolada no seletor da tela', () => {
    // O filtro valia pela seção que saiu; agora vale nas roscas. Sem isso,
    // quem isola uma pergunta na tela recebe as 27 de volta no papel.
    const html = relatorio('2')
    expect(html).toContain('O que menos gostou')
    expect(html).not.toContain('Principal motivo da saída')
  })

  it('numera a rosca pela ordem no FORMULÁRIO, não pela posição na grade', () => {
    // Isolada, a segunda pergunta continua sendo "2." — o número é o que diz
    // qual pergunta da entrevista é aquela.
    expect(relatorio('2')).toContain('<h3>2. O que menos gostou</h3>')
  })

  it('traz todas as perguntas quando nenhuma foi escolhida', () => {
    const html = relatorio()
    expect(html).toContain('Principal motivo da saída')
    expect(html).toContain('O que menos gostou')
  })
})

describe('o papel é o tema escuro do portal', () => {
  const escuro = tokensDoBloco(CSS_DO_PORTAL, ":root[data-tema='escuro']")

  /**
   * Os tokens que a folha do PDF redeclara. São os que o relatório usa — as
   * superfícies, as linhas, os três níveis de texto e a marca — e os mesmos que
   * os SVG procuram por `var(--token, #corAntiga)`.
   */
  const ESPERADOS = [
    '--canvas',
    '--card',
    '--campo',
    '--line',
    '--line-2',
    '--ink',
    '--biz',
    '--muted',
    '--blue',
    '--navy',
    '--blue-tint-2',
    '--ok-ink',
    '--erro-ink',
    '--info-bg',
    '--info-ink',
    '--info-line',
    '--neutro-bg',
    '--neutro-line',
    '--yellow',
  ]

  it.each(ESPERADOS)('%s vale no PDF o mesmo que no site escuro', (token) => {
    /*
     * ESTE é o teste que impede a divergência silenciosa. A folha do PDF é uma
     * cópia dos tokens do `index.css`, e cópia de cor é exatamente o que
     * envelhece sem ninguém notar: alguém clareia o `--biz` no site, o papel
     * fica com o antigo, e só se descobre quando um relatório impresso volta
     * com o texto secundário apagado.
     */
    expect(escuro[token]).toBeTruthy()
    expect(relatorio()).toContain(`${token}:${escuro[token]}`)
  })

  it('manda o navegador IMPRIMIR as cores, e não descartá-las', () => {
    // Sem `print-color-adjust: exact` o Chrome joga fora fundo e imagem: o
    // texto claro, desenhado para o escuro, sairia branco no branco.
    const html = relatorio()
    expect(html).toContain('print-color-adjust:exact')
    expect(html).toContain('-webkit-print-color-adjust:exact')
  })

  it('pinta a folha inteira, sem margem branca do @page', () => {
    const html = relatorio()
    expect(html).toContain('@page{size:A4;margin:0}')
    // O fundo é da RAIZ, e o `body` fica transparente: fundo no `body` cobriria
    // o timbre, que mora justamente no fundo da raiz.
    expect(html).toContain('html{background:var(--canvas)}')
    expect(html).toContain('background:transparent')
  })

  it('não sobrou cor de papel branco cravada na folha', () => {
    /*
     * A folha antiga tinha `background:#fff` e textos `#222`/`#1f2a44`. Uma
     * dessas sobrando no escuro é um bloco invisível.
     *
     * O recorte é só do `<style>`: no CORPO esses mesmos hex continuam, como
     * segundo valor dos `var(--token, #corAntiga)` dos SVG — e é certo que
     * continuem (ver o CLAUDE.md). Eles nunca são usados aqui, porque a folha
     * declara os tokens; quem os usa é a janela que não os tiver.
     */
    const html = relatorio()
    const folha = html.slice(html.indexOf('<style>'), html.indexOf('</style>'))
    expect(folha).not.toContain('#fff')
    expect(folha).not.toContain('#222')
    expect(folha).not.toContain('#1f2a44')
    expect(folha).not.toContain('#eef1f6')
  })
})

describe('a folha é compacta e arredondada', () => {
  it('encolhe a rosca sem mexer no SVG, que é compartilhado com a tela', () => {
    // O markup do gráfico é o mesmo da tela (ver `montarSecoesHtml`); quem o
    // reduz no papel é o CSS, e o `viewBox` do SVG escala o desenho inteiro.
    expect(relatorio()).toContain('.pa-donutrow svg{width:118px;height:118px')
  })

  it('arredonda tudo: cartão, KPI, aviso, barra, legenda e fatia', () => {
    const html = relatorio()
    expect(html).toContain('.pa-card{background:var(--card);border:1px solid var(--line);border-radius:18px')
    expect(html).toContain('.pa-kpi{background:var(--card);border:1px solid var(--line);border-radius:16px')
    expect(html).toContain('.pa-bh-t{flex:1;height:9px;background:var(--blue-tint-2);border:1px solid var(--line);border-radius:999px')
    expect(html).toContain('.pa-lg i{width:10px;height:10px;border-radius:999px')
    expect(html).toContain('stroke-linejoin:round')
  })

  it('a letra do KPI e do valor da barra é MAIOR que a da folha antiga', () => {
    // A densidade veio do espaço, não do texto: as medidas de respiro
    // encolheram e as de tipo cresceram. Trocar isso de lado — letra pequena
    // para caber mais — é o erro que este teste nomeia.
    const html = relatorio()
    expect(html).toContain('.pa-kpi b{font-size:24px')
    expect(html).toContain('.pa-kpi span{font-size:12.5px')
    expect(html).toContain('.pa-bh-v{min-width:58px;text-align:right;font-size:13.5px')
  })

  it('usa a pilha de fontes do sistema — San Francisco onde existir', () => {
    expect(relatorio()).toContain("font-family:-apple-system,BlinkMacSystemFont,'SF Pro Text'")
  })

  it('continua escondendo os nomes das pessoas no papel', () => {
    // O PDF circula fora do portal: a lista está no markup porque é a mesma
    // string da tela, e quem a barra é esta regra.
    expect(relatorio()).toContain('.pa-dados{display:none}')
  })
})

/**
 * O PAPEL TIMBRADO (`timbre.ts`, gerado por `scripts/gerar-timbre.py`).
 *
 * Ele é o papel oficial da BRL em vetor, com três peças ajustadas para o fundo
 * escuro. Sair em TODAS as folhas custou duas descobertas que só aparecem
 * imprimindo de verdade, e é por isso que elas viraram teste: nenhuma delas dá
 * erro, nenhuma aparece na tela, e as duas estragam o papel em silêncio.
 */
describe('o papel timbrado', () => {
  it('vai no FUNDO DA RAIZ, ladrilhado de uma folha — é o que o repete', () => {
    /*
     * `position: fixed` foi a primeira tentativa e NÃO serve: o Chrome pinta o
     * elemento fixo uma vez só, esticado pelo documento inteiro — o timbre saía
     * na folha 1, o rodapé na última, e as do meio em branco.
     *
     * O fundo da raiz, sim, cobre todas as páginas; com um ladrilho de exatos
     * 297mm, cada folha recebe um timbre alinhado.
     */
    const html = relatorio('', TIMBRE_SVG)
    expect(html).toContain('html{background-image:url("data:image/svg+xml,')
    expect(html).toContain('background-repeat:repeat-y')
    expect(html).toContain('background-size:100% 297mm')
    expect(html).not.toContain('position:fixed')
  })

  it('não deixa o @page ganhar margem — ela recortaria o timbre fora', () => {
    /*
     * A outra descoberta: com `@page{margin:...}` o Chrome pinta o fundo da
     * raiz SÓ dentro da área de conteúdo. As duas faixas do timbre vivem
     * justamente na margem, e sumiriam — a folha sairia escura no miolo e
     * branca nas bordas.
     */
    expect(relatorio('', TIMBRE_SVG)).toContain('@page{size:A4;margin:0}')
  })

  it('reserva a faixa de cima e a tarja de baixo em TODA folha', () => {
    /*
     * Quem reserva é uma tabela: `thead` e `tfoot` vazios se repetem em cada
     * página impressa. `padding` do `body` não serve — ele vale nas pontas do
     * DOCUMENTO, não de cada folha, e da segunda página em diante o primeiro
     * cartão nasceria por cima da marca.
     */
    const html = relatorio('', TIMBRE_SVG)
    expect(html).toContain('<table class="folha">')
    expect(html).toContain('<thead><tr><td></td></tr></thead>')
    expect(html).toContain('<tfoot><tr><td></td></tr></tfoot>')
    // 31mm: a faixa amarela acaba em 27,5mm. 28mm: a tarja começa em 273 de 297.
    expect(html).toContain('.folha>thead td{height:31mm}')
    expect(html).toContain('.folha>tfoot td{height:28mm}')
  })

  it('sem timbre, a folha encolhe a reserva em vez de deixar duas tiras vazias', () => {
    // O import do timbre é dinâmico e pode falhar: o relatório sai sem o papel,
    // e aí 31mm e 28mm seriam só espaço desperdiçado.
    const html = relatorio()
    expect(html).toContain('<table class="folha sem-timbre">')
    expect(html).not.toContain('background-image')
  })

  it('escapa a aspa e a cerquilha ao levar o SVG para dentro do CSS', () => {
    /*
     * As duas quebram a regra CALADAS: a aspa fecha a string do `url()`, e a
     * cerquilha de cada cor (`#ffcc28`) vira início de fragmento e corta o
     * resto do desenho fora. O sintoma é o mesmo nos dois casos — folha sem
     * timbre nenhum, sem erro no console.
     */
    const html = relatorio('', TIMBRE_SVG)
    const uri = html.slice(html.indexOf('url("data:image/svg+xml,') + 24)
    const ate = uri.slice(0, uri.indexOf('")'))
    expect(ate).not.toContain('"')
    expect(ate).not.toContain('#')
    expect(ate).toContain('%23ffcc28')
  })

  it('é o papel inteiro, em vetor e do tamanho da folha', () => {
    expect(TIMBRE_SVG.startsWith('<svg')).toBe(true)
    expect(TIMBRE_SVG).toContain('viewBox="0 0 595.276 841.89"')
    // Texto convertido em caminho: o PDF não depende de fonte instalada.
    expect(TIMBRE_SVG).not.toContain('<text')
  })

  it('guarda as cores da marca intactas', () => {
    // O amarelo das duas faixas e o quase-preto da tarja do rodapé são o
    // timbre; recoloração que os alcance descaracteriza a marca.
    expect(TIMBRE_SVG).toContain('#ffcc28')
    expect(TIMBRE_SVG).toContain('#222629')
  })

  it('acende no escuro as duas peças que sumiriam — e só elas', () => {
    /*
     * A marca do topo vira `--ink` e a linha do CNPJ vira `--biz`. São as
     * únicas peças de tinta quase preta pousadas DIRETO no papel; as outras
     * (tarja, ícones) trazem o próprio fundo e ficam como estão.
     */
    expect(TIMBRE_SVG).toContain('fill="#e8ebf6"')
    expect(TIMBRE_SVG).toContain('fill="#b4bcd4"')
  })

  it("devolve à marca-d'água o peso de fantasma que ela tem no branco", () => {
    // #d9dbda sobre branco dá 1,1:1 e mal se vê; sobre o escuro dá quase 13:1 e
    // vira um desenho de linhas atravessando os cartões.
    expect(TIMBRE_SVG).toContain('fill="#d9dbda" fill-opacity=".14"')
  })

  it('não leva crase nem ${ — ele vive dentro de um template literal', () => {
    // O gerador aborta se levar; este teste é a rede de quem editar na mão.
    expect(TIMBRE_SVG).not.toContain('`')
    expect(TIMBRE_SVG).not.toContain('${')
  })
})
