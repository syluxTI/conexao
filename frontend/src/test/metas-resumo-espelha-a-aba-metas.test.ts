/// <reference types="node" />
// A referência fica aqui pelo mesmo motivo de `migracoes-numeradas.test.ts`:
// `types: ['node']` no tsconfig do app deixaria `process` visível ao código de
// tela, que roda no navegador.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { hojeIso, statusDaMeta, type Meta } from '../modules/feedback-pdi/lib'

/**
 * A ROSCA DA SQUAD E A ABA METAS DISCORDAVAM NO DIA DO VENCIMENTO.
 *
 * A mesma meta, no mesmo dia, em duas caixas opostas:
 *
 *   · a ABA METAS (`statusDaMeta`) usa `data_venc < hoje` — no dia do
 *     vencimento a meta ainda está "Em andamento", porque o prazo é "até o
 *     dia 15", e no dia 15 ainda se está no prazo;
 *   · a ROSCA do card de squad lia `metas_resumo_por_setor()`, que usava
 *     `data_venc <= dia` e já a contava em "Não alcançadas".
 *
 * O cabeçalho da 0114 AFIRMA espelhar `statusDaMeta` ("Espelha `statusDaMeta`
 * no frontend") e, nesse `=`, não espelhava. Quem abrisse as duas telas no dia
 * do prazo via a meta de pé num lugar e perdida no outro — e não há erro nem
 * log: as duas telas estão convictas.
 *
 * POR QUE UM TESTE DE TEXTO-FONTE: a função vive em SQL, e a suíte não tem
 * banco. O precedente é `competencia-da-entrega.test.ts` — o que não pode ser
 * provado por execução é, no mínimo, provado presente no arquivo que vai para
 * produção. As duas metades do espelho ficam no MESMO arquivo de propósito:
 * separadas, cada uma passaria sozinha enquanto o par divergia.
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

const PASTA = join(raizDoRepo(), 'supabase/migrations')

/**
 * A ÚLTIMA definição de `metas_resumo_por_setor()` no repositório.
 *
 * A última, e não a da 0114: a função é recriada por `create or replace`, e
 * quem manda no banco é a migration de número mais alto que a redefine. Fixar
 * um arquivo faria este teste medir uma versão que o banco já substituiu.
 */
function definicaoVigente(): { arquivo: string; sql: string } {
  const arquivos = readdirSync(PASTA)
    .filter((nome) => nome.endsWith('.sql'))
    .sort()
    .reverse()
  for (const nome of arquivos) {
    const txt = readFileSync(join(PASTA, nome), 'utf8')
    const i = txt.indexOf('create or replace function public.metas_resumo_por_setor')
    if (i < 0) continue
    const fim = txt.indexOf('$$;', i)
    return { arquivo: nome, sql: txt.slice(i, fim < 0 ? undefined : fim + 3) }
  }
  throw new Error('nenhuma migration define metas_resumo_por_setor()')
}

/** O código, sem as linhas de comentário — o cabeçalho cita tudo para explicar. */
function semComentarios(sql: string): string {
  return sql
    .split('\n')
    .filter((linha) => !linha.trimStart().startsWith('--'))
    .join('\n')
}

function meta(over: Partial<Meta> = {}): Meta {
  return {
    id: 'm1',
    user_id: 'u1',
    setor: null,
    autor_id: 'a1',
    titulo: null,
    descricao: 'Entregar o relatório',
    data_venc: null,
    status: 'andamento',
    observacao: null,
    concluida_em: null,
    baixa_por: null,
    baixa_em: null,
    anexo_path: null,
    anexo_nome: null,
    created_at: '2026-01-01T00:00:00Z',
    ...over,
  }
}

describe('a aba Metas, no dia do vencimento', () => {
  it('a meta que vence HOJE continua em andamento', () => {
    // O lado do espelho que já estava certo, e que define qual é a régua: o
    // prazo é "até o dia 15", e no dia 15 ainda se está no prazo.
    expect(statusDaMeta(meta({ data_venc: hojeIso() }))).toBe('andamento')
  })

  it('vencida é a partir do dia SEGUINTE', () => {
    expect(statusDaMeta(meta({ data_venc: '2020-01-01' }))).toBe('vencida')
  })

  it('desfecho gravado vence a data, nas duas direções', () => {
    // Meta fechada como inconclusa antes do prazo não volta para "em
    // andamento" porque a data ainda não chegou.
    expect(statusDaMeta(meta({ status: 'inconclusa', data_venc: '2099-12-31' }))).toBe('inconclusa')
  })
})

describe('a rosca da squad usa a MESMA régua', () => {
  it('compara o vencimento com `<`, e nunca com `<=`', () => {
    /*
     * É o `=` inteiro deste teste. Com `<=`, a meta que vence hoje cai em
     * "Não alcançadas" na rosca enquanto a aba Metas a mostra em andamento.
     */
    const { arquivo, sql } = definicaoVigente()
    const codigo = semComentarios(sql)
    const comparacoes = [...codigo.matchAll(/data_venc\s*(<=?|>=?)\s*\S+/g)].map(([m]) => m)
    expect(comparacoes.length, `${arquivo} não compara data_venc com nada`).toBeGreaterThan(0)
    for (const c of comparacoes) {
      expect(c, `${arquivo}: ${c}`).not.toMatch(/<=/)
      expect(c, `${arquivo}: ${c}`).toMatch(/</)
    }
  })

  it('continua classificando pelo desfecho gravado antes da data', () => {
    /*
     * A outra metade de `statusDaMeta`: o `when` do desfecho gravado sai na
     * frente do `when` da data. Trocar a ordem faria a inconclusa de prazo
     * vencido virar "não alcançada" na rosca e continuar "inconclusa" na aba.
     *
     * A ORDEM É MEDIDA DENTRO DO `case`, e não no arquivo: `data_venc` aparece
     * antes, no `select` da CTE que carrega a coluna, e comparar posições no
     * texto inteiro reprova a função mesmo quando ela está certa.
     */
    const codigo = semComentarios(definicaoVigente().sql)
    const caso = /case\s+([\s\S]*?)\s+end as situacao/.exec(codigo)?.[1]
    expect(caso, 'o `case ... end as situacao` é onde a classificação mora').toBeDefined()
    const i = caso!.indexOf("status <> 'andamento'")
    const j = caso!.indexOf('data_venc')
    expect(i, 'a função precisa dar precedência ao desfecho gravado').toBeGreaterThan(-1)
    expect(j, 'a função precisa testar a data do vencimento').toBeGreaterThan(-1)
    expect(i).toBeLessThan(j)
  })

  it('continua devolvendo só contagens — nenhum recorte por pessoa', () => {
    /*
     * Não é sobre o vencimento, e está aqui porque é a garantia que esta função
     * carrega: ela é `security definer` justamente para que a composição do
     * setor saia SEM a meta do vizinho. Um `user_id` na saída transformaria a
     * rosca do card de squad, aberta por qualquer autenticado, em lista de
     * metas alheias.
     */
    const codigo = semComentarios(definicaoVigente().sql)
    const assinatura = codigo.slice(0, codigo.indexOf('as $$'))
    expect(assinatura).not.toMatch(/\buser_id\b/)
    expect(assinatura).not.toMatch(/\btitulo\b/)
    expect(codigo).toContain('security definer')
  })
})
