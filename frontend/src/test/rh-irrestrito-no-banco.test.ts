/// <reference types="node" />
// A referência fica AQUI, e não no tsconfig.app.json, pelo mesmo motivo de
// `migracoes-numeradas.test.ts`: `types: ['node']` na config do app deixaria
// `process` visível ao código de tela, que roda no navegador.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * RH IRRESTRITO NO BANCO — a outra metade da concessão da `rhIrrestrito.ts`.
 *
 * `backend/src/lib/rhIrrestrito.ts` faz o RH atravessar as 169 guardas de rota
 * do portal, e `rh-irrestrito.test.ts` prova isso. Mas o portal não fala com o
 * banco só pelo backend: o frontend lê e escreve DIRETO com a anon key, e ali
 * quem autoriza é a RLS — que não conhece concessão nenhuma. O RH atravessava
 * o Express e batia na policy.
 *
 * A 0112 fecha essa metade: uma policy `for all` por tabela, mais o privilégio
 * de tabela que a policy precisa para valer. Este arquivo é o que impede que a
 * 0112 vire, com o tempo, uma concessão sem limite.
 *
 * O QUE SE PROVA AQUI É O LIMITE, não a concessão.
 *   Que o RH alcança as 70+ tabelas operacionais é o caso fácil: o laço da
 *   0112 varre `pg_class` e inclui tudo por padrão, inclusive tabela que ainda
 *   não existe. O difícil — e o que quebra em silêncio — são as SEIS tabelas
 *   que ficam de fora e as travas que sobrevivem à concessão. Teste que só
 *   exercitasse o caminho feliz passaria com a blindagem toda derrubada.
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

const RAIZ = raizDoRepo()
const SQL = readFileSync(join(RAIZ, 'supabase/migrations/0112_rh_irrestrito_no_banco.sql'), 'utf8')

/** O código, sem as linhas de comentário — o cabeçalho cita tudo para explicar. */
const CODIGO = SQL.split('\n')
  .filter((linha) => !linha.trimStart().startsWith('--'))
  .join('\n')

/** O corpo de uma função da migration, do `create` até o `$$;` que a fecha. */
function funcao(nome: string): string | null {
  const re = new RegExp(`create or replace function public\\.${nome}\\([\\s\\S]*?\\$\\$;`)
  return re.exec(CODIGO)?.[0] ?? null
}

/**
 * AS SEIS DE FORA, e o motivo de cada uma — porque sem o motivo escrito aqui,
 * a próxima pessoa a ver este teste vermelho vai só apagar a linha.
 */
const EXCECOES: Record<string, string> = {
  // Anonimato NR-1 (0018, 0091): resposta crua nunca sai; a saída é o agregado
  // com k-anonimato (n >= 5).
  nr1_respostas: 'anonimato NR-1',
  nr1_respostas_itens: 'anonimato NR-1',
  // Quem respondeu, e em que data — a outra ponta da correlação.
  nr1_participacao: 'anonimato NR-1',
  // A ÚNICA tabela do módulo que liga pessoa a resposta (0096). Dar select aqui
  // ao RH entrega o vetor de 18 respostas de cada pessoa, com nome — e as
  // afirmações 13, 14 e 15 são as de assédio.
  nr1_meu_resultado: 'anonimato NR-1 — liga pessoa a resposta',
  // Trilhas append-only de valor jurídico (0002, 0020).
  aceites_conduta: 'prova jurídica append-only',
  politica_versoes: 'prova jurídica append-only',
}

describe('0112 · a concessão', () => {
  it('tem uma função só, que é o lugar de revogar tudo de uma vez', () => {
    // Mesmo contrato do `rhIrrestrito.ts`: devolver false em UM lugar desliga a
    // concessão inteira. Sem isso, revogar seria caçar 70+ policies.
    const fn = funcao('rh_irrestrito')
    expect(fn).not.toBeNull()
    expect(fn!).toContain('returns boolean')
  })

  it('a concessão é do PAPEL rh, e não de função nem de setor', () => {
    const fn = funcao('rh_irrestrito')!
    expect(fn).toContain("current_papel() = 'rh'")
    // `current_funcao()` daria a concessão a toda função nova do portal.
    expect(fn).not.toContain('current_funcao')
  })

  it('inclui tabela por padrão — o laço varre o catálogo, não uma lista', () => {
    // É isto que faz a concessão valer para tabela que ainda não existe, do
    // mesmo jeito que `requireRole` já vale para rota que ainda não existe.
    expect(CODIGO).toMatch(/from\s+pg_class/)
    expect(CODIGO).toMatch(/create policy rh_irrestrito_total on public\.%I for all/)
  })

  it('pula tabela sem RLS em vez de abrir ela para todo mundo', () => {
    // Policy em tabela sem RLS não vale nada, mas o `grant` que vem junto vale
    // — e abriria a tabela para `authenticated` inteiro, não só para o RH.
    expect(CODIGO).toMatch(/relrowsecurity/)
  })
})

describe('0112 · as seis tabelas de fora', () => {
  it('estão todas na lista de exceção da própria migration', () => {
    const lista = funcao('rh_irrestrito_excecoes')
    expect(lista, 'a lista precisa viver no banco, não só dentro do laço').not.toBeNull()
    for (const [tabela, motivo] of Object.entries(EXCECOES)) {
      expect(lista!, `${tabela} (${motivo})`).toContain(`'${tabela}'`)
    }
  })

  it('a lista não tem NADA além das seis — exceção a mais também é defeito', () => {
    const lista = funcao('rh_irrestrito_excecoes')!
    const citadas = (lista.match(/'[a-z0-9_]+'/g) ?? []).map((s) => s.slice(1, -1))
    expect(new Set(citadas)).toEqual(new Set(Object.keys(EXCECOES)))
  })

  it('nenhuma delas recebe grant para authenticated', () => {
    // O laço as pula, mas um `grant` solto em qualquer outra seção do arquivo
    // desfaria isso sem passar pelo laço.
    for (const [tabela, motivo] of Object.entries(EXCECOES)) {
      const grant = new RegExp(`grant[^;]*\\bpublic\\.${tabela}\\b[^;]*to[^;]*authenticated`, 'i')
      expect(CODIGO, `${tabela} (${motivo})`).not.toMatch(grant)
    }
  })

  it('cada uma tem o revoke reafirmado, para o grant de amanhã não as pegar', () => {
    for (const [tabela, motivo] of Object.entries(EXCECOES)) {
      const revoke = new RegExp(
        `revoke[^;]*\\bpublic\\.${tabela}\\b[^;]*from[^;]*authenticated`,
        'i',
      )
      expect(CODIGO, `${tabela} (${motivo})`).toMatch(revoke)
    }
  })

  it('o aceite de conduta continua no trigger que recusa ATÉ o service_role', () => {
    // As trilhas operacionais passam a aceitar o RH (`impede_alteracao_salvo_rh`).
    // O aceite de conduta, não: ele é prova de que a pessoa aceitou AQUELA
    // versão, e prova editável não é prova.
    expect(CODIGO).not.toMatch(/on public\.aceites_conduta[\s\S]{0,160}salvo_rh/)
    expect(CODIGO).not.toMatch(/on public\.politica_versoes[\s\S]{0,160}salvo_rh/)
  })
})

describe('0112 · as travas que sobrevivem à concessão', () => {
  it('a trava de coluna de profiles não morre com o grant — vira trigger', () => {
    /*
     * A 0001 fez `revoke update on profiles` + `grant update (nome)`, e a 0029
     * avisa em letras garrafais para NÃO conceder update às colunas de senha
     * provisória: sem isso a pessoa se destrava sozinha com a anon key.
     *
     * O `grant update` que o RH precisa apaga essa trava de privilégio. Então
     * ela tem de renascer como trigger, ou a 0112 vira escalonamento: QUALQUER
     * colaborador faria `update profiles set papel = 'rh' where id = auth.uid()`
     * — a policy `profiles_update_own` já autoriza a linha.
     */
    const fn = funcao('profiles_trava_administrativa')
    expect(fn, 'sem esta trigger a 0112 é escalonamento de privilégio').not.toBeNull()
    // Quem não é RH muda só o nome. A comparação é do registro INTEIRO menos
    // `nome` — e não de uma lista de colunas que alguém precise manter: coluna
    // nova nasce protegida, como nascia no esquema de privilégio da 0001.
    expect(fn!).toContain("to_jsonb(new) - 'nome'")
    expect(fn!).toContain('rh_irrestrito()')
    expect(CODIGO).toMatch(/create trigger profiles_trava_administrativa/)
  })

  it('nem o RH escreve em profiles.protegido — essa marca só muda por migration', () => {
    // 0074: se o RH pudesse desmarcar pela tela, a proteção valeria dois
    // cliques em vez de um. E é a conta que administra o portal.
    const fn = funcao('profiles_trava_administrativa')!
    expect(fn).toMatch(/new\.protegido is distinct from old\.protegido/)
  })

  it('a conta protegida não é desligada nem apagada pelo portal', () => {
    /*
     * As três ações que a 0074 recusa trancam a conta de administração para
     * fora: desligar, trocar o papel e redefinir a senha. O backend as recusa
     * em `recusarSeProtegida`, que NÃO consulta a concessão — de propósito.
     * Com escrita direta pela anon key, o RH chegaria em `desligamentos` sem
     * passar por lá.
     */
    const fn = funcao('desligamentos_respeita_protegido')
    expect(fn, 'desligar a conta protegida tranca o portal para fora').not.toBeNull()
    expect(fn!).toContain('protegido')

    const trava = funcao('profiles_trava_administrativa')!
    expect(trava).toMatch(/tg_op = 'DELETE'/)
  })

  it('o service_role atravessa as travas — elas são do usuário final', () => {
    // As travas valem para quem chega com JWT de pessoa. O backend e o SQL
    // Editor não têm `auth.uid()`, e são eles que marcam `protegido` e
    // administram papel. Trava que pegasse os dois quebraria o próprio portal.
    for (const nome of ['profiles_trava_administrativa', 'desligamentos_respeita_protegido']) {
      expect(funcao(nome)!, nome).toContain('auth.uid() is null')
    }
  })
})
