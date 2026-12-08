/// <reference types="node" />
// A referência fica aqui pelo mesmo motivo de `migracoes-numeradas.test.ts`.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  assuntoDoConviteDePesquisa,
  linkDoFormulario as linkDoBackend,
  montarEmailDoConviteDePesquisa,
} from '../../../backend/src/modules/pesquisas/pesquisaEmail'
import { linkDoFormulario as linkDaTela } from '../modules/pesquisas/lib'

/**
 * O LINK DO FORMULÁRIO VAI POR E-MAIL.
 *
 * O PEDIDO: o botão "Link de saída" aparecia em toda pesquisa, e ele é restrito
 * à Entrevista de Desligamento. Nas demais, e em toda pesquisa nova, o botão
 * passa a ser "Link de formulário": abre um modal, o RH marca os colaboradores
 * ativos (com "selecionar todos") e o portal dispara o link do questionário
 * para o e-mail de cada um.
 *
 * O QUE SE PROVA AQUI, e por que de dois jeitos — mesmo precedente de
 * `acesso-da-saida-por-email.test.ts`:
 *
 *   • POR EXECUÇÃO, o que é executável. `pesquisaEmail.ts` não importa nada de
 *     propósito (ver o cabeçalho dele), então a suíte roda as funções de
 *     verdade: o endereço que sai no e-mail é comparado com o que a tela monta,
 *     e o corpo da mensagem é inspecionado de fato.
 *   • POR TEXTO-FONTE, o resto. A regra vive no backend, que não tem suíte
 *     (CLAUDE.md), e em DUAS cópias — a de `backend/` e a Deno, que é a que
 *     roda em produção. Sem isto, acrescentar a rota só na cópia de `backend/`
 *     deixaria produção sem o botão funcionando, em silêncio.
 *
 * ⚠️ A DIFERENÇA PARA O E-MAIL DA SAÍDA É O ASSUNTO PRINCIPAL DESTE ARQUIVO:
 * lá vai uma CREDENCIAL (link de uso único, login e senha sorteada); aqui não
 * vai nenhuma. Quem recebe está no quadro e entra com o login de sempre — e o
 * teste de "não carrega senha" está aqui para o dia em que alguém copiar o
 * template vizinho para "ficar igual".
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

/** CRLF → LF na leitura: ver o aviso em `paridade-do-cadastro.test.ts`. */
function ler(caminho: string): string {
  return readFileSync(join(RAIZ, caminho), 'utf8').replace(/\r\n/g, '\n')
}

/** As duas pastas onde o módulo Pesquisas existe — a de dev e a de produção. */
const AS_DUAS_PONTAS: [string][] = [
  ['backend/src/modules/pesquisas/'],
  ['supabase/functions/api/modules/pesquisas/'],
]

describe('o endereço do formulário', () => {
  it('é o MESMO que a tela do RH monta, letra por letra', () => {
    /*
     * As duas implementações existem porque backend e frontend não se importam.
     * Divergindo, o link que chega na caixa de entrada não é o que o RH copiou
     * da tela — e ninguém descobre isso olhando código, só quando alguém clica.
     */
    for (const id of ['p-clima', '5e1d0000-0000-4000-a000-000000000113', 'ABC_123-xyz']) {
      expect(linkDoBackend('https://portal.exemplo', id)).toBe(
        linkDaTela('https://portal.exemplo', id),
      )
    }
  })

  it('aponta para a PESQUISA, sem nome de pessoa no fim', () => {
    // O link é um só para os trinta destinatários. Um nome ali — como no link
    // de saída, que é nominal — seria falso em vinte e nove deles.
    expect(linkDoBackend('https://portal.exemplo', 'p-clima')).toBe(
      'https://portal.exemplo/formulario/p-clima',
    )
  })
})

describe('o corpo do e-mail do convite', () => {
  const convite = {
    nome: 'Maria da Silva',
    pesquisa: 'Clima 2026',
    descricao: 'Como foi o seu ano na empresa.',
    link: 'https://portal.exemplo/formulario/p-clima',
    expiraEm: '2026-11-30',
  }
  const html = montarEmailDoConviteDePesquisa(convite)

  it('leva o link, o nome da pesquisa e o que o RH escreveu nela', () => {
    expect(html).toContain(convite.link)
    expect(html).toContain('Clima 2026')
    expect(html).toContain('Como foi o seu ano na empresa.')
  })

  it('NÃO carrega senha nem promete acesso novo — quem recebe já tem login', () => {
    /*
     * A asserção que mais importa. O template vizinho (`saidaEmail.ts`) manda
     * login e senha em caixa monoespaçada, e copiá-lo "para ficar igual" é o
     * jeito mais provável de este e-mail passar a distribuir credencial para a
     * empresa inteira — trinta de uma vez, por clique.
     */
    /*
     * Pela CAIXA DE CREDENCIAL, não pela palavra: o texto diz "não há senha
     * nova neste e-mail", e é justamente essa frase que tranquiliza quem recebe.
     * O que não pode existir é o bloco do `saidaEmail` — a caixa cinza com os
     * rótulos "Login"/"Senha" em maiúsculas e o valor em monoespaçada.
     */
    expect(html).not.toContain('Consolas,Menlo,monospace')
    expect(html).not.toMatch(/>Senha</)
    expect(html).not.toMatch(/>Login</)
    expect(html).toContain('não há senha nova neste e-mail')
    expect(html).toContain('login de sempre')
  })

  it('diz até quando dá para responder, quando há prazo', () => {
    expect(html).toContain('30/11/2026')
  })

  it('não escreve prazo nenhum quando a pesquisa não tem data de expiração', () => {
    // "Responda até —" é pior do que não falar em prazo.
    const semPrazo = montarEmailDoConviteDePesquisa({ ...convite, expiraEm: null })
    expect(semPrazo).not.toMatch(/Dá para responder até/)
  })

  it('escapa o que o RH digitou: o nome da pesquisa é conteúdo, não marcação', () => {
    const html = montarEmailDoConviteDePesquisa({
      ...convite,
      pesquisa: 'Clima <script>alert(1)</script>',
      descricao: 'a & b',
    })
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
    expect(html).toContain('a &amp; b')
  })

  it('chama a pessoa pelo primeiro nome no assunto, com o nome da pesquisa junto', () => {
    // Numa caixa com quarenta comunicados, é o que faz a mensagem ser aberta.
    expect(assuntoDoConviteDePesquisa('Maria da Silva', 'Clima 2026')).toBe(
      'Maria, a sua resposta na pesquisa “Clima 2026”',
    )
  })
})

describe('a identidade visual do convite', () => {
  const html = montarEmailDoConviteDePesquisa({
    nome: 'Maria da Silva',
    pesquisa: 'Clima 2026',
    descricao: 'Como foi o seu ano na empresa.',
    link: 'https://portal.exemplo/formulario/p-clima',
    expiraEm: '2026-11-30',
  })

  it('pinta com o azul da BRL, e não com o cinza-azulado genérico de antes', () => {
    expect(html.toLowerCase()).toContain('#26356e')
    expect(html.toLowerCase()).not.toContain('#2f3a4a')
  })

  it('assina como o portal da BRL Educação', () => {
    expect(html).toContain('Conexão RH')
    expect(html).toContain('BRL Educação')
  })

  it('tem dois links e só dois: o botão e o endereço de reserva', () => {
    expect(html.match(/<a href/g) ?? []).toHaveLength(2)
  })

  it('sobrevive ao Outlook: tudo inline, sem folha de estilo e sem flex', () => {
    expect(html).not.toMatch(/<style/)
    expect(html).not.toMatch(/display:\s*(flex|grid)/)
  })
})

describe('as duas cópias do backend', () => {
  it('têm o mesmo template, caractere por caractere', () => {
    // Sem import nenhum nos dois arquivos, não há divergência de plataforma que
    // justifique uma diferença — e um `diff` vazio é a prova mais barata disso.
    expect(ler('supabase/functions/api/modules/pesquisas/pesquisaEmail.ts')).toBe(
      ler('backend/src/modules/pesquisas/pesquisaEmail.ts'),
    )
  })

  it.each(AS_DUAS_PONTAS)('%s manda o convite no service', (pasta) => {
    const fonte = ler(`${pasta}pesquisas.service.ts`)
    expect(fonte).toContain('export async function enviarConvitesDaPesquisa')
    // As cinco recusas por pessoa. Elas são o que impede o convite de chegar a
    // quem o backend recusaria depois, no clique do link.
    for (const recusa of ['ja_respondeu', 'desligado', 'fora_do_alvo', 'conta_protegida', 'sem_email']) {
      expect(fonte).toContain(recusa)
    }
  })

  it.each(AS_DUAS_PONTAS)('%s expõe a rota só para o RH', (pasta) => {
    const rotas = ler(`${pasta}pesquisas.routes.ts`)
    expect(rotas).toContain("pesquisasRoutes.post('/:id/convites', requireRole('rh'), postConvites)")
  })
})
