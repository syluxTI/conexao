/// <reference types="node" />
// A referência fica aqui pelo mesmo motivo de `migracoes-numeradas.test.ts`.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * A FUNÇÃO FINANCEIRO TEM OS MESMOS ACESSOS DO CFO (0101).
 *
 * O CFO é a função `aprovador_financeiro`. Tudo o que ela alcança, a função
 * `financeiro` passa a alcançar também — e continua com o que já era só dela
 * (a entrega, a baixa da rescisão, Cadastro).
 *
 * A TRIAGEM DA COMPRA saiu dessa lista na 0122: ela era exclusiva da função
 * `financeiro` enquanto havia uma segunda etapa na mesa do CFO. Juntadas as
 * duas numa decisão só ("Compramos"/"Recusamos"), quem assinava na mesa decide
 * ali — as rotas de compra passaram a aceitar `aprovador_financeiro` e o papel
 * `cfo`.
 *
 * A regra mora em três camadas, e cada uma sozinha entrega uma tela quebrada:
 * o banco (quem LÊ), os dois backends (quem ESCREVE) e a tela (o que se
 * OFERECE). As telas têm testes próprios; este arquivo segura as duas
 * primeiras, que nenhum teste de tela alcança.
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

const SQL = readFileSync(
  join(RAIZ, 'supabase', 'migrations', '0101_financeiro_com_acesso_do_cfo.sql'),
  'utf8',
)
// Sem os comentários: eles citam o que NÃO muda.
const CODIGO = SQL.split('\n')
  .filter((linha) => !linha.trimStart().startsWith('--'))
  .join('\n')

/** O trecho de `create policy <nome>` até o `;` que a fecha. */
function policy(nome: string): string {
  const inicio = CODIGO.indexOf(`create policy ${nome}`)
  if (inicio === -1) throw new Error(`a 0101 não recria a policy ${nome}`)
  return CODIGO.slice(inicio, CODIGO.indexOf(';', inicio))
}

const AS_DUAS = /current_funcao\(\) in \('financeiro', 'aprovador_financeiro'\)/

describe('0101 · o banco deixa o Financeiro ler o que o CFO lê', () => {
  it('as indicações de Destaques do mês', () => {
    expect(policy('destaques_select')).toMatch(AS_DUAS)
  })

  it('as requisições de vaga — e a trilha delas vem junto', () => {
    // `requisicao_eventos_select` é um `exists` sobre `requisicoes_vaga`: abrir
    // uma abre a outra, sem tocar na segunda.
    expect(policy('requisicoes_vaga_select')).toMatch(AS_DUAS)
  })

  it('o motivo do adiantamento, que quem decide precisa ler', () => {
    expect(CODIGO).toMatch(
      /case when public\.current_papel\(\) = 'rh'\s+or public\.current_funcao\(\) in \('financeiro', 'aprovador_financeiro'\)\s+then a\.motivo end/,
    )
  })

  it('o texto da recusa, que ele passa a escrever', () => {
    expect(CODIGO).not.toMatch(/is distinct from 'financeiro'/)
    expect(CODIGO).toMatch(/\ba\.justificativa_rh,/)
  })

  it('a justificativa do prestador continua só do RH — nem o CFO a lê', () => {
    expect(CODIGO).toMatch(/case when public\.current_papel\(\) = 'rh' then a\.justificativa end/)
  })

  it('não mexe em profiles nem em fichas, e não dá escrita a ninguém', () => {
    // `profiles` já lista as duas funções desde a 0078 (e a 0098 a recriou
    // assim); `fichas` é recortada pela `fichas_do_financeiro()` da 0053.
    expect(CODIGO).not.toMatch(/on public\.(profiles|fichas)\b/)
    expect(CODIGO).not.toMatch(/for (insert|update|delete|all)\b/)
    expect(CODIGO).not.toMatch(/grant (insert|update|delete)/)
  })
})

/** Os dois runtimes da API. O de `supabase/` é o de produção. */
const RUNTIMES = ['backend/src', 'supabase/functions/api']

function arquivosTs(pasta: string): string[] {
  return (readdirSync(join(RAIZ, pasta), { recursive: true }) as string[])
    .filter((f) => f.endsWith('.ts'))
    .map((f) => join(RAIZ, pasta, f))
}

/** O corpo de uma função pelo nome, até a primeira linha que fecha a chave. */
function corpo(fonte: string, assinatura: string): string {
  const inicio = fonte.indexOf(assinatura)
  if (inicio === -1) throw new Error(`não achei "${assinatura}"`)
  return fonte.slice(inicio, fonte.indexOf('\n}', inicio))
}

for (const runtime of RUNTIMES) {
  describe(`${runtime} · o servidor deixa o Financeiro fazer o que o CFO faz`, () => {
    /*
     * PELA PROPRIEDADE, e não rota a rota: uma guarda nova aberta ao CFO sem o
     * Financeiro fica vermelha aqui, em vez de separar os dois por descuido.
     */
    it('toda guarda que abre para o CFO abre também para o Financeiro', () => {
      const semOFinanceiro: string[] = []
      for (const arquivo of arquivosTs(runtime)) {
        const fonte = readFileSync(arquivo, 'utf8')
        for (const [lista] of fonte.matchAll(/funcoes: \[[^\]]*\]/g)) {
          if (lista.includes("'aprovador_financeiro'") && !lista.includes("'financeiro'")) {
            semOFinanceiro.push(`${arquivo.slice(RAIZ.length + 1)}: ${lista}`)
          }
        }
      }
      expect(semOFinanceiro).toEqual([])
    })

    const SOLICITACOES = readFileSync(
      join(RAIZ, runtime, 'modules', 'solicitacoes', 'solicitacoes.service.ts'),
      'utf8',
    )
    const REQUISICOES = readFileSync(
      join(RAIZ, runtime, 'modules', 'requisicoes', 'requisicoes.service.ts'),
      'utf8',
    )

    it('assina pagamento — a mesma regra do CFO no PATCH de status', () => {
      expect(corpo(SOLICITACOES, 'function decidePagamento')).toMatch(/funcao === 'financeiro'/)
    })

    it('decide a etapa do CFO na requisição de vaga', () => {
      expect(corpo(REQUISICOES, 'function podeDecidir')).toMatch(
        /etapa === 'cfo'\) return user\.funcao === 'aprovador_financeiro' \|\| user\.funcao === 'financeiro'/,
      )
    })
  })
}
