import { describe, expect, it } from 'vitest'
import {
  LIMITE_BYTES,
  LIMITE_CARACTERES,
  LIMITE_NOS,
  LIMITE_PROFUNDIDADE,
  TAMANHO_MAXIMO_PX,
  TAMANHO_MINIMO_PX,
  arquivosParaRemover,
  caminhosDeImagem,
  contarCaracteres,
  normalizarConteudo,
  parseUrlDeVideo,
  textoDoConteudo,
} from '../conteudo'

/**
 * O PORTÃO DO CONTEÚDO RICO.
 *
 * O post deixa de ser texto puro e passa a ser uma árvore de nós. Isso troca o
 * problema de lugar: antes o React escapava tudo na renderização e nada podia
 * escapar; agora o documento descreve ESTRUTURA, e é a lista de tipos conhecidos
 * que decide o que existe.
 *
 * `normalizarConteudo` é essa lista, e ela roda NO SERVIDOR — o editor da tela
 * não tem autoridade sobre nada disto. Um POST feito no curl com um nó `script`,
 * um link `javascript:` ou um iframe de host qualquer morre aqui.
 *
 * A PROPRIEDADE QUE FAZ ISSO SER SEGURO: a função nunca faz spread do que
 * recebeu. Para cada nó ela lê o `type`, confere na tabela, e MONTA UM OBJETO
 * NOVO com só os atributos que aquele tipo declara. Atributo desconhecido não é
 * "removido" — ele nunca chega a ser copiado. É a diferença entre uma lista de
 * proibições (que envelhece) e uma lista de permissões (que não tem brecha).
 *
 * Cada `it` abaixo que afrouxar precisa de uma decisão de segurança explícita,
 * não de uma conveniência de tela.
 */

function doc(...conteudo: unknown[]): unknown {
  return { type: 'doc', content: conteudo }
}

function paragrafo(texto: string, extra: Record<string, unknown> = {}): unknown {
  return { type: 'paragraph', content: [{ type: 'text', text: texto }], ...extra }
}

describe('o documento que o editor produz', () => {
  it('atravessa inteiro, com título, marcas e lista', () => {
    const { doc: saida } = normalizarConteudo(
      doc(
        {
          type: 'heading',
          attrs: { level: 2, textAlign: 'center' },
          content: [{ type: 'text', text: 'Encontro de agosto' }],
        },
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'O time ' },
            { type: 'text', text: 'fechou o ciclo', marks: [{ type: 'bold' }] },
            { type: 'text', text: ' com ' },
            { type: 'text', text: 'destaque', marks: [{ type: 'highlight', attrs: { color: '#ffcd01' } }] },
          ],
        },
        {
          type: 'bulletList',
          content: [
            { type: 'listItem', content: [paragrafo('Retrospectiva')] },
            { type: 'listItem', content: [paragrafo('Metas de setembro')] },
          ],
        },
      ),
    )
    expect(saida.content).toHaveLength(3)
    expect(saida.content[0]).toMatchObject({ type: 'heading', attrs: { level: 2, textAlign: 'center' } })
    expect(saida.content[2].content).toHaveLength(2)
  })

  it('guarda a imagem pelo PATH do bucket, e recusa quem mandar `src`', () => {
    // A URL assinada dura minutos. Gravar a assinada no documento faria a imagem
    // quebrar pouco depois de publicada — o que fica no banco é a key, e a
    // assinatura é resolvida na leitura.
    expect(() =>
      normalizarConteudo(doc({ type: 'imagem', attrs: { path: 'rascunho/a-foto.png', alt: 'Time' } })),
    ).not.toThrow()
    expect(() =>
      normalizarConteudo(doc({ type: 'imagem', attrs: { src: 'https://exemplo/foto.png' } })),
    ).toThrow(/caminho|path/i)
  })

  it('guarda o vídeo como provedor + id, nunca como URL', () => {
    // A URL do iframe é montada de template no render. Guardando só o id, não
    // existe onde um `javascript:` morar.
    const { doc: saida } = normalizarConteudo(
      doc({ type: 'video', attrs: { provedor: 'youtube', videoId: 'dQw4w9WgXcQ' } }),
    )
    expect(saida.content[0]).toEqual({
      type: 'video',
      attrs: { provedor: 'youtube', videoId: 'dQw4w9WgXcQ' },
    })
  })
})

describe('o que nunca entra', () => {
  it('recusa tipo de nó fora da tabela', () => {
    expect(() => normalizarConteudo(doc({ type: 'script', content: [] }))).toThrow(/script/)
  })

  it('recusa marca fora da tabela', () => {
    const entrada = doc({
      type: 'paragraph',
      content: [{ type: 'text', text: 'oi', marks: [{ type: 'onclick' }] }],
    })
    expect(() => normalizarConteudo(entrada)).toThrow(/onclick/)
  })

  it('NÃO copia atributo que o tipo do nó não declara', () => {
    // O ponto central: `onload` não é rejeitado por estar numa lista de proibidos
    // — ele simplesmente não é um dos atributos que `heading` declara, então não
    // há caminho que o leve ao objeto de saída.
    const { doc: saida } = normalizarConteudo(
      doc({
        type: 'heading',
        attrs: { level: 2, onload: 'alert(1)', style: 'color:red' },
        content: [{ type: 'text', text: 'x' }],
      }),
    )
    expect(saida.content[0].attrs).toEqual({ level: 2, textAlign: null })
    expect(JSON.stringify(saida)).not.toContain('onload')
    expect(JSON.stringify(saida)).not.toContain('alert')
  })

  it('recusa link com javascript:', () => {
    const entrada = doc({
      type: 'paragraph',
      content: [
        { type: 'text', text: 'clique', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] },
      ],
    })
    expect(() => normalizarConteudo(entrada)).toThrow(/endereço/i)
  })

  it('recusa link com data: — mesma porta, outro protocolo', () => {
    const entrada = doc({
      type: 'paragraph',
      content: [
        { type: 'text', text: 'x', marks: [{ type: 'link', attrs: { href: 'data:text/html,<script>' } }] },
      ],
    })
    expect(() => normalizarConteudo(entrada)).toThrow(/endereço/i)
  })

  it('aceita http, https e mailto no link', () => {
    for (const href of ['http://x.com/a', 'https://x.com/a', 'mailto:rh@brl.com']) {
      const entrada = doc({
        type: 'paragraph',
        content: [{ type: 'text', text: 'x', marks: [{ type: 'link', attrs: { href } }] }],
      })
      expect(() => normalizarConteudo(entrada)).not.toThrow()
    }
  })

  it('recusa provedor de vídeo fora da lista', () => {
    // Um iframe é uma página inteira de terceiro dentro do post. A lista de
    // provedores é o que impede "incorporar vídeo" de virar "incorporar
    // qualquer coisa".
    expect(() =>
      normalizarConteudo(doc({ type: 'video', attrs: { provedor: 'exemplo', videoId: 'abc' } })),
    ).toThrow(/provedor/i)
  })

  it('recusa id de vídeo com caractere que não é de id', () => {
    expect(() =>
      normalizarConteudo(doc({ type: 'video', attrs: { provedor: 'youtube', videoId: '"><script>' } })),
    ).toThrow(/identificador|vídeo/i)
  })

  it('aceita cor fora da paleta, que é o que vem colado de fora', () => {
    // A paleta da barra virou SUGESTÃO, não teto: o texto colado do Word ou do
    // Docs traz a cor que o autor usou lá, e recusar o post inteiro por causa
    // dela era jogar fora o que a pessoa acabou de escrever.
    const entrada = doc({
      type: 'paragraph',
      content: [{ type: 'text', text: 'x', marks: [{ type: 'textStyle', attrs: { color: 'red' } }] }],
    })
    expect(() => normalizarConteudo(entrada)).not.toThrow()
  })

  it('aceita tamanho de fonte fora da lista da barra', () => {
    const entrada = doc({
      type: 'paragraph',
      content: [{ type: 'text', text: 'x', marks: [{ type: 'textStyle', attrs: { fontSize: '99px' } }] }],
    })
    expect(() => normalizarConteudo(entrada)).not.toThrow()
  })

  it('limita o título a H2 e H3', () => {
    // H1 é o título do post, desenhado pelo card. Um H1 no corpo duplicaria a
    // hierarquia da página.
    expect(() =>
      normalizarConteudo(doc({ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'x' }] })),
    ).toThrow(/nível/i)
  })

  it('recusa caminho de imagem que tente sair da pasta', () => {
    // O path vai direto para a key do Storage. `..` e `//` são as duas formas
    // clássicas de escapar do prefixo pretendido.
    for (const path of ['../outro/secreto.png', 'rascunho//a.png', '/absoluto.png']) {
      expect(() => normalizarConteudo(doc({ type: 'imagem', attrs: { path } }))).toThrow(/caminho/i)
    }
  })

  it('recusa o que nem documento é', () => {
    expect(() => normalizarConteudo(null)).toThrow()
    expect(() => normalizarConteudo('texto')).toThrow()
    expect(() => normalizarConteudo([])).toThrow()
    expect(() => normalizarConteudo({ type: 'paragraph' })).toThrow(/doc/)
  })

  it('recusa nó de texto sem texto', () => {
    expect(() => normalizarConteudo(doc({ type: 'paragraph', content: [{ type: 'text' }] }))).toThrow(
      /texto/i,
    )
  })
})

describe('os tetos', () => {
  it('recusa documento acima do teto de bytes', () => {
    // Sem teto, um POST autenticado enche a coluna jsonb até derrubar o feed de
    // todo mundo — o custo não é de quem escreve, é de quem lê.
    expect(() => normalizarConteudo(doc(paragrafo('x'.repeat(LIMITE_BYTES))))).toThrow(/grande/i)
  })

  it('recusa aninhamento acima do teto de profundidade', () => {
    let no: unknown = paragrafo('fundo')
    for (let i = 0; i <= LIMITE_PROFUNDIDADE + 2; i += 1) {
      no = { type: 'bulletList', content: [{ type: 'listItem', content: [no] }] }
    }
    expect(() => normalizarConteudo(doc(no))).toThrow(/aninhad/i)
  })

  it('recusa documento com mais nós que o teto, mesmo sem um caractere escrito', () => {
    // Parágrafos VAZIOS: cabem nos bytes, não gastam um caractere do teto de
    // texto e ainda assim travam a renderização. É o caso que só este teto
    // pega — e é por isso que ele não saiu de cena quando o de bytes afrouxou.
    const muitos = Array.from({ length: LIMITE_NOS + 10 }, () => ({ type: 'paragraph' }))
    expect(() => normalizarConteudo(doc(...muitos))).toThrow(/nós/i)
  })

  it('aceita o corpo com exatamente o teto de caracteres', () => {
    const { texto } = normalizarConteudo(doc(paragrafo('a'.repeat(LIMITE_CARACTERES))))
    expect(texto).toHaveLength(LIMITE_CARACTERES)
  })

  it('recusa o corpo acima do teto de caracteres, dizendo quantos tem', () => {
    // O número vai na mensagem porque quem precisa cortar precisa saber quanto:
    // "passou do limite" manda a pessoa adivinhar em cima do texto pronto.
    expect(() => normalizarConteudo(doc(paragrafo('a'.repeat(LIMITE_CARACTERES + 1))))).toThrow(
      new RegExp(`${LIMITE_CARACTERES + 1} caracteres`),
    )
  })

  it('mede o TEXTO e não o documento: 12 mil caracteres formatados passam', () => {
    // Era exatamente o post que não entrava. Texto colado de editor externo
    // chega partido em um nó por trecho, cada um com marcas próprias de cor e
    // tamanho: 12 mil caracteres assim passam de 200 KB de documento, e o teto
    // de bytes recusava o que a régua de quem escreve diz que cabe.
    const trechos = Array.from({ length: 2_400 }, () => ({
      type: 'text',
      text: 'aaaaa',
      marks: [{ type: 'textStyle', attrs: { color: '#26356e', fontSize: '14px' } }],
    }))
    const bruto = doc({ type: 'paragraph', content: trechos })
    expect(JSON.stringify(bruto).length).toBeGreaterThan(200_000)

    const { texto } = normalizarConteudo(bruto)
    expect(texto).toHaveLength(LIMITE_CARACTERES)
  })
})

describe('contarCaracteres', () => {
  it('conta o texto achatado, com as quebras entre os blocos', () => {
    // A mesma conta nas duas pontas: o contador do editor e o 400 do servidor
    // saem desta função. Contador que mede diferente do validador promete que
    // cabe e deixa o post ser recusado depois de escrito.
    const { doc: saida } = normalizarConteudo(doc(paragrafo('oito'), paragrafo('seis')))
    expect(contarCaracteres(saida)).toBe('oito\n\nseis'.length)
  })

  it('conta 0 no documento sem nada escrito', () => {
    // `textoDoConteudo` devolve um marcador para a coluna `texto` não ficar
    // vazia; cobrá-lo de quem não escreveu nada seria cobrar pelo mecanismo.
    const { doc: saida } = normalizarConteudo(doc({ type: 'paragraph' }))
    expect(contarCaracteres(saida)).toBe(0)
  })
})

describe('textoDoConteudo', () => {
  it('achata o documento no texto plano que vai para a coluna `texto`', () => {
    // A coluna continua `not null` e passa a ser derivada: é o fallback do feed
    // e a base de qualquer busca futura.
    const { doc: saida } = normalizarConteudo(
      doc(
        { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Encontro' }] },
        paragrafo('O time fechou o ciclo.'),
      ),
    )
    expect(textoDoConteudo(saida)).toBe('Encontro\n\nO time fechou o ciclo.')
  })

  it('junta os pedaços de um parágrafo sem inventar espaço', () => {
    const { doc: saida } = normalizarConteudo(
      doc({
        type: 'paragraph',
        content: [
          { type: 'text', text: 'O time ' },
          { type: 'text', text: 'fechou', marks: [{ type: 'bold' }] },
          { type: 'text', text: ' o ciclo.' },
        ],
      }),
    )
    expect(textoDoConteudo(saida)).toBe('O time fechou o ciclo.')
  })

  it('dá uma linha a cada item de lista', () => {
    const { doc: saida } = normalizarConteudo(
      doc({
        type: 'bulletList',
        content: [
          { type: 'listItem', content: [paragrafo('Primeiro')] },
          { type: 'listItem', content: [paragrafo('Segundo')] },
        ],
      }),
    )
    expect(textoDoConteudo(saida)).toBe('Primeiro\n\nSegundo')
  })

  it('não devolve vazio num post que só tem imagem', () => {
    // `texto` é `not null` no banco desde a 0023, e continua sendo.
    const { texto } = normalizarConteudo(doc({ type: 'imagem', attrs: { path: 'a.png', alt: 'Time' } }))
    expect(texto.trim()).not.toBe('')
  })
})

describe('caminhosDeImagem', () => {
  it('acha as imagens espalhadas, inclusive dentro de tabela', () => {
    // É a lista que a leitura usa para pedir as URLs assinadas e que a exclusão
    // do post usa para não deixar arquivo órfão no bucket.
    const { doc: saida } = normalizarConteudo(
      doc(
        { type: 'imagem', attrs: { path: 'capa.png' } },
        paragrafo('meio'),
        {
          type: 'table',
          content: [
            {
              type: 'tableRow',
              content: [
                {
                  type: 'tableCell',
                  content: [{ type: 'imagem', attrs: { path: 'dentro.png' } }],
                },
              ],
            },
          ],
        },
      ),
    )
    expect(caminhosDeImagem(saida)).toEqual(['capa.png', 'dentro.png'])
  })

  it('não repete o mesmo arquivo usado duas vezes', () => {
    const { doc: saida } = normalizarConteudo(
      doc({ type: 'imagem', attrs: { path: 'a.png' } }, { type: 'imagem', attrs: { path: 'a.png' } }),
    )
    expect(caminhosDeImagem(saida)).toEqual(['a.png'])
  })

  it('devolve lista vazia em post sem imagem', () => {
    const { doc: saida, paths } = normalizarConteudo(doc(paragrafo('só texto')))
    expect(caminhosDeImagem(saida)).toEqual([])
    expect(paths).toEqual([])
  })
})

describe('parseUrlDeVideo', () => {
  it('reconhece as quatro formas do YouTube', () => {
    const esperado = { provedor: 'youtube', videoId: 'dQw4w9WgXcQ' }
    expect(parseUrlDeVideo('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toEqual(esperado)
    expect(parseUrlDeVideo('https://youtu.be/dQw4w9WgXcQ')).toEqual(esperado)
    expect(parseUrlDeVideo('https://www.youtube.com/embed/dQw4w9WgXcQ')).toEqual(esperado)
    expect(parseUrlDeVideo('https://www.youtube.com/shorts/dQw4w9WgXcQ')).toEqual(esperado)
  })

  it('reconhece as duas formas do Vimeo', () => {
    const esperado = { provedor: 'vimeo', videoId: '123456789' }
    expect(parseUrlDeVideo('https://vimeo.com/123456789')).toEqual(esperado)
    expect(parseUrlDeVideo('https://player.vimeo.com/video/123456789')).toEqual(esperado)
  })

  it('devolve null para origem desconhecida, e não tenta adivinhar', () => {
    expect(parseUrlDeVideo('https://exemplo.com/video/123')).toBeNull()
    expect(parseUrlDeVideo('javascript:alert(1)')).toBeNull()
    expect(parseUrlDeVideo('')).toBeNull()
    expect(parseUrlDeVideo(null)).toBeNull()
  })

  it('não se deixa enganar por host que só TERMINA em youtube.com', () => {
    // `evil-youtube.com` e `youtube.com.evil.net` passam num `includes()`.
    expect(parseUrlDeVideo('https://evil-youtube.com/watch?v=dQw4w9WgXcQ')).toBeNull()
    expect(parseUrlDeVideo('https://youtube.com.evil.net/watch?v=dQw4w9WgXcQ')).toBeNull()
  })
})

/**
 * O QUE SAI DO BUCKET QUANDO O POST É EDITADO.
 *
 * Esta função existe porque a decisão estava num ramo do backend, e o backend
 * não tem suíte — era exatamente onde um erro passaria despercebido. E passou:
 * a primeira versão tratava a capa como órfã em toda edição, de forma que
 * corrigir uma vírgula apagaria a imagem do post do Storage enquanto a linha
 * continuava apontando para ela. Sem erro, sem log, e só visível dias depois,
 * quando alguém abrisse o post.
 *
 * A regra: só sai o que o post deixou de referenciar.
 */
describe('arquivosParaRemover', () => {
  it('NÃO remove a capa quando a edição não mexeu nela', () => {
    // O bug que originou esta função.
    expect(
      arquivosParaRemover({
        capaAntiga: 'capa/foto.png',
        trocaDeCapa: false,
        corpoAntes: [],
        corpoDepois: [],
      }),
    ).toEqual([])
  })

  it('remove a capa antiga quando ela foi trocada', () => {
    expect(
      arquivosParaRemover({
        capaAntiga: 'capa/velha.png',
        trocaDeCapa: true,
        corpoAntes: [],
        corpoDepois: [],
      }),
    ).toEqual(['capa/velha.png'])
  })

  it('remove a imagem que saiu do texto', () => {
    expect(
      arquivosParaRemover({
        capaAntiga: null,
        trocaDeCapa: false,
        corpoAntes: ['corpo/a.png', 'corpo/b.png'],
        corpoDepois: ['corpo/b.png'],
      }),
    ).toEqual(['corpo/a.png'])
  })

  it('não remove a imagem que continua no texto', () => {
    expect(
      arquivosParaRemover({
        capaAntiga: null,
        trocaDeCapa: false,
        corpoAntes: ['corpo/a.png'],
        corpoDepois: ['corpo/a.png', 'corpo/nova.png'],
      }),
    ).toEqual([])
  })

  it('não remove a imagem que virou capa, nem a capa que virou imagem do texto', () => {
    // Mesmo arquivo em dois papéis: continuar referenciado em qualquer um deles
    // basta para ele ficar.
    expect(
      arquivosParaRemover({
        capaAntiga: 'x.png',
        trocaDeCapa: true,
        corpoAntes: [],
        corpoDepois: ['x.png'],
      }),
    ).toEqual([])
  })

  it('não repete o mesmo arquivo na lista de remoção', () => {
    expect(
      arquivosParaRemover({
        capaAntiga: 'a.png',
        trocaDeCapa: true,
        corpoAntes: ['a.png'],
        corpoDepois: [],
      }),
    ).toEqual(['a.png'])
  })
})

/**
 * A COR CHEGA NO FORMATO DO NAVEGADOR, NÃO NO QUE FOI ESCOLHIDO.
 *
 * A barra manda `#2b2b2b`; o navegador guarda no `style` e devolve
 * `rgb(43, 43, 43)`. São a MESMA cor, e a primeira versão comparava string com
 * string — resultado: escolher a cor padrão do texto e tentar publicar dava
 * "Valor de cor não permitido: rgb(43, 43, 43)", recusando exatamente a cor que
 * a própria barra oferece.
 *
 * A lista continua fechada. O que muda é que ela passa a comparar COR, não
 * grafia, e a gravar sempre a forma canônica — senão o mesmo tom entraria no
 * banco escrito de três jeitos diferentes.
 */
describe('as cores, em qualquer grafia', () => {
  function corDoTexto(cor: string) {
    return normalizarConteudo(
      doc({
        type: 'paragraph',
        content: [{ type: 'text', text: 'x', marks: [{ type: 'textStyle', attrs: { color: cor } }] }],
      }),
    ).doc.content[0].content?.[0].marks?.[0].attrs?.color
  }

  it('aceita a cor da paleta escrita como rgb(), que é como o navegador devolve', () => {
    expect(corDoTexto('rgb(43, 43, 43)')).toBe('#2b2b2b')
  })

  it('aceita sem os espaços, que é como alguns navegadores serializam', () => {
    expect(corDoTexto('rgb(43,43,43)')).toBe('#2b2b2b')
  })

  it('aceita o hex em maiúsculas e grava na forma canônica', () => {
    // Sem canonizar, o mesmo tom entraria no banco escrito de três jeitos.
    expect(corDoTexto('#2B2B2B')).toBe('#2b2b2b')
  })

  it('aceita cor que não é da paleta, canonizada igual', () => {
    expect(corDoTexto('rgb(1, 2, 3)')).toBe('#010203')
    expect(corDoTexto('#010203')).toBe('#010203')
  })

  it('entende o nome de cor que o Word escreve', () => {
    expect(corDoTexto('red')).toBe('#ff0000')
    expect(corDoTexto('Black')).toBe('#000000')
  })

  it('entende hsl(), que é como alguns editores serializam', () => {
    expect(corDoTexto('hsl(0, 100%, 50%)')).toBe('#ff0000')
  })

  it('o que não dá para ler como cor some, e o texto fica', () => {
    // A direção da falha é a mesma do render: mostra MENOS do que foi colado,
    // nunca mais — e nunca recusa a postagem por causa de enfeite.
    expect(corDoTexto('var(--sei-la)')).toBeNull()
    expect(corDoTexto('transparent')).toBeNull()
  })

  it('vale igual para o marca-texto', () => {
    const saida = normalizarConteudo(
      doc({
        type: 'paragraph',
        content: [
          { type: 'text', text: 'x', marks: [{ type: 'highlight', attrs: { color: 'rgb(255, 205, 1)' } }] },
        ],
      }),
    )
    expect(saida.doc.content[0].content?.[0].marks?.[0].attrs?.color).toBe('#ffcd01')
  })
})

/**
 * O TEXTO COLADO DE FORA PRECISA ENTRAR.
 *
 * O portal recebe post escrito no Word, no Google Docs e no e-mail. Nenhum dos
 * três usa a paleta da barra nem os cinco tamanhos que ela oferece: eles mandam
 * `11pt`, `0.875rem`, `Calibri` e a cor que o autor escolheu lá.
 *
 * A primeira versão tratava a lista da barra como TETO e respondia 400 — depois
 * de a pessoa ter escrito tudo. A lista virou sugestão, e a régua passou a ser
 * só a que protege a leitura: tamanho dentro de um intervalo legível, cor que dá
 * para ler, família de fonte sem pontuação de CSS. O que não passa nessa régua
 * PERDE O ENFEITE e mantém o texto — o post nunca é recusado por formatação.
 */
describe('a formatação colada de fora', () => {
  function estilo(attrs: Record<string, unknown>) {
    return normalizarConteudo(
      doc({
        type: 'paragraph',
        content: [{ type: 'text', text: 'x', marks: [{ type: 'textStyle', attrs }] }],
      }),
    ).doc.content[0].content?.[0].marks?.[0].attrs
  }

  it('converte o tamanho em pontos, que é o que o Word manda', () => {
    // 11pt é o corpo padrão do Word; em px dá 14,67, e o que fica gravado é a
    // medida que o navegador entende.
    expect(estilo({ fontSize: '11pt' })?.fontSize).toBe('15px')
  })

  it('converte o tamanho relativo, que é o que o Docs manda', () => {
    expect(estilo({ fontSize: '0.875rem' })?.fontSize).toBe('14px')
    expect(estilo({ fontSize: '1.5em' })?.fontSize).toBe('24px')
  })

  it('guarda o tamanho em px que não está na barra', () => {
    expect(estilo({ fontSize: '19px' })?.fontSize).toBe('19px')
  })

  it('prende o tamanho absurdo no intervalo legível em vez de recusar', () => {
    // Uma fonte de 400px arrebenta o card do feed de quem lê, e uma de 2px não
    // se lê. Prender é o que aceita o post e protege a página.
    expect(estilo({ fontSize: '400px' })?.fontSize).toBe(`${TAMANHO_MAXIMO_PX}px`)
    expect(estilo({ fontSize: '2px' })?.fontSize).toBe(`${TAMANHO_MINIMO_PX}px`)
  })

  it('o tamanho que não é medida some, e o texto fica', () => {
    expect(estilo({ fontSize: 'xx-large' })?.fontSize).toBeNull()
    expect(estilo({ fontSize: 'calc(1px + 2em)' })?.fontSize).toBeNull()
  })

  it('guarda a família de fonte colada, com a pilha inteira', () => {
    expect(estilo({ fontFamily: '"Times New Roman", Times, serif' })?.fontFamily).toBe(
      '"Times New Roman", Times, serif',
    )
  })

  it('a família com pontuação de CSS some, e o texto fica', () => {
    // `fontFamily` vai para um `style` inline. Ponto e vírgula, chave e
    // parêntese não existem em nome de fonte e são o alfabeto de quem quer
    // escrever OUTRA propriedade ali dentro.
    expect(estilo({ fontFamily: 'Arial; background: url(http://x/y)' })?.fontFamily).toBeNull()
    expect(estilo({ fontFamily: 'var(--fonte)' })?.fontFamily).toBeNull()
  })
})

describe('o alinhamento colado de fora', () => {
  it('entende start e end, que é como o Docs escreve', () => {
    const saida = normalizarConteudo(
      doc(paragrafo('x', { attrs: { textAlign: 'start' } }), paragrafo('y', { attrs: { textAlign: 'end' } })),
    )
    expect(saida.doc.content[0].attrs?.textAlign).toBe('left')
    expect(saida.doc.content[1].attrs?.textAlign).toBe('right')
  })

  it('o alinhamento que não existe some, e o parágrafo fica', () => {
    const saida = normalizarConteudo(doc(paragrafo('x', { attrs: { textAlign: 'sei-la' } })))
    expect(saida.doc.content[0].attrs?.textAlign).toBeNull()
  })
})

describe('o link colado de fora', () => {
  function linkDe(href: unknown) {
    return normalizarConteudo(
      doc({
        type: 'paragraph',
        content: [{ type: 'text', text: 'x', marks: [{ type: 'link', attrs: { href } }] }],
      }),
    ).doc.content[0].content?.[0].marks?.[0]
  }

  it('o âncora interna do Word perde o link e mantém o texto', () => {
    // `#_Toc123` é o que o sumário do Word deixa em cada título colado. Não é
    // ataque, é sujeira — e recusar o post por causa dela é perder o post.
    expect(linkDe('#_Toc123456')?.attrs?.href).toBeUndefined()
    expect(linkDe('#_Toc123456')?.type).toBe('link')
  })

  it('continua recusando protocolo que não é de link', () => {
    // `javascript:` não vem de colagem: o editor não produz, e o navegador não
    // serializa. Chegar aqui significa POST feito à mão — e isso merece 400.
    expect(() => linkDe('javascript:alert(1)')).toThrow(/link|protocolo/i)
  })
})
