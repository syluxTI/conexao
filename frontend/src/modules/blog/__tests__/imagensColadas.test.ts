import { describe, expect, it, vi } from 'vitest'

/**
 * O módulo importa `apiFetch` para a varredura que SOBE as imagens, e aquele
 * arquivo cria o cliente Supabase na importação — lançando quando não há
 * `VITE_SUPABASE_URL`. A CI não tem `.env.local`, então sem este dublê a suíte
 * inteira falha na importação, antes de rodar um `it` só. As funções medidas
 * aqui são puras e não encostam no cliente.
 */
vi.mock('../../../shared/services/supabaseClient', () => ({
  supabase: { from: () => ({}) },
}))

import { arquivoDeDataUri, imagensDe } from '../imagensColadas'

/**
 * A IMAGEM QUE CHEGA SEM PASSAR PELO BOTÃO.
 *
 * O documento do post guarda o CAMINHO da imagem no bucket, nunca a URL. Quem
 * cola não tem caminho: o navegador entrega um arquivo no clipboard ou um
 * `<img src="data:…">` dentro do HTML colado. Antes desta conversão o nó nascia
 * com `path` nulo e o servidor recusava o post inteiro — "Caminho de imagem
 * inválido: null" — depois de tudo escrito.
 *
 * O que se testa aqui é a conversão, que é pura. A varredura que usa estas
 * funções mexe no documento do ProseMirror e é coberta pela tela.
 */

/** 1x1 transparente — o menor PNG válido que existe. */
const PNG_1X1 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg=='

describe('arquivoDeDataUri', () => {
  it('converte a imagem embutida na colagem em arquivo para subir', () => {
    const arquivo = arquivoDeDataUri(`data:image/png;base64,${PNG_1X1}`)
    expect(arquivo).not.toBeNull()
    expect(arquivo?.type).toBe('image/png')
    // O nome sai da extensão do tipo: o clipboard não manda nome nenhum, e a
    // rota sanitiza o que receber.
    expect(arquivo?.name).toBe('colada.png')
    expect(arquivo?.size).toBeGreaterThan(0)
  })

  it('devolve nulo para `src` remoto, que é o caso que a tela recusa com aviso', () => {
    // Baixar a imagem de outro site pelo navegador depende do CORS dele e
    // falharia de forma intermitente. Um "não" explícito é melhor.
    expect(arquivoDeDataUri('https://site.com/foto.jpg')).toBeNull()
  })

  it('devolve nulo para data URI que não é imagem', () => {
    expect(arquivoDeDataUri('data:text/html;base64,PHNjcmlwdD4=')).toBeNull()
  })

  it('devolve nulo em vez de lançar quando o base64 está quebrado', () => {
    // Colagem truncada existe. Lançar aqui subiria pela varredura e derrubaria
    // o editor no meio da escrita.
    expect(arquivoDeDataUri('data:image/png;base64,@@@')).toBeNull()
  })
})

describe('imagensDe', () => {
  function transferencia(arquivos: File[]): DataTransfer {
    return { files: arquivos } as unknown as DataTransfer
  }

  it('pega só os arquivos de imagem da colagem', () => {
    const imagem = new File([new Uint8Array([1])], 'print.png', { type: 'image/png' })
    const planilha = new File([new Uint8Array([1])], 'metas.xlsx', {
      type: 'application/vnd.ms-excel',
    })
    expect(imagensDe(transferencia([imagem, planilha]))).toEqual([imagem])
  })

  it('colagem sem arquivo nenhum devolve lista vazia, não nulo', () => {
    // Quem chama decide pelo tamanho da lista se o evento é dele; `undefined`
    // viraria um `?.length` a mais em cada ponto de uso.
    expect(imagensDe(null)).toEqual([])
    expect(imagensDe(transferencia([]))).toEqual([])
  })
})
