/// <reference types="node" />
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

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

const PONTAS = [
  ['backend', 'backend/src/modules/pesquisas/pesquisas.routes.ts'],
  ['edge', 'supabase/functions/api/modules/pesquisas/pesquisas.routes.ts'],
] as const

const MIGRATION = ler('supabase/migrations/0137_pesquisas_so_do_rh.sql')

describe('a tela de Pesquisas', () => {
  it('não aparece na lateral nem abre a rota para o C-Level', () => {
    const modules = ler('frontend/src/shared/lib/modules.ts')
    const bloco = modules.slice(modules.indexOf("id: 'pesquisas'"))
    const roles = bloco.slice(0, bloco.indexOf('group:'))
    expect(roles).toMatch(/roles: \['rh'\]/)
  })

  it('não promete ao C-Level uma leitura que ele não tem mais', () => {
    const modules = ler('frontend/src/shared/lib/modules.ts')
    const bloco = modules.slice(modules.indexOf("id: 'pesquisas'"), modules.indexOf("id: 'plano-saude'"))
    const descricao = bloco.slice(bloco.indexOf('description:'), bloco.indexOf('icon:'))
    expect(descricao).not.toContain('C-Level')
    const pagina = ler('frontend/src/modules/pesquisas/pages/PesquisasPage.tsx')
    const subtitulo = pagina.slice(pagina.indexOf('subtitle="'), pagina.indexOf('"\n', pagina.indexOf('subtitle="')))
    expect(subtitulo).not.toContain('C-Level')
  })
})

describe('as rotas que só a tela de Pesquisas usa', () => {
  it.each(PONTAS)('entregam os resultados apurados só ao RH, em %s', (_lado, caminho) => {
    const rotas = ler(caminho)
    expect(rotas).toMatch(/get\('\/:id\/resultados', requireRole\('rh'\), getResultados\)/)
  })

  it.each(PONTAS)('entregam a entrevista de desligamento só ao RH, em %s', (_lado, caminho) => {
    const rotas = ler(caminho)
    expect(rotas).toMatch(
      /get\('\/convites-saida\/:conviteId\/entrevista', requireRole\('rh'\), getEntrevista\)/,
    )
  })

  it.each(PONTAS)('não sobra nenhum requireRole com cfo no módulo, em %s', (_lado, caminho) => {
    expect(ler(caminho)).not.toContain("'cfo'")
  })
})

describe('o RLS das tabelas que a tela de Pesquisas lê', () => {
  it('é da 0137 e tira o cfo de todas elas', () => {
    for (const tabela of [
      'pesquisa_respostas',
      'pesquisa_resposta_itens',
      'pesquisa_apuracao',
      'pesquisa_apuracao_itens',
      'convites_saida',
    ]) {
      expect(MIGRATION).toContain(`drop policy if exists ${tabela}_select on public.${tabela};`)
      expect(MIGRATION).toContain(`create policy ${tabela}_select`)
    }
    expect(MIGRATION).not.toContain("'cfo'")
  })

  it('preserva a leitura da própria resposta, que não é privilégio de papel', () => {
    const respostas = MIGRATION.slice(
      MIGRATION.indexOf('create policy pesquisa_respostas_select'),
      MIGRATION.indexOf('create policy pesquisa_resposta_itens_select'),
    )
    expect(respostas).toContain('user_id = auth.uid()')
    expect(respostas).toMatch(/current_papel\(\) = 'rh'/)
  })
})
