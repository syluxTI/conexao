/// <reference types="node" />
// A referência fica aqui pelo mesmo motivo de `migracoes-numeradas.test.ts`.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * O ÚLTIMO LOGIN DE QUEM JÁ FOI DESLIGADO (0118).
 *
 * O PEDIDO (09/10/2026): na aba Pesquisa, no formulário "Entrevista de
 * Desligamento", poder gerar o link de acesso para gente JÁ DESLIGADA — "um
 * último login para acessar o portal em sentido estrito ao preenchimento do
 * formulário e depois nunca mais".
 *
 * O QUE BARRAVA, nas duas pontas:
 *
 *   1. `gerarConviteSaida` recusava com 409 quem tinha linha em
 *      `desligamentos` ("Esta pessoa já está desligada. O link não se aplica");
 *   2. e, se gerasse, o link não abriria: a conta desligada está BANIDA no Auth
 *      com a senha trocada (`encerrarSaida`, `desligarPrestador`). A própria
 *      0117 escreveu isso no pé — "não desfaz o banimento de quem já foi
 *      desligado antes dela".
 *
 * O QUE A 0118 FAZ: gerar o link para quem já saiu REABRE a conta — banimento
 * removido e senha nova, devolvida uma vez só ao RH junto do link — e carimba
 * `acesso_reaberto_em` no convite. A partir daí quem fecha a porta de novo é
 * quem já fechava: o encerramento da pesquisa. E o CANCELAMENTO do link passa a
 * fechar também, porque senão desistir no meio do caminho deixaria uma conta
 * desligada com login vivo e senha que o RH conhece.
 *
 * POR QUE UM TESTE DE TEXTO-FONTE: a regra vive só no backend, que não tem
 * suíte (CLAUDE.md), e em DUAS cópias — a de `backend/` e a Deno, que é a que
 * roda em produção. Mesmo precedente de `competencia-da-entrega.test.ts`: o que
 * não pode ser provado por execução é, no mínimo, provado presente nas duas
 * cópias. Sem isto, consertar só a de `backend/` deixaria produção recusando o
 * link exatamente como antes.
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

const DEV = readFileSync(join(RAIZ, 'backend/src/modules/pesquisas/saida.service.ts'), 'utf8')
const PRODUCAO = readFileSync(
  join(RAIZ, 'supabase/functions/api/modules/pesquisas/saida.service.ts'),
  'utf8',
)
const SQL = readFileSync(
  join(RAIZ, 'supabase/migrations/0118_ultimo_login_do_desligado.sql'),
  'utf8',
)

/** O SQL sem as linhas de comentário — o cabeçalho cita tudo para explicar. */
const CODIGO_SQL = SQL.split('\n')
  .filter((linha) => !linha.trimStart().startsWith('--'))
  .join('\n')

/** As duas cópias, para cada regra ser provada nas duas de uma vez. */
const COPIAS: [string, string][] = [
  ['backend/', DEV],
  ['supabase/functions/api/', PRODUCAO],
]

/**
 * O corpo de uma função do service, do `export ... function <nome>` até a
 * chave que a fecha na coluna 0. Regra provada no arquivo inteiro passaria por
 * engano quando o trecho estivesse na função errada — e aqui "na função errada"
 * é a diferença entre reabrir o acesso ao gerar e reabri-lo ao encerrar.
 */
function corpoDaFuncao(fonte: string, nome: string): string {
  // `export` é opcional: os ajudantes que abrem e fecham a porta são privados
  // do módulo de propósito — ninguém de fora reabre uma conta desligada.
  const abertura = new RegExp(`^(?:export )?(?:async )?function ${nome}\\(`, 'm')
  const inicio = abertura.exec(fonte)?.index
  if (inicio == null) throw new Error(`A função ${nome} não existe neste arquivo.`)
  const fim = fonte.indexOf('\n}', inicio)
  return fonte.slice(inicio, fim === -1 ? undefined : fim)
}

describe('a migration 0118', () => {
  it('acrescenta a coluna do acesso reaberto sem quebrar ao ser recolada', () => {
    expect(CODIGO_SQL).toMatch(
      /alter table public\.convites_saida\s+add column if not exists acesso_reaberto_em timestamptz/,
    )
  })

  it('explica no banco para que serve a coluna, como o resto da tabela', () => {
    expect(CODIGO_SQL).toMatch(
      /comment on column public\.convites_saida\.acesso_reaberto_em is/,
    )
  })
})

describe('gerar o link para quem já foi desligado', () => {
  it.each(COPIAS)('não é mais recusado em %s', (_onde, fonte) => {
    const gerar = corpoDaFuncao(fonte, 'gerarConviteSaida')
    expect(gerar).not.toContain('O link não se aplica')
  })

  it.each(COPIAS)('reabre a conta e devolve a senha do último acesso em %s', (_onde, fonte) => {
    const gerar = corpoDaFuncao(fonte, 'gerarConviteSaida')
    // O nome da função que reabre aparece aqui, e o `senha_temporaria` é o que
    // chega à tela do RH — sem ele o link seria gerado e ninguém saberia entrar.
    expect(gerar).toContain('reabrirAcessoParaResponder')
    expect(gerar).toContain('senha_temporaria')
  })

  it.each(COPIAS)('tira o banimento e sorteia a senha pelo CSPRNG em %s', (_onde, fonte) => {
    const reabrir = corpoDaFuncao(fonte, 'reabrirAcessoParaResponder')
    expect(reabrir).toContain("ban_duration: 'none'")
    // `gerarSenha()` são 14 caracteres do CSPRNG — a mesma senha que o RH
    // redefine na ficha. Uma constante conhecida aqui abriria a conta de
    // qualquer desligado para quem soubesse a convenção.
    expect(reabrir).toContain('gerarSenha()')
  })

  it.each(COPIAS)('dá prazo ao último acesso, para ele morrer sozinho em %s', (_onde, fonte) => {
    const reabrir = corpoDaFuncao(fonte, 'reabrirAcessoParaResponder')
    /*
     * A senha nasce PROVISÓRIA e com validade, como a de `redefinirSenha`. É o
     * que faz o bilhete expirar sem ninguém precisar lembrar dele: o gate
     * `credencial_expirada` do requireAuth roda ANTES do gate da saída
     * pendente, então, vencido o prazo, o link não abre mais nada.
     */
    expect(reabrir).toContain('senha_provisoria')
    expect(reabrir).toContain('senha_provisoria_expira_em')
    expect(reabrir).toContain('acesso_reaberto_em')
  })
})

describe('fechar de novo a porta que a geração abriu', () => {
  it.each(COPIAS)('o cancelamento do link rebane quem foi reaberto em %s', (_onde, fonte) => {
    const revogar = corpoDaFuncao(fonte, 'revogarConviteSaida')
    // Sem isto, o RH que desiste no meio do caminho deixa uma conta desligada
    // com login vivo e uma senha que ele mesmo mandou pelo WhatsApp.
    expect(revogar).toContain('acesso_reaberto_em')
    expect(revogar).toContain('fecharAcessoDoDesligado')
  })

  it.each(COPIAS)('o encerramento da pesquisa fecha pelo mesmo caminho em %s', (_onde, fonte) => {
    const encerrar = corpoDaFuncao(fonte, 'encerrarConvite')
    expect(encerrar).toContain('fecharAcessoDoDesligado')
  })

  it.each(COPIAS)('fechar apaga a marca de senha provisória em %s', (_onde, fonte) => {
    const fechar = corpoDaFuncao(fonte, 'fecharAcessoDoDesligado')
    expect(fechar).toContain('SENHA_DE_DESLIGAMENTO')
    expect(fechar).toContain('banirConta')
    // A marca existia só para o último acesso: deixá-la ligada faria a conta
    // desligada aparecer no Cadastro como quem ainda não criou a senha.
    expect(fechar).toContain('senha_provisoria: false')
  })
})

describe('as duas cópias do serviço de saída', () => {
  it('continuam idênticas fora do bloco de imports', () => {
    // Tudo o que diverge entre as cópias são os imports (caminho e extensão
    // `.ts` do Deno). Daí o corte no primeiro bloco de documentação: o que vem
    // depois dele é regra, e regra tem de ser a mesma nas duas.
    const regra = (fonte: string) => fonte.slice(fonte.indexOf('/**'))
    expect(regra(PRODUCAO)).toBe(regra(DEV))
  })
})
