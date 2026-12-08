/**
 * O documento de um post do Blog: tabela de tipos, normalização e leitura.
 *
 * ─── POR QUE ESTE ARQUIVO NÃO TEM UM ÚNICO `import` ────────────────────────
 *
 * Ele existe em TRÊS cópias — esta, `backend/src/modules/blog/blog.conteudo.ts`
 * e `supabase/functions/api/modules/blog/blog.conteudo.ts` — e as três são
 * IDÊNTICAS byte a byte. As cópias gêmeas do resto do repositório divergem em
 * imports e classe de erro; esta não diverge em nada, e é de propósito: sem
 * import não há o que divergir, e `copias-gemeas.test.ts` consegue provar a
 * igualdade com um `toBe`. Uma regra de segurança que mora em três lugares
 * precisa de prova, não de disciplina.
 *
 * ─── POR QUE JSON, E NÃO HTML ──────────────────────────────────────────────
 *
 * Guardar HTML exigiria um sanitizador rodando em dois runtimes (Node e Deno) e
 * uma renderização por `dangerouslySetInnerHTML` — que hoje só existe em dois
 * pontos do repositório, ambos com SVG gerado localmente. Guardando a árvore,
 * a TABELA DE TIPOS é a lista de permissões, e a leitura mapeia tipo → elemento
 * React. É o mesmo argumento do `parseConteudo()` do Compliance, em escala
 * maior: seguro por construção, não por diligência.
 *
 * ─── A PROPRIEDADE QUE SUSTENTA TUDO ───────────────────────────────────────
 *
 * `normalizarConteudo` NUNCA faz spread do que recebeu. Para cada nó ela lê o
 * `type`, confere na tabela e MONTA UM OBJETO NOVO com só os atributos que
 * aquele tipo declara, cada um passado pelo seu próprio conversor. Um `onerror`
 * não é "removido": ele nunca chega a ser copiado. É a diferença entre uma
 * lista de proibições — que envelhece a cada atributo novo do HTML — e uma
 * lista de permissões, que não tem brecha para envelhecer.
 *
 * ─── O QUE LANÇA E O QUE SÓ PERDE O ENFEITE ────────────────────────────────
 *
 * A régua tem duas metades, e a divisão é por ORIGEM.
 *
 * ESTRUTURA lança: tipo de nó, tipo de marca, protocolo de link, provedor de
 * vídeo, id de vídeo, caminho de imagem, nível de título. Nada disso sai do
 * editor nem de uma colagem — o ProseMirror filtra pelo schema antes de chegar
 * aqui. Chegar significa POST feito à mão, e isso merece 400 com texto.
 *
 * FORMATAÇÃO não lança NUNCA: cor, cor de marcação, tamanho de fonte, família
 * de fonte e alinhamento. O post vem colado do Word, do Google Docs e do corpo
 * de e-mail, e nenhum dos três conhece a paleta da barra — eles mandam `11pt`,
 * `Calibri`, `rgb(68, 68, 68)` e `text-align: start`. A primeira versão tratava
 * a lista da barra como TETO e respondia 400 depois de a pessoa ter escrito
 * tudo: era o jeito mais rápido de o portal recusar uma postagem inteira por
 * causa de enfeite.
 *
 * O que essas cinco fazem é ADAPTAR: o que dá para entender entra na forma
 * canônica (cor em hex, tamanho em px dentro de um intervalo legível), e o que
 * não dá vira `null` — o texto fica, a formatação não. É a mesma direção de
 * falha do render em `ConteudoRender.tsx`: mostra menos do que foi colado,
 * nunca mais.
 */

/* ──────────────────────────── Tipos do documento ────────────────────────── */

export type ProvedorDeVideo = 'youtube' | 'vimeo'

export interface MarcaBlog {
  type: string
  attrs?: Record<string, unknown>
}

/**
 * Um nó do documento.
 *
 * `attrs` é opcional e NUNCA nulo — a normalização ou põe o objeto de
 * atributos, ou omite a chave. Permitir `null` só faria o tipo divergir do
 * `JSONContent` do editor sem descrever nenhum estado que exista de verdade.
 */
export interface NoBlog {
  type: string
  attrs?: Record<string, unknown>
  content?: NoBlog[]
  text?: string
  marks?: MarcaBlog[]
}

export interface DocBlog {
  type: 'doc'
  content: NoBlog[]
}

/** Erro de forma do documento. Cada backend o traduz no seu 400. */
export class ConteudoInvalido extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ConteudoInvalido'
  }
}

/* ──────────────────────────────── Os tetos ──────────────────────────────── */

/**
 * O TETO QUE QUEM ESCREVE VÊ: caracteres do corpo, medidos no texto achatado.
 *
 * É o único teto expresso na régua de quem escreve; os outros três são de
 * máquina — bytes, nós e profundidade — e post honesto não deveria encostar
 * neles. Dizer "200 KB de JSON" para quem acabou de escrever 12 mil caracteres
 * é recusar o trabalho sem dizer o que cortar.
 *
 * Medido no TEXTO e não no JSON serializado porque os dois divergem em uma
 * ordem de grandeza: cada trecho colado de um editor externo vira um nó com
 * marcas próprias de cor e tamanho, e 12 mil caracteres assim passam fácil de
 * 300 KB de documento. Era esse o teto que recusava a postagem — o tamanho do
 * documento, nunca o tamanho do que a pessoa tinha escrito.
 */
export const LIMITE_CARACTERES = 12_000
/**
 * Tamanho do documento serializado, medido no que CHEGOU — antes de percorrer.
 * Existe porque o custo de um post gigante não é de quem escreve; é de todo
 * mundo que abre o feed.
 *
 * Deixou de ser o teto efetivo e passou a ser rede contra entrada absurda: o
 * teto de verdade é `LIMITE_CARACTERES`, aplicado depois da normalização. A
 * folga é deliberada e tem motivo concreto — o editor manda atributos que o
 * servidor NÃO copia (o `src` da imagem, que numa colagem vem como base64
 * inteiro), e eles contam aqui apesar de nunca chegarem ao banco.
 *
 * O `fieldSize` do multer na rota vai explícito e ACIMA deste número: estourar
 * o do multer lança erro genérico (500 "Erro interno"), e este teto precisa
 * bater primeiro para a resposta ser 400 com texto útil.
 */
export const LIMITE_BYTES = 1_200_000
/** Aninhamento: lista dentro de lista dentro de célula. A validação recursiva
 *  e a renderização descem juntas, então o teto protege as duas. */
export const LIMITE_PROFUNDIDADE = 12
/**
 * Número de nós. Um documento raso com 50 mil parágrafos vazios cabe nos bytes,
 * não gasta um caractere do teto de texto e ainda assim trava a renderização —
 * por isso este teto não sai de cena junto com o de bytes.
 *
 * Alto o bastante para o pior caso legítimo: 12 mil caracteres colados de um
 * editor externo chegam partidos em muitos nós de texto, um por trecho com
 * formatação própria.
 */
export const LIMITE_NOS = 30_000

/* ─────────────────────── Paletas, sugestões e intervalos ───────────────── */

/**
 * Cores da marca (`index.css`, seção "Design tokens"), oferecidas como amostras
 * pela barra da tela.
 *
 * É SUGESTÃO, não teto: o validador aceita qualquer cor legível (ver `emHex`).
 * A lista existe para o caminho de um clique dar a cor certa da marca, não para
 * recusar a cor que veio colada de fora.
 */
export const CORES_DE_TEXTO = [
  '#2b2b2b', // ink
  '#5b5f6b', // biz
  '#26356e', // navy
  '#314898', // blue
  '#e63534', // red
  '#ef8219', // orange
  '#8bbf4a', // green
] as const

/** Marca-texto: tons claros, para o texto por cima continuar legível. */
export const CORES_DE_MARCACAO = ['#ffcd01', '#eaeef8', '#d8f0c0', '#ffd9d9'] as const

/**
 * Tamanhos oferecidos pela barra. 16px é o corpo padrão do post.
 *
 * Também sugestão: o validador aceita qualquer medida entre
 * `TAMANHO_MINIMO_PX` e `TAMANHO_MAXIMO_PX`, porque `11pt` do Word e
 * `0.875rem` do Docs não estão aqui e precisam entrar.
 */
export const TAMANHOS_DE_FONTE = ['12px', '14px', '16px', '20px', '24px'] as const

/** Protocolos que um link pode usar. Tudo fora daqui é recusado. */
const PROTOCOLOS_DE_LINK = ['http:', 'https:', 'mailto:']

const ALINHAMENTOS = ['left', 'center', 'right', 'justify']

/** Como os editores de fora escrevem o mesmo alinhamento. */
const SINONIMOS_DE_ALINHAMENTO: Record<string, string> = {
  start: 'left',
  end: 'right',
  'justify-all': 'justify',
  '-webkit-center': 'center',
}

/**
 * O intervalo de tamanho de fonte que o feed suporta.
 *
 * Não é censura de gosto: 400px arrebenta o card de quem lê e 2px não se lê. O
 * tamanho fora do intervalo é PRENDIDO na borda, nunca recusado — o post entra,
 * e entra legível.
 */
export const TAMANHO_MINIMO_PX = 8
export const TAMANHO_MAXIMO_PX = 96

/** Raiz do `rem` e base do `em` ao converter em px: o corpo do documento. */
const PX_DO_CORPO = 16

/** Teto da pilha de famílias de fonte (`"Times New Roman", Times, serif`). */
export const LIMITE_FAMILIA_DE_FONTE = 200

/* ─────────────────────────── Conversores de atributo ────────────────────── */

function textoOuNulo(valor: unknown, maximo: number): string | null {
  if (typeof valor !== 'string') return null
  const aparado = valor.trim()
  if (aparado === '') return null
  return aparado.slice(0, maximo)
}

function daLista<T extends string>(
  valor: unknown,
  lista: readonly T[],
  rotulo: string,
): T | null {
  if (valor == null || valor === '') return null
  if (typeof valor !== 'string' || !lista.includes(valor as T)) {
    throw new ConteudoInvalido(`Valor de ${rotulo} não permitido: ${String(valor)}.`)
  }
  return valor as T
}

/**
 * Uma cor qualquer, gravada na forma canônica — ou nada.
 *
 * O NAVEGADOR NÃO DEVOLVE O QUE A BARRA MANDOU. A barra aplica `#2b2b2b`; o
 * `style` do elemento guarda e devolve `rgb(43, 43, 43)`. São a mesma cor, e
 * comparar string com string recusava exatamente a cor que a própria barra
 * oferece — o erro era "Valor de cor não permitido: rgb(43, 43, 43)" ao tentar
 * publicar com a cor padrão do texto.
 *
 * A lista da barra DEIXOU DE SER TETO. Texto colado do Word, do Docs ou de um
 * e-mail traz a cor escolhida lá, e recusar o post por causa dela era descartar
 * o que a pessoa acabou de escrever. Entra qualquer cor que `emHex` consiga
 * ler; o que ele não lê (`transparent`, `inherit`, `var(--x)`, nome fora da
 * tabela) vira `null` — o texto fica, a cor não.
 *
 * O retorno é sempre hex, senão o mesmo tom entraria no banco escrito de três
 * jeitos diferentes.
 */
function corOuNada(valor: unknown): string | null {
  if (typeof valor !== 'string' || valor.trim() === '') return null
  return emHex(valor)
}

/**
 * Nomes de cor que texto colado produz de fato.
 *
 * A tabela do CSS tem 148 nomes, e resolvê-la inteira seria carregar um
 * dicionário num arquivo que não pode ter import. Estes são os 16 nomes básicos
 * do HTML mais os apelidos que aparecem em HTML de e-mail; nome fora daqui não
 * recusa a postagem, só não vira cor.
 */
const CORES_COM_NOME: Record<string, string> = {
  black: '#000000',
  silver: '#c0c0c0',
  gray: '#808080',
  grey: '#808080',
  white: '#ffffff',
  maroon: '#800000',
  red: '#ff0000',
  purple: '#800080',
  fuchsia: '#ff00ff',
  magenta: '#ff00ff',
  green: '#008000',
  lime: '#00ff00',
  olive: '#808000',
  yellow: '#ffff00',
  navy: '#000080',
  blue: '#0000ff',
  teal: '#008080',
  aqua: '#00ffff',
  cyan: '#00ffff',
  orange: '#ffa500',
}

/**
 * `#abc`, `#aabbcc`, `rgb()`, `rgba()`, `hsl()`, `hsla()` e nome básico →
 * `#aabbcc` minúsculo.
 *
 * As quatro notações entram porque as quatro aparecem: o navegador serializa
 * `rgb()`, o HTML de e-mail traz nome, e editor baseado em CSS moderno escreve
 * `hsl()`. Os dois separadores — vírgula e espaço — passam pelo mesmo caminho,
 * porque `rgb(0 0 0 / 50%)` é o que os navegadores novos geram.
 *
 * O alfa é IGNORADO de propósito: a cor do texto é sólida, e um tom translúcido
 * do mesmo canal é o mesmo tom. Ignorar é o que mantém o valor gravado
 * comparável; respeitar exigiria gravar `rgba` e abrir mão da forma canônica.
 */
function emHex(valor: string): string | null {
  const bruto = valor.trim().toLowerCase()

  const nome = CORES_COM_NOME[bruto]
  if (nome != null) return nome

  // 4 e 8 dígitos são hex com alfa; o alfa sai fora junto com o de `rgba`.
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(bruto)
  if (hex != null) {
    const d = hex[1]
    if (d.length <= 4) return `#${d[0]}${d[0]}${d[1]}${d[1]}${d[2]}${d[2]}`
    return `#${d.slice(0, 6)}`
  }

  const funcao = /^(rgba?|hsla?)\((.*)\)$/.exec(bruto)
  if (funcao == null) return null
  const partes = funcao[2].split(/[\s,/]+/).filter((parte) => parte !== '')
  if (partes.length < 3) return null

  if (funcao[1].startsWith('rgb')) {
    const canais = partes.slice(0, 3).map((parte) => medidaDeCanal(parte, 255))
    if (canais.some((n) => n == null)) return null
    return hexDeCanais(canais as number[])
  }

  const matiz = medidaDeCanal(partes[0].replace(/deg$/, ''), 360)
  const saturacao = medidaDeCanal(partes[1], 100)
  const luz = medidaDeCanal(partes[2], 100)
  if (matiz == null || saturacao == null || luz == null) return null
  return hexDeHsl(matiz, saturacao, luz)
}

/** Um canal de cor: número cru ou porcentagem do valor cheio. */
function medidaDeCanal(parte: string, cheio: number): number | null {
  const medida = /^(-?\d+(?:\.\d+)?)(%?)$/.exec(parte)
  if (medida == null) return null
  const n = Number(medida[1])
  if (!Number.isFinite(n)) return null
  return medida[2] === '%' ? (n / 100) * cheio : n
}

function hexDeCanais(canais: number[]): string {
  const canal = (n: number) =>
    Math.min(Math.max(Math.round(n), 0), 255)
      .toString(16)
      .padStart(2, '0')
  return `#${canais.map(canal).join('')}`
}

/** HSL → RGB pela fórmula do CSS Color 4, sem tabela e sem dependência. */
function hexDeHsl(matiz: number, saturacao: number, luz: number): string {
  const s = Math.min(Math.max(saturacao, 0), 100) / 100
  const l = Math.min(Math.max(luz, 0), 100) / 100
  const c = (1 - Math.abs(2 * l - 1)) * s
  const setor = (((matiz % 360) + 360) % 360) / 60
  const x = c * (1 - Math.abs((setor % 2) - 1))
  const base =
    setor < 1
      ? [c, x, 0]
      : setor < 2
        ? [x, c, 0]
        : setor < 3
          ? [0, c, x]
          : setor < 4
            ? [0, x, c]
            : setor < 5
              ? [x, 0, c]
              : [c, 0, x]
  const sobra = l - c / 2
  return hexDeCanais(base.map((n) => (n + sobra) * 255))
}

/**
 * Tamanho de fonte em qualquer unidade → px dentro do intervalo legível.
 *
 * As unidades são as que aparecem de verdade: `pt` é o Word (corpo 11pt), `rem`
 * e `em` são o Google Docs e o HTML de e-mail, `%` aparece em newsletter
 * antiga. Converter é o que faz o tamanho SOBREVIVER à colagem; recusar era
 * perder a postagem inteira por causa de meio ponto de diferença.
 *
 * Fora do intervalo o valor é PRENDIDO na borda, não recusado — ver
 * `TAMANHO_MINIMO_PX`. Palavra-chave (`larger`, `xx-large`) e expressão
 * (`calc(...)`) viram `null`: o trecho fica no tamanho do corpo, que é o que
 * quem colou já esperava ver.
 */
function tamanhoDeFonte(valor: unknown): string | null {
  if (typeof valor !== 'string') return null
  const medida = /^(\d+(?:\.\d+)?)(px|pt|pc|in|cm|mm|em|rem|%)?$/.exec(valor.trim().toLowerCase())
  if (medida == null) return null

  const n = Number(medida[1])
  const unidade = medida[2] ?? 'px'
  const emPx =
    unidade === 'px'
      ? n
      : unidade === 'pt'
        ? (n * 96) / 72
        : unidade === 'pc'
          ? n * 16
          : unidade === 'in'
            ? n * 96
            : unidade === 'cm'
              ? (n * 96) / 2.54
              : unidade === 'mm'
                ? (n * 96) / 25.4
                : unidade === '%'
                  ? (n / 100) * PX_DO_CORPO
                  : n * PX_DO_CORPO

  if (!Number.isFinite(emPx) || emPx <= 0) return null
  return `${Math.min(Math.max(Math.round(emPx), TAMANHO_MINIMO_PX), TAMANHO_MAXIMO_PX)}px`
}

/**
 * A pilha de famílias de fonte, como veio — ou nada.
 *
 * Aqui não há forma canônica para converter: `Calibri` não tem equivalente na
 * marca, e trocar por outra fonte seria mentir sobre o que a pessoa colou. O
 * que existe é o ALFABETO: nome de fonte tem letra, dígito, espaço, vírgula,
 * ponto, hífen e aspas, e nada mais.
 *
 * `;`, `(`, `)`, `{`, `}` e `:` ficam fora porque o valor vai para um `style`
 * inline. Hoje ele é aplicado por CSSOM (`style.fontFamily = …`), que não deixa
 * uma segunda propriedade entrar — mas a régua não pode depender do jeito como
 * UMA das três cópias renderiza.
 */
function familiaDeFonte(valor: unknown): string | null {
  if (typeof valor !== 'string') return null
  const bruto = valor.trim().replace(/\s+/g, ' ')
  if (bruto === '' || bruto.length > LIMITE_FAMILIA_DE_FONTE) return null
  return /^[\p{L}\p{N} ,.'"_-]+$/u.test(bruto) ? bruto : null
}

/**
 * Alinhamento do bloco. `start` e `end` do Google Docs viram esquerda e
 * direita; o que não é alinhamento vira `null` em vez de 400.
 */
function alinhamento(valor: unknown): string | null {
  if (typeof valor !== 'string') return null
  const bruto = valor.trim().toLowerCase()
  const nome = SINONIMOS_DE_ALINHAMENTO[bruto] ?? bruto
  return ALINHAMENTOS.includes(nome) ? nome : null
}

function inteiroOuNulo(valor: unknown, minimo: number, maximo: number): number | null {
  if (typeof valor !== 'number' || !Number.isInteger(valor)) return null
  if (valor < minimo || valor > maximo) return null
  return valor
}

/**
 * Caminho de arquivo no bucket. Vai direto para a key do Storage, então recusa
 * as duas fugas clássicas do prefixo pretendido: `..` e barra no começo ou
 * dobrada.
 */
function caminhoDeBucket(valor: unknown): string {
  const bruto = typeof valor === 'string' ? valor.trim() : ''
  const valido =
    bruto !== '' &&
    bruto.length <= 200 &&
    !bruto.includes('..') &&
    !bruto.includes('//') &&
    !bruto.startsWith('/') &&
    /^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(bruto)
  if (!valido) {
    throw new ConteudoInvalido(`Caminho de imagem inválido: ${String(valor)}.`)
  }
  return bruto
}

/**
 * Endereço de link. Usa o parser de URL do runtime em vez de regex — os dois
 * runtimes têm `URL`, e comparar `protocol` é o que resiste a
 * `java\tscript:` e às demais variações de escrita.
 *
 * As duas respostas para endereço ruim são DIFERENTES, e a diferença é a
 * origem:
 *
 * O que não é URL nenhuma (`#_Toc123456`, `../pagina`, texto solto) devolve
 * `null` e o trecho perde só o link. É o que o sumário do Word deixa em cada
 * título colado — sujeira, não ataque — e 400 ali era perder a postagem
 * inteira por causa de uma âncora que o autor nem sabe que existe.
 *
 * Protocolo fora da lista LANÇA. `javascript:` não sai de colagem: o schema do
 * editor recusa, e o navegador não serializa. Chegar aqui significa POST feito
 * à mão, e isso é a única coisa que esta função precisa gritar.
 */
function enderecoDeLink(valor: unknown): string | null {
  const bruto = typeof valor === 'string' ? valor.trim() : ''
  let protocolo = ''
  try {
    protocolo = new URL(bruto).protocol
  } catch {
    return null
  }
  if (!PROTOCOLOS_DE_LINK.includes(protocolo)) {
    throw new ConteudoInvalido(
      `Endereço de link não permitido: só http, https e mailto (recebido ${protocolo}).`,
    )
  }
  return bruto.slice(0, 2000)
}

/** Id de vídeo: só o alfabeto que YouTube e Vimeo usam de fato. */
function identificadorDeVideo(valor: unknown): string {
  const bruto = typeof valor === 'string' ? valor.trim() : ''
  if (!/^[A-Za-z0-9_-]{5,32}$/.test(bruto)) {
    throw new ConteudoInvalido(`Identificador de vídeo inválido: ${String(valor)}.`)
  }
  return bruto
}

/* ─────────────────────────── A tabela de tipos ──────────────────────────── */

type Construtor = (attrs: Record<string, unknown>) => Record<string, unknown> | null

/**
 * Um nó por linha: o construtor recebe os attrs brutos e devolve os attrs
 * NOVOS. Devolver `null` significa "este nó não tem atributos".
 *
 * Acrescentar um tipo aqui é a única forma de ele passar a existir — no
 * servidor E na renderização, que lê `TIPOS_DE_NO` para saber o que desenhar.
 */
export const TIPOS_DE_NO: Record<string, Construtor> = {
  paragraph: (a) => ({ textAlign: alinhamento(a.textAlign) }),
  heading: (a) => {
    const nivel = inteiroOuNulo(a.level, 2, 3)
    if (nivel == null) {
      throw new ConteudoInvalido('Nível de título não permitido: use 2 ou 3.')
    }
    return { level: nivel, textAlign: alinhamento(a.textAlign) }
  },
  bulletList: () => null,
  orderedList: (a) => ({ start: inteiroOuNulo(a.start, 1, 9_999) ?? 1 }),
  listItem: () => null,
  blockquote: () => null,
  horizontalRule: () => null,
  hardBreak: () => null,
  imagem: (a) => ({ path: caminhoDeBucket(a.path), alt: textoOuNulo(a.alt, 300) }),
  video: (a) => ({
    provedor: daLista(a.provedor, ['youtube', 'vimeo'] as const, 'provedor de vídeo'),
    videoId: identificadorDeVideo(a.videoId),
  }),
  table: () => null,
  tableRow: () => null,
  tableCell: (a) => ({
    colspan: inteiroOuNulo(a.colspan, 1, 20) ?? 1,
    rowspan: inteiroOuNulo(a.rowspan, 1, 20) ?? 1,
  }),
  tableHeader: (a) => ({
    colspan: inteiroOuNulo(a.colspan, 1, 20) ?? 1,
    rowspan: inteiroOuNulo(a.rowspan, 1, 20) ?? 1,
  }),
}

/** Uma marca por linha, mesma regra dos nós. */
export const TIPOS_DE_MARCA: Record<string, Construtor> = {
  bold: () => null,
  italic: () => null,
  underline: () => null,
  strike: () => null,
  // Sem `href` legível a marca fica sem atributo nenhum, e o render devolve só
  // o texto que estava dentro dela. Ver `enderecoDeLink`.
  link: (a) => {
    const href = enderecoDeLink(a.href)
    return href == null ? null : { href }
  },
  textStyle: (a) => ({
    color: corOuNada(a.color),
    fontSize: tamanhoDeFonte(a.fontSize),
    fontFamily: familiaDeFonte(a.fontFamily),
  }),
  highlight: (a) => ({ color: corOuNada(a.color) }),
}

/**
 * O que a coluna `texto` recebe quando o post não tem uma palavra — só imagem
 * ou vídeo. Constante porque `contarCaracteres` precisa reconhecê-lo para não
 * cobrar do autor caracteres que ele não escreveu.
 */
const SEM_TEXTO = '[postagem sem texto]'

/** Nós que valem uma quebra de parágrafo ao achatar em texto puro. */
const BLOCOS_DE_TEXTO = new Set([
  'paragraph',
  'heading',
  'listItem',
  'blockquote',
  'tableCell',
  'tableHeader',
])

/* ───────────────────────────── A normalização ───────────────────────────── */

function objeto(valor: unknown): Record<string, unknown> {
  return valor != null && typeof valor === 'object' && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : {}
}

function normalizarMarcas(bruto: unknown): MarcaBlog[] | undefined {
  if (!Array.isArray(bruto) || bruto.length === 0) return undefined
  const marcas: MarcaBlog[] = []
  for (const item of bruto) {
    const tipo = objeto(item).type
    if (typeof tipo !== 'string' || !(tipo in TIPOS_DE_MARCA)) {
      throw new ConteudoInvalido(`Marca de texto não permitida: ${String(tipo)}.`)
    }
    const attrs = TIPOS_DE_MARCA[tipo](objeto(objeto(item).attrs))
    marcas.push(attrs == null ? { type: tipo } : { type: tipo, attrs })
  }
  return marcas
}

function normalizarNo(bruto: unknown, profundidade: number, contador: { n: number }): NoBlog {
  contador.n += 1
  if (contador.n > LIMITE_NOS) {
    throw new ConteudoInvalido('Postagem grande demais: passou do limite de nós.')
  }
  if (profundidade > LIMITE_PROFUNDIDADE) {
    throw new ConteudoInvalido('Conteúdo aninhado fundo demais.')
  }

  const no = objeto(bruto)
  const tipo = no.type

  if (tipo === 'text') {
    if (typeof no.text !== 'string' || no.text === '') {
      throw new ConteudoInvalido('Nó de texto sem texto.')
    }
    const marcas = normalizarMarcas(no.marks)
    return marcas == null ? { type: 'text', text: no.text } : { type: 'text', text: no.text, marks: marcas }
  }

  if (typeof tipo !== 'string' || !(tipo in TIPOS_DE_NO)) {
    throw new ConteudoInvalido(`Tipo de conteúdo não permitido: ${String(tipo)}.`)
  }

  const attrs = TIPOS_DE_NO[tipo](objeto(no.attrs))
  const filhos = Array.isArray(no.content)
    ? no.content.map((f) => normalizarNo(f, profundidade + 1, contador))
    : undefined

  const saida: NoBlog = { type: tipo }
  if (attrs != null) saida.attrs = attrs
  if (filhos != null) saida.content = filhos
  return saida
}

/**
 * O portão. Recebe o que veio do navegador e devolve o documento reconstruído,
 * o texto plano para a coluna `texto` e os caminhos de imagem citados.
 *
 * Os três juntos porque saem da mesma árvore: separar convidaria a gravar um
 * `texto` que não corresponde ao `conteudo`, ou a assinar um path que o
 * documento não usa.
 */
export function normalizarConteudo(bruto: unknown): {
  doc: DocBlog
  texto: string
  paths: string[]
} {
  if (typeof bruto === 'string') {
    throw new ConteudoInvalido('Conteúdo inválido: esperava o documento, veio texto.')
  }
  const raiz = objeto(bruto)
  if (raiz.type !== 'doc') {
    throw new ConteudoInvalido('Conteúdo inválido: o documento precisa ser do tipo doc.')
  }
  // O teto de bytes vem ANTES de percorrer: medir depois é fazer o trabalho que
  // o teto existe para evitar.
  if (JSON.stringify(bruto).length > LIMITE_BYTES) {
    throw new ConteudoInvalido('Postagem grande demais. Reduza o texto ou as imagens.')
  }

  const contador = { n: 0 }
  const conteudo = Array.isArray(raiz.content)
    ? raiz.content.map((f) => normalizarNo(f, 1, contador))
    : []
  const doc: DocBlog = { type: 'doc', content: conteudo }

  // O teto de caracteres vem DEPOIS de normalizar, ao contrário do de bytes:
  // ele é medido no texto, e o texto só existe com o documento reconstruído.
  // O número entra na mensagem porque quem precisa cortar precisa saber quanto.
  const caracteres = contarCaracteres(doc)
  if (caracteres > LIMITE_CARACTERES) {
    throw new ConteudoInvalido(
      `Postagem muito longa: ${caracteres} caracteres. O máximo é ${LIMITE_CARACTERES}.`,
    )
  }

  return { doc, texto: textoDoConteudo(doc), paths: caminhosDeImagem(doc) }
}

/* ─────────────────────────────── A leitura ──────────────────────────────── */

/**
 * Achata o documento no texto plano da coluna `texto`.
 *
 * `texto` continua `not null` desde a 0023, e passa a ser derivado: é o
 * fallback do feed e a base de qualquer busca futura. Post que só tem imagem ou
 * vídeo recebe um marcador, porque string vazia não caberia na coluna.
 */
export function textoDoConteudo(doc: DocBlog): string {
  const blocos: string[] = []

  function desce(no: NoBlog): string {
    if (no.type === 'text') return no.text ?? ''
    if (no.type === 'imagem') return '[imagem]'
    if (no.type === 'video') return '[vídeo]'
    if (no.type === 'hardBreak') return '\n'
    return (no.content ?? []).map(desce).join('')
  }

  function percorre(no: NoBlog): void {
    if (BLOCOS_DE_TEXTO.has(no.type)) {
      // O bloco é a unidade de parágrafo. Um `listItem` guarda um `paragraph`
      // dentro; descer nos dois duplicaria a linha, então o de fora ganha.
      const dentro = (no.content ?? []).filter((f) => BLOCOS_DE_TEXTO.has(f.type))
      if (dentro.length === 0) {
        const texto = desce(no).trim()
        if (texto !== '') blocos.push(texto)
        return
      }
    }
    if (no.content == null) {
      const texto = desce(no).trim()
      if (texto !== '') blocos.push(texto)
      return
    }
    no.content.forEach(percorre)
  }

  doc.content.forEach(percorre)
  const texto = blocos.join('\n\n').trim()
  return texto === '' ? SEM_TEXTO : texto
}

/**
 * Quantos caracteres o corpo tem, pela régua do teto.
 *
 * É a MESMA função que o contador do editor chama e que o servidor aplica, de
 * propósito: contador que mede diferente do validador é pior que contador
 * nenhum — promete que cabe e o post é recusado depois de escrito.
 *
 * Post sem uma palavra conta 0: o marcador que `textoDoConteudo` devolve existe
 * para a coluna `texto` não ficar vazia, e cobrá-lo de quem não escreveu nada
 * seria cobrar pelo mecanismo. Os marcadores de imagem e vídeo NO MEIO do texto
 * contam, e isso é proporcional — oito caracteres num teto de doze mil.
 */
export function contarCaracteres(doc: DocBlog): number {
  const texto = textoDoConteudo(doc)
  return texto === SEM_TEXTO ? 0 : texto.length
}

/**
 * Os caminhos de imagem citados pelo documento, sem repetição e na ordem em que
 * aparecem.
 *
 * Duas leituras dependem dela: a rota que assina as URLs — que assina EXATAMENTE
 * este conjunto, e por isso não vira um oráculo para assinar qualquer key do
 * bucket — e a exclusão do post, que remove os arquivos junto.
 */
export function caminhosDeImagem(doc: DocBlog): string[] {
  const vistos: string[] = []

  function percorre(no: NoBlog): void {
    if (no.type === 'imagem') {
      const path = objeto(no.attrs).path
      if (typeof path === 'string' && !vistos.includes(path)) vistos.push(path)
    }
    ;(no.content ?? []).forEach(percorre)
  }

  doc.content.forEach(percorre)
  return vistos
}

/**
 * O que sai do bucket quando um post é editado.
 *
 * A regra tem uma frase: só sai o que o post DEIXOU de referenciar. Ela mora
 * aqui, e não num ramo do backend, porque o backend não tem suíte — e foi
 * exatamente ali que a primeira versão errou, tratando a capa como órfã em toda
 * edição. Corrigir uma vírgula apagaria a imagem do Storage enquanto a linha
 * continuava apontando para ela: sem erro, sem log, e visível só dias depois.
 *
 * `trocaDeCapa` é falso quando a edição não mandou capa nenhuma — nesse caso a
 * capa antiga continua sendo a capa, e não tem por que sair.
 *
 * O mesmo arquivo pode trocar de papel (a capa vira imagem do texto, ou o
 * contrário). Continuar referenciado em QUALQUER um dos dois basta para ficar.
 */
export function arquivosParaRemover(entrada: {
  capaAntiga: string | null
  trocaDeCapa: boolean
  corpoAntes: string[]
  corpoDepois: string[]
}): string[] {
  const { capaAntiga, trocaDeCapa, corpoAntes, corpoDepois } = entrada
  const candidatos = [...corpoAntes]
  if (trocaDeCapa && capaAntiga != null) candidatos.push(capaAntiga)

  const remover: string[] = []
  for (const path of candidatos) {
    if (corpoDepois.includes(path)) continue
    if (!remover.includes(path)) remover.push(path)
  }
  return remover
}

/**
 * URL colada pelo RH → provedor e id. `null` quando não reconhece — e não
 * tentar adivinhar é o ponto: o que não é reconhecido não vira iframe.
 *
 * Compara o HOST inteiro, nunca `includes()`: `evil-youtube.com` e
 * `youtube.com.evil.net` passariam num teste de substring.
 */
export function parseUrlDeVideo(
  url: unknown,
): { provedor: ProvedorDeVideo; videoId: string } | null {
  if (typeof url !== 'string' || url.trim() === '') return null
  let endereco: URL
  try {
    endereco = new URL(url.trim())
  } catch {
    return null
  }
  if (endereco.protocol !== 'http:' && endereco.protocol !== 'https:') return null

  const host = endereco.hostname.replace(/^www\./, '')
  const partes = endereco.pathname.split('/').filter((p) => p !== '')

  if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
    const daQuery = endereco.searchParams.get('v')
    const doCaminho = partes[0] === 'embed' || partes[0] === 'shorts' ? partes[1] : null
    const id = daQuery ?? doCaminho
    return id != null && /^[A-Za-z0-9_-]{11}$/.test(id) ? { provedor: 'youtube', videoId: id } : null
  }
  if (host === 'youtu.be') {
    const id = partes[0] ?? ''
    return /^[A-Za-z0-9_-]{11}$/.test(id) ? { provedor: 'youtube', videoId: id } : null
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const id = partes[0] === 'video' ? partes[1] : partes[0]
    return id != null && /^\d{6,12}$/.test(id) ? { provedor: 'vimeo', videoId: id } : null
  }
  return null
}
