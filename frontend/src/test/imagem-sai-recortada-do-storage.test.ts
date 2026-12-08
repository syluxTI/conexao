/// <reference types="node" />
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'

import {
  MEDIDAS,
  esquecerImagensAssinadas,
  medidaPedida,
  urlDeImagem,
  urlsDeImagens,
  type MedidaDeImagem,
} from '../../../backend/src/lib/imagem'

const RAIZ = (() => {
  let d = process.cwd()
  for (let i = 0; i < 6; i++) {
    if (readdirSync(d).includes('supabase')) return d
    d = dirname(d)
  }
  throw new Error('raiz do repositório não encontrada')
})()

const ler = (...partes: string[]): string =>
  readFileSync(join(RAIZ, ...partes), 'utf8').replace(/\r\n/g, '\n')

interface Chamada {
  path: string
  segundos: number
  transform: MedidaDeImagem | undefined
}

function storageDeMentira(chamadas: Chamada[], falhar: Set<string> = new Set()) {
  return {
    from(bucket: string) {
      return {
        createSignedUrl(
          path: string,
          segundos: number,
          opcoes?: { transform?: MedidaDeImagem },
        ): Promise<{ data: { signedUrl: string } | null; error: unknown }> {
          chamadas.push({ path, segundos, transform: opcoes?.transform })
          if (falhar.has(path)) {
            return Promise.resolve({ data: null, error: new Error('objeto sumiu') })
          }
          const medida = opcoes?.transform
          const rota = medida == null ? 'object' : 'render/image'
          const largura = medida == null ? '' : `&width=${medida.width}`
          return Promise.resolve({
            data: { signedUrl: `https://s/${rota}/sign/${bucket}/${path}?token=t${largura}` },
            error: null,
          })
        },
      }
    },
  }
}

beforeEach(() => {
  esquecerImagensAssinadas()
})

describe('a URL de imagem que o portal entrega à tela', () => {
  it('pede ao Storage o recorte da medida, e não o arquivo inteiro', async () => {
    const chamadas: Chamada[] = []
    const url = await urlDeImagem(storageDeMentira(chamadas), {
      bucket: 'fotos-prestadores',
      path: 'ana/rosto.png',
      medida: 'rosto',
      segundos: 300,
    })

    expect(chamadas[0].transform).toEqual(MEDIDAS.rosto)
    expect(url).toContain('/render/image/sign/')
  })

  it('só manda o arquivo original quando a medida pedida é "original"', async () => {
    const chamadas: Chamada[] = []
    const url = await urlDeImagem(storageDeMentira(chamadas), {
      bucket: 'fotos-prestadores',
      path: 'ana/rosto.png',
      medida: 'original',
    })

    expect(chamadas[0].transform).toBeUndefined()
    expect(url).toContain('/object/sign/')
  })

  it('não reassina a mesma imagem duas vezes enquanto a assinatura vale', async () => {
    const chamadas: Chamada[] = []
    const storage = storageDeMentira(chamadas)
    const pedido = { bucket: 'fotos-prestadores', path: 'ana/rosto.png', medida: 'rosto' } as const

    await urlDeImagem(storage, pedido)
    await urlDeImagem(storage, pedido)

    expect(chamadas).toHaveLength(1)
  })

  it('assina de novo quando a medida é outra, porque o recorte vive no token', async () => {
    const chamadas: Chamada[] = []
    const storage = storageDeMentira(chamadas)

    await urlDeImagem(storage, { bucket: 'b', path: 'ana.png', medida: 'rosto' })
    await urlDeImagem(storage, { bucket: 'b', path: 'ana.png', medida: 'rostoGrande' })

    expect(chamadas.map((c) => c.transform)).toEqual([MEDIDAS.rosto, MEDIDAS.rostoGrande])
  })

  it('cai na medida padrão quando a tela pede uma que não existe', () => {
    expect(medidaPedida('rosto', 'rostoGrande')).toBe('rosto')
    expect(medidaPedida('original', 'rostoGrande')).toBe('original')
    expect(medidaPedida('gigante', 'rostoGrande')).toBe('rostoGrande')
    expect(medidaPedida(undefined, 'rosto')).toBe('rosto')
    expect(medidaPedida('toString', 'rosto')).toBe('rosto')
  })
})

describe('as fotos de uma lista', () => {
  it('saem todas recortadas, cada uma com a sua medida no token', async () => {
    const chamadas: Chamada[] = []
    const urls = await urlsDeImagens(
      storageDeMentira(chamadas),
      'fotos-prestadores',
      ['ana.png', 'bia.png', 'caio.png'],
      'rosto',
    )

    expect(urls.size).toBe(3)
    expect(chamadas.every((c) => c.transform === MEDIDAS.rosto)).toBe(true)
  })

  it('não repete a assinatura de um caminho que apareceu duas vezes na lista', async () => {
    const chamadas: Chamada[] = []
    await urlsDeImagens(storageDeMentira(chamadas), 'b', ['ana.png', 'ana.png'], 'rosto')

    expect(chamadas).toHaveLength(1)
  })

  it('entrega o resto da lista quando uma foto falha, em vez de derrubar a tela', async () => {
    const chamadas: Chamada[] = []
    const urls = await urlsDeImagens(
      storageDeMentira(chamadas, new Set(['bia.png'])),
      'b',
      ['ana.png', 'bia.png'],
      'rosto',
    )

    expect([...urls.keys()]).toEqual(['ana.png'])
  })
})

describe('as duas cópias do helper de imagem', () => {
  it('são o mesmo arquivo, byte a byte', () => {
    expect(ler('supabase', 'functions', 'api', '_shared', 'imagem.ts')).toBe(
      ler('backend', 'src', 'lib', 'imagem.ts'),
    )
  })
})

describe('as telas que mostram foto de rosto', () => {
  const servicos = [
    ['mural', ['modules', 'mural', 'mural.service.ts']],
    ['cultura', ['modules', 'cultura', 'cultura.service.ts']],
    ['tempo de casa', ['modules', 'tempoDeCasa', 'tempoDeCasa.service.ts']],
    ['conta', ['modules', 'conta', 'conta.service.ts']],
    ['cadastro', ['modules', 'cadastro', 'cadastro.service.ts']],
  ] as const

  for (const [nome, partes] of servicos) {
    it(`o service de ${nome} assina pelo helper, nas duas pontas`, () => {
      const express = ler('backend', 'src', ...partes)
      const edge = ler('supabase', 'functions', 'api', ...partes)

      for (const fonte of [express, edge]) {
        expect(fonte).toMatch(/urlDeImagem|urlsDeImagens/)
        expect(fonte).not.toMatch(/createSignedUrls\(\[\.\.\.donoDoCaminho/)
      }
    })
  }
})
