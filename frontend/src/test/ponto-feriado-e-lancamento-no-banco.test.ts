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

function migration(arquivo: string): string {
  return readFileSync(join(RAIZ, 'supabase', 'migrations', arquivo), 'utf8')
}

const FERIADOS = migration('0140_ponto_feriados.sql')
const LANCAMENTO = migration('0141_ponto_da_aurilia_01_e_02_12.sql')

describe('0140 · feriados do ponto', () => {
  it('cria a tabela com a data como chave, para o mesmo dia não entrar duas vezes', () => {
    expect(FERIADOS).toMatch(/create table if not exists public\.ponto_feriados/)
    expect(FERIADOS).toMatch(/data\s+date primary key/)
  })

  it('deixa todo autenticado ler o calendário, e ninguém escrever pela anon key', () => {
    expect(FERIADOS).toMatch(/alter table public\.ponto_feriados enable row level security/)
    expect(FERIADOS).toMatch(/create policy ponto_feriados_select[\s\S]*?for select to authenticated/)
    expect(FERIADOS).toMatch(/revoke insert, update, delete on public\.ponto_feriados from authenticated/)
    expect(FERIADOS).not.toMatch(/for (all|insert|update|delete)/)
  })

  it('cadastra 02/11 e 30/11 sem derrubar o que já estiver lá', () => {
    expect(FERIADOS).toMatch(/date '2026-11-02'/)
    expect(FERIADOS).toMatch(/date '2026-11-30'/)
    expect(FERIADOS).toMatch(/on conflict \(data\) do nothing/)
  })
})

describe('0141 · as marcações de 01 e 02/12', () => {
  it('entra pelo caminho auditado do ajuste, e nunca escreve batida na mão', () => {
    expect(LANCAMENTO).toMatch(/insert into public\.ponto_ajustes/)
    expect(LANCAMENTO).toMatch(/public\.ponto_aprovar_ajuste\(/)
    expect(LANCAMENTO).not.toMatch(/insert into public\.ponto_batidas/)
  })

  it('pede exatamente as marcações combinadas de 01/12', () => {
    expect(LANCAMENTO).toMatch(
      /\(date '2026-12-01', array\['08:00', '12:10', '13:11', '18:00'\]\)/,
    )
  })

  it('deixa 02/12 em aberto: lança as três marcações e nenhuma saída', () => {
    expect(LANCAMENTO).toMatch(/\(date '2026-12-02', array\['08:00', '12:04', '13:05'\]\)/)
    expect(LANCAMENTO).not.toMatch(/'2026-12-02', array\[[^\]]*,[^\]]*,[^\]]*,/)
  })

  it('avisa qual horário fecharia o dia em zero, sem lançar a marcação', () => {
    expect(LANCAMENTO).toMatch(/from public\.ponto_config/)
    expect(LANCAMENTO).toMatch(/make_interval\(mins => v_jornada/)
    const usos = LANCAMENTO.match(/v_saida/g) ?? []
    expect(usos).toHaveLength(3)
    expect(LANCAMENTO).toMatch(/raise notice[\s\S]*?v_jornada, v_saida, coalesce\(v_nome_rh/)
    expect(LANCAMENTO).not.toMatch(/17:49/)
  })

  it('não reaplica nada quando o dia já está como foi pedido', () => {
    expect(LANCAMENTO).toMatch(
      /if cardinality\(v_incluir\) \+ cardinality\(v_desconsiderar\) = 0 then[\s\S]*?continue;/,
    )
  })

  it('para no dia que tem pedido pendente, em vez de atropelar a colaboradora', () => {
    expect(LANCAMENTO).toMatch(/a\.status = 'pendente'[\s\S]*?raise warning[\s\S]*?continue;/)
  })
})
