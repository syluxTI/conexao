/// <reference types="node" />
// A referência fica aqui pelo mesmo motivo de `fora-da-folha.test.ts`.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * REEMBOLSO NÃO CAI MAIS NA FOLHA — e a rescisão continua pagando o dele.
 *
 * O reembolso é pago POR FORA, pelo Comprovante de pagamento. Ele já havia
 * saído do `liquido` em 03/09/2026 (commit 6347df3), mas continuava sendo
 * buscado, somado em `totais` e exibido numa coluna "para conferência" — uma
 * coluna de folha que ninguém paga pela folha é exatamente o convite a pagar
 * duas vezes. Agora ele sai da consulta, do tipo, do total e da tela.
 *
 * ⚠️ ESTE ARQUIVO GUARDA UMA FRONTEIRA, E NÃO UMA LIMPEZA. São DUAS contas,
 * para dois momentos, e elas moram no mesmo arquivo:
 *
 *   · `computarFolha`    — a folha do mês. Reembolso FORA; diária e comissão
 *                          continuam creditando, com o mesmo contrato de antes;
 *   · `computarRescisoes` — o acerto de quem está saindo. Ele credita reembolso
 *                          e diária aprovados DE PROPÓSITO: o desligado some da
 *                          folha, então o que já foi aprovado para ele não tem
 *                          outro lugar para ser pago. Se esta conta perder o
 *                          reembolso, o dinheiro aprovado de quem saiu
 *                          simplesmente evapora — sem erro e sem log.
 *
 * Por isso a medida é POR FUNÇÃO, e não um grep no arquivo inteiro: um grep
 * global ficaria verde tirando o reembolso das DUAS, que é o bug que este teste
 * existe para pegar.
 *
 * Mede os DOIS runtimes porque os dois computam folha, e o de `supabase/` é o
 * que roda em produção: a cópia esquecida é a que paga errado.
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

/** Os dois runtimes que computam a folha. O de `supabase/` é o de produção. */
const SERVICES: readonly [string, string][] = [
  ['backend (Express)', 'backend/src/modules/financeiro/financeiro.service.ts'],
  ['edge (Deno/Hono)', 'supabase/functions/api/modules/financeiro/financeiro.service.ts'],
]

/**
 * O corpo de UMA função do service, do cabeçalho dela até a próxima declaração
 * na coluna zero.
 *
 * Fatiar por NOME, e não por número de linha, é o que mantém o teste honesto
 * quando o arquivo cresce: linha fixa envelhece em silêncio e passa a medir a
 * função vizinha.
 */
function corpoDaFuncao(codigo: string, nome: string): string {
  const linhas = codigo.split('\n')
  const inicio = linhas.findIndex((l) => new RegExp(`^(export )?(async )?function ${nome}\\b`).test(l))
  if (inicio === -1) throw new Error(`Não achei a função ${nome} no service.`)
  const fim = linhas.findIndex(
    (l, i) => i > inicio && /^(export )?(async )?function \w/.test(l),
  )
  return linhas.slice(inicio, fim === -1 ? undefined : fim).join('\n')
}

describe('reembolso fora da folha', () => {
  for (const [runtime, caminho] of SERVICES) {
    describe(runtime, () => {
      const codigo = readFileSync(join(RAIZ, caminho), 'utf8')
      const folha = corpoDaFuncao(codigo, 'computarFolha')
      const rescisao = corpoDaFuncao(codigo, 'computarRescisoes')

      it('a folha não busca reembolso: ele é pago fora dela', () => {
        expect(folha).not.toMatch(/'reembolso'/)
      })

      it('a folha não devolve coluna nem total de reembolso', () => {
        expect(folha).not.toMatch(/\breembolsos\b/)
      })

      it('diária e comissão continuam creditando na folha', () => {
        expect(folha).toMatch(/\.in\('tipo', \['diaria', 'comissao'\]\)/)
        expect(folha).toMatch(/\bdiarias\b/)
        expect(folha).toMatch(/\bcomissoes\b/)
      })

      it('o líquido soma diária e comissão, e nada de reembolso', () => {
        expect(folha).toMatch(
          /liquido: arred2\(\s*base - adiantamentos\.valor - descontos \+ beneficios \+ diarias\.valor \+ comissoes\.valor,\s*\)/,
        )
      })

      it('a rescisão continua creditando o reembolso de quem saiu', () => {
        expect(rescisao).toMatch(/\.in\('tipo', \['reembolso', 'diaria'\]\)/)
      })
    })
  }

  it('o tipo da folha não tem mais reembolso, e o da rescisão não mudou', () => {
    for (const [, caminho] of SERVICES) {
      const codigo = readFileSync(join(RAIZ, caminho), 'utf8')
      // `FolhaLinha` e `FolhaTotais` são o contrato que a tela consome.
      const tipos = codigo.slice(0, codigo.indexOf('export async function computarFolha'))
      expect(tipos).not.toMatch(/^\s*reembolsos[?]?:/m)
      // A rescisão entrega os créditos num campo só (`creditos`), e ele fica.
      expect(codigo).toMatch(/^\s*creditos: LancamentoDerivado/m)
    }
  })
})
