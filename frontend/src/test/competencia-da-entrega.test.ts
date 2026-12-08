/// <reference types="node" />
// A referência fica aqui pelo mesmo motivo de `migracoes-numeradas.test.ts`.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * A DIÁRIA MARCADA COMO RECEBIDA SUMIA DA FOLHA.
 *
 * O SINTOMA: a coluna "Diárias" da Folha de pagamentos ficava em R$ 0,00 para
 * gente que tinha diária aprovada no mês. O dinheiro era devido e invisível.
 *
 * A CAUSA, na ordem em que acontece:
 *
 *   1. `computarFolha` escolhe o que entra na folha com DOIS filtros —
 *      `status in ('aprovada','recebida')` E `competencia_folha = <mês>`;
 *   2. quem carimba `competencia_folha` é `decidir()`, no momento em que o CFO
 *      APROVA (§0057);
 *   3. mas a entrega pode ser marcada DIRETO DA FILA, sem passar por "aprovada"
 *      — é o afrouxamento que o Financeiro pediu, para alternar entre
 *      "recebido" e "aguardando aprovação" sem uma assinatura no meio;
 *   4. `marcarRecebida` gravava `status`, `recebida_por` e `recebida_em`, e
 *      NÃO tocava em `competencia_folha`.
 *
 * Resultado: status 'recebida' (passa no primeiro filtro) com
 * `competencia_folha` NULL (reprova no segundo). A linha não aparecia em folha
 * nenhuma — nem na do mês, nem na seguinte. Sem erro e sem log, que é o que o
 * torna difícil de achar: a tela mostrava R$ 0,00 como se fosse a verdade.
 *
 * O comentário de `computarFolha` já dizia a intenção — "`recebida` entra junto
 * de `aprovada`: um tipo que ganhe o mesmo fluxo amanhã não pode sumir da folha
 * por ter avançado de status". A intenção estava escrita; faltava o carimbo.
 *
 * POR QUE UM TESTE DE TEXTO-FONTE: esta regra vive só no backend, que não tem
 * suíte (CLAUDE.md), e em DUAS cópias — a de `backend/` e a Deno, que é a que
 * roda em produção. O precedente é `blog/__tests__/copias-gemeas.test.ts`: o
 * que não pode ser testado por execução é, no mínimo, provado presente nas duas
 * cópias. Sem isto, consertar só a de `backend/` deixaria a produção quebrada
 * exatamente como estava.
 */

function raizDoRepo(): string {
  let atual = process.cwd()
  for (let i = 0; i < 6; i++) {
    if (['frontend', 'backend', 'supabase'].every((pasta) => existsSync(join(atual, pasta)))) {
      return atual
    }
    atual = dirname(atual)
  }
  throw new Error('raiz do repositório não encontrada')
}

/** As duas cópias do service, pelo nome que o CLAUDE.md usa para elas. */
const COPIAS = {
  'backend/': 'backend/src/modules/solicitacoes/solicitacoes.service.ts',
  'Deno (produção)': 'supabase/functions/api/modules/solicitacoes/solicitacoes.service.ts',
} as const

function servico(caminho: string): string {
  return readFileSync(join(raizDoRepo(), caminho), 'utf8')
}

/** O corpo de `marcarRecebida` — da assinatura até o `registrarEvento`. */
function marcarRecebida(fonte: string): string {
  const ini = fonte.indexOf('export async function marcarRecebida')
  expect(ini, 'marcarRecebida não encontrada').toBeGreaterThan(-1)
  const fim = fonte.indexOf('registrarEvento', ini)
  return fonte.slice(ini, fim)
}

describe('a entrega carimba a competência da folha', () => {
  for (const [nome, caminho] of Object.entries(COPIAS)) {
    describe(nome, () => {
      const CORPO = marcarRecebida(servico(caminho))

      it('`marcarRecebida` grava `competencia_folha`', () => {
        // Sem esta linha a diária marcada direto da fila fica com a competência
        // nula e não entra em folha nenhuma.
        expect(CORPO).toMatch(/competencia_folha/)
      })

      it('só quando ela ainda está vazia — não remove a linha do mês em que foi aprovada', () => {
        /*
         * Uma diária aprovada em setembro e marcada como entregue em outubro
         * tem de continuar na folha de SETEMBRO: a competência responde "em que
         * folha isto cai", e quem a definiu foi a aprovação. Sobrescrever aqui
         * moveria o valor de mês sozinho, depois de a folha já ter fechado.
         */
        expect(CORPO).toMatch(/atual\.competencia_folha == null/)
      })

      it('e só nos tipos que entram na folha', () => {
        // Premiação é paga fora da folha; carimbar competência nela criaria um
        // lançamento que nenhuma tela explica. É a mesma guarda de `decidir`.
        expect(CORPO).toMatch(/TIPOS_DE_FOLHA\.includes\(atual\.tipo\)/)
      })
    })
  }

  it('as duas cópias carimbam igual — produção não pode ficar atrás', () => {
    /*
     * ESTE É O TESTE QUE IMPORTA. `backend/` não roda em produção: quem roda é
     * a Edge Function. Consertar uma e esquecer a outra reproduz o bug inteiro,
     * e o `diff` manual do CLAUDE.md depende de alguém lembrar de rodá-lo.
     */
    const [daPasta, deProducao] = Object.values(COPIAS).map((c) => marcarRecebida(servico(c)))
    const semEspaco = (s: string) => s.replace(/\s+/g, ' ').trim()
    expect(semEspaco(deProducao)).toBe(semEspaco(daPasta))
  })
})
