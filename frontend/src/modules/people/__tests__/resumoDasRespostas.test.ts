import { describe, expect, it } from 'vitest'
import { cartoesDoResumo, detalheDaOpcao, ranquearRespostas, resumoDasRespostasSub } from '../lib'
import type { AnaliseDesligamento, PizzaSaida } from '../lib'

/**
 * O RESUMO DAS RESPOSTAS — o ranking ponderado da entrevista de desligamento.
 *
 * A seção lê o MESMO `AnaliseDesligamento` das pizzas, e a diferença está toda
 * na conta: a pizza distribui, o ranking ORDENA e PONDERA dentro da pergunta.
 * É essa ponderação que estes testes seguram, porque ela é a parte fácil de
 * errar — o denominador não é o número de entrevistas, é o de MARCAÇÕES, e os
 * dois só coincidem na pergunta de escolha única.
 */

function pergunta(titulo: string, opcoes: string[], porMes: PizzaSaida['porMes']): PizzaSaida {
  return { titulo, opcoes, porMes }
}

/**
 * Três entrevistas em agosto e uma em setembro.
 *
 *   P1 (escolha única)      ago: Remuneração 1, Liderança 2 · set: Liderança 1
 *   P2 (múltipla seleção)   ago: 5 marcações em 3 entrevistas
 */
function analise(): AnaliseDesligamento {
  return {
    entrevistasPorMes: { '2026-08': 3, '2026-09': 1 },
    respostas: [
      pergunta('Principal motivo da saída', ['Remuneração', 'Liderança', 'Carreira'], {
        '2026-08': { Remuneração: 1, Liderança: 2 },
        '2026-09': { Liderança: 1 },
      }),
      pergunta('O que menos gostou', ['Sobrecarga', 'Comunicação', 'Reconhecimento'], {
        '2026-08': { Sobrecarga: 3, Comunicação: 1, Reconhecimento: 1 },
      }),
    ],
    anotacoes: [],
  }
}

describe('ranquearRespostas', () => {
  it('ordena as opções da mais marcada para a menos marcada', () => {
    const [p1] = ranquearRespostas(analise(), '2026-09', 'tudo')
    expect(p1.opcoes.map((o) => o.label)).toEqual(['Liderança', 'Remuneração'])
  })

  it('pondera cada opção pelo total de marcações da própria pergunta', () => {
    const [, p2] = ranquearRespostas(analise(), '2026-09', 'tudo')
    // 5 marcações: 3 + 1 + 1. A ponderação é sobre elas, não sobre as 3 entrevistas.
    expect(p2.total).toBe(5)
    expect(p2.opcoes[0]).toMatchObject({ label: 'Sobrecarga', votos: 3, pct: 60 })
  })

  it('soma 100% dentro de cada pergunta', () => {
    for (const p of ranquearRespostas(analise(), '2026-09', 'tudo')) {
      expect(p.opcoes.reduce((s, o) => s + o.pct, 0)).toBeCloseTo(100)
    }
  })

  it('mantém a ordem do formulário entre opções empatadas', () => {
    const [, p2] = ranquearRespostas(analise(), '2026-09', 'tudo')
    // Comunicação e Reconhecimento têm 1 voto cada; Comunicação vem antes no
    // formulário, e é essa ordem que decide — não a da iteração do objeto.
    expect(p2.opcoes.slice(1).map((o) => o.label)).toEqual(['Comunicação', 'Reconhecimento'])
  })

  it('conta só as marcações dos meses dentro do período escolhido', () => {
    const [p1] = ranquearRespostas(analise(), '2026-09', 'mes')
    expect(p1.total).toBe(1)
    expect(p1.opcoes).toHaveLength(1)
    expect(p1.opcoes[0]).toMatchObject({ label: 'Liderança', votos: 1, pct: 100 })
  })

  it('deixa de fora a pergunta sem nenhuma marcação no período', () => {
    // Em setembro só a P1 teve resposta; a P2 não entra no ranking nem no seletor.
    const ranking = ranquearRespostas(analise(), '2026-09', 'mes')
    expect(ranking.map((p) => p.titulo)).toEqual(['Principal motivo da saída'])
  })

  it('numera a pergunta pela posição no formulário, e não pela do ranking', () => {
    // A P2 continua sendo a 2, mesmo quando a 1 some do período.
    const vazia = analise()
    vazia.respostas[0].porMes = {}
    expect(ranquearRespostas(vazia, '2026-09', 'tudo').map((p) => p.ordem)).toEqual([2])
  })
})

describe('resumoDasRespostasSub', () => {
  it('conta as perguntas e a média de opções por pergunta', () => {
    const ranking = ranquearRespostas(analise(), '2026-09', 'tudo')
    expect(resumoDasRespostasSub(ranking)).toBe('2 perguntas · 3 opções por pergunta')
  })

  it('fica no singular quando sobra uma pergunta só', () => {
    const ranking = ranquearRespostas(analise(), '2026-09', 'mes')
    expect(resumoDasRespostasSub(ranking)).toBe('1 pergunta · 1 opção por pergunta')
  })
})

describe('cartoesDoResumo', () => {
  it('devolve um cartão por pergunta, numerado pela ordem do formulário', () => {
    const cartoes = cartoesDoResumo(analise(), '2026-09', 'tudo', '')
    expect(cartoes.map((c) => c.ordem)).toEqual([1, 2])
    expect(cartoes.map((c) => c.titulo)).toEqual(['Principal motivo da saída', 'O que menos gostou'])
  })

  it('traz só a pergunta escolhida, e nada quando ela saiu do período', () => {
    expect(cartoesDoResumo(analise(), '2026-09', 'tudo', '2').map((c) => c.ordem)).toEqual([2])
    // Em setembro a P2 não teve resposta: a lista vem vazia, e quem reverte
    // para "todas as perguntas" é a tela.
    expect(cartoesDoResumo(analise(), '2026-09', 'mes', '2')).toEqual([])
  })
})

/**
 * O CARTÃO DO RANKING — o que `cartoesDoResumo` monta para a tela.
 *
 * Estes testes mediam a seção do PDF (`secaoResumoRespostasHtml`), que saiu:
 * o papel imprime a entrevista uma vez só, em roscas (ver
 * `relatorioEmPdf.test.ts`). O que eles cobrem é do cartão, não da seção, e
 * segue valendo igual — por isso vieram para cá em vez de serem apagados.
 */
describe('o cartão do ranking', () => {
  /** Os cartões do período, emendados — o mesmo que a tela pagina. */
  function html(d: AnaliseDesligamento, pergunta = ''): string {
    return cartoesDoResumo(d, '2026-09', 'tudo', pergunta)
      .map((c) => c.html)
      .join('')
  }

  it('desenha uma barra proporcional à ponderação da opção', () => {
    expect(html(analise())).toContain('width:60.0%')
    expect(html(analise())).toContain('60,0%')
    expect(html(analise())).toContain('(3)')
  })

  it('mostra só a pergunta escolhida no seletor', () => {
    expect(html(analise(), '2')).toContain('O que menos gostou')
    expect(html(analise(), '2')).not.toContain('Principal motivo da saída')
  })

  it('mostra todas as perguntas quando nenhuma foi escolhida', () => {
    expect(html(analise())).toContain('Principal motivo da saída')
    expect(html(analise())).toContain('O que menos gostou')
  })

  it('dá à barra da opção quase nunca marcada uma largura que ainda se enxerga', () => {
    const d: AnaliseDesligamento = {
      entrevistasPorMes: { '2026-09': 1000 },
      respostas: [pergunta('Rara', ['Muita', 'Pouca'], { '2026-09': { Muita: 999, Pouca: 1 } })],
      anotacoes: [],
    }
    // O número continua exato — o piso é só da barra.
    expect(html(d)).toContain('0,1%')
    expect(html(d)).toContain('width:2.0%')
  })

  it('escapa o texto da pergunta e da opção, que vêm do editor do RH', () => {
    const d: AnaliseDesligamento = {
      entrevistasPorMes: { '2026-09': 1 },
      respostas: [
        pergunta('<script>alerta()</script>', ['<b>sim</b>'], { '2026-09': { '<b>sim</b>': 1 } }),
      ],
      anotacoes: [],
    }
    expect(html(d)).not.toContain('<script>')
    expect(html(d)).toContain('&lt;script&gt;')
    expect(html(d)).toContain('&lt;b&gt;sim&lt;/b&gt;')
  })
})

/*
 * QUEM MARCOU CADA OPÇÃO — o que o clique no cartão abre.
 *
 * O backend passou a mandar, por mês, quem respondeu a pergunta e o que marcou
 * (`pessoasPorMes`). O ranking soma os meses do período e pendura em cada opção
 * as pessoas que a marcaram, com a resposta INTEIRA delas: na múltipla seleção
 * a pessoa marcou mais de uma, e "qual foi a resposta dela" é a lista toda, não
 * só a opção clicada.
 */
function analiseNominal(): AnaliseDesligamento {
  return {
    entrevistasPorMes: { '2026-08': 3, '2026-09': 1 },
    respostas: [
      {
        ...pergunta('Principal motivo da saída', ['Remuneração', 'Liderança'], {
          '2026-08': { Remuneração: 1, Liderança: 2 },
          '2026-09': { Liderança: 1 },
        }),
        pessoasPorMes: {
          '2026-08': [
            { nome: 'Carla Dias', opcoes: ['Liderança'] },
            { nome: 'Ana Prado', opcoes: ['Liderança'] },
            { nome: 'Bruno Lima', opcoes: ['Remuneração'] },
          ],
          '2026-09': [{ nome: 'Davi Souza', opcoes: ['Liderança'] }],
        },
      },
      {
        ...pergunta('O que menos gostou', ['Sobrecarga', 'Comunicação'], {
          '2026-08': { Sobrecarga: 2, Comunicação: 1 },
        }),
        pessoasPorMes: {
          '2026-08': [
            { nome: 'Ana Prado', opcoes: ['Sobrecarga', 'Comunicação'] },
            { nome: 'Bruno Lima', opcoes: ['Sobrecarga'] },
          ],
        },
      },
    ],
    anotacoes: [],
  }
}

describe('quem marcou cada opção do ranking', () => {
  it('pendura em cada opção as pessoas do período, em ordem alfabética', () => {
    const [p1] = ranquearRespostas(analiseNominal(), '2026-09', 'tudo')
    const lideranca = p1.opcoes.find((o) => o.label === 'Liderança')
    expect(lideranca?.pessoas.map((p) => p.nome)).toEqual(['Ana Prado', 'Carla Dias', 'Davi Souza'])
  })

  it('respeita o período: quem respondeu fora dele não aparece', () => {
    const [p1] = ranquearRespostas(analiseNominal(), '2026-09', 'mes')
    const lideranca = p1.opcoes.find((o) => o.label === 'Liderança')
    expect(lideranca?.pessoas.map((p) => p.nome)).toEqual(['Davi Souza'])
  })

  it('na múltipla seleção, traz a resposta inteira da pessoa, não só a opção clicada', () => {
    const ranking = ranquearRespostas(analiseNominal(), '2026-09', 'tudo')
    const detalhe = detalheDaOpcao(ranking, 2, 'Comunicação')
    expect(detalhe).toEqual({
      pergunta: '2. O que menos gostou',
      opcao: 'Comunicação',
      pessoas: [{ nome: 'Ana Prado', opcoes: ['Sobrecarga', 'Comunicação'] }],
    })
  })

  it('opção ou pergunta desconhecida não abre nada', () => {
    const ranking = ranquearRespostas(analiseNominal(), '2026-09', 'tudo')
    expect(detalheDaOpcao(ranking, 2, 'Reconhecimento')).toBeNull()
    expect(detalheDaOpcao(ranking, 9, 'Comunicação')).toBeNull()
  })

  it('o cartão marca a opção como alvo de clique só quando há alguém para mostrar', () => {
    const [com] = cartoesDoResumo(analiseNominal(), '2026-09', 'tudo', '1')
    expect(com.html).toContain('data-pa-opcao="Liderança"')
    expect(com.html).toContain('data-pa-ordem="1"')
    // Modelo antigo, sem `pessoasPorMes` (deploy do frontend antes do backend):
    // o cartão continua igual ao de sempre, sem prometer um clique que não abre.
    const [sem] = cartoesDoResumo(analise(), '2026-09', 'tudo', '1')
    expect(sem.html).not.toContain('data-pa-opcao')
  })
})
