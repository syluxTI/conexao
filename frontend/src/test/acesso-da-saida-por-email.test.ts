/// <reference types="node" />
// A referência fica aqui pelo mesmo motivo de `migracoes-numeradas.test.ts`.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'

import {
  assuntoDoAcessoDaSaida,
  linkDaSaida as linkDoBackend,
  montarEmailDoAcessoDaSaida,
  slugDoNome as slugDoBackend,
} from '../../../backend/src/modules/pesquisas/saidaEmail'
import { linkDaSaida as linkDaTela, slugDoNome as slugDaTela } from '../modules/saida-form/lib'

/**
 * O ACESSO DA SAÍDA VAI POR E-MAIL (0123).
 *
 * O PEDIDO (21/10/2026): no Cadastro, aba "Prestadores cadastrados", ao
 * DESLIGAR um usuário, que o link de saída — link, senha e e-mail — seja
 * enviado para a pessoa que está sendo desligada, já pronto, "cortando assim a
 * necessidade de criar este processo um a um pela pesquisa da empresa".
 *
 * O QUE ERA O PROCESSO MANUAL: a 0118 pôs o painel de links na aba Pesquisas, e
 * para cada pessoa o RH gerava o link e copiava TRÊS campos que aparecem uma
 * única vez — link, login e senha — para colar num WhatsApp.
 *
 * O QUE SE PROVA AQUI, e por que de dois jeitos:
 *
 *   • POR EXECUÇÃO, o que é executável. `saidaEmail.ts` não importa nada de
 *     propósito (ver o cabeçalho dele), então a suíte roda as funções de
 *     verdade: o endereço que sai no e-mail é comparado com o que a tela monta,
 *     e o corpo da mensagem é inspecionado de fato.
 *   • POR TEXTO-FONTE, o resto. A regra vive no backend, que não tem suíte
 *     (CLAUDE.md), e em DUAS cópias — a de `backend/` e a Deno, que é a que
 *     roda em produção. Mesmo precedente de `ultimo-login-do-desligado.test.ts`:
 *     o que não pode ser provado por execução é, no mínimo, provado presente nas
 *     duas cópias. Sem isto, consertar só a de `backend/` deixaria produção sem
 *     mandar e-mail nenhum, em silêncio.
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

const SAIDA_DEV = ler('backend/src/modules/pesquisas/saida.service.ts')
const SAIDA_PROD = ler('supabase/functions/api/modules/pesquisas/saida.service.ts')
const CADASTRO_DEV = ler('backend/src/modules/cadastro/cadastro.service.ts')
const CADASTRO_PROD = ler('supabase/functions/api/modules/cadastro/cadastro.service.ts')
const SQL = ler('supabase/migrations/0123_acesso_da_saida_por_email.sql')

/** O SQL sem as linhas de comentário — o cabeçalho cita tudo para explicar. */
const CODIGO_SQL = SQL.split('\n')
  .filter((linha) => !linha.trimStart().startsWith('--'))
  .join('\n')

const SAIDA: [string, string][] = [
  ['backend/', SAIDA_DEV],
  ['supabase/functions/api/', SAIDA_PROD],
]

const CADASTRO: [string, string][] = [
  ['backend/', CADASTRO_DEV],
  ['supabase/functions/api/', CADASTRO_PROD],
]

/**
 * O corpo de uma função, do `function <nome>(` até a chave que a fecha na
 * coluna 0. Regra provada no arquivo inteiro passaria por engano quando o
 * trecho estivesse na função errada — e aqui "na função errada" é a diferença
 * entre sortear a senha antes ou depois de saber se há para quem mandar.
 */
function corpoDaFuncao(fonte: string, nome: string): string {
  const abertura = new RegExp(`^(?:export )?(?:async )?function ${nome}\\(`, 'm')
  const inicio = abertura.exec(fonte)?.index
  if (inicio == null) throw new Error(`A função ${nome} não existe neste arquivo.`)
  const fim = fonte.indexOf('\n}', inicio)
  // Nunca `undefined`: o fallback silencioso devolveria o arquivo todo e o
  // teste nasceria verde (ver o aviso em `paridade-do-cadastro.test.ts`).
  if (fim === -1) throw new Error(`Não achei o fim da função ${nome}.`)
  return fonte.slice(inicio, fim)
}

describe('o endereço que vai no e-mail', () => {
  it('é o MESMO que a tela do RH monta, letra por letra', () => {
    /*
     * As duas implementações existem porque backend e frontend não se importam.
     * Se divergirem, o link enviado por e-mail aponta para um caminho que não é
     * o listado no painel de Pesquisas — e ninguém descobre isso olhando código,
     * só quando alguém clica.
     */
    const token = 'aBc-123_XyZ'
    for (const nome of ['Maria da Silva', 'JOÃO ÇÃO', 'Ana-Luíza  Souza', '   ', '李雷']) {
      expect(linkDoBackend('https://portal.exemplo', token, nome)).toBe(
        linkDaTela('https://portal.exemplo', token, nome),
      )
      expect(slugDoBackend(nome)).toBe(slugDaTela(nome))
    }
  })

  it('troca acento por letra simples e nome sem letra nenhuma por "colaborador"', () => {
    expect(slugDoBackend('JOÃO ÇÃO')).toBe('joao-cao')
    expect(slugDoBackend('   ')).toBe('colaborador')
  })
})

describe('o corpo do e-mail', () => {
  const acesso = {
    nome: 'Maria da Silva',
    link: 'https://portal.exemplo/saida/tok3n/maria-da-silva',
    login: 'maria@empresa.com.br',
    senha: 'Xk7-pQ2w9Lm4Zt',
    prazoDias: 7,
  }
  const html = montarEmailDoAcessoDaSaida(acesso)

  it('leva os TRÊS: link, login e senha', () => {
    // É o pedido inteiro numa asserção. Faltando um, o e-mail é uma porta sem
    // chave — e a senha não pode ser recuperada depois, nem pelo RH.
    expect(html).toContain(acesso.link)
    expect(html).toContain(acesso.login)
    expect(html).toContain(acesso.senha)
  })

  it('diz por quantos dias o acesso vale', () => {
    // Sem o prazo, quem recebe guarda o e-mail para "depois" e perde a janela.
    expect(html).toContain('7 dias')
    expect(montarEmailDoAcessoDaSaida({ ...acesso, prazoDias: 1 })).toContain('1 dia')
  })

  it('não conta o motivo nem a observação do desligamento', () => {
    // O que o RH escreve na ficha é interno. E-mail é o canal menos controlado
    // que existe: o que entra aqui sai do controle da empresa.
    expect(html).not.toMatch(/motivo/i)
    expect(html).not.toMatch(/a_pedido_/)
  })

  it('escapa o nome, que é texto digitado por gente', () => {
    const comTag = montarEmailDoAcessoDaSaida({ ...acesso, nome: '<script>x</script> Silva' })
    expect(comTag).not.toContain('<script>')
    expect(comTag).toContain('&lt;script&gt;')
  })

  it('tem o endereço também como texto, não só no botão', () => {
    // Cliente que não renderiza o botão (ou que o bloqueia) deixaria a pessoa
    // sem nada para copiar.
    expect(html).toContain('copie este endereço no navegador')
  })
})

describe('o assunto', () => {
  it('chama a pessoa pelo primeiro nome', () => {
    expect(assuntoDoAcessoDaSaida('Maria da Silva')).toContain('Maria,')
  })

  it('não diz "desligamento" — isso aparece na notificação do celular', () => {
    expect(assuntoDoAcessoDaSaida('Maria da Silva')).not.toMatch(/desligamento/i)
  })
})

describe('a migration 0123', () => {
  it('acrescenta as três colunas de trilha sem quebrar ao ser recolada', () => {
    expect(CODIGO_SQL).toMatch(/alter table public\.convites_saida/)
    for (const coluna of ['email_enviado_em', 'email_destino', 'email_falha']) {
      expect(CODIGO_SQL, `${coluna} não é idempotente`).toContain(
        `add column if not exists ${coluna}`,
      )
    }
  })

  it('explica no banco para que serve cada coluna, como o resto da tabela', () => {
    for (const coluna of ['email_enviado_em', 'email_destino', 'email_falha']) {
      expect(CODIGO_SQL).toContain(`comment on column public.convites_saida.${coluna} is`)
    }
  })
})

describe('desligar pela ficha manda o acesso', () => {
  it.each(CADASTRO)('chama o envio depois de abrir o convite em %s', (_onde, fonte) => {
    const desligar = corpoDaFuncao(fonte, 'desligarPrestador')
    expect(desligar).toContain('abrirConviteDeSaida')
    expect(desligar).toContain('enviarAcessoDaSaida')
  })

  it.each(CADASTRO)('devolve o resultado do envio à tela em %s', (_onde, fonte) => {
    // Sem isto o RH não sabe se precisa mandar à mão — e a senha, que volta na
    // mesma resposta, iria embora com ela.
    expect(fonte).toContain('export interface DesligamentoComAcesso')
    expect(corpoDaFuncao(fonte, 'desligarPrestador')).toContain('acesso')
  })

  it.each(CADASTRO)('corrigir um registro não manda e-mail nenhum em %s', (_onde, fonte) => {
    const desligar = corpoDaFuncao(fonte, 'desligarPrestador')
    const correcao = desligar.indexOf('if (corrigindo)')
    const envio = desligar.indexOf('enviarAcessoDaSaida')
    expect(correcao).toBeGreaterThan(-1)
    // A saída antecipada vem ANTES do envio: quem veio trocar motivo e data não
    // reabre acesso de ninguém nem reenvia credencial.
    expect(correcao).toBeLessThan(envio)
  })
})

describe('abrir o convite devolve o token cru', () => {
  it.each(SAIDA)('para o link poder ser montado em %s', (_onde, fonte) => {
    const abrir = corpoDaFuncao(fonte, 'abrirConviteDeSaida')
    // Antes da 0123 o token era descartado aqui ("nesta porta a pessoa chega
    // pelo login, não por link"), e ele só existe neste instante: a tabela
    // guarda o sha256.
    expect(abrir).toContain('SaidaAberta')
    expect(abrir).toContain('token')
  })

  it.each(SAIDA)('e `null` quando o convite já existia em %s', (_onde, fonte) => {
    const abrir = corpoDaFuncao(fonte, 'abrirConviteDeSaida')
    // O RH já gerou o link pela aba Pesquisas: trocar o token invalidaria o que
    // ele pode já ter enviado.
    expect(abrir).toContain('convite: existente, token: null')
  })
})

describe('a ordem dentro do envio — o cuidado que não pode ser perdido', () => {
  it.each(SAIDA)('o DESTINO é resolvido antes de a senha ser sorteada em %s', (_onde, fonte) => {
    const enviar = corpoDaFuncao(fonte, 'enviarAcessoDaSaida')
    const destino = enviar.indexOf('emailDeContato(')
    const senha = enviar.indexOf('reabrirAcessoParaResponder(')
    expect(destino).toBeGreaterThan(-1)
    expect(senha).toBeGreaterThan(-1)
    /*
     * Sortear a senha é IRREVERSÍVEL: ela entra no Auth na hora e a antiga
     * deixa de valer. Descobrir só depois que não havia e-mail para onde mandar
     * deixaria a pessoa trancada fora com uma senha que ninguém conhece, no
     * exato momento em que ela precisa entrar para responder.
     */
    expect(destino, 'a senha está sendo sorteada antes de haver destino').toBeLessThan(senha)
  })

  it.each(SAIDA)('sem e-mail, nada é tocado em %s', (_onde, fonte) => {
    const enviar = corpoDaFuncao(fonte, 'enviarAcessoDaSaida')
    expect(enviar).toContain("parado('sem_email')")
  })

  it.each(SAIDA)('o e-mail pessoal da ficha tem precedência em %s', (_onde, fonte) => {
    const escolher = corpoDaFuncao(fonte, 'emailDeContato')
    /*
     * O e-mail do Auth é quase sempre o corporativo — a mesma caixa que o TI
     * desativa no dia do desligamento. Mandar para lá é o jeito mais provável
     * de este recurso falhar em silêncio: o Resend aceita, devolve 200, e a
     * mensagem cai numa caixa que ninguém abre mais.
     */
    expect(escolher).toContain('email_pessoal')
    // Os dois `return`, e não as menções: `emailDaConta` aparece primeiro de
    // qualquer jeito, por ser PARÂMETRO. O que importa é qual dos dois é
    // devolvido antes.
    const pessoal = escolher.indexOf('return pessoal')
    const conta = escolher.indexOf('test(conta)')
    expect(pessoal).toBeGreaterThan(-1)
    expect(conta).toBeGreaterThan(-1)
    expect(pessoal, 'o e-mail da conta está sendo devolvido antes do pessoal').toBeLessThan(conta)
  })

  it.each(SAIDA)('a falha volta como status, nunca como exceção em %s', (_onde, fonte) => {
    const enviar = corpoDaFuncao(fonte, 'enviarAcessoDaSaida')
    // Do outro lado deste envio há um desligamento JÁ GRAVADO. Lançar aqui
    // diria ao RH que ele falhou, mandando-o repetir um ato que aconteceu.
    expect(enviar).not.toMatch(/\bthrow\b/)
    expect(enviar).toContain("status: 'failed'")
  })

  it.each(SAIDA)('a senha volta à tela para o plano B em %s', (_onde, fonte) => {
    const enviar = corpoDaFuncao(fonte, 'enviarAcessoDaSaida')
    // A senha existe uma vez só. Se o e-mail não saiu e ela não voltar aqui,
    // ninguém no mundo a conhece — nem a pessoa, nem o RH.
    expect(enviar).toContain('return { status: envio.status, destino, error: envio.error, link, login, senha }')
  })
})

describe('as cópias dos arquivos novos', () => {
  it('o template do e-mail é idêntico nas duas pontas', () => {
    // Ele não importa nada (nem ambiente), então aqui a igualdade é total — não
    // há bloco de imports a descontar.
    expect(ler('supabase/functions/api/modules/pesquisas/saidaEmail.ts')).toBe(
      ler('backend/src/modules/pesquisas/saidaEmail.ts'),
    )
  })

  it('o serviço de saída continua idêntico fora do bloco de imports', () => {
    // Mesma prova de `ultimo-login-do-desligado.test.ts`, repetida aqui porque
    // a 0123 mexeu justamente neste arquivo nas duas pontas.
    const regra = (fonte: string) => fonte.slice(fonte.indexOf('/**'))
    expect(regra(SAIDA_PROD)).toBe(regra(SAIDA_DEV))
  })

  it('o transporte existe nas duas pontas e não lança', () => {
    for (const caminho of ['backend/src/lib/email.ts', 'supabase/functions/api/_shared/email.ts']) {
      const fonte = ler(caminho)
      expect(fonte, `${caminho} não fala com o Resend`).toContain('https://api.resend.com/emails')
      // `skipped` com `no_resend_key` é o estado de um ambiente sem e-mail
      // configurado — e ele NÃO pode ser um erro: o portal tem de subir assim.
      expect(fonte, `${caminho} não trata a falta da chave`).toContain('no_resend_key')
      expect(corpoDaFuncao(fonte, 'enviarEmail')).not.toMatch(/\bthrow\b/)
    }
  })
})
