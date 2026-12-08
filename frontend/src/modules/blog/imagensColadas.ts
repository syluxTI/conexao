import type { Editor } from '@tiptap/react'
import { apiFetch } from '../../shared/services/api'
import { comprimirImagem } from '../../shared/lib/imagem'

/**
 * A IMAGEM QUE CHEGA SEM PASSAR PELO BOTÃO: colada, arrastada ou embutida no
 * HTML de uma colagem do Word.
 *
 * ─── POR QUE ISSO PRECISA EXISTIR ──────────────────────────────────────────
 *
 * O documento do post guarda o CAMINHO da imagem no bucket, nunca a URL (ver
 * `conteudo.ts`). Quem cola uma imagem não tem caminho nenhum: o navegador
 * entrega um arquivo no clipboard, ou um `<img src="data:image/png;base64,…">`
 * dentro do HTML colado. Nos dois casos o nó nasce com `path` nulo, e o
 * servidor — certíssimo — responde 400 "Caminho de imagem inválido: null" na
 * hora de publicar, depois de o post inteiro estar escrito.
 *
 * A correção NÃO é afrouxar o servidor. É fazer a colagem terminar o trabalho
 * que o botão de imagem já fazia: subir o arquivo em `/api/blog/midias` e pôr
 * no documento o `path` que voltou.
 *
 * ─── O QUE É RESOLVIDO E O QUE É RECUSADO ──────────────────────────────────
 *
 * Arquivo (clipboard ou arraste) e `data:` URI sobem e viram imagem do post.
 * `src` remoto (`https://site/foto.jpg`, o que sobra ao copiar de uma página)
 * é RECUSADO com aviso: baixar aquilo do navegador depende de CORS do outro
 * site e falharia na cara da pessoa de forma intermitente — pior que um "não".
 * O que não vale é deixar o nó quebrado no documento, que foi o bug original.
 */

/** O que `/api/blog/midias` devolve: o path do bucket e uma URL assinada. */
export interface ImagemSubida {
  path: string
  url: string
}

/**
 * Sobe uma imagem do corpo do post.
 *
 * Mora aqui, e não na barra de ferramentas, porque agora são TRÊS as portas de
 * entrada (botão, colagem e arraste) e o endereço da rota só pode ser conhecido
 * por uma delas — a URL assinada que volta é de leitura temporária e nunca vai
 * para o documento, só o `path`.
 */
export async function subirImagem(arquivo: File): Promise<ImagemSubida> {
  const corpo = new FormData()
  corpo.append('arquivo', await comprimirImagem(arquivo))
  return apiFetch<ImagemSubida>('/api/blog/midias', { method: 'POST', body: corpo })
}

/** Os arquivos de imagem de uma colagem ou de um arraste. */
export function imagensDe(dados: DataTransfer | null | undefined): File[] {
  if (dados == null) return []
  return Array.from(dados.files).filter((f) => f.type.startsWith('image/'))
}

const DATA_URI = /^data:(image\/[a-z0-9.+-]+);base64,([a-z0-9+/=\s]+)$/i

/**
 * `data:image/png;base64,…` → arquivo, para subir pela mesma rota do botão.
 *
 * Decodifica com `atob` em vez de `fetch(src)` de propósito: o fetch de data
 * URI funciona no navegador e não no jsdom, e uma conversão que a suíte não
 * consegue executar é uma conversão sem teste.
 */
export function arquivoDeDataUri(src: string): File | null {
  const achado = DATA_URI.exec(src)
  if (achado == null) return null
  const tipo = achado[1].toLowerCase()
  let bytes: string
  try {
    bytes = atob(achado[2].replace(/\s+/g, ''))
  } catch {
    return null
  }
  const buffer = new Uint8Array(bytes.length)
  for (let i = 0; i < bytes.length; i += 1) buffer[i] = bytes.charCodeAt(i)
  const extensao = tipo.split('/')[1].replace(/[^a-z0-9]/g, '')
  return new File([buffer], `colada.${extensao === '' ? 'png' : extensao}`, { type: tipo })
}

/** Os `src` de todo nó `imagem` que está no documento sem `path`. */
function semCaminho(editor: Editor): string[] {
  const srcs: string[] = []
  editor.state.doc.descendants((no) => {
    if (no.type.name !== 'imagem') return
    const { path, src } = no.attrs as { path?: unknown; src?: unknown }
    if (typeof path === 'string' && path !== '') return
    if (typeof src !== 'string' || src === '') return
    if (!srcs.includes(src)) srcs.push(src)
  })
  return srcs
}

/**
 * Põe `path` e a URL assinada em todo nó `imagem` que tem este `src`.
 *
 * Trocar atributo não muda o tamanho do nó, então as posições colhidas na
 * varredura seguem valendo dentro da mesma transação — ao contrário da
 * remoção, que precisa ir de trás para frente.
 */
function trocarAtributos(editor: Editor, src: string, novos: Record<string, unknown>): void {
  if (editor.isDestroyed) return
  const { tr } = editor.state
  let mexeu = false
  editor.state.doc.descendants((no, pos) => {
    if (no.type.name === 'imagem' && no.attrs.src === src) {
      tr.setNodeMarkup(pos, undefined, { ...no.attrs, ...novos })
      mexeu = true
    }
  })
  if (mexeu) editor.view.dispatch(tr)
}

/** Tira do documento os nós `imagem` com este `src`. */
function remover(editor: Editor, src: string): void {
  if (editor.isDestroyed) return
  const faixas: { de: number; ate: number }[] = []
  editor.state.doc.descendants((no, pos) => {
    if (no.type.name === 'imagem' && no.attrs.src === src) {
      faixas.push({ de: pos, ate: pos + no.nodeSize })
    }
  })
  if (faixas.length === 0) return
  const { tr } = editor.state
  // De trás para frente: apagar o primeiro moveria a posição dos seguintes.
  for (const { de, ate } of faixas.reverse()) tr.delete(de, ate)
  editor.view.dispatch(tr)
}

/**
 * Resolve as imagens que entraram pelo HTML de uma colagem.
 *
 * Roda a cada atualização do documento e é IDEMPOTENTE: nó que já tem `path`
 * não aparece na varredura, e `emAndamento` guarda o que está subindo — sem
 * ele, o próprio `dispatch` da troca de atributos dispararia a varredura de
 * novo e a mesma imagem subiria duas vezes.
 */
export async function resolverImagensColadas(
  editor: Editor,
  emAndamento: Set<string>,
  aoAvisar: (mensagem: string) => void,
): Promise<void> {
  for (const src of semCaminho(editor)) {
    if (emAndamento.has(src)) continue
    const arquivo = arquivoDeDataUri(src)
    if (arquivo == null) {
      remover(editor, src)
      aoAvisar(
        'Imagem de outro site não entra na postagem. Salve o arquivo e use o botão de imagem.',
      )
      continue
    }
    emAndamento.add(src)
    try {
      const { path, url } = await subirImagem(arquivo)
      trocarAtributos(editor, src, { path, src: url })
    } catch (e) {
      // Sai do documento: nó sem `path` é exatamente o que faz a publicação
      // morrer com 400 lá na frente, e aí sem ninguém para explicar.
      remover(editor, src)
      aoAvisar(e instanceof Error ? e.message : 'Não foi possível enviar a imagem colada.')
    } finally {
      emAndamento.delete(src)
    }
  }
}
