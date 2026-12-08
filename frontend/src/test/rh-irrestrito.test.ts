/// <reference types="node" />
// A referência fica AQUI, e não no tsconfig.app.json, pelo mesmo motivo de
// `migracoes-numeradas.test.ts`: `types: ['node']` na config do app deixaria
// `process` visível ao código de tela, que roda no navegador.
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { rhIrrestrito } from '../../../backend/src/lib/rhIrrestrito'
import { requireAcesso, requireRole } from '../../../backend/src/middlewares/requireRole'
import type { AuthUser } from '../../../backend/src/types'

/**
 * RH IRRESTRITO — a concessão de papel que atravessa o portal, e as quatro
 * coisas que ela NÃO alcança.
 *
 * Decisão explícita do dono do sistema: o papel `rh` não recebe 403 de guarda
 * de autorização nenhuma. A suíte inteira passou sem UMA linha vermelha quando
 * isso foi implementado — ninguém testava "o RH leva 403" —, e é por isso que
 * este arquivo existe: concessão que nenhum teste exercita é concessão que
 * ninguém percebe quando quebra, nos dois sentidos.
 *
 * SÃO DOIS TIPOS DE TESTE AQUI, de propósito:
 *
 *   1. COMPORTAMENTO — `rhIrrestrito` e as duas guardas de rota, exercitadas de
 *      verdade. Cobrem as 169 guardas do portal, porque todas passam por elas.
 *   2. ESTRUTURA — varredura dos services conferindo que todo `throw ... 403`
 *      consulta a concessão. É o que faz a regra valer para código FUTURO:
 *      guarda nova que a esqueça nasce vermelha aqui, e esse "para sempre" não
 *      existe em teste de comportamento nenhum.
 */

const RAIZ = (() => {
  let d = process.cwd()
  for (let i = 0; i < 6; i++) {
    if (readdirSync(d).includes('supabase')) return d
    d = dirname(d)
  }
  throw new Error('raiz do repositório não encontrada')
})()

function usuario(papel: string, funcao: string | null = null): AuthUser {
  return { id: 'u1', papel, funcao, setor: 'Comercial' } as unknown as AuthUser
}

describe('a concessão em si', () => {
  it('vale para o papel rh e para mais ninguém', () => {
    expect(rhIrrestrito(usuario('rh'))).toBe(true)
    for (const papel of ['cfo', 'lider', 'colaborador']) {
      expect(rhIrrestrito(usuario(papel))).toBe(false)
    }
  })

  it('não quebra com usuário ausente — a guarda de 401 vem antes', () => {
    expect(rhIrrestrito(undefined)).toBe(false)
    expect(rhIrrestrito(null)).toBe(false)
  })

  it('é o papel REAL que conta, não a função', () => {
    // Um colaborador com função financeiro NÃO herda a concessão: ela é do
    // papel. Trocar isto a abriria para toda função nova do portal.
    expect(rhIrrestrito(usuario('colaborador', 'financeiro'))).toBe(false)
  })
})

/** Dirige um middleware do Express com req/res/next de mentira. */
function rodar(mw: ReturnType<typeof requireRole>, user: AuthUser | undefined) {
  let status = 0
  let passou = false
  const res = {
    status(c: number) {
      status = c
      return this
    },
    json() {
      return this
    },
  }
  mw({ user } as never, res as never, (() => {
    passou = true
  }) as never)
  return { status, passou }
}

describe('as guardas de rota (as 169 do portal passam por aqui)', () => {
  it('o RH atravessa requireRole que não o lista', () => {
    const soOCfo = requireRole('cfo')
    expect(rodar(soOCfo, usuario('rh')).passou).toBe(true)
    // E quem não tem a concessão segue levando 403 — sem esta linha o teste
    // acima passaria até com a guarda inteira desligada.
    expect(rodar(soOCfo, usuario('lider')).status).toBe(403)
  })

  it('o RH atravessa requireAcesso que só admite função', () => {
    const soOFinanceiro = requireAcesso({ funcoes: ['financeiro'] })
    expect(rodar(soOFinanceiro, usuario('rh')).passou).toBe(true)
    expect(rodar(soOFinanceiro, usuario('colaborador')).status).toBe(403)
  })

  it('a concessão NÃO atropela o 401: sem usuário continua não autenticado', () => {
    expect(rodar(requireRole('cfo'), undefined).status).toBe(401)
    expect(rodar(requireAcesso({ papeis: ['rh'] }), undefined).status).toBe(401)
  })
})

/*
 * A VARREDURA. Lê os services das DUAS árvores — `backend/` e a cópia da edge
 * function, que é o backend de verdade em produção. Concessão que valesse só no
 * Express seria concessão que não vale.
 */
const ARVORES = ['backend/src/modules', 'supabase/functions/api/modules']

function services(base: string): string[] {
  const dir = join(RAIZ, base)
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .flatMap((d) =>
      readdirSync(join(dir, d.name))
        .filter((f) => f.endsWith('.service.ts'))
        .map((f) => join(dir, d.name, f)),
    )
}

/**
 * O 403 de `recusarSeProtegida` FICA DE FORA, e não é esquecimento.
 *
 * Ele não é guarda de papel: protege a conta de administração do portal, e a
 * própria mensagem diz que mudá-la "exige uma migration". Furá-lo deixaria o
 * RH apagar a conta que lhe dá acesso — é um 403 que protege quem bate nele.
 */
const FORA_DA_CONCESSAO = ['Esta é a conta de administração do portal']

/** O statement `throw` que começa na linha `i`, por parênteses balanceados. */
function statementDoThrow(linhas: string[], i: number): string {
  let buf = ''
  for (let k = i; k < linhas.length && k < i + 12; k++) {
    buf += linhas[k]
    const abre = (buf.match(/\(/g) ?? []).length
    const fecha = (buf.match(/\)/g) ?? []).length
    if (abre > 0 && abre === fecha) break
  }
  return buf
}

describe('a varredura dos services', () => {
  it('todo 403 de service consulta a concessão, nas duas árvores', () => {
    const faltando: string[] = []
    let conferidos = 0

    for (const base of ARVORES) {
      for (const arquivo of services(base)) {
        const linhas = readFileSync(arquivo, 'utf-8').split('\n')
        linhas.forEach((linha, i) => {
          if (!/throw new \w+Error\(/.test(linha)) return
          /*
           * O STATUS SAI DO PRÓPRIO STATEMENT, por parênteses balanceados — e
           * não de uma janela de N linhas. A primeira versão deste teste usava
           * `slice(i, i + 5)` e acusou quatro falsos positivos: um `throw` de
           * 400 seguido, três linhas abaixo, por outro de 403, e um de 404
           * seguido de um COMENTÁRIO que citava 403. Janela fixa não sabe onde
           * o statement acaba.
           */
          const stmt = statementDoThrow(linhas, i)
          const status = /Error\(\s*(\d{3})/.exec(stmt)
          if (status?.[1] !== '403') return
          if (FORA_DA_CONCESSAO.some((frase) => stmt.includes(frase))) return
          conferidos++
          // A concessão tem de estar nas linhas ACIMA do throw: o padrão é
          // `if (!rhIrrestrito(user)) { throw ... }`.
          const antes = linhas.slice(Math.max(0, i - 3), i).join(' ')
          if (!antes.includes('rhIrrestrito')) {
            faltando.push(`${arquivo.replace(RAIZ, '')}:${i + 1}`)
          }
        })
      }
    }

    expect(conferidos).toBeGreaterThan(80) // 48 por árvore hoje
    expect(faltando).toEqual([])
  })

  it('a conta de administração do portal segue protegida do RH', () => {
    const p = join(RAIZ, 'backend/src/modules/cadastro/cadastro.service.ts')
    const txt = readFileSync(p, 'utf-8')
    const i = txt.indexOf('Esta é a conta de administração do portal')
    expect(i).toBeGreaterThan(-1)
    // O trecho em volta do throw não pode consultar a concessão.
    expect(txt.slice(Math.max(0, i - 400), i)).not.toContain('rhIrrestrito')
  })
})

/**
 * AS QUATRO TABELAS DE FORA — e aqui a garantia não é de código, é estrutural.
 * Estes testes falham se alguém abrir a porta que hoje não existe.
 */
describe('o que a concessão não alcança', () => {
  it('denuncias não tem DELETE em lugar nenhum da API', () => {
    for (const base of ARVORES) {
      const dir = join(RAIZ, base, 'denuncia')
      for (const f of readdirSync(dir)) {
        const txt = readFileSync(join(dir, f), 'utf-8')
        // A tabela não tem coluna de identidade, então o risco não é
        // desanonimizar — é apagar ou alterar relato, inclusive sobre quem apaga.
        expect(txt).not.toMatch(/from\('denuncias'\)[\s\S]{0,80}\.delete\(/)
      }
    }
  })

  it('nr1_respostas não é lida crua por nenhuma rota — só pelas agregadas', () => {
    for (const base of ARVORES) {
      const txt = readFileSync(join(RAIZ, base, 'nr1', 'nr1.routes.ts'), 'utf-8')
      expect(txt).not.toContain('nr1_respostas')
    }
  })

  it('as trilhas imutáveis seguem com trigger que recusa até o service_role', () => {
    const sql = readFileSync(join(RAIZ, 'supabase/migrations/0020_compliance.sql'), 'utf-8')
    expect(sql).toContain('impede_alteracao')
    expect(sql).toMatch(/raise exception 'Registro imutável/)
  })
})
