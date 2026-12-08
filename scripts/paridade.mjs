#!/usr/bin/env node
/**
 * PARIDADE DAS DUAS CÓPIAS DO BACKEND.
 *
 * `backend/src/modules/X/X.service.ts` é o que a suíte importa;
 * `supabase/functions/api/modules/X/X.service.ts` é o que RODA EM PRODUÇÃO.
 * São cópias quase literais que divergem só em imports (caminho e extensão
 * `.ts` do Deno) e na classe de erro — e o CLAUDE.md manda conferir à mão, par
 * por par, com `diff`.
 *
 * Conferir com `diff` cru não serve: ele acusa TODOS os 30 arquivos, porque o
 * bloco de imports difere em todos por desenho. O sinal fica afogado no ruído e
 * quem roda aprende a ignorar a saída — pior do que não ter verificação.
 *
 * Então aqui o corte é o mesmo do `ultimo-login-do-desligado.test.ts`: do
 * primeiro `/**` (a primeira documentação do arquivo) até o fim. Vale porque a
 * convenção da casa é que todo import vive antes dessa primeira documentação.
 *
 * ⚠️ EM NODE, E NÃO EM BASH, por um motivo medido: a versão em shell fazia
 * ~180 subprocessos (tr, awk e dois diff por par) e travava neste checkout
 * Windows — passou de cinco minutos sem terminar. Aqui é um processo só e roda
 * em menos de um segundo.
 *
 * CRLF → LF antes de comparar: há arquivo com cada final de linha neste
 * checkout, e sem normalizar o script acusaria divergência em arquivo idêntico.
 *
 * ⚠️ ISTO É UM MAPA, NÃO UM VEREDICTO — e a diferença custou uma descoberta.
 *
 * O CLAUDE.md diz que as cópias "divergem só em imports e classe de erro".
 * Medindo os 36 pares, não é só isso: 22 divergem por diferenças legítimas de
 * PLATAFORMA que ninguém documentou, entre elas
 *
 *   • `req.user` (Express) x `usuário` (Hono), inclusive dentro de comentário;
 *   • `randomUUID()` de `node:crypto` x `crypto.randomUUID()`, global no Deno;
 *   • o tipo do arquivo do multer x o `Uint8Array` compartilhado do edge.
 *
 * Nenhuma delas é erro. Por isso o script LISTA tudo e sai 0: a saída serve
 * para você olhar o par que acabou de editar e confirmar que a REGRA ficou
 * igual, não para ser portão de CI sobre os 36.
 *
 * O portão existe só para os pares de `ESTRITOS`, que o repositório já trata
 * como obrigatoriamente idênticos por teste próprio. Esses, sim, saem 1.
 *
 * Uso:
 *   npm run paridade             # mapa de todos os pares
 *   npm run paridade -- cadastro # só os que casam com o filtro
 */

import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs'
import { join, dirname, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..')
const DEV = join(RAIZ, 'backend', 'src', 'modules')
const PROD = join(RAIZ, 'supabase', 'functions', 'api', 'modules')

const filtro = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? ''

/**
 * Os pares que TÊM de ser idênticos, com teste próprio cobrando.
 *
 * `pesquisas/saida.service.ts`: `ultimo-login-do-desligado.test.ts` exige
 * igualdade total depois do primeiro `/**`. É o arquivo do desligamento — o que
 * revoga acesso de gente — e foi onde a divergência entre as pontas já deixou
 * produção recusando link que a suíte dizia funcionar.
 *
 * `folgas/agenda.service.ts`: `agenda-do-mapa-nas-duas-pontas.test.ts` exige
 * igualdade total. O par não tem nenhuma das divergências de plataforma que
 * este script perdoa nos outros — nada de `req.user`, `randomUUID` ou arquivo
 * do multer —, então ele diverge só por descuido. E o que valida aqui é o
 * título, a cor e o emoji que entram inline no calendário de TODA a empresa:
 * a checagem de hex estrito frouxa num lado é CSS de terceiro na folha de
 * estilo de todo mundo.
 *
 * Acrescente aqui todo par novo cuja regra não possa divergir. Ficar de fora
 * desta lista não significa "pode divergir": significa que a conferência é por
 * leitura, olhando a saída deste script.
 */
const ESTRITOS = ['pesquisas/saida.service.ts', 'folgas/agenda.service.ts']

/** Todos os `*.service.ts` de uma árvore, em caminho relativo com `/`. */
function servicos(raiz, base = raiz) {
  const achados = []
  for (const nome of readdirSync(raiz)) {
    const caminho = join(raiz, nome)
    if (statSync(caminho).isDirectory()) {
      achados.push(...servicos(caminho, base))
    } else if (nome.endsWith('.service.ts')) {
      achados.push(relative(base, caminho).split(sep).join('/'))
    }
  }
  return achados.sort()
}

/**
 * A regra, com as divergências AUTORIZADAS neutralizadas.
 *
 * O CLAUDE.md autoriza exatamente duas: os imports e a CLASSE DE ERRO. A
 * primeira sai no corte da primeira documentação; a segunda é neutralizada
 * aqui — no `backend/` cada erro de módulo estende `Error`, e no edge estende o
 * `AppError` do Hono. São 31 dos 36 pares, e sem neutralizar isso o relatório
 * acusa todos eles e vira ruído que ninguém lê.
 *
 * O que sobra depois dos dois cortes é divergência de VERDADE: regra que vale
 * num lado e não no outro, ou comentário que descreve coisas diferentes.
 */
function regra(caminho) {
  const texto = readFileSync(caminho, 'utf8').replace(/\r\n/g, '\n')
  const inicio = texto.indexOf('/**')
  const daRegra = inicio === -1 ? texto : texto.slice(inicio)

  /*
   * Fora a DECLARAÇÃO INTEIRA da classe de erro, não só a palavra `extends`.
   *
   * No `backend/` ela carrega o próprio construtor (`public readonly status`,
   * em três linhas); no edge ela estende o `AppError` do Hono, que já o
   * fornece, e o construtor cabe em uma. É o mesmo erro com duas formas — a
   * divergência que o CLAUDE.md autoriza — e comparar linha a linha acusaria
   * todos os 31 pares que têm classe de erro.
   *
   * O corte vai do `export class XError extends ...` até a chave que fecha na
   * coluna 0. Deliberadamente ancorado em `Error {`: classe de erro é a única
   * coisa que pode divergir, e um `export class` qualquer continua sendo
   * comparado.
   */
  return daRegra.replace(/^export class \w*Error extends \w+ \{\n(?:.*\n)*?\}\n/m, '')
}

/** A primeira linha que difere, para o relatório dizer ONDE. */
function primeiraDiferenca(a, b) {
  const la = a.split('\n')
  const lb = b.split('\n')
  for (let i = 0; i < Math.max(la.length, lb.length); i += 1) {
    if (la[i] !== lb[i]) {
      return {
        linha: i + 1,
        dev: (la[i] ?? '(fim do arquivo)').trim().slice(0, 100),
        prod: (lb[i] ?? '(fim do arquivo)').trim().slice(0, 100),
      }
    }
  }
  return null
}

const cor = {
  vermelho: (t) => `[1;31m${t}[0m`,
  verde: (t) => `[1;32m${t}[0m`,
  amarelo: (t) => `[1;33m${t}[0m`,
  fraco: (t) => `[2m${t}[0m`,
}

let conferidos = 0
let semPar = 0
const divergentes = []

for (const rel of servicos(DEV)) {
  if (filtro !== '' && !rel.includes(filtro)) continue

  const prod = join(PROD, rel)
  if (!existsSync(prod)) {
    /*
     * Arquivo só no `backend/` não é necessariamente erro — há módulo que o
     * edge não publica. Mas aparece porque regra nova num service sem par é
     * regra que nunca roda em produção, e isso ninguém descobre pela tela.
     */
    console.log(cor.amarelo(`?  SEM PAR    ${rel}`))
    semPar += 1
    continue
  }

  conferidos += 1
  const a = regra(join(DEV, rel))
  const b = regra(prod)
  if (a === b) continue

  const d = primeiraDiferenca(a, b)
  divergentes.push(rel)
  // Marcador neutro: a maioria destas divergências é plataforma, e pintar tudo
  // de vermelho treina quem lê a ignorar o vermelho que importa.
  const marca = ESTRITOS.includes(rel)
    ? cor.vermelho(`✗  ESTRITO DIVERGE  ${rel}`)
    : `≠  difere     ${rel}`
  console.log(marca)
  if (d != null) {
    console.log(cor.fraco(`     linha ${d.linha} da regra (contando do primeiro /**)`))
    console.log(cor.fraco(`     backend: ${d.dev}`))
    console.log(cor.fraco(`     edge:    ${d.prod}`))
  }
}

console.log()

const estritosQuebrados = divergentes.filter((rel) => ESTRITOS.includes(rel))

if (divergentes.length === 0) {
  const extra = semPar > 0 ? ` (${semPar} sem par no edge)` : ''
  console.log(cor.verde(`✓ ${conferidos} pares idênticos fora das divergências autorizadas${extra}`))
  process.exit(0)
}

console.log(`${divergentes.length} de ${conferidos} pares diferem no corpo.`)
console.log(
  cor.fraco(
    'Boa parte é plataforma (req.user x usuário, randomUUID x crypto.randomUUID,',
  ),
)
console.log(
  cor.fraco('multer x Uint8Array). Olhe o par que VOCÊ editou e confirme a regra.'),
)

if (estritosQuebrados.length > 0) {
  console.log()
  console.log(cor.vermelho(`✗ PAR ESTRITO DIVERGINDO: ${estritosQuebrados.join(', ')}`))
  console.log(
    'Esse par tem teste exigindo igualdade total. O edge é o que atende o usuário:',
  )
  console.log('divergência aqui é suíte verde sobre produção quebrada.')
  process.exit(1)
}

process.exit(0)
