/// <reference types="node" />
// A referência fica aqui pelo mesmo motivo de `migracoes-numeradas.test.ts`.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * A RESCISÃO SEM VALOR A PAGAR NÃO VIRA DISTRATO — e o erro não é 500.
 *
 * O BUG: aprovar a rescisão de um prestador sem ficha devolvia
 * `500 Internal Server Error` em `POST /api/financeiro/rescisoes/:id/aprovar`.
 * Sem ficha não há `valor_mensal`, a base da conta é zero, o total fecha em
 * R$ 0,00 — e o `insert` do distrato bate na constraint
 * `solicitacoes_distrato_completo` da 0080, que exige `valor > 0`. O erro cru do
 * Postgres subia até o handler genérico, e a tela dizia "Erro interno do
 * servidor" sobre algo que não estava quebrado.
 *
 * SÃO DUAS FALHAS, e este arquivo segura as duas:
 *
 *   1. A GUARDA QUE FALTAVA, nos dois runtimes. A regra é calculada em três
 *      lugares (a tela, para não oferecer o clique; os dois backends, que são
 *      quem garante) e só a do frontend tem teste de comportamento —
 *      `modules/financeiro/__tests__/rescisao.test.ts`. Aqui se cobra que as
 *      cópias do servidor EXISTAM e sejam chamadas nas duas rotas: uma regra
 *      que vive só na tela é uma regra que o curl contorna.
 *
 *   2. O 500 QUE ESCONDIA A MENSAGEM. O `tratar` do controller Express
 *      reconhecia só `FinanceiroError`, e a aprovação da rescisão chama
 *      `abrirDistrato`, que é de outro módulo e lança `SolicitacoesError` —
 *      "Já existe um distrato aberto para esta saída.", "Defina o motivo real
 *      da saída na aba Desligados…". Essas frases voltavam como 500. O backend
 *      de produção (Hono) nunca teve o problema: lá as classes estendem
 *      `AppError` e o `app.onError` as reconhece — e é isto que se confere.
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
const ler = (...partes: string[]) => readFileSync(join(RAIZ, ...partes), 'utf8')

/** Os dois runtimes que aprovam rescisão. O de `supabase/` é o de produção. */
const SERVICES = [
  ['backend', 'src', 'modules', 'financeiro', 'financeiro.service.ts'],
  ['supabase', 'functions', 'api', 'modules', 'financeiro', 'financeiro.service.ts'],
] as const

/** O corpo de uma função exportada, do `export` até a chave que a fecha. */
function corpo(codigo: string, assinatura: string): string {
  const inicio = codigo.indexOf(assinatura)
  if (inicio === -1) throw new Error(`não achei ${assinatura}`)
  const fim = codigo.indexOf('\n}', inicio)
  return codigo.slice(inicio, fim)
}

describe('a guarda do valor existe nos dois backends', () => {
  for (const partes of SERVICES) {
    const onde = partes.join('/')
    const codigo = ler(...partes)

    it(`${onde} tem a cópia da regra`, () => {
      expect(codigo).toMatch(/function impedimentoDoDistrato\(l: RescisaoLinha\): string \| null/)
      // As três saídas: ficha sem valor, a favor da empresa e zero empatado.
      expect(codigo).toMatch(/valor mensal/)
      expect(codigo).toMatch(/a favor da EMPRESA/)
      expect(codigo).toMatch(/R\$ 0,00/)
    })

    it(`${onde} chama a guarda ANTES de abrir o distrato, ao aprovar`, () => {
      const fn = corpo(codigo, 'export async function aprovarRescisao')
      expect(fn).toMatch(/impedimentoDoDistrato\(linha\)/)
      // A ordem importa: chamar depois do insert não impede nada.
      expect(fn.indexOf('impedimentoDoDistrato')).toBeLessThan(fn.indexOf('abrirDistrato'))
    })

    it(`${onde} chama a guarda ao reprovar também — a recusa também grava`, () => {
      const fn = corpo(codigo, 'export async function reprovarRescisao')
      expect(fn).toMatch(/impedimentoDoDistrato\(linha\)/)
      expect(fn.indexOf('impedimentoDoDistrato')).toBeLessThan(fn.indexOf('abrirDistrato'))
    })

    it(`${onde} devolve 409, e não deixa o Postgres responder`, () => {
      expect(codigo).toMatch(/throw new FinanceiroError\(409, impedimento\)/)
    })
  }

  /*
   * A CÓPIA DA TELA, que é a única com teste de comportamento. Ela não é a
   * barreira — é o que evita oferecer o clique que o servidor recusa.
   */
  it('e a tela tem a sua, com a mesma frase', () => {
    const codigo = ler('frontend', 'src', 'modules', 'financeiro', 'rescisao.ts')
    expect(codigo).toMatch(/export function impedimentoDoDistrato/)
    expect(codigo).toMatch(/valor mensal/)
  })
})

describe('o erro de domínio não volta mais como 500', () => {
  it('o controller Express reconhece as DUAS classes de erro', () => {
    /*
     * `abrirDistrato` é do módulo de Solicitações: sem `SolicitacoesError` no
     * `tratar`, "Já existe um distrato aberto para esta saída." virava 500.
     */
    const codigo = ler('backend', 'src', 'modules', 'financeiro', 'financeiro.controller.ts')
    const fn = corpo(codigo, 'function tratar(')
    expect(fn).toMatch(/err instanceof FinanceiroError/)
    expect(fn).toMatch(/err instanceof SolicitacoesError/)
  })

  it('e em produção as classes estendem AppError, que o onError já reconhece', () => {
    // A razão de a cópia de produção nunca ter tido o bug — se alguém trocar a
    // herança por `extends Error`, o 500 volta lá e este teste acusa.
    for (const modulo of ['financeiro', 'solicitacoes']) {
      const codigo = ler(
        'supabase', 'functions', 'api', 'modules', modulo, `${modulo}.service.ts`,
      )
      const classe = modulo === 'financeiro' ? 'FinanceiroError' : 'SolicitacoesError'
      expect(codigo).toMatch(new RegExp(`export class ${classe} extends AppError`))
    }
    expect(ler('supabase', 'functions', 'api', 'index.ts')).toMatch(/isHttpError\(err\)/)
  })
})
