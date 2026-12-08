import { useRef, type CSSProperties, type ReactNode } from 'react'
import type { DocBlog, MarcaBlog, NoBlog } from './conteudo'
import { VideoEmbed } from './VideoEmbed'

/**
 * A leitura do post formatado: documento → elementos React.
 *
 * ─── NENHUM `dangerouslySetInnerHTML` ──────────────────────────────────────
 *
 * Cada tipo de nó vira um elemento de uma tabela fixa, e o que não está na
 * tabela vira NADA. É esta propriedade que permite guardar o post como
 * documento sem carregar um sanitizador de HTML: não existe caminho entre o
 * que está no banco e o parser de markup do navegador.
 *
 * Isso importa mesmo com a validação do servidor no lugar. `service_role`
 * ignora a allowlist, e um script de manutenção que escrevesse direto na
 * tabela poderia gravar um `type` estranho. Aqui ele simplesmente não desenha.
 *
 * ─── A DIVERGÊNCIA POSSÍVEL É BENIGNA ──────────────────────────────────────
 *
 * Esta tabela e a de `conteudo.ts` são escritas à mão, e podem divergir. A
 * falha tem uma direção só: o render mostra MENOS do que foi salvo, nunca
 * mais. Um tipo aceito aqui e recusado lá nunca chega; um aceito lá e ignorado
 * aqui some da tela, o que é visível e corrigível.
 */

interface Props {
  doc: DocBlog
  /** path do bucket → URL assinada, resolvidas por `GET /posts/:id/midias`. */
  urls: Record<string, string>
  /** Chamado quando uma imagem falha — a página repede as URLs assinadas. */
  aoFalharImagem?: (path: string) => void
}

export function ConteudoRender({ doc, urls, aoFalharImagem }: Props) {
  return (
    <>
      {doc.content.map((no, i) => (
        <No key={i} no={no} urls={urls} aoFalharImagem={aoFalharImagem} />
      ))}
    </>
  )
}

/* ────────────────────────────── Um nó ──────────────────────────────────── */

function atributo(no: NoBlog, nome: string): unknown {
  return no.attrs != null ? no.attrs[nome] : undefined
}

/** Alinhamento vira estilo; ausente não vira `undefined` no DOM. */
function estiloDoBloco(no: NoBlog): CSSProperties | undefined {
  const alinhamento = atributo(no, 'textAlign')
  return typeof alinhamento === 'string' ? { textAlign: alinhamento as CSSProperties['textAlign'] } : undefined
}

function No({ no, urls, aoFalharImagem }: { no: NoBlog } & Omit<Props, 'doc'>) {
  const filhos = (
    <>
      {(no.content ?? []).map((f, i) => (
        <No key={i} no={f} urls={urls} aoFalharImagem={aoFalharImagem} />
      ))}
    </>
  )

  switch (no.type) {
    case 'text':
      return <Texto no={no} />
    case 'paragraph':
      return <p style={estiloDoBloco(no)}>{filhos}</p>
    case 'heading': {
      const nivel = atributo(no, 'level')
      // Só 2 e 3 existem: o H1 da página é o título do post, desenhado pelo
      // card. Um H1 no corpo duplicaria a hierarquia para leitor de tela.
      if (nivel === 3) return <h3 style={estiloDoBloco(no)}>{filhos}</h3>
      return <h2 style={estiloDoBloco(no)}>{filhos}</h2>
    }
    case 'bulletList':
      return <ul>{filhos}</ul>
    case 'orderedList': {
      const inicio = atributo(no, 'start')
      return <ol start={typeof inicio === 'number' ? inicio : undefined}>{filhos}</ol>
    }
    case 'listItem':
      return <li>{filhos}</li>
    case 'blockquote':
      return <blockquote>{filhos}</blockquote>
    case 'horizontalRule':
      return <hr />
    case 'hardBreak':
      return <br />
    case 'imagem':
      return <Imagem no={no} urls={urls} aoFalharImagem={aoFalharImagem} />
    case 'video':
      return <Video no={no} />
    case 'table':
      // O wrapper é o que faz a tabela larga rolar dentro do card em vez de
      // esticar o post inteiro no celular.
      return (
        <div className="bg-rich-tbl">
          <table>
            <tbody>{filhos}</tbody>
          </table>
        </div>
      )
    case 'tableRow':
      return <tr>{filhos}</tr>
    case 'tableCell':
      return (
        <td colSpan={numeroOuUm(atributo(no, 'colspan'))} rowSpan={numeroOuUm(atributo(no, 'rowspan'))}>
          {filhos}
        </td>
      )
    case 'tableHeader':
      return (
        <th colSpan={numeroOuUm(atributo(no, 'colspan'))} rowSpan={numeroOuUm(atributo(no, 'rowspan'))}>
          {filhos}
        </th>
      )
    default:
      // Tipo fora da tabela: nada. Ver o cabeçalho deste arquivo.
      return null
  }
}

function numeroOuUm(valor: unknown): number | undefined {
  return typeof valor === 'number' && valor > 1 ? valor : undefined
}

/* ───────────────────────────── Texto e marcas ──────────────────────────── */

/**
 * O texto com as marcas aplicadas, de dentro para fora.
 *
 * A ordem importa pouco visualmente, mas inverter produziria `<strong>` dentro
 * de `<em>` num trecho e o contrário no vizinho, o que atrapalha a leitura do
 * HTML por quem for depurar. Aplicar sempre na ordem gravada mantém previsível.
 */
function Texto({ no }: { no: NoBlog }) {
  let elemento: ReactNode = no.text ?? ''
  for (const marca of no.marks ?? []) {
    elemento = aplicarMarca(marca, elemento)
  }
  return <>{elemento}</>
}

function aplicarMarca(marca: MarcaBlog, dentro: ReactNode): ReactNode {
  const attrs = marca.attrs ?? {}
  switch (marca.type) {
    case 'bold':
      return <strong>{dentro}</strong>
    case 'italic':
      return <em>{dentro}</em>
    case 'underline':
      return <u>{dentro}</u>
    case 'strike':
      return <s>{dentro}</s>
    case 'link': {
      const href = typeof attrs.href === 'string' ? attrs.href : undefined
      if (href == null) return dentro
      // `noopener` não é enfeite: sem ele a página aberta ganha `window.opener`
      // e consegue navegar a aba do portal para onde quiser.
      return (
        <a href={href} target="_blank" rel="noopener noreferrer">
          {dentro}
        </a>
      )
    }
    case 'textStyle': {
      const estilo: CSSProperties = {}
      if (typeof attrs.color === 'string') estilo.color = attrs.color
      if (typeof attrs.fontSize === 'string') estilo.fontSize = attrs.fontSize
      // A família vem do que foi colado e pode não existir na máquina de quem
      // lê — por isso o validador guarda a PILHA inteira (`"Calibri", Arial,
      // sans-serif`): o navegador desce nela até achar uma que tenha.
      if (typeof attrs.fontFamily === 'string') estilo.fontFamily = attrs.fontFamily
      // Trecho sem nenhum dos três (a marca sobreviveu, o enfeite não): o
      // `<span>` vazio só somaria um elemento sem efeito.
      if (Object.keys(estilo).length === 0) return dentro
      return <span style={estilo}>{dentro}</span>
    }
    case 'highlight': {
      const cor = typeof attrs.color === 'string' ? attrs.color : undefined
      return <mark style={cor != null ? { backgroundColor: cor } : undefined}>{dentro}</mark>
    }
    default:
      // Marca desconhecida: o texto continua, a marca não. Mesma direção de
      // falha dos nós — mostra menos, nunca mais.
      return dentro
  }
}

/* ──────────────────────────── Imagem e vídeo ───────────────────────────── */

function Imagem({ no, urls, aoFalharImagem }: { no: NoBlog } & Omit<Props, 'doc'>) {
  const path = atributo(no, 'path')
  const jaAvisou = useRef(false)
  if (typeof path !== 'string') return null

  const url = urls[path]
  // Sem URL ainda: as assinaturas vêm numa segunda requisição, e um `<img>` de
  // src vazio pisca o ícone de imagem quebrada em todo post que tem foto.
  if (url == null) return null

  const alt = atributo(no, 'alt')
  return (
    <img
      src={url}
      alt={typeof alt === 'string' ? alt : ''}
      loading="lazy"
      onError={() => {
        // Uma vez só: a página repede as URLs, e o `<img>` que ainda falhar
        // depois disso não deve realimentar o pedido em laço.
        if (jaAvisou.current) return
        jaAvisou.current = true
        aoFalharImagem?.(path)
      }}
    />
  )
}

function Video({ no }: { no: NoBlog }) {
  const provedor = atributo(no, 'provedor')
  const videoId = atributo(no, 'videoId')
  return (
    <VideoEmbed
      provedor={typeof provedor === 'string' ? provedor : null}
      videoId={typeof videoId === 'string' ? videoId : null}
    />
  )
}
