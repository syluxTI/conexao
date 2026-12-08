/// <reference types="node" />
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

const RAIZ = (() => {
  let d = process.cwd()
  for (let i = 0; i < 6; i++) {
    if (readdirSync(d).includes('supabase')) return d
    d = dirname(d)
  }
  throw new Error('raiz do repositório não encontrada')
})()

function ler(caminho: string): string {
  return readFileSync(join(RAIZ, caminho), 'utf8').replace(/\r\n/g, '\n')
}

const PONTAS = [
  ['backend', 'backend/src/modules/cadastro'],
  ['edge', 'supabase/functions/api/modules/cadastro'],
] as const

const MIGRATION = ler('supabase/migrations/0135_exclusao_de_prestador.sql')

describe('a exclusão definitiva de um prestador', () => {
  it.each(PONTAS)('existe no service de %s, e não só na ponta que a suíte importa', (_lado, pasta) => {
    const service = ler(`${pasta}/cadastro.service.ts`)
    expect(service).toContain('export async function excluirPrestador(')
    expect(service).toContain('export async function previaDaExclusao(')
  })

  it.each(PONTAS)('recusa a conta protegida antes de escrever, em %s', (_lado, pasta) => {
    const service = ler(`${pasta}/cadastro.service.ts`)
    const corpo = service.slice(service.indexOf('export async function excluirPrestador('))
    const recusa = corpo.indexOf('recusarSeProtegida')
    const rpc = corpo.indexOf("rpc('excluir_prestador'")
    expect(recusa).toBeGreaterThan(-1)
    expect(recusa).toBeLessThan(rpc)
  })

  it.each(PONTAS)('apaga a conta do Auth depois dos vínculos, em %s', (_lado, pasta) => {
    const service = ler(`${pasta}/cadastro.service.ts`)
    const corpo = service.slice(service.indexOf('export async function excluirPrestador('))
    const rpc = corpo.indexOf("rpc('excluir_prestador'")
    const auth = corpo.indexOf('auth.admin.deleteUser')
    expect(auth).toBeGreaterThan(rpc)
  })

  it.each(PONTAS)('só o RH alcança as duas rotas, em %s', (_lado, pasta) => {
    const rotas = ler(`${pasta}/cadastro.routes.ts`)
    expect(rotas).toMatch(/delete\('\/prestadores\/:id', requireRole\('rh'\), deletePrestador\)/)
    expect(rotas).toMatch(
      /get\('\/prestadores\/:id\/exclusao', requireRole\('rh'\), getPreviaExclusao\)/,
    )
  })

  it('a rota de exclusão não colide com a dos anexos, que é mais específica', () => {
    for (const [, pasta] of PONTAS) {
      const rotas = ler(`${pasta}/cadastro.routes.ts`)
      const pessoa = rotas.indexOf("delete('/prestadores/:id',")
      const anexo = rotas.indexOf("delete('/prestadores/:id/arquivos/:arquivoId'")
      expect(pessoa).toBeGreaterThan(-1)
      expect(anexo).toBeGreaterThan(-1)
    }
  })
})

describe('a função do banco que apaga os vínculos', () => {
  it('é a 0135, e nenhuma outra migration cria função com esse nome', () => {
    const migrations = readdirSync(join(RAIZ, 'supabase/migrations'))
      .filter((nome) => nome.endsWith('.sql') && !nome.startsWith('0135'))
      .filter((nome) => ler(`supabase/migrations/${nome}`).includes('function public.excluir_prestador'))
    expect(migrations).toEqual([])
  })

  it('roda como definer, com search_path fixo — sem isso o `revoke` não protege nada', () => {
    expect(MIGRATION).toContain('security definer')
    expect(MIGRATION).toMatch(/set search_path = public, auth/)
  })

  it('não fica ao alcance da anon key: só service_role executa', () => {
    expect(MIGRATION).toContain('revoke all on function public.excluir_prestador(uuid, boolean) from anon')
    expect(MIGRATION).toContain(
      'revoke all on function public.excluir_prestador(uuid, boolean) from authenticated',
    )
    expect(MIGRATION).toContain(
      'grant execute on function public.excluir_prestador(uuid, boolean) to service_role',
    )
  })

  it('recusa a conta protegida antes de desligar qualquer trigger', () => {
    const recusa = MIGRATION.indexOf('não pode ser excluída (ver 0074)')
    const trigger = MIGRATION.indexOf('disable trigger user')
    expect(recusa).toBeGreaterThan(-1)
    expect(trigger).toBeGreaterThan(-1)
    expect(recusa).toBeLessThan(trigger)
  })

  it('descobre os vínculos no catálogo em vez de listar tabelas à mão', () => {
    expect(MIGRATION).toContain('pg_constraint')
    expect(MIGRATION).toContain("con.confrelid in ('auth.users'::regclass, 'public.profiles'::regclass)")
  })

  it('religa as triggers que desligou', () => {
    const desliga = (MIGRATION.match(/disable trigger user/g) ?? []).length
    const religa = (MIGRATION.match(/enable trigger user/g) ?? []).length
    expect(religa).toBe(desliga)
  })

  it('no modo simulado não há nenhuma escrita antes do return', () => {
    const simulacao = MIGRATION.slice(
      MIGRATION.indexOf('if p_simular then'),
      MIGRATION.indexOf("'simulado', true"),
    )
    expect(simulacao).not.toMatch(/\bdelete\b/)
    expect(simulacao).not.toMatch(/\bupdate\b/)
    expect(simulacao).not.toMatch(/alter table/)
  })
})
