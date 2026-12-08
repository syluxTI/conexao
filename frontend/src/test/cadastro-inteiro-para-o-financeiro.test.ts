/// <reference types="node" />
// A referência fica aqui pelo mesmo motivo de `migracoes-numeradas.test.ts`.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * O FINANCEIRO LÊ O CADASTRO INTEIRO (0132).
 *
 * A função `financeiro` deixa de ver o Cadastro pelo recorte da 0053 (uma aba,
 * três blocos) e passa a ler o que o C-Level lê: todas as abas, a ficha
 * completa, a foto e os anexos. Continua sem ESCREVER nada — isso é do RH.
 *
 * A regra mora em três camadas, e cada uma sozinha entrega uma tela quebrada:
 * o banco (quem LÊ as tabelas), os dois backends (quem assina a URL da foto e
 * dos anexos) e a tela (o que se OFERECE). A tela tem teste próprio
 * (`CadastroPage.financeiro.test.tsx`); este arquivo segura as duas primeiras.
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
  join(RAIZ, 'supabase', 'migrations', '0132_cadastro_inteiro_para_o_financeiro.sql'),
  'utf8',
)
// Sem os comentários: eles citam o que NÃO muda.
const CODIGO = SQL.split('\n')
  .filter((linha) => !linha.trimStart().startsWith('--'))
  .join('\n')

/** O trecho de `create policy <nome>` até o `;` que a fecha. */
function policy(nome: string): string {
  const inicio = CODIGO.indexOf(`create policy ${nome}`)
  if (inicio === -1) throw new Error(`a 0132 não recria a policy ${nome}`)
  return CODIGO.slice(inicio, CODIGO.indexOf(';', inicio))
}

const O_FINANCEIRO = /current_funcao\(\) = 'financeiro'/

describe('0132 · o banco deixa o Financeiro ler o que o C-Level lê no Cadastro', () => {
  it.each([
    ['a ficha inteira', 'fichas_select'],
    ['quem foi desligado, e por quê', 'desligamentos_select'],
    ['os acordos de mínimo garantido', 'minimo_garantido_select'],
    ['as atribuições do cargo, que o contrato cita', 'job_descriptions_select'],
  ])('%s', (_nome, nomeDaPolicy) => {
    const texto = policy(nomeDaPolicy)
    expect(texto).toMatch(O_FINANCEIRO)
    // O que já estava lá continua: a mudança é SOMA.
    expect(texto).toMatch(/current_papel\(\) in \('rh', ?'cfo'\)/)
  })

  it('a própria pessoa continua lendo a própria ficha e o próprio desligamento', () => {
    for (const nome of ['fichas_select', 'desligamentos_select', 'minimo_garantido_select']) {
      expect(policy(nome)).toMatch(/user_id = auth\.uid\(\)/)
    }
  })

  it('não dá escrita a ninguém, e não toca no resultado de teste', () => {
    expect(CODIGO).not.toMatch(/for (insert|update|delete|all)\b/)
    expect(CODIGO).not.toMatch(/grant (insert|update|delete)/)
    // O relatório comportamental é da gestão de pessoas, não do Cadastro.
    expect(CODIGO).not.toMatch(/solides_/)
  })
})

/** Os dois runtimes da API. O de `supabase/` é o de produção. */
const RUNTIMES = ['backend/src', 'supabase/functions/api']

for (const runtime of RUNTIMES) {
  describe(`${runtime} · o servidor assina a foto e os anexos para o Financeiro`, () => {
    const ROTAS = readFileSync(
      join(RAIZ, runtime, 'modules', 'cadastro', 'cadastro.routes.ts'),
      'utf8',
    )

    /** A linha que registra a rota, pelo verbo e pelo caminho. */
    function rota(verbo: string, caminho: string): string {
      const linha = ROTAS.split('\n').find((l) => l.includes(`.${verbo}('${caminho}'`))
      if (linha == null) throw new Error(`não achei ${verbo.toUpperCase()} ${caminho} em ${runtime}`)
      return linha
    }

    it('a guarda de leitura é rh, cfo e a função financeiro', () => {
      expect(ROTAS).toMatch(
        /const deLeitura = requireAcesso\(\{ papeis: \['rh', 'cfo'\], funcoes: \['financeiro'\] \}\)/,
      )
    })

    it.each([
      '/prestadores/:id/foto',
      '/prestadores/:id/arquivos',
      '/prestadores/:id/arquivos/:arquivoId',
    ])('GET %s usa essa guarda', (caminho) => {
      expect(rota('get', caminho)).toMatch(/, deLeitura, /)
    })

    it.each([
      ['post', '/prestadores/:id/foto'],
      ['post', '/prestadores/:id/arquivos'],
      ['delete', '/prestadores/:id/arquivos/:arquivoId'],
      ['put', '/prestadores/:id'],
      ['post', '/prestadores/:id/desligar'],
      ['post', '/prestadores/:id/senha'],
    ])('%s %s continua só do RH', (verbo, caminho) => {
      expect(rota(verbo, caminho)).toMatch(/requireRole\('rh'\)/)
    })
  })
}
