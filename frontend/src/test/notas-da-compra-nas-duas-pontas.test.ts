/// <reference types="node" />
// A referência fica AQUI, e não no tsconfig.app.json, pelo mesmo motivo de
// `paridade-do-cadastro.test.ts`: `types: ['node']` na config do app deixaria
// `process` visível ao código de tela, que roda no navegador.
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * AS NOTAS FISCAIS DA COMPRA PAGA — até CINCO, nas DUAS PONTAS.
 *
 * A compra da modalidade "pagamento anexado" (0122) nasceu com um arquivo só, e
 * passou a aceitar até cinco: compra paga sai em mais de uma nota — o produto
 * numa, o frete na outra —, e com um campo só a segunda chegava por WhatsApp,
 * fora da trilha que o §15 exige.
 *
 * O LIMITE É DO SERVIDOR, e o servidor são DOIS ARQUIVOS: o `backend/` (Express
 * + multer), que é o que a suíte importa, e o `supabase/functions/api/`
 * (Deno + Hono), que é o que roda em produção. O CLAUDE.md avisa que são cópias
 * quase literais e que a divergência não dá erro nenhum — e a regra que ficaria
 * de fora seria justamente a da ponta que ninguém executa aqui.
 *
 * São testes de ESTRUTURA — varredura do arquivo, não execução, como em
 * `paridade-do-cadastro.test.ts`: o service importa o client com a service_role
 * key, e carregá-lo no vitest exigiria o ambiente inteiro. A alternativa a
 * varrer o texto é não testar nada.
 */

const RAIZ = (() => {
  let d = process.cwd()
  for (let i = 0; i < 6; i++) {
    if (readdirSync(d).includes('supabase')) return d
    d = dirname(d)
  }
  throw new Error('raiz do repositório não encontrada')
})()

/** `\r\n` → `\n`: estes arquivos estão com CRLF no checkout Windows. */
function ler(caminho: string): string {
  return readFileSync(join(RAIZ, caminho), 'utf8').replace(/\r\n/g, '\n')
}

const SERVICES = {
  backend: ler('backend/src/modules/solicitacoes/solicitacoes.service.ts'),
  edge: ler('supabase/functions/api/modules/solicitacoes/solicitacoes.service.ts'),
}

describe('o teto de cinco notas vale nas duas pontas', () => {
  for (const [ponta, fonte] of Object.entries(SERVICES)) {
    it(`${ponta}: declara o teto e recusa o sexto arquivo`, () => {
      expect(fonte).toContain('const NOTAS_MAX_COMPRA = 5')
      expect(fonte).toMatch(/lista\.length > NOTAS_MAX_COMPRA/)
      // A frase é a MESMA da tela (`NOTAS_MAX_COMPRA` em `FinanceiroPage`):
      // duas redações para o mesmo limite fariam parecer que são dois limites.
      expect(fonte).toContain('notas fiscais por compra.')
    })

    it(`${ponta}: a compra paga valida a LISTA, e não um arquivo`, () => {
      expect(fonte).toContain("validarNotasDaCompra(files)")
      // O validador singular não existe mais: deixá-lo para trás seria a
      // porta de uma ponta voltar a aceitar um arquivo só.
      expect(fonte).not.toContain('function validarNotaDaCompra')
    })

    it(`${ponta}: grava a lista inteira, e o par antigo aponta para a primeira`, () => {
      // `comprovantes` é a verdade (0104); `comprovante_path` é o resumo que o
      // check `solicitacoes_compra_pagamento_completo` exige e que
      // `anexosDaSolicitacao` lê como fallback.
      expect(fonte).toContain('comprovantes: anexos')
      expect(fonte).toContain('comprovante_path: anexos[0].path')
    })
  }
})

/**
 * O "plural" de cada plataforma, que é a única parte desta mudança que NÃO é
 * cópia: o Express recebe os arquivos num middleware (multer) e o edge os lê no
 * controller (`getAll` do FormData). Reverter um dos dois para o singular faria
 * a ponta afetada guardar a primeira nota e descartar as outras quatro em
 * silêncio, depois de elas já terem subido pela rede.
 */
describe('o campo de upload é plural em cada plataforma', () => {
  it('Express: a rota de compras recebe os arquivos com .array', () => {
    const rotas = ler('backend/src/modules/solicitacoes/solicitacoes.routes.ts')
    // Ancorado no NOME do middleware: `.single('nota')` continua certo logo
    // acima, na rota de notas fiscais, que é de um arquivo mesmo.
    expect(rotas).toMatch(/const uploadNotaDaCompra = multer\(.*\)\.array\('nota'\)/)
    expect(rotas).not.toMatch(/const uploadNotaDaCompra = multer\(.*\)\.single\(/)
  })

  it('edge: o controller de compras lê o multipart no plural', () => {
    const controller = ler('supabase/functions/api/modules/solicitacoes/solicitacoes.controller.ts')
    expect(controller).toContain("lerCorpoComArquivos(c, 'nota')")
  })
})
