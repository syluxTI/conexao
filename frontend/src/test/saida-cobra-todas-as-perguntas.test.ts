/// <reference types="node" />
// A referência fica aqui pelo mesmo motivo de `migracoes-numeradas.test.ts`.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * O FORMULÁRIO DE SAÍDA COBRA TODAS AS PERGUNTAS — nas duas cópias do backend.
 *
 * A marca "Obrigatória" do editor é por pergunta e vale para a pesquisa de
 * clima. No link de saída ela não vale: a entrevista de desligamento é
 * respondida UMA vez na vida da pessoa e o acesso dela cai no clique seguinte,
 * então pergunta pulada ali não tem segunda chance — nem dela, nem do RH.
 *
 * A trava da tela não basta: o corpo do POST pode vir de qualquer lugar. Quem
 * decide é `montarItensDaResposta`, e ela mora no service que existe em
 * DUPLICATA — o `backend/`, que não roda em produção, e a edge function, que
 * roda. O que se fixa aqui é o que uma edição distraída desfaria sem erro, sem
 * log e sem ninguém notar até alguém ler uma entrevista com metade das
 * perguntas vazias.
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

function ler(...partes: string[]): string {
  return readFileSync(join(RAIZ, ...partes), 'utf8')
}

/** As duas cópias gêmeas de cada service — a de produção é a segunda. */
const PESQUISAS = [
  ler('backend', 'src', 'modules', 'pesquisas', 'pesquisas.service.ts'),
  ler('supabase', 'functions', 'api', 'modules', 'pesquisas', 'pesquisas.service.ts'),
]
const SAIDA = [
  ler('backend', 'src', 'modules', 'pesquisas', 'saida.service.ts'),
  ler('supabase', 'functions', 'api', 'modules', 'pesquisas', 'saida.service.ts'),
]

/** O corpo da função, sem os comentários que citam os mesmos nomes para explicar. */
function semComentarios(fonte: string): string {
  return fonte
    .split('\n')
    .filter((linha) => {
      const l = linha.trimStart()
      return !l.startsWith('//') && !l.startsWith('*') && !l.startsWith('/*')
    })
    .join('\n')
}

describe('a rota do formulário de saída', () => {
  it('cobra TODA pergunta ao gravar as respostas — nas duas cópias', () => {
    for (const fonte of SAIDA) {
      expect(semComentarios(fonte)).toMatch(
        /montarItensDaResposta\(\s*perguntas,\s*body\.itens,\s*\{\s*todasObrigatorias:\s*true\s*\}\s*\)/,
      )
    }
  })
})

describe('a rota da pesquisa de clima', () => {
  /**
   * Ela NÃO pode cobrar todas: lá pular pergunta não custa o acesso de ninguém,
   * e quem decide é o RH, pergunta por pergunta, no editor. Ligar a trava para
   * as duas rotas passaria a recusar respostas de clima que hoje entram.
   */
  it('continua cobrando só o que o RH marcou', () => {
    for (const fonte of PESQUISAS) {
      const corpo = semComentarios(fonte)
      const responder = corpo.slice(corpo.indexOf('export async function responderPesquisa'))
      expect(responder).toContain('montarItensDaResposta(perguntas, body.itens)')
      expect(responder).not.toContain('todasObrigatorias')
    }
  })
})

describe('a checagem do que faltou', () => {
  it('reconhece as duas exigências: a marca do RH e a do formulário de saída', () => {
    for (const fonte of PESQUISAS) {
      const corpo = semComentarios(fonte)
      expect(corpo).toMatch(/if \(p\.obrigatoria\) return true/)
      expect(corpo).toMatch(/return todasObrigatorias && !semOpcoesCadastradas\(p\)/)
    }
  })

  /**
   * A TRAVA NÃO PODE VIRAR ARMADILHA. Pergunta de escolha sem opções
   * cadastradas não tem o que marcar — três delas chegaram assim na importação
   * do portal anterior. Cobrar resposta dessas prenderia no formulário alguém
   * que já está desligado, sem RH do outro lado e sem outra tela para ir.
   */
  it('dispensa a pergunta de escolha que chegou sem opções', () => {
    for (const fonte of PESQUISAS) {
      const corpo = semComentarios(fonte)
      expect(corpo).toMatch(
        /function semOpcoesCadastradas\(p: Pergunta\): boolean \{\s*return TIPOS_COM_OPCOES\.includes\(p\.tipo\) && \(p\.opcoes \?\? \[\]\)\.length === 0/,
      )
      // E o formulário que não tem NADA respondível conclui com envio vazio, em
      // vez de bater no "Envie as respostas das perguntas da pesquisa.".
      expect(corpo).toMatch(
        /const vazioAceitavel = todasObrigatorias && perguntas\.every\(semOpcoesCadastradas\)/,
      )
    }
  })
})
