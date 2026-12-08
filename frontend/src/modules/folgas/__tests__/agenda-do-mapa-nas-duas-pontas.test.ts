/// <reference types="node" />
// A referência fica aqui pelo mesmo motivo de `blog/__tests__/copias-gemeas.test.ts`:
// `types: ['node']` no tsconfig.app.json deixaria `process` visível ao código
// de tela, que roda no navegador.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * A AGENDA DO MAPA DO TIME, PROVADA IGUAL NAS DUAS PONTAS.
 *
 * `agenda.service.ts` é o par que valida o que entra INLINE no calendário da
 * empresa inteira: a cor vira `style={{ background }}` em cada chip, e a
 * checagem de hex estrito é o que impede um valor como
 * `red; content: url(...)` de atravessar. O título e o emoji entram no mesmo
 * caminho.
 *
 * O par não tem nenhuma das divergências de plataforma que o `npm run paridade`
 * perdoa nos outros 35 (`req.user` x `usuário`, `randomUUID` do node x o global
 * do Deno, o arquivo do multer x `Uint8Array`): fora os três imports, os dois
 * arquivos são o MESMO texto. Então divergência aqui é descuido — alguém
 * apertou a validação num lado e esqueceu o outro —, e o lado esquecido é
 * justamente o que roda em produção.
 *
 * Por isso o par também está em `ESTRITOS`, no `scripts/paridade.mjs`: o script
 * sai 1 quando ele diverge, e este teste é a trava de verdade (a suíte bloqueia
 * o push pelo hook; o CI, não).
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

const DEV = join(RAIZ, 'backend/src/modules/folgas/agenda.service.ts')
const PROD = join(RAIZ, 'supabase/functions/api/modules/folgas/agenda.service.ts')

/** O arquivo sem o bloco de imports — a única divergência que o CLAUDE.md autoriza. */
function semImports(caminho: string): string {
  const texto = readFileSync(caminho, 'utf8').replace(/\r\n/g, '\n')
  const inicio = texto.indexOf('/**')
  return inicio === -1 ? texto : texto.slice(inicio)
}

const ROTAS_DEV = join(RAIZ, 'backend/src/modules/folgas/folgas.routes.ts')
const ROTAS_PROD = join(RAIZ, 'supabase/functions/api/modules/folgas/folgas.routes.ts')

describe('a agenda do mapa do time', () => {
  it('tem a mesma validação no backend de desenvolvimento e no de produção', () => {
    expect(semImports(PROD)).toBe(semImports(DEV))
  })

  /**
   * As três ações que o pop-up do dia ganhou precisam existir NAS DUAS pontas.
   * Registrar só no Express deixa o botão funcionando em `npm run dev` e
   * devolvendo 404 em produção — o modo de falha mais caro que este repositório
   * já teve (ver o incidente das duas 0085 no CLAUDE.md), porque a tela não
   * acusa nada até alguém clicar lá.
   */
  it.each([
    ['editar um evento', "patch('/agenda/:id'"],
    ['tirar uma ausência do calendário', "delete('/ausencia/:id'"],
    ['ocultar um aniversário', "post('/aniversario/:id/ocultar'"],
    ['devolver um aniversário ao mapa', "delete('/aniversario/:id/ocultar'"],
  ])('registra a rota de %s nas duas pontas', (_rotulo, trecho) => {
    expect(readFileSync(ROTAS_DEV, 'utf8')).toContain(trecho)
    expect(readFileSync(ROTAS_PROD, 'utf8')).toContain(trecho)
  })

  /**
   * E todas exigem o papel RH. A tela esconde os botões de quem não é RH, mas
   * esconder não é barrar: `agenda_eventos` não tem policy de escrita, então a
   * guarda da rota é a ÚNICA barreira — e um `requireRole` esquecido abriria o
   * calendário da empresa a qualquer autenticado com um `curl`.
   */
  it.each([
    ["patch('/agenda/:id'", 'editar evento'],
    ["delete('/ausencia/:id'", 'tirar ausência'],
    ["post('/aniversario/:id/ocultar'", 'ocultar aniversário'],
    ["delete('/aniversario/:id/ocultar'", 'devolver aniversário'],
  ])('exige papel RH em %s', (trecho) => {
    for (const arquivo of [ROTAS_DEV, ROTAS_PROD]) {
      const linha = readFileSync(arquivo, 'utf8')
        .split('\n')
        .find((l) => l.includes(trecho))
      expect(linha).toBeDefined()
      expect(linha).toContain("requireRole('rh')")
    }
  })
})
