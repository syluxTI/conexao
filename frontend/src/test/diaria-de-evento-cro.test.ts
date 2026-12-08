/// <reference types="node" />
// A referência fica aqui pelo mesmo motivo de `migracoes-numeradas.test.ts`.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * AS TRAVAS DA 0099 (a diária de evento passa pelo CRO antes do CFO).
 *
 * O fluxo foi conferido num banco de verdade; o que se fixa aqui são as
 * decisões que uma edição distraída desfaria sem nenhum teste de tela perceber:
 *   · a etapa do CRO só existe na DIÁRIA DE EVENTO;
 *   · o CRO LÊ só as diárias — o acesso existe para a etapa dele;
 *   · folgas ficam de fora: o CRO não decide ausência.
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

const SQL = readFileSync(join(raizDoRepo(), 'supabase', 'migrations', '0099_diaria_de_evento_cro.sql'), 'utf8')
// Sem os comentários: eles citam o que NÃO muda.
const CODIGO = SQL.split('\n')
  .filter((linha) => !linha.trimStart().startsWith('--'))
  .join('\n')

describe('0099 · a diária de evento passa pelo CRO', () => {
  it('a etapa do CRO só existe na diária de evento', () => {
    expect(CODIGO).toMatch(/check \(status <> 'aguardando_cro' or \(tipo = 'diaria' and evento\)\)/)
    expect(CODIGO).toMatch(/check \(not evento or tipo = 'diaria'\)/)
  })

  it("'aguardando_cro' entra na lista de status, e 'aprovada_cro' na trilha imutável", () => {
    expect(CODIGO).toMatch(/'aguardando_cro',\s*'aguardando_aprovacao'/)
    expect(CODIGO).toMatch(/acao in \([^)]*'aprovada_cro'/)
  })

  it('a função CRO existe no banco', () => {
    expect(CODIGO).toMatch(/funcao_especifica in \('financeiro', 'aprovador_financeiro', 'aprovador_cro'\)/)
  })

  it('o CRO lê só as diárias', () => {
    expect(CODIGO).toMatch(/current_funcao\(\) = 'aprovador_cro' and tipo = 'diaria'/)
  })

  it('o CRO não ganha a tabela de perfis: os nomes vêm de uma função de recorte', () => {
    // A policy de profiles entregaria a linha inteira da empresa toda — papel,
    // gestor, a flag de senha provisória, os desligados.
    expect(CODIGO).not.toMatch(/policy profiles_select_own/)
    expect(CODIGO).toMatch(/function public\.pessoas_das_diarias\(\)/)
    expect(CODIGO).toMatch(/where public\.current_funcao\(\) = 'aprovador_cro'/)
  })

  it('não mexe nas folgas', () => {
    expect(CODIGO).not.toMatch(/on public\.ausencias/)
  })
})
