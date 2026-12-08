/// <reference types="node" />
// A referência acima fica AQUI, e não no tsconfig.app.json, pelo mesmo motivo
// de `blog/__tests__/copias-gemeas.test.ts`: `types: ['node']` na config do app
// deixaria `process` visível ao código de tela, que roda no navegador.
import { existsSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * O NÚMERO DA MIGRATION É CHAVE PRIMÁRIA — e nada no repositório provava isso.
 *
 * O `supabase db push` grava cada arquivo aplicado em
 * `supabase_migrations.schema_migrations`, cujo `version` é
 * `text NOT NULL PRIMARY KEY`, e a versão é o PREFIXO NUMÉRICO do nome do
 * arquivo. Dois arquivos com o mesmo prefixo, então, não são um detalhe de
 * organização: o segundo `insert` viola a primary key e o push ABORTA —
 * levando junto todas as migrations seguintes, que nem chegam a rodar.
 *
 * Foi o que aconteceu em 24/09/2026. A `0085_a360_avaliacao_do_time.sql` (do
 * tópico 5 da 360) e a `0085_destaques_escopo_do_setor.sql` nasceram em branches
 * paralelas, e se encontraram na main com o mesmo número. A partir daí:
 *
 *   1. o job `migrations` do deploy-supabase.yml ficou vermelho em TODO push;
 *   2. o job `edge-functions` — que depende dele — passou a ser PULADO, e a
 *      Edge Function `api` parou de ser publicada;
 *   3. a `0086_metas_baixa_e_anexo.sql` nunca foi aplicada em produção;
 *   4. na tela, a Avaliação 360 passou a recusar o envio: o frontend novo
 *      exige o `equipe: true` que só a função nova devolve, e a função nova
 *      nunca subiu.
 *
 * O sintoma chegou ao usuário como "não consigo finalizar o formulário", a três
 * saltos de distância da causa.
 *
 * POR QUE AQUI, SE O ci.yml JÁ TEM O PASSO "Migrations sem número repetido":
 *   Porque aquele passo AVISA e este BLOQUEIA. O CI não é obrigatório para
 *   mergear — exigir status verde depende de branch protection, indisponível no
 *   plano deste repositório, e o próprio ci.yml diz isso em letras garrafais.
 *   Ele ficou vermelho nas duas 0085 e o merge aconteceu de todo jeito. A suíte,
 *   sim, é trava de verdade: o hook `.claude/hooks/testes-antes-de-publicar.sh`
 *   cancela `gh pr create`, `gh pr merge` e push na main enquanto ela estiver
 *   vermelha. A redundância é deliberada, e os dois lugares dizem a mesma regra
 *   de propósito — a colisão anterior (0046 e 0050) já tinha custado três
 *   migrations fora de produção, e foi ela que criou o passo do CI.
 *
 * Números REPETIDOS é o que se prova aqui. Buraco na sequência (um número que
 * ninguém usou) é inofensivo — o push aplica por ordem de nome e o
 * `--include-all` do workflow já aceita aplicar fora de ordem.
 */

/**
 * A raiz do monorepo, achada subindo até enxergar as três pastas de uma vez.
 * Mesma função de `copias-gemeas.test.ts`, e pelo mesmo motivo: não sai de
 * `import.meta.url` (o Vite reescreve isso para uma URL de servidor) nem de
 * `process.cwd()` cru (um teste que só passa quando invocado do lugar certo é
 * um teste que falha por engano).
 */
function raizDoRepo(): string {
  let atual = process.cwd()
  for (let i = 0; i < 8; i += 1) {
    const ehRaiz = ['frontend', 'backend', 'supabase'].every((pasta) =>
      existsSync(join(atual, pasta)),
    )
    if (ehRaiz) return atual
    const acima = dirname(atual)
    if (acima === atual) break
    atual = acima
  }
  throw new Error(`Não encontrei a raiz do monorepo a partir de ${process.cwd()}.`)
}

const PASTA = join(raizDoRepo(), 'supabase', 'migrations')

/** O prefixo numérico de cada arquivo `.sql`, na ordem em que o CLI os lê. */
function versoes(): { versao: string; arquivo: string }[] {
  return readdirSync(PASTA)
    .filter((nome) => nome.endsWith('.sql'))
    .sort()
    .map((arquivo) => {
      const casa = /^(\d+)_/.exec(arquivo)
      if (casa == null) {
        throw new Error(
          `A migration ${arquivo} não começa com número. O CLI usa o prefixo ` +
            'como versão; sem ele o arquivo não é aplicável.',
        )
      }
      return { versao: casa[1], arquivo }
    })
}

describe('as migrations do Supabase', () => {
  it('não têm dois arquivos com o mesmo número — a versão é primary key no remoto', () => {
    const porVersao = new Map<string, string[]>()
    for (const { versao, arquivo } of versoes()) {
      porVersao.set(versao, [...(porVersao.get(versao) ?? []), arquivo])
    }

    const repetidas = [...porVersao.entries()]
      .filter(([, arquivos]) => arquivos.length > 1)
      .map(([versao, arquivos]) => `${versao}: ${arquivos.join(' + ')}`)

    // A mensagem diz o que fazer, porque quem vê este teste vermelho está no
    // meio de um merge e não no meio deste arquivo: renomeie o arquivo NOVO
    // para o próximo número livre. Renomear o que já foi aplicado em produção
    // é pior — o remoto passaria a ter uma versão sem arquivo local, e o
    // `db push` recusa isso até alguém rodar `migration repair`.
    expect(
      repetidas,
      'Migrations com número repetido — renomeie a mais nova para o próximo número livre.',
    ).toEqual([])
  })

  /**
   * O ERRO INVERSO: versão registrada em produção SEM arquivo no repositório.
   *
   * Aconteceu em 28/09/2026. A 0085 que produção registrou (o SQL das
   * destaques) foi renumerada para 0087 no dia 25, e no dia 28 o ÚLTIMO arquivo
   * com o número 0085 (a 0085 da 360) também foi renumerado. A partir daí o
   * `db push` passou a abortar com "Remote migration versions not found in
   * local migrations directory" — e o deploy das PRs #180 a #183 ficou
   * vermelho: nenhuma migration nova e nenhuma Edge Function subiu, enquanto o
   * frontend (Netlify) subia normalmente e chamava rotas que não existiam.
   *
   * O CLI casa a versão pelo NÚMERO, não pelo nome nem pelo conteúdo. Então o
   * que produção já registrou precisa continuar tendo UM arquivo com aquele
   * número, para sempre — mesmo que o conteúdo tenha ido para outro número.
   * Renumerar é só para o arquivo NOVO de uma colisão.
   *
   * A lista é o que o `supabase migration list --linked` do deploy mostrou em
   * 29/09/2026 na coluna Remote: 0001 a 0087, mais a 0091.
   */
  it('toda versão já registrada em produção continua tendo arquivo', () => {
    const REGISTRADAS_EM_PRODUCAO = [
      ...Array.from({ length: 87 }, (_, i) => String(i + 1).padStart(4, '0')),
      '0091',
    ]
    const locais = new Set(versoes().map((v) => v.versao))
    const sem = REGISTRADAS_EM_PRODUCAO.filter((v) => !locais.has(v))
    expect(
      sem,
      'Versão registrada em produção sem arquivo local — o db push aborta. Não apague nem renumere migration já aplicada.',
    ).toEqual([])
  })

  it('todas começam com número, na largura de quatro dígitos do repositório', () => {
    for (const { versao, arquivo } of versoes()) {
      expect(versao, arquivo).toMatch(/^\d{4}$/)
    }
  })
})
