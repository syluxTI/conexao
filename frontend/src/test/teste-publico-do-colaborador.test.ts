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
  ['backend', 'backend/src/modules/testes/testes.service.ts'],
  ['edge', 'supabase/functions/api/modules/testes/testes.service.ts'],
] as const

function corpoDaResposta(caminho: string): string {
  const fonte = ler(caminho)
  const inicio = fonte.indexOf('export async function responderTestePublico(')
  expect(inicio).toBeGreaterThan(-1)
  const fim = fonte.indexOf('\nexport ', inicio + 1)
  return fonte.slice(inicio, fim === -1 ? undefined : fim)
}

const MIGRATION = ler('supabase/migrations/0136_teste_publico_do_colaborador.sql')

describe('o teste respondido pelo link público por quem tem conta no portal', () => {
  it.each(PONTAS)('procura o dono do e-mail antes de gravar, em %s', (_lado, caminho) => {
    const corpo = corpoDaResposta(caminho)
    const busca = corpo.indexOf("rpc('usuario_por_email'")
    const publica = corpo.indexOf("from('teste_respostas_publicas')")
    expect(busca).toBeGreaterThan(-1)
    expect(publica).toBeGreaterThan(-1)
    expect(busca).toBeLessThan(publica)
  })

  it.each(PONTAS)('entra em teste_resultados como autorrespondido, em %s', (_lado, caminho) => {
    const corpo = corpoDaResposta(caminho)
    expect(corpo).toContain("from('teste_resultados')")
    expect(corpo).toMatch(/origem: 'autorrespondido'/)
  })

  it.each(PONTAS)('não grava na tabela de externos quando casa, em %s', (_lado, caminho) => {
    const corpo = corpoDaResposta(caminho)
    const insereResultado = corpo.indexOf("from('teste_resultados')")
    const inserePublica = corpo.indexOf("from('teste_respostas_publicas')")
    const retornoAntesDaPublica = corpo.slice(insereResultado, inserePublica)
    expect(retornoAntesDaPublica).toContain('return')
  })

  it.each(PONTAS)('recusa com 409 quem já tem o resultado daquele teste, em %s', (_lado, caminho) => {
    const corpo = corpoDaResposta(caminho)
    const checagem = corpo.indexOf(".eq('teste', teste)")
    expect(checagem).toBeGreaterThan(-1)
    const depois = corpo.slice(checagem)
    expect(depois).toMatch(/TestesError\(409/)
  })

  it('o e-mail do externo continua na tabela própria, nas duas pontas', () => {
    for (const [, caminho] of PONTAS) {
      const corpo = corpoDaResposta(caminho)
      expect(corpo).toContain("from('teste_respostas_publicas')")
      expect(corpo).toContain('23505')
    }
  })
})

describe('a função do banco que acha o dono de um e-mail', () => {
  it('é da 0136 e lê auth.users, fora do alcance da anon key', () => {
    expect(MIGRATION).toMatch(/create or replace function public\.usuario_por_email\(/)
    expect(MIGRATION).toContain('security definer')
    expect(MIGRATION).toContain('auth.users')
  })

  it('aceita também o e-mail pessoal da ficha, que é o que a pessoa usa em casa', () => {
    expect(MIGRATION).toContain('fichas')
    expect(MIGRATION).toContain('email_pessoal')
  })

  it('prefere o e-mail de login quando os dois casam', () => {
    const corpo = MIGRATION.slice(
      MIGRATION.indexOf('create or replace function public.usuario_por_email('),
      MIGRATION.indexOf('comment on function'),
    )
    const login = corpo.indexOf('0 as ordem')
    const pessoal = corpo.indexOf('1 as ordem')
    expect(login).toBeGreaterThan(-1)
    expect(pessoal).toBeGreaterThan(login)
    expect(corpo).toContain('order by c.ordem')
  })

  it('não é executável pelo browser — só pelo backend', () => {
    expect(MIGRATION).toMatch(/revoke all on function public\.usuario_por_email\(text\) from anon/)
    expect(MIGRATION).toMatch(
      /revoke all on function public\.usuario_por_email\(text\) from authenticated/,
    )
    expect(MIGRATION).toMatch(
      /grant execute on function public\.usuario_por_email\(text\) to service_role/,
    )
  })

  it('traz para o compilado as respostas públicas que já casam por e-mail', () => {
    expect(MIGRATION).toMatch(/insert into public\.teste_resultados/)
    expect(MIGRATION).toContain('teste_respostas_publicas')
    expect(MIGRATION).toMatch(/on conflict \(user_id, teste\) do nothing/)
  })

  it('o histórico usa a mesma regra de casamento do envio, e não uma cópia dela', () => {
    const backfill = MIGRATION.slice(MIGRATION.indexOf('insert into public.teste_resultados'))
    expect(backfill).toContain('public.usuario_por_email(r.email)')
  })
})
