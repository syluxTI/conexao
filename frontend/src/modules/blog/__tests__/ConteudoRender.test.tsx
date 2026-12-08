import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render } from '@testing-library/react'
import type { DocBlog } from '../conteudo'
import { ConteudoRender } from '../ConteudoRender'

/**
 * A LEITURA DO POST FORMATADO.
 *
 * Este é o outro lado do portão: `normalizarConteudo` decide o que ENTRA no
 * banco, e este componente decide o que SAI para a tela. Os dois leem a mesma
 * tabela de tipos, e por isso a falha possível entre eles é benigna — o render
 * mostra menos do que foi salvo, nunca mais.
 *
 * O QUE ESTE ARQUIVO SEGURA, E POR QUÊ:
 *
 * 1. NENHUM `dangerouslySetInnerHTML`. Cada tipo vira um elemento React de uma
 *    tabela fixa. É o que permite guardar documento sem carregar um sanitizador
 *    de HTML — e o que faz um `type` estranho no banco virar nada, em vez de
 *    virar markup.
 * 2. O IFRAME DO VÍDEO É MONTADO DE TEMPLATE, a partir de provedor + id. Nunca
 *    de um endereço guardado. É por isso que o banco não grava URL de vídeo.
 * 3. A IMAGEM SAI DO PATH, resolvido para URL assinada na hora da leitura.
 *    Assinatura expira; path não.
 */

function doc(...content: unknown[]): DocBlog {
  return { type: 'doc', content } as DocBlog
}

function texto(t: string, marks?: unknown[]): unknown {
  return marks == null ? { type: 'text', text: t } : { type: 'text', text: t, marks }
}

function p(...content: unknown[]): unknown {
  return { type: 'paragraph', attrs: { textAlign: null }, content }
}

function desenhar(d: DocBlog, urls: Record<string, string> = {}, aoFalhar = vi.fn()) {
  return render(<ConteudoRender doc={d} urls={urls} aoFalharImagem={aoFalhar} />)
}

describe('texto e marcas', () => {
  it('desenha o negrito como <strong> e o itálico como <em>', () => {
    const { container } = desenhar(
      doc(p(texto('normal '), texto('forte', [{ type: 'bold' }]), texto(' e '), texto('torto', [{ type: 'italic' }]))),
    )
    expect(container.querySelector('strong')?.textContent).toBe('forte')
    expect(container.querySelector('em')?.textContent).toBe('torto')
  })

  it('desenha o marca-texto como <mark> com a cor gravada', () => {
    const { container } = desenhar(
      doc(p(texto('destaque', [{ type: 'highlight', attrs: { color: '#ffcd01' } }]))),
    )
    const marca = container.querySelector('mark')
    expect(marca?.textContent).toBe('destaque')
    expect(marca?.getAttribute('style')).toContain('rgb(255, 205, 1)')
  })

  it('abre link em nova aba com rel que impede o site de destino tocar nesta', () => {
    // `noopener` não é enfeite: sem ele a página aberta ganha `window.opener` e
    // consegue navegar a aba do portal para onde quiser.
    const { container } = desenhar(
      doc(p(texto('clique', [{ type: 'link', attrs: { href: 'https://brl.com' } }]))),
    )
    const a = container.querySelector('a')
    expect(a?.getAttribute('href')).toBe('https://brl.com')
    expect(a?.getAttribute('target')).toBe('_blank')
    expect(a?.getAttribute('rel')).toContain('noopener')
  })

  it('desenha cor e tamanho de fonte como estilo do trecho', () => {
    // As duas viajam na mesma marca `textStyle`, e as duas são listas fechadas
    // no servidor — o que chega aqui já passou pela allowlist.
    const { container } = desenhar(
      doc(p(texto('grande e azul', [{ type: 'textStyle', attrs: { color: '#314898', fontSize: '24px' } }]))),
    )
    const estilo = container.querySelector('span')?.getAttribute('style') ?? ''
    expect(estilo).toContain('rgb(49, 72, 152)')
    expect(estilo).toContain('24px')
  })

  it('ignora marca que a tabela não conhece, sem perder o texto', () => {
    // Documento escrito por fora do service (service_role ignora a allowlist).
    // O texto continua aparecendo; a marca estranha simplesmente não existe.
    const { container } = desenhar(doc(p(texto('sobrevive', [{ type: 'onclick' }]))))
    expect(container.textContent).toContain('sobrevive')
  })
})

describe('blocos', () => {
  it('desenha o título no nível gravado', () => {
    const { container } = desenhar(
      doc({ type: 'heading', attrs: { level: 3, textAlign: null }, content: [texto('Seção')] }),
    )
    expect(container.querySelector('h3')?.textContent).toBe('Seção')
    expect(container.querySelector('h2')).toBeNull()
  })

  it('leva o alinhamento para o estilo do bloco', () => {
    const { container } = desenhar(doc({ type: 'paragraph', attrs: { textAlign: 'center' }, content: [texto('meio')] }))
    expect(container.querySelector('p')?.getAttribute('style')).toContain('center')
  })

  it('desenha a lista numerada a partir do número gravado', () => {
    const { container } = desenhar(
      doc({
        type: 'orderedList',
        attrs: { start: 3 },
        content: [{ type: 'listItem', content: [p(texto('terceiro'))] }],
      }),
    )
    const ol = container.querySelector('ol')
    expect(ol?.getAttribute('start')).toBe('3')
    expect(ol?.querySelector('li')?.textContent).toBe('terceiro')
  })

  it('desenha a tabela com cabeçalho, células e o wrapper que a faz rolar no celular', () => {
    const { container } = desenhar(
      doc({
        type: 'table',
        content: [
          {
            type: 'tableRow',
            content: [
              { type: 'tableHeader', attrs: { colspan: 2, rowspan: 1 }, content: [p(texto('Mês'))] },
            ],
          },
          {
            type: 'tableRow',
            content: [{ type: 'tableCell', attrs: { colspan: 1, rowspan: 1 }, content: [p(texto('Agosto'))] }],
          },
        ],
      }),
    )
    expect(container.querySelector('.bg-rich-tbl')).not.toBeNull()
    expect(container.querySelector('th')?.textContent).toBe('Mês')
    expect(container.querySelector('th')?.getAttribute('colspan')).toBe('2')
    expect(container.querySelector('td')?.textContent).toBe('Agosto')
  })

  it('ignora tipo de nó que a tabela não conhece, e desenha o resto', () => {
    const { container } = desenhar(doc({ type: 'script', content: [texto('malicioso')] }, p(texto('legítimo'))))
    expect(container.textContent).toContain('legítimo')
    expect(container.textContent).not.toContain('malicioso')
    expect(container.querySelector('script')).toBeNull()
  })
})

describe('imagem', () => {
  const COM_IMAGEM = doc({ type: 'imagem', attrs: { path: 'corpo/a.png', alt: 'O time reunido' } })

  it('resolve o path para a URL assinada que veio do servidor', () => {
    const { container } = desenhar(COM_IMAGEM, { 'corpo/a.png': 'https://storage/assinada' })
    const img = container.querySelector('img')
    expect(img?.getAttribute('src')).toBe('https://storage/assinada')
    expect(img?.getAttribute('alt')).toBe('O time reunido')
    // Fora da dobra, a imagem só é pedida quando a pessoa rola até ela — o que
    // também é a defesa mais simples contra a assinatura expirar sem uso.
    expect(img?.getAttribute('loading')).toBe('lazy')
  })

  it('não desenha imagem quebrada enquanto a URL não chegou', () => {
    // As URLs vêm numa segunda requisição. Um `<img>` com src vazio pisca o
    // ícone de imagem quebrada em todo post que tem foto.
    const { container } = desenhar(COM_IMAGEM, {})
    expect(container.querySelector('img')).toBeNull()
  })

  it('avisa UMA vez quando a imagem falha, para a página repedir as URLs', () => {
    // A assinatura dura uma hora. Feed aberto e esquecido numa aba passa disso.
    const aoFalhar = vi.fn()
    const { container } = desenhar(COM_IMAGEM, { 'corpo/a.png': 'https://storage/velha' }, aoFalhar)
    const img = container.querySelector('img') as HTMLImageElement
    fireEvent.error(img)
    fireEvent.error(img)
    expect(aoFalhar).toHaveBeenCalledTimes(1)
    expect(aoFalhar).toHaveBeenCalledWith('corpo/a.png')
  })
})

describe('vídeo', () => {
  it('monta o endereço do YouTube de template, a partir do id', () => {
    // O banco guarda provedor + id justamente para que o endereço nasça aqui.
    const { container } = desenhar(doc({ type: 'video', attrs: { provedor: 'youtube', videoId: 'dQw4w9WgXcQ' } }))
    const iframe = container.querySelector('iframe')
    expect(iframe?.getAttribute('src')).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ')
    expect(iframe?.getAttribute('title')).toBeTruthy()
  })

  it('monta o endereço do Vimeo de template', () => {
    const { container } = desenhar(doc({ type: 'video', attrs: { provedor: 'vimeo', videoId: '123456789' } }))
    expect(container.querySelector('iframe')?.getAttribute('src')).toBe(
      'https://player.vimeo.com/video/123456789',
    )
  })

  it('não desenha nada para provedor desconhecido', () => {
    const { container } = desenhar(doc({ type: 'video', attrs: { provedor: 'evil', videoId: 'x' } }))
    expect(container.querySelector('iframe')).toBeNull()
  })
})
