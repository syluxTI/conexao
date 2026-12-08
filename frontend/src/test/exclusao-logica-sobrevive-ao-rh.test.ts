/// <reference types="node" />
// A referência fica AQUI, e não no tsconfig.app.json, pelo mesmo motivo de
// `migracoes-numeradas.test.ts`: `types: ['node']` na config do app deixaria
// `process` visível ao código de tela, que roda no navegador.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * EXCLUSÃO LÓGICA × CONCESSÃO DO RH — as duas regras que se anularam.
 *
 * A 0077 escondeu a linha excluída DENTRO da policy de select
 * (`excluida_em is null and (…)`), e o motivo está lá: são quatro tabelas em
 * três abas lendo a mesma tabela, e um `.is('excluida_em', null)` esquecido em
 * uma delas devolveria a linha excluída sem erro e sem log.
 *
 * A 0112 criou, em toda tabela do schema, uma SEGUNDA policy permissiva —
 * `rh_irrestrito_total`, `for all`, `using (public.rh_irrestrito())`. Permissivas
 * se somam com OR: para quem tem papel 'rh', a leitura passou a entrar pela
 * porta genérica, que não conhece `excluida_em`. O "Excluir" da nota fiscal
 * carimbava o banco e não mudava nada na tela — dez notas excluídas em produção
 * continuavam na tabela de quem as excluiu.
 *
 * O QUE ESTE ARQUIVO MEDE é a propriedade que faltou: que a exclusão lógica
 * valha CONTRA TODAS as portas, e não só contra a que a 0077 conhecia. Em SQL
 * isso é uma policy `as restrictive` — ela entra com AND em cima de qualquer
 * permissiva, inclusive de uma criada amanhã por um laço sobre `pg_class`.
 *
 * A VARREDURA É POR COLUNA, e não por uma lista de tabelas: quem ganhar
 * `excluida_em` um dia cai neste teste sozinho, que é o único jeito de a regra
 * não depender de alguém se lembrar dela.
 */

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

const PASTA = join(raizDoRepo(), 'supabase/migrations')

/** Todo o SQL do repositório, sem as linhas de comentário. */
const SQL = readdirSync(PASTA)
  .filter((nome) => nome.endsWith('.sql'))
  .sort()
  .map((nome) => readFileSync(join(PASTA, nome), 'utf8'))
  .join('\n')
  .split('\n')
  .filter((linha) => !linha.trimStart().startsWith('--'))
  .join('\n')

/**
 * As tabelas com exclusão lógica — as que ganham a coluna `excluida_em`.
 *
 * Hoje é uma só (`solicitacoes_financeiras`, pela 0077). A lista sai do SQL em
 * vez de ser escrita aqui para que a tabela de amanhã entre sem edição deste
 * arquivo: a regra é "quem tem exclusão lógica precisa da restrictive", não
 * "estas tabelas precisam".
 */
function tabelasComExclusaoLogica(): string[] {
  const re = /alter table (?:only )?public\.([a-z0-9_]+)([\s\S]*?);/g
  const achadas = new Set<string>()
  for (const [, tabela, corpo] of SQL.matchAll(re)) {
    if (/add column if not exists\s+excluida_em\b/.test(corpo)) achadas.add(tabela)
  }
  return [...achadas].sort()
}

describe('a exclusão lógica contra a concessão do RH', () => {
  it('há tabela com exclusão lógica para proteger', () => {
    // Guarda do próprio teste: uma varredura que não acha nada passaria todos
    // os casos abaixo sem medir coisa alguma.
    expect(tabelasComExclusaoLogica()).toContain('solicitacoes_financeiras')
  })

  it('cada tabela com `excluida_em` esconde a linha excluída por policy RESTRICTIVE', () => {
    /*
     * Restrictive, e não mais uma permissiva: permissiva se soma com OR, e foi
     * exatamente assim que a `rh_irrestrito_total` passou por cima do filtro da
     * 0077. Restrictive entra com AND em cima de todas elas.
     */
    for (const tabela of tabelasComExclusaoLogica()) {
      const policies = [...SQL.matchAll(/create policy[\s\S]*?;/g)].map(([p]) => p)
      const restritiva = policies.find(
        (p) =>
          new RegExp(`on public\\.${tabela}\\b`).test(p) &&
          /as restrictive/.test(p) &&
          /excluida_em is null/.test(p),
      )
      expect(restritiva, `${tabela} lê a linha excluída por qualquer policy permissiva`).toBeDefined()
    }
  })

  it('a restrictive é só de SELECT — não desfaz a escrita que a 0112 deu ao RH', () => {
    // Escrita nesta tabela é do backend com service_role (seção 6 da 0056), e
    // uma restrictive `for all` tiraria do RH a escrita direta sem necessidade.
    for (const tabela of tabelasComExclusaoLogica()) {
      const policies = [...SQL.matchAll(/create policy[\s\S]*?;/g)].map(([p]) => p)
      const restritivas = policies.filter(
        (p) => new RegExp(`on public\\.${tabela}\\b`).test(p) && /as restrictive/.test(p),
      )
      for (const p of restritivas) expect(p, tabela).toMatch(/for select/)
    }
  })

  it('o filtro da policy permissiva continua lá — a restrictive não o substitui', () => {
    // Para quem não é RH ele é a única regra, e é o que mantém a leitura
    // honesta se alguém derrubar a restrictive um dia.
    const select = [...SQL.matchAll(/create policy solicitacoes_financeiras_select[\s\S]*?;/g)]
      .map(([p]) => p)
      .at(-1)
    expect(select).toBeDefined()
    expect(select!).toContain('excluida_em is null')
  })

  it('a concessão da 0112 continua sendo `for all` — é o que exige a restrictive', () => {
    /*
     * Este caso é a DOCUMENTAÇÃO do porquê, em teste: se um dia a 0112 deixar
     * de criar uma policy genérica por tabela, este teste fica vermelho e
     * alguém relê a decisão em vez de achar a restrictive sobrando.
     */
    expect(SQL).toMatch(/create policy rh_irrestrito_total on public\.%I for all/)
  })
})
