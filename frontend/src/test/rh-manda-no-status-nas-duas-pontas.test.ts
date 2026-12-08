/// <reference types="node" />
// A referência fica aqui pelo mesmo motivo de `migracoes-numeradas.test.ts`.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * O RH MANDA EM QUALQUER STATUS — a metade do SERVIDOR (06/11/2026).
 *
 * A tela oferece ao RH todos os estados de toda linha do módulo Financeiro
 * (`rh-manda-em-qualquer-status.test.ts`). Oferecer não basta: cada PATCH de
 * status tem uma régua de transição no service — `exigirStatus`,
 * `porQueNaoAlterna`, as mesas por função —, e o `rhIrrestrito` só atravessava
 * as guardas de CARGO, não as de ESTADO. Para o RH, cada despachante de status
 * passa a desviar ANTES da régua para uma função própria, que grava o alvo e
 * registra o evento na trilha.
 *
 * Três despachantes, três desvios, nas duas cópias do backend. O que o teste
 * prende é que o desvio EXISTE e vem antes da régua: a função em si é lida
 * pelo revisor, não por regex.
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

/** Os dois runtimes da API. O de `supabase/` é o de produção. */
const RUNTIMES = ['backend/src', 'supabase/functions/api']

/** O corpo de uma função pelo nome, até a primeira linha que fecha a chave. */
function corpo(fonte: string, assinatura: string): string {
  const inicio = fonte.indexOf(assinatura)
  if (inicio === -1) throw new Error(`não achei "${assinatura}"`)
  return fonte.slice(inicio, fonte.indexOf('\n}', inicio))
}

for (const runtime of RUNTIMES) {
  describe(`${runtime} · o RH grava qualquer status`, () => {
    const SOLICITACOES = readFileSync(
      join(RAIZ, runtime, 'modules', 'solicitacoes', 'solicitacoes.service.ts'),
      'utf8',
    )
    const FINANCEIRO = readFileSync(
      join(RAIZ, runtime, 'modules', 'financeiro', 'financeiro.service.ts'),
      'utf8',
    )

    it('nas solicitações, o desvio do RH vem logo depois de validar o alvo — antes de qualquer régua', () => {
      const despachante = corpo(SOLICITACOES, 'export async function alterarStatus(')
      const desvio = despachante.indexOf('if (rhIrrestrito(user)) return definirStatusComoRh(')
      expect(desvio).toBeGreaterThan(-1)
      // A primeira régua de transição do despachante é a da compra que "não
      // volta para a triagem"; o RH tem de passar antes dela.
      expect(desvio).toBeLessThan(despachante.indexOf('não volta para a triagem'))
      // E depois da validação do alvo: status fora da lista do tipo continua 400.
      expect(desvio).toBeGreaterThan(despachante.indexOf('Status inválido para este tipo'))
    })

    it('a função do RH grava o alvo e deixa rastro na trilha', () => {
      const funcao = corpo(SOLICITACOES, 'async function definirStatusComoRh(')
      expect(funcao).toMatch(/\.eq\('status', atual\.status\)/)
      expect(funcao).toMatch(/registrarEvento\(/)
      expect(funcao).toMatch(/'reaberta'/)
    })

    it('a volta do distrato para a fila existe — é o que devolve a rescisão a "Aguardando CFO"', () => {
      const decidir = corpo(SOLICITACOES, 'export async function decidirDistratoDaRescisao(')
      expect(decidir).toMatch(/'aguardando_aprovacao'/)
    })

    it('no adiantamento, o RH desvia antes da régua do fim e aceita as quatro etapas', () => {
      const despachante = corpo(FINANCEIRO, 'export async function definirStatusFinalDoAdiantamento(')
      const desvio = despachante.indexOf('if (rhIrrestrito(user)) return definirStatusDoAdiantamentoComoRh(')
      expect(desvio).toBeGreaterThan(-1)
      expect(desvio).toBeLessThan(despachante.indexOf('porQueNaoAlterna(atual)'))

      const funcao = corpo(FINANCEIRO, 'async function definirStatusDoAdiantamentoComoRh(')
      for (const status of ['aguardando_cfo', 'aprovado_para_pagamento', 'paga', 'recusado']) {
        expect(funcao).toContain(`'${status}'`)
      }
      // O check `adiantamentos_etapa_tem_carimbo` (0129) exige o carimbo do CFO
      // em "Pagar" e em "Pago": sem isto o Postgres recusaria o UPDATE do RH.
      expect(funcao).toMatch(/aprovado_cfo_em/)
    })

    it('na rescisão, o RH desvia antes da régua do fim e leva o distrato a qualquer estado', () => {
      const despachante = corpo(FINANCEIRO, 'export async function definirStatusFinalDaRescisao(')
      const desvio = despachante.indexOf('if (rhIrrestrito(autor)) return definirStatusDaRescisaoComoRh(')
      expect(desvio).toBeGreaterThan(-1)
      expect(desvio).toBeLessThan(despachante.indexOf('porQueNaoAlternaARescisao(linha)'))

      const funcao = corpo(FINANCEIRO, 'async function definirStatusDaRescisaoComoRh(')
      // Os mesmos quatro estados do adiantamento, traduzidos para o distrato.
      expect(funcao).toMatch(/STATUS_DO_RH_NO_ADIANTAMENTO/)
      for (const status of ['aguardando_aprovacao', 'aprovada', 'paga', 'reprovada']) {
        expect(funcao).toContain(`'${status}'`)
      }
      // A baixa pela rota antiga fica em `rescisoes_pagas`, que é trilha
      // imutável: nem o RH a desfaz, e a função diz isso em vez de falhar calada.
      expect(funcao).toMatch(/rota antiga/)
    })
  })
}
