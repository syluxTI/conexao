/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { esquecerImagensAssinadas, MEDIDAS } from '../../../backend/src/lib/imagem'
import type { AuthUser } from '../../../backend/src/types'
import { assinaturas, bancoFalso, linhasDe, povoar } from './bancoFalso'

vi.mock('../../../backend/src/config/supabaseAdmin', () => ({ supabaseAdmin: bancoFalso }))

const { fotoDoDestaque, publicarDestaques } = await import(
  '../../../backend/src/modules/destaques/destaques.service'
)

const MES = '2026-11-01'
const MES_ANTERIOR = '2026-10-01'

const rh = {
  id: 'rh-1',
  email: 'rh@brl',
  papel: 'rh',
  funcao: null,
  setor: null,
  senhaProvisoria: false,
  saidaPendente: false,
} as AuthUser

function cenario(): void {
  povoar({
    destaques: [
      {
        id: 'd1',
        user_id: 'pendente',
        autor_id: 'lider-1',
        categoria: 'desempenho',
        competencia: MES,
        publicado_em: null,
        publicado_por: null,
      },
      {
        id: 'd2',
        user_id: 'ja-publicado',
        autor_id: 'lider-2',
        categoria: 'valores',
        competencia: MES,
        publicado_em: '2026-11-03T12:00:00.000Z',
        publicado_por: 'rh-antigo',
      },
      {
        id: 'd3',
        user_id: 'do-mes-passado',
        autor_id: 'lider-1',
        categoria: 'desempenho',
        competencia: MES_ANTERIOR,
        publicado_em: null,
        publicado_por: null,
      },
    ],
    desligamentos: [],
    fichas: [
      { user_id: 'pendente', foto_path: 'pendente/rosto.webp' },
      { user_id: 'ja-publicado', foto_path: 'publicado/rosto.webp' },
      { user_id: 'do-mes-passado', foto_path: 'passado/rosto.webp' },
      { user_id: 'sem-foto', foto_path: null },
    ],
  })
}

function destaque(id: string) {
  return linhasDe('destaques').find((linha) => linha.id === id)
}

beforeEach(() => {
  cenario()
  esquecerImagensAssinadas()
})

describe('a publicação do quadro de destaques do mês', () => {
  it('só vira mural público depois que o RH publica a competência', async () => {
    const antes = await publicarDestaques(rh, { competencia: MES, publicar: false })
    expect(antes.publicados).toBe(0)

    const depois = await publicarDestaques(rh, { competencia: MES, publicar: true })
    expect(depois.publicados).toBe(2)
    expect(depois.total).toBe(2)
  })

  it('estampa a data e quem publicou em quem ainda estava pendente', async () => {
    await publicarDestaques(rh, { competencia: MES, publicar: true })

    expect(destaque('d1')?.publicado_em).not.toBeNull()
    expect(destaque('d1')?.publicado_por).toBe('rh-1')
  })

  it('não reestampa a data de quem já estava publicado, porque ela é histórico', async () => {
    await publicarDestaques(rh, { competencia: MES, publicar: true })

    expect(destaque('d2')?.publicado_em).toBe('2026-11-03T12:00:00.000Z')
    expect(destaque('d2')?.publicado_por).toBe('rh-antigo')
  })

  it('não encosta na competência que o RH não pediu', async () => {
    await publicarDestaques(rh, { competencia: MES, publicar: true })

    expect(destaque('d3')?.publicado_em).toBeNull()
    expect(destaque('d3')?.publicado_por).toBeNull()
  })

  it('despublicar devolve o mês à gestão, zerando data e autor', async () => {
    await publicarDestaques(rh, { competencia: MES, publicar: true })
    const resultado = await publicarDestaques(rh, { competencia: MES, publicar: false })

    expect(resultado.publicados).toBe(0)
    expect(resultado.total).toBe(2)
    expect(destaque('d2')?.publicado_em).toBeNull()
    expect(destaque('d2')?.publicado_por).toBeNull()
  })

  it('conta quantas linhas mudaram de estado, e não quantas existem no mês', async () => {
    const resultado = await publicarDestaques(rh, { competencia: MES, publicar: true })

    expect(resultado.alterados).toBe(1)
  })

  it('recusa competência que não é o primeiro dia do mês', async () => {
    await expect(
      publicarDestaques(rh, { competencia: '2026-11-15', publicar: true }),
    ).rejects.toThrow(/Competência inválida/)
  })

  it('recusa mês que não existe no calendário', async () => {
    await expect(
      publicarDestaques(rh, { competencia: '2026-13-01', publicar: true }),
    ).rejects.toThrow(/Competência inválida/)
  })

  it('recusa competência ausente em vez de publicar o mês corrente por conta própria', async () => {
    await expect(publicarDestaques(rh, { publicar: true })).rejects.toThrow(
      /Competência inválida/,
    )
    expect(destaque('d1')?.publicado_em).toBeNull()
  })

  it('exige que o RH diga se está publicando ou recolhendo', async () => {
    await expect(publicarDestaques(rh, { competencia: MES })).rejects.toThrow(/publicar/)
    expect(destaque('d1')?.publicado_em).toBeNull()
  })
})

describe('a foto de quem está no quadro de destaques', () => {
  it('sai assinada no recorte de rosto para quem tem destaque publicado no mês', async () => {
    const { url } = await fotoDoDestaque('ja-publicado', MES)

    expect(url).toContain('/render/image/sign/')
    expect(assinaturas[0].transform).toEqual(MEDIDAS.rosto)
    expect(assinaturas[0].segundos).toBe(300)
    expect(assinaturas[0].bucket).toBe('fotos-prestadores')
  })

  it('não sai para quem só foi indicado e ainda não teve o mês publicado', async () => {
    await expect(fotoDoDestaque('pendente', MES)).rejects.toThrow(/não está nos destaques/)
    expect(assinaturas).toHaveLength(0)
  })

  it('passa a sair depois que o RH publica o mês', async () => {
    await publicarDestaques(rh, { competencia: MES, publicar: true })
    const { url } = await fotoDoDestaque('pendente', MES)

    expect(url).toContain('pendente/rosto.webp')
  })

  it('para de sair quando o RH recolhe a publicação', async () => {
    await publicarDestaques(rh, { competencia: MES, publicar: true })
    await publicarDestaques(rh, { competencia: MES, publicar: false })

    await expect(fotoDoDestaque('pendente', MES)).rejects.toThrow(/não está nos destaques/)
  })

  it('não sai para quem teve destaque publicado em OUTRA competência', async () => {
    await publicarDestaques(rh, { competencia: MES_ANTERIOR, publicar: true })

    await expect(fotoDoDestaque('do-mes-passado', MES)).rejects.toThrow(
      /não está nos destaques/,
    )
  })

  it('não sai para quem não tem destaque nenhum', async () => {
    await expect(fotoDoDestaque('estranho', MES)).rejects.toThrow(/não está nos destaques/)
  })

  it('não sai para quem foi desligado, mesmo com o destaque publicado', async () => {
    povoar({
      destaques: [
        {
          id: 'd1',
          user_id: 'saiu',
          autor_id: 'lider-1',
          categoria: 'desempenho',
          competencia: MES,
          publicado_em: '2026-11-03T12:00:00.000Z',
          publicado_por: 'rh-1',
        },
      ],
      desligamentos: [{ user_id: 'saiu' }],
      fichas: [{ user_id: 'saiu', foto_path: 'saiu/rosto.webp' }],
    })

    await expect(fotoDoDestaque('saiu', MES)).rejects.toThrow(/não está nos destaques/)
  })

  it('responde 404 tanto para quem não está no quadro quanto para quem não tem foto', async () => {
    povoar({
      destaques: [
        {
          id: 'd1',
          user_id: 'sem-foto',
          autor_id: 'lider-1',
          categoria: 'desempenho',
          competencia: MES,
          publicado_em: '2026-11-03T12:00:00.000Z',
          publicado_por: 'rh-1',
        },
      ],
      desligamentos: [],
      fichas: [{ user_id: 'sem-foto', foto_path: null }],
    })

    const forasteiro = await fotoDoDestaque('estranho', MES).catch((erro) => erro)
    const semFoto = await fotoDoDestaque('sem-foto', MES).catch((erro) => erro)

    expect(forasteiro.status).toBe(404)
    expect(semFoto.status).toBe(404)
  })
})

function raizDoRepo(): string {
  let atual = process.cwd()
  for (let i = 0; i < 8; i += 1) {
    if (['frontend', 'backend', 'supabase'].every((pasta) => existsSync(join(atual, pasta)))) {
      return atual
    }
    const acima = dirname(atual)
    if (acima === atual) break
    atual = acima
  }
  throw new Error(`Não encontrei a raiz do monorepo a partir de ${process.cwd()}.`)
}

const RAIZ = raizDoRepo()

function ler(caminho: string): string {
  return readFileSync(join(RAIZ, caminho), 'utf8').replace(/\r\n/g, '\n')
}

const ROTAS = [
  ['backend', 'backend/src/modules/destaques/destaques.routes.ts'],
  ['edge', 'supabase/functions/api/modules/destaques/destaques.routes.ts'],
] as const

const SERVICES = [
  ['backend', 'backend/src/modules/destaques/destaques.service.ts'],
  ['edge', 'supabase/functions/api/modules/destaques/destaques.service.ts'],
] as const

describe('as duas pontas do quadro de destaques', () => {
  it.each(ROTAS)('deixam só o RH publicar a competência, em %s', (_lado, caminho) => {
    expect(ler(caminho)).toMatch(
      /post\('\/publicar', requireRole\('rh'\), postPublicarDestaques\)/,
    )
  })

  it.each(ROTAS)('entregam a foto a qualquer pessoa logada, em %s', (_lado, caminho) => {
    const rotas = ler(caminho)
    expect(rotas).toMatch(/get\('\/:id\/foto', getFotoDoDestaque\)/)
    const linha = rotas.split('\n').find((l) => l.includes("get('/:id/foto'")) ?? ''
    expect(linha).not.toContain('requireRole')
    expect(linha).not.toContain('requireAcesso')
  })

  it.each(SERVICES)('conferem a autorização no ALVO, e não no chamador, em %s', (_lado, caminho) => {
    const service = ler(caminho)
    expect(service).toContain('async function temDestaquePublicado(')
    expect(service).toMatch(/\.not\('publicado_em', 'is', null\)/)
    expect(service).toMatch(/from\('desligamentos'\)/)
  })

  it.each(SERVICES)('pedem ao Storage o recorte de rosto, nunca o original, em %s', (_lado, caminho) => {
    const service = ler(caminho)
    expect(service).toContain("medida: 'rosto'")
    expect(service).not.toContain("medida: 'original'")
    expect(service).toContain('SIGNED_URL_SEGUNDOS = 300')
  })
})
