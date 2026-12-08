import { describe, expect, it } from 'vitest'
import type { DocBlog } from '../conteudo'
import {
  comUrlsDeImagem,
  formatarData,
  formatarDataHora,
  iniciais,
  resumirReacoes,
  temImagemSemCaminho,
} from '../lib'

/**
 * O documento preparado para o EDITOR.
 *
 * O banco guarda o `path` da imagem, nunca a URL — assinatura expira, path não.
 * Mas o editor precisa de um `src` para desenhar a foto, e ao abrir um post
 * para edição só existe o path. Esta função faz essa ponte, e o `src` que ela
 * cola é descartável: volta ao servidor no documento e não é copiado, porque
 * `src` não está entre os atributos que o tipo `imagem` declara.
 */

const doc = (...content: unknown[]): DocBlog => ({ type: 'doc', content }) as DocBlog

describe('comUrlsDeImagem', () => {
  it('cola a URL assinada na imagem, preservando o path', () => {
    const saida = comUrlsDeImagem(doc({ type: 'imagem', attrs: { path: 'corpo/a.png', alt: 'Time' } }), {
      'corpo/a.png': 'https://storage/assinada',
    })
    expect(saida.content[0].attrs).toEqual({
      path: 'corpo/a.png',
      alt: 'Time',
      src: 'https://storage/assinada',
    })
  })

  it('deixa sem src a imagem cuja URL ainda não chegou', () => {
    // Melhor que um `src` vazio, que pisca o ícone de imagem quebrada.
    const saida = comUrlsDeImagem(doc({ type: 'imagem', attrs: { path: 'corpo/a.png' } }), {})
    expect(saida.content[0].attrs).not.toHaveProperty('src')
  })

  it('alcança imagem aninhada, não só a do primeiro nível', () => {
    const saida = comUrlsDeImagem(
      doc({
        type: 'blockquote',
        content: [{ type: 'imagem', attrs: { path: 'fundo.png' } }],
      }),
      { 'fundo.png': 'https://storage/fundo' },
    )
    expect(saida.content[0].content?.[0].attrs?.src).toBe('https://storage/fundo')
  })

  it('não altera o documento original', () => {
    // O documento é estado do React: mutar em vez de copiar faria a tela não
    // reagir, e é o tipo de bug que só aparece na segunda edição.
    const original = doc({ type: 'imagem', attrs: { path: 'a.png' } })
    const copia = JSON.parse(JSON.stringify(original))
    comUrlsDeImagem(original, { 'a.png': 'https://x' })
    expect(original).toEqual(copia)
  })

  it('devolve documento sem imagem intacto', () => {
    const entrada = doc({ type: 'paragraph', content: [{ type: 'text', text: 'oi' }] })
    expect(comUrlsDeImagem(entrada, {})).toEqual(entrada)
  })
})

describe('formatarData', () => {
  it('lê a data sem passar por Date, para não escorregar de fuso', () => {
    expect(formatarData('2026-08-19T03:00:00.000Z')).toBe('19/08/2026')
  })

  it('devolve travessão para data ausente', () => {
    expect(formatarData(null)).toBe('—')
  })
})

describe('iniciais', () => {
  it('usa a primeira e a última palavra do nome', () => {
    expect(iniciais('Ana Souza Lima')).toBe('AL')
  })

  it('repete a única letra quando o nome tem uma palavra só', () => {
    expect(iniciais('Ana')).toBe('A')
  })

  it('devolve interrogação quando não há nome', () => {
    // O chip precisa desenhar alguma coisa; um quadrado vazio parece defeito.
    for (const entrada of [null, undefined, '', '   ']) {
      expect(iniciais(entrada)).toBe('?')
    }
  })

  it('não se perde com espaço sobrando no meio', () => {
    expect(iniciais('  Ana   Souza  ')).toBe('AS')
  })
})

describe('formatarDataHora', () => {
  it('mostra a hora, que é o que a conversa precisa', () => {
    expect(formatarDataHora('2026-08-19T14:30:00.000Z')).toBe('19/08/2026 às 14:30')
  })

  it('não passa por Date — o dia não escorrega de fuso', () => {
    // 03:00Z é 00:00 em Brasília; passando por `Date`, o dia voltaria para 18.
    expect(formatarDataHora('2026-08-19T03:00:00.000Z')).toContain('19/08/2026')
  })

  it('aceita data sem hora', () => {
    expect(formatarDataHora('2026-08-19')).toBe('19/08/2026')
  })

  it('devolve travessão para data ausente', () => {
    expect(formatarDataHora(null)).toBe('—')
  })
})

describe('resumirReacoes', () => {
  const R = (user_id: string, emoji: string, user_nome = user_id) => ({ user_id, user_nome, emoji })

  it('conta por emoji e guarda quem reagiu', () => {
    const mapa = resumirReacoes([R('a', '👍', 'Ana'), R('b', '👍', 'Bia'), R('a', '❤️', 'Ana')], null)
    expect(mapa.get('👍')?.total).toBe(2)
    expect(mapa.get('👍')?.nomes).toEqual(['Ana', 'Bia'])
    expect(mapa.get('❤️')?.total).toBe(1)
  })

  it('marca a minha reação, e só a minha', () => {
    const mapa = resumirReacoes([R('a', '👍'), R('b', '❤️')], 'a')
    expect(mapa.get('👍')?.reagi).toBe(true)
    expect(mapa.get('❤️')?.reagi).toBe(false)
  })

  it('sem sessão, nada é meu', () => {
    expect(resumirReacoes([R('a', '👍')], null).get('👍')?.reagi).toBe(false)
  })

  it('lista vazia devolve mapa vazio', () => {
    expect(resumirReacoes([], 'a').size).toBe(0)
  })
})

describe('temImagemSemCaminho', () => {
  it('acusa a imagem colada que ainda não subiu', () => {
    // O nó já aparece na tela com o `src` do clipboard e sem `path`. Publicar
    // neste instante é 400 no servidor, que recusa o POST INTEIRO por causa
    // dela — a tela prefere pedir um segundo.
    const bruto = doc({ type: 'imagem', attrs: { src: 'data:image/png;base64,iVBOR' } })
    expect(temImagemSemCaminho(bruto)).toBe(true)
  })

  it('não acusa nada quando toda imagem tem caminho', () => {
    const pronto = doc(
      { type: 'imagem', attrs: { path: 'corpo/a.png', src: 'https://storage/assinada' } },
      { type: 'paragraph', content: [{ type: 'text', text: 'segue o texto' }] },
    )
    expect(temImagemSemCaminho(pronto)).toBe(false)
  })

  it('desce no documento: imagem dentro de célula de tabela também conta', () => {
    const fundo = doc({
      type: 'table',
      content: [
        {
          type: 'tableRow',
          content: [{ type: 'tableCell', content: [{ type: 'imagem', attrs: { src: 'x' } }] }],
        },
      ],
    })
    expect(temImagemSemCaminho(fundo)).toBe(true)
  })
})
