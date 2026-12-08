/// <reference types="node" />
// A referência fica AQUI, e não no tsconfig.app.json, pelo mesmo motivo de
// `migracoes-numeradas.test.ts`: `types: ['node']` na config do app deixaria
// `process` visível ao código de tela, que roda no navegador.
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { problemaNaFoto } from '../../../backend/src/lib/fotoPerfil'

/**
 * O CADASTRO DAS DUAS PONTAS — `backend/` e `supabase/functions/api/`.
 *
 * O CLAUDE.md manda conferir à mão, com `diff`, que os `*.service.ts` dos dois
 * lados divergem só em imports e classe de erro. O `cadastro.service.ts` era o
 * par mais divergente do repositório (48 linhas, o dobro do segundo colocado), e
 * duas dessas divergências não eram estilo: eram REGRA que valia num lado e não
 * no outro. Como o edge é o que roda em produção e o `backend/` é o que a suíte
 * importa, a regra testada era justamente a que ninguém executava.
 *
 * São testes de ESTRUTURA — varredura do arquivo, não execução. O service do
 * edge importa com extensão `.ts` e fala Deno; o vitest não o carrega. A
 * alternativa a varrer o texto seria não testar nada, que é como as duas
 * divergências abaixo sobreviveram a todos os deploys até aqui.
 */

const RAIZ = (() => {
  let d = process.cwd()
  for (let i = 0; i < 6; i++) {
    if (readdirSync(d).includes('supabase')) return d
    d = dirname(d)
  }
  throw new Error('raiz do repositório não encontrada')
})()

/**
 * ⚠️ `\r\n` → `\n` NA LEITURA, e não é detalhe de estilo.
 *
 * Estes arquivos estão com CRLF no checkout Windows. A primeira versão deste
 * teste procurava o fim da função por `'\n}\n'`, não achava, e caía num
 * `slice(inicio, undefined)` que devolvia o ARQUIVO TODO como se fosse o corpo
 * da função. Resultado: os três primeiros testes nasceram VERDES contra um edge
 * que não tinha o gate — o `senha_provisoria: true` que eles encontravam era o
 * do `redefinirSenha`, 40 linhas abaixo. Teste que nasce verde não mede o que se
 * pensa, e este quase passou batido.
 */
function ler(caminho: string): string {
  return readFileSync(join(RAIZ, caminho), 'utf8').replace(/\r\n/g, '\n')
}

const EDGE = ler('supabase/functions/api/modules/cadastro/cadastro.service.ts')
const BACK = ler('backend/src/modules/cadastro/cadastro.service.ts')

/** O corpo de uma função exportada, do `export` até a chave que o fecha. */
function corpoDa(fonte: string, nome: string): string {
  const inicio = fonte.indexOf(`export async function ${nome}(`)
  if (inicio === -1) throw new Error(`função ${nome} não encontrada`)
  const fim = fonte.indexOf('\n}\n', inicio)
  // Nunca `undefined`: o fallback silencioso é o que produziu o falso-verde.
  if (fim === -1) throw new Error(`fim da função ${nome} não encontrado`)
  return fonte.slice(inicio, fim)
}

describe('a senha que o RH entrega ao cadastrar alguém', () => {
  /*
   * O FURO: `criarPrestador` sorteia a senha e a entrega ao RH, que a repassa à
   * pessoa. No `backend/` essa senha nasce PROVISÓRIA, com prazo de 7 dias — é o
   * que força a troca no primeiro acesso e o que faz um bilhete velho parar de
   * abrir a conta. No edge, o mesmo update ia sem as duas colunas: a senha de
   * repasse virava a senha definitiva, sem prazo.
   *
   * Em produção isso deixou 41 das 64 contas criadas desde agosto/2026 sem o
   * gate e sem troca registrada.
   */
  it('nasce provisória nas DUAS pontas, não só na que a suíte importa', () => {
    for (const [lado, fonte] of [
      ['backend', BACK],
      ['edge', EDGE],
    ] as const) {
      const corpo = corpoDa(fonte, 'criarPrestador')
      expect(corpo, `${lado}: criarPrestador não marca a senha como provisória`).toContain(
        'senha_provisoria: true',
      )
      expect(corpo, `${lado}: criarPrestador não põe prazo na senha provisória`).toContain(
        'senha_provisoria_expira_em',
      )
    }
  })

  it('também nasce provisória quando o trigger não rodou e cai no upsert', () => {
    /*
     * O fallback defensivo do `!perfil` grava o perfil por outro caminho, e
     * escapava do gate nos DOIS lados — inclusive no `backend/`, onde o resto da
     * regra estava certo.
     *
     * O teste não procura `senha_provisoria` no upsert: o gate chega lá por
     * spread, e um assert de texto literal passaria a exigir que a correção
     * fosse escrita de um jeito só. O que importa é que os dois caminhos de
     * escrita espalhem o MESMO objeto — se o `update` leva o gate, o `upsert`
     * leva também, qualquer que seja o nome da variável.
     */
    for (const [lado, fonte] of [
      ['backend', BACK],
      ['edge', EDGE],
    ] as const) {
      const corpo = corpoDa(fonte, 'criarPrestador')
      const noUpdate = /\.update\((\w+)\)/.exec(corpo)?.[1]
      const noUpsert = /\.upsert\(\{[^}]*\.\.\.(\w+)/.exec(corpo)?.[1]
      expect(noUpdate, `${lado}: não achei o objeto do .update()`).toBeTruthy()
      expect(noUpsert, `${lado}: o upsert de fallback espalha outro objeto que não o do update`).toBe(
        noUpdate,
      )
    }
  })
})

describe('a senha que o RH escolhe na edição da ficha', () => {
  it.each([
    ['backend', BACK],
    ['edge', EDGE],
  ] as const)('a rota aceita a senha escolhida, valida e mantém o gate de provisória em %s', (_lado, fonte) => {
    const corpo = corpoDa(fonte, 'redefinirSenha')
    expect(corpo).toContain('body.senha')
    expect(corpo).toContain('problemaNaSenhaEscolhida(')
    expect(corpo).toContain('gerarSenha()')
    expect(corpo).toContain('senha_provisoria: true')
    expect(corpo).toContain('senha_provisoria_expira_em')
  })

  it('o tamanho mínimo vem do módulo da conta, não de uma cópia', () => {
    expect(BACK).toContain("import { SENHA_MIN } from '../conta/conta.service'")
    expect(EDGE).toContain("import { SENHA_MIN } from '../conta/conta.service.ts'")
    expect(BACK).not.toMatch(/^(export )?const SENHA_MIN\s*=/m)
    expect(EDGE).not.toMatch(/^(export )?const SENHA_MIN\s*=/m)
  })
})

describe('a regra da foto de perfil', () => {
  /*
   * Dois caminhos sobem a MESMA foto no MESMO bucket: o RH pela ficha e a
   * pessoa em Minha conta. `lib/fotoPerfil` existe para a regra morar num lugar
   * só — e o comentário dela diz, com todas as letras, que o frouxo é o que
   * vale, porque basta usar a outra rota.
   *
   * No edge, `_shared/fotoPerfil.ts` já existia e já era usado por `conta`,
   * `convites`, `cultura` e `mural`. O `cadastro` era o único que o ignorava:
   * redeclarava as constantes e revalidava inline — sem a checagem de zero byte.
   */
  it('recusa arquivo de zero byte, que é como chega um multipart truncado', () => {
    expect(problemaNaFoto({ originalname: 'f.png', mimetype: 'image/png', size: 0 })).toBe(
      'O arquivo chegou vazio. Envie a imagem de novo.',
    )
  })

  it('é importada do módulo compartilhado nas duas pontas, não copiada', () => {
    expect(BACK).toContain("from '../../lib/fotoPerfil'")
    expect(EDGE, 'o cadastro do edge não usa _shared/fotoPerfil.ts').toContain(
      "from '../../_shared/fotoPerfil.ts'",
    )
  })

  it('não é redeclarada no cadastro do edge — cópia local volta a divergir', () => {
    expect(EDGE, 'FOTO_MAX redeclarado em vez de importado').not.toMatch(
      /^const FOTO_MAX\s*=/m,
    )
    expect(EDGE, 'BUCKET_FOTOS redeclarado em vez de importado').not.toMatch(
      /^const BUCKET_FOTOS\s*=/m,
    )
  })
})
