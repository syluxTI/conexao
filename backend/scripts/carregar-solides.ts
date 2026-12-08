/**
 * Carga dos Relatórios Comportamentais do Sólides.
 *
 * USO (de dentro de `backend/`):
 *   PROFILER_DIR="~/Downloads/testes comportamentais" npx tsx scripts/carregar-solides.ts
 *   PROFILER_DIR="…" npx tsx scripts/carregar-solides.ts --aplicar   # ⚠️ ESCREVE
 *
 * SEM `--aplicar` NADA É GRAVADO em `solides_perfil`. É de propósito, pela
 * mesma razão do importar-pessoas.ts: escreve perfil comportamental de gente
 * real, e um engano aqui não se desfaz com ctrl+Z.
 *
 * O CAMINHO É O MESMO DA TELA. Chama `receberImportacao` e `aplicarImportacoes`
 * — os mesmos services que a rota HTTP usa. Só a camada de auth é substituída
 * pela service_role. Nada de SQL paralelo que possa divergir do que a tela faz.
 *
 * IDEMPOTENTE: arquivo que já está na fila é pulado, e aplicar de novo
 * sobrescreve em vez de duplicar (o índice único da 0046 garante). Rodar duas
 * vezes não estraga nada.
 *
 * POR QUE ESTE SCRIPT EXISTE, JÁ QUE HÁ UMA TELA:
 *   A carga inicial dos 40 relatórios de 2026 foi feita por aqui, em 06/08/2026,
 *   porque o GitHub Actions estava em outage e o frontend novo ainda não tinha
 *   sido publicado pela Netlify — a migration e as edge functions foram ao ar
 *   por deploy manual, mas a tela, não. Este arquivo é o REGISTRO AUDITÁVEL do
 *   que entrou em produção e de quem decidiu o quê.
 *
 *   Resultado daquela carga: 37 pessoas gravadas, 740 competências, 3 sem
 *   correspondência (Carlos André, Flávio Augusto e Ravell Nava, ainda não
 *   cadastrados) deixadas pendentes na fila com o PDF guardado.
 *
 *   Daqui para frente o caminho normal é a tela: /testes → Importar Sólides.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { supabaseAdmin } from '../src/config/supabaseAdmin'
import {
  aplicarImportacoes,
  listarImportacoes,
  receberImportacao,
  type ImportacaoResumo,
} from '../src/modules/testes/solides.service'
import type { AuthUser } from '../src/types'

const APLICAR = process.argv.includes('--aplicar')

const DIR = process.env.PROFILER_DIR
if (!DIR) {
  console.error(
    '\nFalta a variável PROFILER_DIR.\n\n' +
      'Exemplo:\n' +
      '  PROFILER_DIR="~/Downloads/testes comportamentais" npx tsx scripts/carregar-solides.ts\n\n' +
      'A pasta NÃO entra no repositório: são laudos comportamentais de gente real.\n',
  )
  process.exit(1)
}

/**
 * De quem é o relatório, quando o casamento automático não resolve sozinho.
 *
 * O `casarPessoa` recusa em vez de adivinhar, e recusa em dois casos reais:
 *
 *   CONFLITO — o e-mail do relatório aponta uma conta e o nome aponta outra.
 *   Acontece com quem tem duas contas no portal. Casar pelo e-mail gravaria o
 *   diagnóstico na conta errada, em silêncio.
 *
 *   NOME CURTO — o relatório traz "Dulce Ribeiro" e o cadastro, "Dulce Ribeiro
 *   Leite Martins". Óbvio para um humano, mas o casador exige o nome inteiro
 *   igual: aceitar subconjunto casaria "Ana Silva" com qualquer Ana Silva de
 *   sobrenome composto que existisse.
 *
 * As seis linhas abaixo foram confirmadas UMA A UMA pelo RH antes da carga.
 */
const CORRECOES: Record<string, string> = {
  // Duas contas para a mesma pessoa; o e-mail do PDF aponta a errada.
  'khaled-ahmed-rodrigues-marques-valdivino-regular.pdf': 'khaled.ahmed.1022@gmail.com',
  'victoria-rodrigues-de-menezes-regular.pdf': 'contatovicrdm@gmail.com',
  // Nome do relatório é versão curta do nome cadastrado.
  'dulce-ribeiro-regular.pdf': 'rh@brleducacao.com.br',
  'letícia-siqueira--regular.pdf': 'leticia@brleducacao.com.br',
  'márcia-barreira-regular.pdf': 'marciabarreira7@gmail.com',
  'renata-oliveira-regular.pdf': 'renataolisantos@gmail.com',
}

/** e-mail de login → user_id. O e-mail vive em auth.users, não em profiles. */
async function idPorEmail(): Promise<Map<string, string>> {
  const mapa = new Map<string, string>()
  for (let pagina = 1; pagina <= 10; pagina++) {
    const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page: pagina, perPage: 200 })
    if (error) throw error
    for (const u of data.users) if (u.email) mapa.set(u.email.toLowerCase(), u.id)
    if (data.users.length < 200) break
  }
  return mapa
}

async function main() {
  // Os services exigem um AuthUser (é quem fica em `importado_por`). Sem a
  // camada HTTP, usamos o primeiro RH cadastrado — a autorização real aqui é
  // ter a service_role em mãos.
  const { data: rh } = await supabaseAdmin.from('profiles').select('id').eq('papel', 'rh').limit(1)
  const operador: AuthUser = {
    id: (rh?.[0]?.id as string) ?? '',
    email: null,
    papel: 'rh',
    setor: null,
    senhaProvisoria: false,
  }

  const arquivos = readdirSync(DIR)
    .filter((f) => f.toLowerCase().endsWith('.pdf'))
    .sort()

  console.log(`\n${'═'.repeat(96)}`)
  console.log(APLICAR ? '  APLICANDO — vai gravar o diagnóstico' : '  DRY-RUN — lê e estagia, não grava')
  console.log(`  ${arquivos.length} relatórios em ${DIR}`)
  console.log('═'.repeat(96))

  const jaNaFila = new Set((await listarImportacoes()).map((i) => i.arquivo_nome))
  const lidos: ImportacaoResumo[] = []
  const erros: string[] = []

  for (const nome of arquivos) {
    if (jaNaFila.has(nome)) {
      console.log(`  ↷ ${nome.slice(0, 50).padEnd(52)} já estava na fila`)
      continue
    }
    const bytes = readFileSync(join(DIR, nome))
    try {
      const r = await receberImportacao(operador, {
        originalname: nome,
        mimetype: 'application/pdf',
        size: bytes.length,
        buffer: bytes,
      })
      lidos.push(r)
      console.log(
        `  ✓ ${nome.slice(0, 50).padEnd(52)} ${String(r.confianca).padEnd(10)} ${r.perfil ?? ''}`,
      )
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      erros.push(`${nome}: ${msg}`)
      console.log(`  ✗ ${nome.slice(0, 50).padEnd(52)} ${msg.slice(0, 40)}`)
    }
  }

  const pendentes = (await listarImportacoes()).filter((i) => i.status !== 'aplicada')
  const emails = await idPorEmail()

  const itens: { id: string; user_id: string; arquivo: string }[] = []
  const semDono: string[] = []
  for (const linha of pendentes) {
    const correcao = CORRECOES[linha.arquivo_nome]
    const userId = correcao != null ? emails.get(correcao.toLowerCase()) : (linha.user_id ?? undefined)
    if (userId == null) {
      semDono.push(`${linha.arquivo_nome} (${linha.confianca})`)
      continue
    }
    itens.push({ id: linha.id, user_id: userId, arquivo: linha.arquivo_nome })
  }

  console.log(`\n${'─'.repeat(96)}`)
  console.log(`Lidos agora: ${lidos.length} · erros: ${erros.length} · na fila: ${pendentes.length}`)
  console.log(`Com dono definido: ${itens.length} · sem dono: ${semDono.length}`)
  for (const s of semDono) console.log(`   • sem dono, fica pendente: ${s}`)
  for (const e of erros) console.log(`   ✗ ${e}`)
  for (const [arquivo, email] of Object.entries(CORRECOES)) {
    if (itens.some((i) => i.arquivo === arquivo)) {
      console.log(`   ↳ correção confirmada pelo RH: ${arquivo} → ${email}`)
    }
  }

  if (!APLICAR) {
    console.log('\nDry-run: nada foi gravado. Confira o casamento acima e rode com --aplicar.\n')
    return
  }

  console.log(`\nAplicando ${itens.length}…`)
  const resultados = await aplicarImportacoes(
    operador,
    itens.map((i) => ({ id: i.id, user_id: i.user_id })),
  )
  console.log(`Gravados: ${resultados.filter((r) => r.ok).length}/${resultados.length}`)
  for (const r of resultados.filter((x) => !x.ok)) console.log(`   ✗ ${r.id}: ${r.erro}`)
  console.log()
}

main().catch((e) => {
  console.error('\nFalhou:', e)
  process.exit(1)
})
