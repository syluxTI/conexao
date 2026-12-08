/// <reference types="node" />
// A referência fica aqui pelo mesmo motivo de `migracoes-numeradas.test.ts`.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * AS TRAVAS DA 0100 (a conta que não é prestador sai da folha).
 *
 * A folha é DERIVADA de `profiles` no service — não existe tabela de folha.
 * Então tirar alguém da listagem é sempre duas metades, e é a segunda que
 * silencia: marcar a coluna sem filtrar no código não muda nada na tela, e
 * filtrar no código sem a coluna faz o PostgREST recusar o `select` inteiro e
 * a folha para de abrir para TODO MUNDO.
 *
 * E há a metade oposta, que este arquivo também segura: o filtro de
 * `fora_da_folha` é a única exceção a uma regra que a folha defende de
 * propósito — a de que ninguém ativo desaparece da lista (ver o comentário do
 * `ATIVO =` no service, e `folha-sem-salario.test.tsx`). A exceção só se justifica
 * porque sair da folha exige MIGRATION, com rastro: se um dia a tela puder
 * marcar a coluna, uma pessoa que trabalha deixa de ser paga com dois cliques
 * e sem log — que foi exatamente o bug que a folha já pagou uma vez.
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

const SQL = readFileSync(join(RAIZ, 'supabase', 'migrations', '0100_fora_da_folha.sql'), 'utf8')
// Sem os comentários: eles citam `protegido` e `desligamentos` para explicar o
// que a migration NÃO faz.
const CODIGO = SQL.split('\n')
  .filter((linha) => !linha.trimStart().startsWith('--'))
  .join('\n')

/** Os dois runtimes que computam a folha. O de `supabase/` é o de produção. */
const SERVICES = [
  'backend/src/modules/financeiro/financeiro.service.ts',
  'supabase/functions/api/modules/financeiro/financeiro.service.ts',
]

describe('0100 · fora da folha', () => {
  it('a coluna nasce falsa para todo mundo — ninguém sai da folha por omissão', () => {
    expect(CODIGO).toMatch(
      /add column if not exists fora_da_folha boolean not null default false/,
    )
  })

  it('a marca da mouseLab é casada pelo nome normalizado, e por igualdade', () => {
    expect(CODIGO).toMatch(/lower\(btrim\(p\.nome\)\) = 'mouselab'/)
    expect(CODIGO).toMatch(/set fora_da_folha = true/)
  })

  it('não casa mais ninguém por e-mail — a conta de TI saiu do portal na 0148', () => {
    expect(CODIGO).not.toMatch(/auth\.users/)
    expect(CODIGO).not.toMatch(/@gmail\.com/)
  })

  it('não desliga nem rebaixa ninguém: a folha é o único efeito', () => {
    expect(CODIGO).not.toMatch(/insert into public\.desligamentos/)
    expect(CODIGO).not.toMatch(/set papel/)
    expect(CODIGO).not.toMatch(/delete from public\.(profiles|fichas)/)
  })

  it('a tela não marca nem desmarca — só migration, que deixa rastro', () => {
    expect(CODIGO).not.toMatch(/grant update \([^)]*fora_da_folha/)
    expect(CODIGO).not.toMatch(/create policy/)
  })

  it('avisa quando a marca não pegou, em vez de passar calada', () => {
    expect(CODIGO).toMatch(/raise warning/)
  })

  /*
   * A SEGUNDA CONTA É CASADA PELO NOME, e nome não é chave.
   *
   * `profiles` não guarda e-mail, e o desta não se sabe — então o casamento é
   * por `profiles.nome`, que é texto livre. Duas consequências que estes
   * testes seguram, porque as duas tiram gente do pagamento em silêncio:
   *   · normalizado (`lower` + `btrim`), senão 'MouseLab ' não casa e a
   *     migration roda verde marcando ninguém;
   *   · IGUALDADE, nunca `like '%...%'` — um curinga varre homônimo, e
   *     homônimo aqui é uma pessoa que trabalha e deixa de ser paga.
   */
  it('a segunda conta casa pelo nome normalizado, não pelo nome cru', () => {
    expect(CODIGO).toMatch(/lower\(btrim\(p\.nome\)\) = 'mouselab'/)
  })

  it('não usa curinga em nome: homônimo não sai da folha de carona', () => {
    expect(CODIGO).not.toMatch(/nome[^\n]*i?like/i)
    expect(CODIGO).not.toMatch(/'%mouselab|mouselab%'/i)
  })

  it('conta a marca e reclama do homônimo que encontrar', () => {
    // Um total agregado esconde os dois defeitos: a marca que não pegou
    // (contagem 0) e a que pegou duas pessoas (homônimo).
    expect(CODIGO).toMatch(/n_ml/)
    expect(CODIGO).toMatch(/if n_ml > 1 then[\s\S]{0,200}raise warning/)
  })

  for (const caminho of SERVICES) {
    describe(caminho, () => {
      const FONTE = readFileSync(join(RAIZ, caminho), 'utf8')
      // Só o corpo de computarFolha: é lá que a listagem se forma.
      const COMPUTAR = FONTE.slice(
        FONTE.indexOf('export async function computarFolha'),
        FONTE.indexOf('export async function valorDaMinhaNf'),
      )

      it('pede a coluna no select de profiles', () => {
        expect(COMPUTAR).toMatch(/from\('profiles'\)\s*\.select\([^)]*fora_da_folha/)
      })

      it('tira quem está marcado da lista de linhas', () => {
        expect(COMPUTAR).toMatch(/\.filter\(\(p\) =>[^\n]*fora_da_folha[^\n]*!== true\)/)
      })

      /*
       * `!== true` e não `!p.fora_da_folha`: o dia em que o valor chegar
       * `undefined` — e ele chega, se alguém mexer no `select` — o certo é
       * MANTER a pessoa na folha e deixar o RH ver um nome sobrando, não
       * sumir com ela. Sumir é o erro caro; sobrar é o erro barato.
       */
      it('nunca esconde por dúvida: a comparação é estrita', () => {
        expect(COMPUTAR).not.toMatch(/filter\(\(p\) => [^)]*!p\.fora_da_folha/)
      })
    })
  }
})
