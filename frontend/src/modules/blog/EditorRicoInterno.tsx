import { useRef } from 'react'
import {
  EditorContent,
  Node,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  useEditor,
  type Editor,
} from '@tiptap/react'
import { Esqueleto, GrupoDeEsqueleto } from '../../shared/components'
import StarterKit from '@tiptap/starter-kit'
import Image from '@tiptap/extension-image'
import Highlight from '@tiptap/extension-highlight'
import TextAlign from '@tiptap/extension-text-align'
import { TableKit } from '@tiptap/extension-table'
import { Color, FontFamily, FontSize, TextStyle } from '@tiptap/extension-text-style'
import type { DocBlog } from './conteudo'
import { VideoEmbed } from './VideoEmbed'
import type { EditorRicoProps } from './EditorRico'
import { BarraDeFerramentas } from './BarraDeFerramentas'
import { comUrlsDeImagem } from './lib'
import { imagensDe, resolverImagensColadas, subirImagem } from './imagensColadas'

/**
 * O editor de verdade. Só é baixado quando a aba "Nova postagem" abre — ver
 * `EditorRico.tsx`, que é o limite de carregamento.
 *
 * ─── O SCHEMA É O MESMO DO SERVIDOR, E TEM DE SER ──────────────────────────
 *
 * Cada extensão ligada aqui corresponde a uma linha de `TIPOS_DE_NO` ou
 * `TIPOS_DE_MARCA` em `conteudo.ts`. Ligar uma que o servidor não conhece não
 * produz um post estranho: produz um 400 na hora de publicar, depois de a
 * pessoa ter escrito tudo. Por isso `code` e `codeBlock` do StarterKit vão
 * DESLIGADOS — eles existem no pacote, não existem na allowlist, e um crase
 * digitado sem querer viraria bloco de código que o servidor recusa.
 *
 * ─── O DOCUMENTO ENTRA UMA VEZ, NA MONTAGEM ────────────────────────────────
 *
 * `content` é lido só quando o editor nasce, e trocar de post REMONTA este
 * componente inteiro — quem garante isso é o `key` que a página passa. Não há
 * efeito nenhum aqui mexendo no editor depois de montado, e é de propósito:
 *
 * A primeira versão tinha um `useEffect` que chamava `editor.commands
 * .setContent()` para trocar o documento. Ele quebrava a página com
 * "can't access property commands, this.commandManager is null": em
 * desenvolvimento o React monta, desmonta e remonta os efeitos, e o efeito
 * remontado rodava sobre a instância JÁ DESTRUÍDA do editor.
 *
 * Dava para blindar com `if (editor.isDestroyed) return`, mas remontar por
 * `key` é mais simples e apaga a classe inteira de problema — não sobra nenhum
 * caminho em que o editor seja tocado fora do seu próprio ciclo de vida.
 */

/**
 * A imagem do post guarda o CAMINHO no bucket, não a URL.
 *
 * `src` viaja junto só para o editor conseguir desenhar a foto enquanto a
 * pessoa escreve — o servidor não copia esse atributo (ele não está na linha
 * de `imagem` da tabela de tipos), então nunca chega ao banco. É de propósito:
 * URL assinada expira, e um documento com URL gravada teria imagem quebrada
 * pouco depois de publicado.
 */
const Imagem = Image.extend({
  name: 'imagem',
  addAttributes() {
    return {
      path: { default: null },
      src: { default: null },
      alt: { default: null },
    }
  },
})

/**
 * O vídeo incorporado — nó próprio, sem pacote.
 *
 * Não existe extensão pronta que guarde PROVEDOR + ID em vez da URL, e é
 * justamente isso que faz o vídeo ser seguro aqui: o endereço do iframe nasce
 * de template em `VideoEmbed`, a partir de um id que o servidor valida contra
 * `[A-Za-z0-9_-]`. Uma extensão que guardasse `src` devolveria ao banco o poder
 * de escolher que página abre dentro do portal.
 *
 * `atom: true` porque o vídeo não tem conteúdo editável: o cursor passa por
 * cima dele, não por dentro.
 */
const Video = Node.create({
  name: 'video',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() {
    return { provedor: { default: null }, videoId: { default: null } }
  },
  parseHTML() {
    return [{ tag: 'div[data-video-id]' }]
  },
  renderHTML({ HTMLAttributes }) {
    return ['div', { 'data-video-id': HTMLAttributes.videoId, 'data-video-provedor': HTMLAttributes.provedor }]
  },
  addNodeView() {
    // O mesmo componente da leitura, para o que se vê escrevendo ser o que sai
    // publicado. `contentEditable={false}` impede o ProseMirror de tentar pôr
    // cursor dentro do iframe.
    return ReactNodeViewRenderer(({ node }: { node: { attrs: Record<string, unknown> } }) => (
      <NodeViewWrapper className="bg-video-no" contentEditable={false}>
        <VideoEmbed
          provedor={typeof node.attrs.provedor === 'string' ? node.attrs.provedor : null}
          videoId={typeof node.attrs.videoId === 'string' ? node.attrs.videoId : null}
        />
      </NodeViewWrapper>
    ))
  },
})

const EXTENSOES = [
  StarterKit.configure({
    // Fora da allowlist do servidor — ver o cabeçalho.
    code: false,
    codeBlock: false,
    // H1 é o título do post, desenhado pelo card do feed.
    heading: { levels: [2, 3] },
    link: {
      openOnClick: false,
      protocols: ['http', 'https', 'mailto'],
    },
  }),
  TextStyle,
  Color,
  FontSize,
  /*
   * `FontFamily` existe para a colagem, não para a barra: sem ela o
   * ProseMirror descarta `font-family` no paste e o texto do Word chega todo na
   * fonte do portal. Com ela a família atravessa, e o servidor a guarda como
   * veio — ver `familiaDeFonte` em `conteudo.ts`.
   */
  FontFamily,
  Highlight.configure({ multicolor: true }),
  TextAlign.configure({ types: ['heading', 'paragraph'] }),
  Imagem,
  Video,
  /*
   * `resizable: false` de propósito. A coluna redimensionável do TipTap grava
   * `colwidth` em pixels, e o servidor não copia esse atributo — a largura
   * ajustada com esforço sumiria ao publicar, que é pior que não oferecer o
   * recurso. A tabela do post ocupa a largura do card e rola de lado no
   * celular, o que é o comportamento que o feed precisa.
   */
  TableKit.configure({ table: { resizable: false } }),
]

export default function EditorRicoInterno({ valor, aoMudar, urls, aoAvisar }: EditorRicoProps) {
  /**
   * As imagens coladas que estão subindo agora, pelo `src` com que chegaram.
   *
   * `useRef` e não estado: ninguém redesenha por causa dela, e um estado novo a
   * cada upload remontaria o que não precisa remontar. Ver `imagensColadas.ts`
   * para o porquê de a varredura precisar deste guarda.
   */
  const subindo = useRef<Set<string>>(new Set())

  /**
   * Imagem colada ou arrastada como ARQUIVO.
   *
   * Sem isto, colar um print não faz nada: o ProseMirror ignora `files` no
   * clipboard, e a imagem simplesmente não aparecia. Devolve `true` para o
   * editor não tentar mais nada com o evento — o nó entra quando o upload
   * termina, com o `path` que o servidor devolveu.
   */
  function receberArquivos(
    vista: Editor['view'],
    arquivos: File[],
    posicao: number | null,
  ): boolean {
    if (arquivos.length === 0) return false
    void (async () => {
      let onde = posicao
      for (const arquivo of arquivos) {
        try {
          const { path, url } = await subirImagem(arquivo)
          if (vista.isDestroyed) return
          const no = vista.state.schema.nodes.imagem.create({ path, src: url, alt: arquivo.name })
          const tr = vista.state.tr
          if (onde == null) tr.replaceSelectionWith(no)
          else {
            tr.insert(onde, no)
            onde += no.nodeSize
          }
          vista.dispatch(tr)
        } catch (e) {
          aoAvisar(e instanceof Error ? e.message : 'Não foi possível enviar a imagem colada.')
        }
      }
    })()
    return true
  }

  const editor = useEditor({
    extensions: EXTENSOES,
    content: valor != null ? comUrlsDeImagem(valor, urls) : '',
    editorProps: {
      attributes: {
        class: 'bg-prosa',
        'aria-label': 'Texto da postagem',
        'data-placeholder': 'Escreva aqui o conteúdo da postagem…',
      },
      handlePaste: (vista, evento) =>
        receberArquivos(vista, imagensDe(evento.clipboardData), null),
      /* `movendo` é o arraste DE DENTRO do próprio editor — mexer nele seria
         duplicar a imagem que a pessoa só queria reposicionar. */
      handleDrop: (vista, evento, _fatia, movendo) => {
        if (movendo) return false
        const arrasto = evento as DragEvent
        const alvo = vista.posAtCoords({ left: arrasto.clientX, top: arrasto.clientY })
        return receberArquivos(vista, imagensDe(arrasto.dataTransfer), alvo?.pos ?? null)
      },
    },
    onUpdate: ({ editor: e }) => {
      aoMudar(e.getJSON() as DocBlog)
      // A colagem de HTML (Word, Docs, outra página) traz a imagem embutida no
      // `src`, sem passar por `handlePaste`. Quem termina o serviço é a
      // varredura — ela é idempotente, então rodar a cada tecla é barato.
      void resolverImagensColadas(e, subindo.current, aoAvisar)
    },
  })

  if (editor == null) {
    /* O chunk chegou, o editor ainda está montando: o mesmo desenho do fallback
       do `Suspense`, para a troca entre os dois não piscar. */
    return (
      <GrupoDeEsqueleto rotulo="Carregando o editor…" className="skel-pilha">
        <Esqueleto altura={38} radius={10} />
        <Esqueleto altura={220} radius={10} />
      </GrupoDeEsqueleto>
    )
  }

  return (
    <div className="bg-editor-wrap">
      <BarraDeFerramentas editor={editor} aoAvisar={aoAvisar} />
      <div className="bg-editor">
        <EditorContent editor={editor} />
      </div>
    </div>
  )
}
