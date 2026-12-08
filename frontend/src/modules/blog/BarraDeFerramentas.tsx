import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Editor } from '@tiptap/react'
import { useEditorState } from '@tiptap/react'
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Baseline,
  Bold,
  Heading2,
  Heading3,
  Highlighter,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Pilcrow,
  Quote,
  RemoveFormatting,
  Rows3,
  Strikethrough,
  Table,
  Trash2,
  Underline as UnderlineIcon,
  Unlink,
  Columns3,
  Film,
  Redo2,
  Undo2,
} from 'lucide-react'
import { subirImagem } from './imagensColadas'
import { CORES_DE_MARCACAO, CORES_DE_TEXTO, TAMANHOS_DE_FONTE, parseUrlDeVideo } from './conteudo'

/**
 * A barra de formatação.
 *
 * ─── O `onMouseDown` COM `preventDefault` NÃO É DETALHE ────────────────────
 *
 * Sem ele, o clique no botão tira o foco do editor ANTES do `onClick` rodar, a
 * seleção se perde, e o comando aplica em cursor vazio: a pessoa seleciona uma
 * palavra, clica em negrito, e nada acontece. É o bug clássico de toolbar sobre
 * `contenteditable`, e a correção mora em `BotaoTb`.
 *
 * ─── AS CORES DA MARCA PRIMEIRO, O RESTO DEPOIS ────────────────────────────
 *
 * As amostras de `CORES_DE_TEXTO` e `CORES_DE_MARCACAO` continuam sendo o
 * caminho de um clique, porque são as cores da marca e são as que ficam legíveis
 * nos dois temas. O que mudou é que elas deixaram de ser o único caminho: o
 * validador passou a aceitar qualquer cor legível, então o seletor termina com
 * um `<input type="color">` para a cor que o RH quiser.
 *
 * Antes isso não podia existir — o servidor recusava o que não estava na paleta,
 * e um seletor livre ofereceria 16 milhões de cores das quais 15 milhões
 * voltariam em 400 depois de a pessoa ter escrito tudo.
 */

interface Props {
  editor: Editor
  aoAvisar: (msg: string) => void
}

export function BarraDeFerramentas({ editor, aoAvisar }: Props) {
  const inputImagem = useRef<HTMLInputElement>(null)
  const [subindo, setSubindo] = useState(false)
  const [campoDeLink, setCampoDeLink] = useState(false)
  const [campoDeVideo, setCampoDeVideo] = useState(false)

  /*
   * O que está ativo na seleção atual. Vem do `useEditorState` porque no TipTap
   * 3 o `useEditor` NÃO re-renderiza a cada transação — sem isto os botões
   * ficariam com o destaque congelado no estado do primeiro render.
   */
  const estado = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      negrito: e.isActive('bold'),
      italico: e.isActive('italic'),
      sublinhado: e.isActive('underline'),
      tachado: e.isActive('strike'),
      h2: e.isActive('heading', { level: 2 }),
      h3: e.isActive('heading', { level: 3 }),
      paragrafo: e.isActive('paragraph'),
      marcadores: e.isActive('bulletList'),
      numerada: e.isActive('orderedList'),
      citacao: e.isActive('blockquote'),
      link: e.isActive('link'),
      esquerda: e.isActive({ textAlign: 'left' }),
      centro: e.isActive({ textAlign: 'center' }),
      direita: e.isActive({ textAlign: 'right' }),
      justificado: e.isActive({ textAlign: 'justify' }),
      podeDesfazer: e.can().undo(),
      podeRefazer: e.can().redo(),
      naTabela: e.isActive('table'),
      // `getAttributes` devolve {} fora de um trecho com tamanho — o `?? ''`
      // é o que deixa o <select> cair no rótulo "Tamanho".
      tamanho: (e.getAttributes('textStyle').fontSize as string | undefined) ?? '',
      familia: (e.getAttributes('textStyle').fontFamily as string | undefined) ?? '',
    }),
  })

  async function inserirImagem(arquivos: FileList | null) {
    const arquivo = arquivos?.[0]
    if (arquivo == null) return
    setSubindo(true)
    try {
      // A rota devolve o PATH e uma URL assinada. O path é o que fica no
      // documento; a URL serve só para a imagem aparecer enquanto se escreve.
      // A função é compartilhada com a colagem e o arraste (`imagensColadas`):
      // três portas de entrada, um lugar só que conhece a rota.
      const { path, url } = await subirImagem(arquivo)
      // `insertContent` em vez de `setImage`: o nó foi renomeado para `imagem`
      // e ganhou o atributo `path`, que a assinatura do comando original não
      // conhece. Inserir o nó explicitamente também deixa claro, aqui, o que
      // vai para o documento — path e src, sem URL nenhuma gravada.
      editor
        .chain()
        .focus()
        .insertContent({ type: 'imagem', attrs: { path, src: url, alt: arquivo.name } })
        .run()
    } catch (e) {
      aoAvisar(e instanceof Error ? e.message : 'Não foi possível enviar a imagem.')
    } finally {
      setSubindo(false)
      // Sem isto, escolher o MESMO arquivo de novo não dispara `change`.
      if (inputImagem.current) inputImagem.current.value = ''
    }
  }

  /**
   * Confirma o vídeo colado no campo da barra.
   *
   * O que entra no documento é PROVEDOR + ID, nunca a URL — `parseUrlDeVideo` é
   * a mesma função que o servidor roda, então o que passa aqui passa lá.
   */
  function confirmarVideo(endereco: string) {
    const video = parseUrlDeVideo(endereco)
    if (video == null) {
      aoAvisar('Link não reconhecido. Use um endereço do YouTube ou do Vimeo.')
      return
    }
    editor.chain().focus().insertContent({ type: 'video', attrs: video }).run()
    setCampoDeVideo(false)
  }

  /**
   * Confirma o link digitado no campo da própria barra.
   *
   * Campo, e não `window.prompt`: o prompt bloqueia a página inteira, não tem
   * como ser estilizado e é indirigível em teste. O portal já está saindo dele
   * em vagas, e não faz sentido esta tela nascer no padrão antigo.
   *
   * A régua é a MESMA do servidor (`enderecoDeLink` em `conteudo.ts`), aplicada
   * antes: recusar aqui poupa a pessoa de descobrir só na hora de publicar.
   */
  function confirmarLink(endereco: string) {
    try {
      const url = new URL(endereco.trim())
      if (!['http:', 'https:', 'mailto:'].includes(url.protocol)) throw new Error('protocolo')
      editor.chain().focus().setLink({ href: url.href }).run()
      setCampoDeLink(false)
    } catch {
      aoAvisar('Endereço inválido. Use um link começando com https://.')
    }
  }

  return (
    <div className="bg-tb" role="toolbar" aria-label="Formatação do texto">
      <BotaoTb titulo="Desfazer" ativo={false} desabilitado={!estado.podeDesfazer} aoClicar={() => editor.chain().focus().undo().run()}>
        <Undo2 />
      </BotaoTb>
      <BotaoTb titulo="Refazer" ativo={false} desabilitado={!estado.podeRefazer} aoClicar={() => editor.chain().focus().redo().run()}>
        <Redo2 />
      </BotaoTb>

      <Separador />

      <BotaoTb titulo="Parágrafo" ativo={estado.paragrafo} aoClicar={() => editor.chain().focus().setParagraph().run()}>
        <Pilcrow />
      </BotaoTb>
      <BotaoTb titulo="Título" ativo={estado.h2} aoClicar={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}>
        <Heading2 />
      </BotaoTb>
      <BotaoTb titulo="Subtítulo" ativo={estado.h3} aoClicar={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}>
        <Heading3 />
      </BotaoTb>

      <select
        className="bg-tb-sel"
        aria-label="Tamanho da fonte"
        title="Tamanho da fonte"
        value={estado.tamanho}
        onChange={(e) =>
          e.target.value === ''
            ? editor.chain().focus().unsetFontSize().run()
            : editor.chain().focus().setFontSize(e.target.value).run()
        }
      >
        <option value="">Tamanho</option>
        {tamanhosComOAtual(estado.tamanho).map((t) => (
          <option key={t} value={t}>
            {t.replace('px', '')}
          </option>
        ))}
      </select>

      <select
        className="bg-tb-sel"
        aria-label="Fonte"
        title="Fonte"
        value={estado.familia}
        onChange={(e) =>
          e.target.value === ''
            ? editor.chain().focus().unsetFontFamily().run()
            : editor.chain().focus().setFontFamily(e.target.value).run()
        }
      >
        <option value="">Fonte</option>
        {/* A fonte colada de fora (`Calibri`, `Aptos`) entra na lista como
            primeira opção, senão o <select> cairia no rótulo "Fonte" e trocar
            qualquer outra coisa apagaria a família do trecho. */}
        {familiasComAAtual(estado.familia).map((f) => (
          <option key={f.valor} value={f.valor} style={{ fontFamily: f.valor }}>
            {f.nome}
          </option>
        ))}
      </select>

      <Separador />

      <BotaoTb titulo="Negrito" ativo={estado.negrito} aoClicar={() => editor.chain().focus().toggleBold().run()}>
        <Bold />
      </BotaoTb>
      <BotaoTb titulo="Itálico" ativo={estado.italico} aoClicar={() => editor.chain().focus().toggleItalic().run()}>
        <Italic />
      </BotaoTb>
      <BotaoTb titulo="Sublinhado" ativo={estado.sublinhado} aoClicar={() => editor.chain().focus().toggleUnderline().run()}>
        <UnderlineIcon />
      </BotaoTb>
      <BotaoTb titulo="Tachado" ativo={estado.tachado} aoClicar={() => editor.chain().focus().toggleStrike().run()}>
        <Strikethrough />
      </BotaoTb>

      <Separador />

      <SeletorDeCor
        titulo="Cor do texto"
        cores={CORES_DE_TEXTO}
        icone={<Baseline />}
        aoEscolher={(cor) =>
          cor == null
            ? editor.chain().focus().unsetColor().run()
            : editor.chain().focus().setColor(cor).run()
        }
      />
      <SeletorDeCor
        titulo="Marca-texto"
        cores={CORES_DE_MARCACAO}
        icone={<Highlighter />}
        aoEscolher={(cor) =>
          cor == null
            ? editor.chain().focus().unsetHighlight().run()
            : editor.chain().focus().toggleHighlight({ color: cor }).run()
        }
      />

      <Separador />

      <BotaoTb titulo="Alinhar à esquerda" ativo={estado.esquerda} aoClicar={() => editor.chain().focus().setTextAlign('left').run()}>
        <AlignLeft />
      </BotaoTb>
      <BotaoTb titulo="Centralizar" ativo={estado.centro} aoClicar={() => editor.chain().focus().setTextAlign('center').run()}>
        <AlignCenter />
      </BotaoTb>
      <BotaoTb titulo="Alinhar à direita" ativo={estado.direita} aoClicar={() => editor.chain().focus().setTextAlign('right').run()}>
        <AlignRight />
      </BotaoTb>
      <BotaoTb titulo="Justificar" ativo={estado.justificado} aoClicar={() => editor.chain().focus().setTextAlign('justify').run()}>
        <AlignJustify />
      </BotaoTb>

      <Separador />

      <BotaoTb titulo="Lista com marcadores" ativo={estado.marcadores} aoClicar={() => editor.chain().focus().toggleBulletList().run()}>
        <List />
      </BotaoTb>
      <BotaoTb titulo="Lista numerada" ativo={estado.numerada} aoClicar={() => editor.chain().focus().toggleOrderedList().run()}>
        <ListOrdered />
      </BotaoTb>
      <BotaoTb titulo="Citação" ativo={estado.citacao} aoClicar={() => editor.chain().focus().toggleBlockquote().run()}>
        <Quote />
      </BotaoTb>

      <Separador />

      <span className="bg-tb-cor">
        <BotaoTb
          titulo={estado.link ? 'Remover link' : 'Inserir link'}
          ativo={estado.link || campoDeLink}
          aoClicar={() => {
            if (estado.link) {
              editor.chain().focus().unsetLink().run()
              return
            }
            setCampoDeLink((a) => !a)
          }}
        >
          {estado.link ? <Unlink /> : <Link2 />}
        </BotaoTb>
        {campoDeLink && (
          <CampoDeEndereco
            rotulo="Endereço do link"
            inicial="https://"
            placeholder="https://"
            aoConfirmar={confirmarLink}
            aoFechar={() => setCampoDeLink(false)}
          />
        )}
      </span>
      <BotaoTb
        titulo={subindo ? 'Enviando a imagem…' : 'Inserir imagem'}
        ativo={false}
        desabilitado={subindo}
        aoClicar={() => inputImagem.current?.click()}
      >
        <ImagePlus />
      </BotaoTb>
      <span className="bg-tb-cor">
        <BotaoTb titulo="Inserir vídeo" ativo={campoDeVideo} aoClicar={() => setCampoDeVideo((a) => !a)}>
          <Film />
        </BotaoTb>
        {campoDeVideo && (
          <CampoDeEndereco
            rotulo="Link do vídeo"
            inicial=""
            placeholder="https://youtu.be/…"
            aoConfirmar={confirmarVideo}
            aoFechar={() => setCampoDeVideo(false)}
          />
        )}
      </span>
      <BotaoTb
        titulo="Inserir tabela"
        ativo={estado.naTabela}
        aoClicar={() =>
          editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
        }
      >
        <Table />
      </BotaoTb>
      <BotaoTb titulo="Linha divisória" ativo={false} aoClicar={() => editor.chain().focus().setHorizontalRule().run()}>
        <Minus />
      </BotaoTb>

      {/* Os controles de linha e coluna só aparecem DENTRO de uma tabela: fora
          dela seriam cinco botões permanentemente inertes na barra. */}
      {estado.naTabela && (
        <>
          <Separador />
          <BotaoTb titulo="Adicionar linha" ativo={false} aoClicar={() => editor.chain().focus().addRowAfter().run()}>
            <Rows3 />
          </BotaoTb>
          <BotaoTb titulo="Adicionar coluna" ativo={false} aoClicar={() => editor.chain().focus().addColumnAfter().run()}>
            <Columns3 />
          </BotaoTb>
          <BotaoTb titulo="Remover linha" ativo={false} aoClicar={() => editor.chain().focus().deleteRow().run()}>
            <Rows3 className="bg-tb-menos" />
          </BotaoTb>
          <BotaoTb titulo="Remover coluna" ativo={false} aoClicar={() => editor.chain().focus().deleteColumn().run()}>
            <Columns3 className="bg-tb-menos" />
          </BotaoTb>
          <BotaoTb titulo="Excluir a tabela" ativo={false} aoClicar={() => editor.chain().focus().deleteTable().run()}>
            <Trash2 />
          </BotaoTb>
        </>
      )}

      <Separador />

      <BotaoTb
        titulo="Limpar formatação"
        ativo={false}
        aoClicar={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}
      >
        <RemoveFormatting />
      </BotaoTb>

      <input
        ref={inputImagem}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        aria-label="Imagem para inserir no texto"
        onChange={(e) => void inserirImagem(e.target.files)}
      />
    </div>
  )
}

/* ──────────────────────── As listas dos dois <select> ──────────────────── */

/**
 * As fontes oferecidas pela barra.
 *
 * A lista é curta de propósito: são as famílias que existem em Windows, macOS e
 * Android ao mesmo tempo. Oferecer uma fonte que só uma das três tem produziria
 * um post que o autor vê de um jeito e o resto da empresa de outro — e cada
 * item leva a PILHA inteira, para o navegador descer nela até achar uma que
 * tenha.
 *
 * Não é teto: o servidor aceita qualquer família (ver `familiaDeFonte`), e a
 * fonte que vem colada de fora entra na lista pelo `familiasComAAtual`.
 */
const FAMILIAS_DE_FONTE = [
  { nome: 'Padrão do portal', valor: 'Inter, system-ui, sans-serif' },
  { nome: 'Arial', valor: 'Arial, Helvetica, sans-serif' },
  { nome: 'Calibri', valor: 'Calibri, Candara, Segoe, Optima, sans-serif' },
  { nome: 'Georgia', valor: 'Georgia, Cambria, "Times New Roman", serif' },
  { nome: 'Times New Roman', valor: '"Times New Roman", Times, serif' },
  { nome: 'Trebuchet', valor: '"Trebuchet MS", Tahoma, sans-serif' },
  { nome: 'Verdana', valor: 'Verdana, Geneva, sans-serif' },
  { nome: 'Courier', valor: '"Courier New", Courier, monospace' },
] as const

/**
 * A lista do <select>, com o valor do trecho atual garantido dentro dela.
 *
 * Sem isto o `value` do <select> aponta para uma opção que não existe, o
 * navegador cai na primeira (o rótulo), e a tela passa a MENTIR: o trecho está
 * em `11pt` e a barra diz "Tamanho". Pior, trocar a cor logo depois gravaria o
 * tamanho que o <select> mostrava, não o que o texto tinha.
 */
function tamanhosComOAtual(atual: string): string[] {
  const lista: string[] = [...TAMANHOS_DE_FONTE]
  return atual !== '' && !lista.includes(atual) ? [atual, ...lista] : lista
}

/** O mesmo para a fonte, com o nome que dá para ler na lista. */
function familiasComAAtual(atual: string): { nome: string; valor: string }[] {
  const lista = FAMILIAS_DE_FONTE.map((f) => ({ nome: f.nome, valor: f.valor }))
  if (atual === '' || lista.some((f) => f.valor === atual)) return lista
  // O nome é a primeira família da pilha, sem as aspas: é o que a pessoa
  // reconhece como "a fonte do texto que eu colei".
  const nome = atual.split(',')[0].trim().replace(/^['"]|['"]$/g, '')
  return [{ nome, valor: atual }, ...lista]
}

/* ────────────────────────────── Peças da barra ─────────────────────────── */

function Separador() {
  return <span className="bg-tb-sep" aria-hidden="true" />
}

function BotaoTb({
  titulo,
  ativo,
  desabilitado = false,
  aoClicar,
  children,
}: {
  titulo: string
  ativo: boolean
  desabilitado?: boolean
  aoClicar: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      className={`bg-tb-b ${ativo ? 'on' : ''}`.trim()}
      title={titulo}
      aria-label={titulo}
      aria-pressed={ativo}
      disabled={desabilitado}
      // O detalhe que sempre falta: sem ele o clique tira o foco do editor
      // antes do onClick, a seleção some, e o comando aplica no vazio.
      onMouseDown={(e) => e.preventDefault()}
      onClick={aoClicar}
    >
      {children}
    </button>
  )
}

/**
 * Um endereço digitado na própria barra — serve ao link e ao vídeo.
 *
 * Campo, e não `window.prompt`: o prompt bloqueia a página inteira, não se
 * estiliza e não se dirige em teste. O portal já está saindo dele em vagas.
 */
function CampoDeEndereco({
  rotulo,
  inicial,
  placeholder,
  aoConfirmar,
  aoFechar,
}: {
  rotulo: string
  inicial: string
  placeholder: string
  aoConfirmar: (endereco: string) => void
  aoFechar: () => void
}) {
  const [valor, setValor] = useState(inicial)
  return (
    <span className="bg-tb-pop bg-tb-link">
      <input
        autoFocus
        value={valor}
        aria-label={rotulo}
        placeholder={placeholder}
        onChange={(e) => setValor(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') aoConfirmar(valor)
          if (e.key === 'Escape') aoFechar()
        }}
      />
      <button type="button" className="bg-tb-ok" onMouseDown={(e) => e.preventDefault()} onClick={() => aoConfirmar(valor)}>
        Aplicar
      </button>
    </span>
  )
}

/** Amostras de cor num popover. `null` = tirar a cor. */
function SeletorDeCor({
  titulo,
  cores,
  icone,
  aoEscolher,
}: {
  titulo: string
  cores: readonly string[]
  icone: ReactNode
  aoEscolher: (cor: string | null) => void
}) {
  const [aberto, setAberto] = useState(false)
  const caixa = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (!aberto) return
    function fora(e: PointerEvent) {
      if (caixa.current != null && !caixa.current.contains(e.target as Node)) setAberto(false)
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') setAberto(false)
    }
    document.addEventListener('pointerdown', fora)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', fora)
      document.removeEventListener('keydown', escape)
    }
  }, [aberto])

  return (
    <span className="bg-tb-cor" ref={caixa}>
      <BotaoTb titulo={titulo} ativo={aberto} aoClicar={() => setAberto((a) => !a)}>
        {icone}
      </BotaoTb>
      {aberto && (
        <span className="bg-tb-pop" role="group" aria-label={titulo}>
          {cores.map((cor) => (
            <button
              key={cor}
              type="button"
              className="bg-tb-swatch"
              style={{ background: cor }}
              title={cor}
              aria-label={`${titulo}: ${cor}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                aoEscolher(cor)
                setAberto(false)
              }}
            />
          ))}
          <button
            type="button"
            className="bg-tb-semcor"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              aoEscolher(null)
              setAberto(false)
            }}
          >
            sem cor
          </button>
          {/* A cor livre fica DEPOIS das amostras: as da marca continuam sendo
              o caminho de um clique, e esta é a saída para o resto. O popover
              não fecha ao escolher — arrastar no seletor dispara `change` a
              cada tom, e fechar na primeira mudança impediria de ajustar. */}
          <label className="bg-tb-livre">
            <input
              type="color"
              aria-label={`${titulo}: outra cor`}
              onChange={(e) => aoEscolher(e.target.value)}
            />
            outra cor
          </label>
        </span>
      )}
    </span>
  )
}
