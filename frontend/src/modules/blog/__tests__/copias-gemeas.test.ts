/// <reference types="node" />
// A referência acima é necessária e fica AQUI, não no tsconfig.app.json: este é
// o único arquivo do frontend que toca o sistema de arquivos, e `types: ['node']`
// na config do app deixaria `process` e `Buffer` visíveis ao código de tela, que
// roda no navegador e não os tem.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * AS TRÊS CÓPIAS DO VALIDADOR DE CONTEÚDO, PROVADAS IGUAIS.
 *
 * O CLAUDE.md manda conferir as cópias gêmeas do backend com `diff` na mão:
 *
 *   diff backend/src/modules/X/X.service.ts \
 *        supabase/functions/api/modules/X/X.service.ts
 *
 * Para os `*.service.ts` isso é o melhor possível — eles divergem de verdade em
 * imports e classe de erro, então nenhuma comparação automática funcionaria.
 *
 * `conteudo.ts` é diferente: ele não tem UM ÚNICO import, justamente para poder
 * ser idêntico byte a byte nos três lugares. E como pode, deve ser provado — é
 * a regra que decide o que entra no banco, e ela mora em três arquivos:
 *
 *   1. frontend/src/modules/blog/conteudo.ts               (canônica, testada)
 *   2. backend/src/modules/blog/blog.conteudo.ts
 *   3. supabase/functions/api/modules/blog/blog.conteudo.ts  ← a de PRODUÇÃO
 *
 * Sem este teste, alguém aperta a regra na canônica, esquece a terceira, e o
 * que roda em produção fica frouxo — sem erro, sem log e sem ninguém notar.
 * Aqui isso vira CI vermelho.
 *
 * Se um dia as cópias PRECISAREM divergir, o conserto não é afrouxar este
 * teste: é aceitar que o arquivo deixou de ser copiável e mover a regra para
 * um lugar só.
 */

/**
 * A raiz do monorepo, achada subindo até enxergar as três pastas de uma vez.
 *
 * Não sai de `import.meta.url`: o Vite reescreve isso para uma URL de servidor
 * durante a transformação, e `readFileSync` recusa o que não é `file:`. Também
 * não sai de `process.cwd()` cru — o CLAUDE.md manda rodar de dentro de
 * `frontend/`, mas um teste que só passa quando invocado do lugar certo é um
 * teste que falha por engano.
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

const RAIZ = raizDoRepo()

/**
 * Cada regra que mora em três lugares, com a canônica primeiro.
 *
 * `conteudo.ts` decide o que ENTRA no banco; `comentario.ts` decide quem pode
 * apagar o comentário de quem. As duas são regra de segurança, e as duas rodam
 * em três runtimes — daí a prova, em vez da disciplina.
 */
const TRIOS: { canonica: string; copias: string[] }[] = [
  {
    canonica: 'frontend/src/modules/blog/conteudo.ts',
    copias: [
      'backend/src/modules/blog/blog.conteudo.ts',
      'supabase/functions/api/modules/blog/blog.conteudo.ts',
    ],
  },
  {
    canonica: 'frontend/src/modules/blog/comentario.ts',
    copias: [
      'backend/src/modules/blog/blog.comentario.ts',
      'supabase/functions/api/modules/blog/blog.comentario.ts',
    ],
  },
]

function ler(caminho: string): string {
  return readFileSync(resolve(RAIZ, caminho), 'utf8')
}

describe.each(TRIOS)('as cópias de $canonica', ({ canonica, copias }) => {
  it.each(copias)('%s é idêntica à canônica', (copia) => {
    expect(ler(copia)).toBe(ler(canonica))
  })

  it('a canônica continua sem nenhum import — é o que a torna copiável', () => {
    // Um import quebraria as três de uma vez: o caminho relativo não sobrevive à
    // mudança de pasta, e o Deno ainda exigiria a extensão `.ts`. Se este teste
    // ficar vermelho, a decisão a tomar é de arquitetura, não de sintaxe.
    const fonte = ler(canonica)
    expect(fonte).not.toMatch(/^\s*import\s/m)
    expect(fonte).not.toMatch(/\brequire\(/)
  })
})
