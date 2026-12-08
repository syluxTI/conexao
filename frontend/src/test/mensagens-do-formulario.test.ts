/// <reference types="node" />
// A referência fica aqui pelo mesmo motivo de `migracoes-numeradas.test.ts`.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * AS TRAVAS DA 0103 (as duas mensagens que cercam o questionário).
 *
 * O texto que a pessoa desligada lê antes da primeira pergunta e depois da
 * última passou a ser campo de banco, escrito pelo RH. São duas colunas e dois
 * caminhos, e os caminhos existem em DUPLICATA: o `backend/` que não roda em
 * produção e a edge function que roda. O que se fixa aqui é o que uma edição
 * distraída desfaria sem erro, sem log e sem ninguém notar até alguém abrir o
 * link de um desligamento.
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

const RAIZ = raizDoRepo()

function ler(...partes: string[]): string {
  return readFileSync(join(RAIZ, ...partes), 'utf8')
}

/** Sem os comentários — eles citam os nomes dos campos para explicar as regras. */
function semComentarios(fonte: string): string {
  return fonte
    .split('\n')
    .filter((linha) => {
      const l = linha.trimStart()
      return !l.startsWith('--') && !l.startsWith('//') && !l.startsWith('*') && !l.startsWith('/*')
    })
    .join('\n')
}

const SQL = semComentarios(ler('supabase', 'migrations', '0103_mensagens_do_formulario.sql'))

/** As duas cópias gêmeas de cada service — a de produção é a segunda. */
const PESQUISAS = [
  ler('backend', 'src', 'modules', 'pesquisas', 'pesquisas.service.ts'),
  ler('supabase', 'functions', 'api', 'modules', 'pesquisas', 'pesquisas.service.ts'),
]
const SAIDA = [
  ler('backend', 'src', 'modules', 'pesquisas', 'saida.service.ts'),
  ler('supabase', 'functions', 'api', 'modules', 'pesquisas', 'saida.service.ts'),
]

describe('0103 · a migration', () => {
  it('acrescenta as duas colunas, e de forma reaplicável', () => {
    expect(SQL).toMatch(/alter table public\.pesquisas/)
    expect(SQL).toMatch(/add column if not exists mensagem_inicial\s+text/)
    expect(SQL).toMatch(/add column if not exists mensagem_final\s+text/)
  })

  /**
   * Nada de `not null default ''`: a ausência da mensagem é NULL, e é ela que
   * decide se a tela de abertura existe. Com default de string vazia, toda
   * pesquisa já criada passaria a "ter" mensagem.
   */
  it('não força valor nas pesquisas que já existem', () => {
    expect(SQL).not.toMatch(/mensagem_(inicial|final)[^\n]*not null/)
    expect(SQL).not.toMatch(/mensagem_(inicial|final)[^\n]*default/)
  })

  it('não mexe no RLS de uma tabela cujas policies já estão certas', () => {
    expect(SQL).not.toMatch(/create policy|drop policy|enable row level security/)
  })
})

describe('0103 · as cópias gêmeas do backend', () => {
  /**
   * O CLAUDE.md manda conferir as gêmeas com `diff`, e elas divergem de verdade
   * em imports e classe de erro — por isso aqui se confere a REGRA, não o byte.
   * Mudar uma e esquecer a outra deixa a produção sem o campo: a mensagem é
   * salva pelo editor, o `extrairCabecalho` da edge function não a conhece, e o
   * próximo PUT a devolve NULL.
   */
  it('as duas aceitam e normalizam as mensagens no cabeçalho', () => {
    for (const fonte of PESQUISAS) {
      expect(fonte).toMatch(/mensagem_inicial: textoOuNull\(body\.mensagem_inicial\)/)
      expect(fonte).toMatch(/mensagem_final: textoOuNull\(body\.mensagem_final\)/)
    }
  })

  it('as duas devolvem as mensagens para a página do link de saída', () => {
    for (const fonte of SAIDA) {
      expect(fonte).toMatch(/mensagem_inicial: pesquisa\.mensagem_inicial/)
      expect(fonte).toMatch(/mensagem_final: pesquisa\.mensagem_final/)
    }
  })

  /**
   * A rota PÚBLICA (pré-login) continua entregando só o primeiro nome e o nome
   * do formulário. A abertura é conteúdo do questionário: numa entrevista de
   * desligamento, ela conta quem está saindo tanto quanto as perguntas.
   */
  it('nenhuma delas vaza a abertura antes do login', () => {
    for (const fonte of SAIDA) {
      const publica = fonte.slice(
        fonte.indexOf('export async function saidaPublica'),
        fonte.indexOf('function exigirDono'),
      )
      expect(publica).not.toMatch(/mensagem_(inicial|final)/)
    }
  })
})
