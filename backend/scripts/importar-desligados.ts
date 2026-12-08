/**
 * Importa quem JÁ SAIU da empresa: cria a conta (já banida), o perfil, a ficha e
 * a linha em `desligamentos` — a que faz a pessoa aparecer na aba Desligados.
 *
 * USO (de dentro de `backend/`):
 *   PLANILHA=~/Downloads/Desligamentos.xlsx \
 *   SISTEMA_ANTIGO=~/Downloads/Conexao-RH-BRL/public/index.html \
 *   FICHAS_LS=~/Downloads/fichas-localstorage.json \
 *   npx tsx scripts/importar-desligados.ts                    # dry-run (padrão)
 *
 *   ... npx tsx scripts/importar-desligados.ts --aplicar       # ⚠️ PRODUÇÃO
 *
 * SEM `--aplicar` NADA É ESCRITO. Mesmo motivo do `importar-pessoas.ts`: grava
 * CPF, conta bancária e data de saída de gente real, e um engano aqui não se
 * desfaz com ctrl+Z.
 *
 * A CONTA NASCE BANIDA, DE PROPÓSITO:
 *   Ninguém aqui vai usar o portal — o cadastro existe para o RH ter o
 *   histórico. Mas `profiles` referencia `auth.users`, então a conta é o
 *   ancoradouro obrigatório da ficha, não um acesso. Banir na criação evita a
 *   janela que a 0052 documenta: linha em `desligamentos` gravada e conta ainda
 *   aberta. É o mesmo estado final que o `banir-desligados.ts` reconcilia.
 *
 * TRÊS FONTES, E POR QUE NESSA ORDEM:
 *   1. FICHAS_LS       — `localStorage['brlrh:fichas']` do protótipo, exportado
 *                        à mão. É onde estão as edições do RH: MOTIVO e as datas
 *                        de saída que faltam nas outras duas fontes.
 *   2. SISTEMA_ANTIGO  — o `var FICHAS` embutido no index.html. É só a SEMENTE
 *                        do protótipo; o app mescla (1) por cima com
 *                        `Object.assign`. Sozinho ele tem motivo vazio em 37 das
 *                        43 fichas.
 *   3. PLANILHA        — o .xlsx que o RH exporta. Tem função, setor, calçado,
 *                        blusa e início, mas a data de saída dele NÃO é
 *                        confiável (ver `dataDeSaida`).
 */

import { randomUUID } from 'crypto'
import { execFileSync } from 'child_process'
import { readFileSync } from 'fs'
import { supabaseAdmin } from '../src/config/supabaseAdmin'
import { emailValido, setorCanonico, valorMensal } from '../../frontend/src/shared/lib/importacao'
import type { MotivoDesligamento } from '../src/modules/cadastro/cadastro.service'
import { chaveNome } from './fontes-pessoas'

const APLICAR = process.argv.includes('--aplicar')

/** 876000h ≈ 100 anos: é como o Supabase expressa "sem prazo". Igual à 0052. */
const SEM_PRAZO = '876000h'

/**
 * Domínio para quem não tem e-mail em fonte nenhuma (32 das 46 pessoas).
 *
 * `.invalid` é reservado pela RFC 2606 e não resolve em DNS nenhum: nunca vira
 * mensagem enviada por engano, e não inventa um endereço que possa pertencer a
 * outra pessoa de verdade. A conta nasce banida, então o endereço nunca é usado
 * para entrar — ele existe porque `auth.users.email` é obrigatório e único.
 */
const DOMINIO_SEM_EMAIL = 'desligado.invalid'

function exigir(nome: string): string {
  const v = process.env[nome]
  if (!v) throw new Error(`Falta a variável ${nome}. Veja o comentário no topo do arquivo.`)
  return v
}

/* ─────────────────────────────── As fontes ──────────────────────────────── */

interface Deslig {
  motivo?: string
  data?: string
  obs?: string
}
interface FichaAntiga extends Record<string, unknown> {
  funcao?: string
  setor?: string
  deslig?: Deslig
}

/** `var FICHAS={...}` do index.html — varredura balanceada, respeitando strings. */
function lerSementeDoProtótipo(caminho: string): Record<string, FichaAntiga> {
  const html = readFileSync(caminho, 'utf-8')
  const marca = 'var FICHAS='
  const i = html.indexOf(marca)
  if (i < 0) throw new Error(`Não achei "${marca}" em ${caminho}.`)
  const inicio = i + marca.length
  let profundidade = 0
  let emTexto = false
  let escapado = false
  for (let j = inicio; j < html.length; j++) {
    const ch = html[j]
    if (emTexto) {
      if (escapado) escapado = false
      else if (ch === '\\') escapado = true
      else if (ch === '"') emTexto = false
      continue
    }
    if (ch === '"') emTexto = true
    else if (ch === '{') profundidade++
    else if (ch === '}' && --profundidade === 0) {
      return JSON.parse(html.slice(inicio, j + 1)) as Record<string, FichaAntiga>
    }
  }
  throw new Error(`O objeto de "${marca}" não fecha em ${caminho}.`)
}

/**
 * A planilha, via Python (`zipfile` da stdlib) — mesmo motivo do
 * `fontes-pessoas.ts`: não trazer dependência de XLSX para script que roda uma vez.
 *
 * ⚠️ NÃO copie o regex do `fontes-pessoas.ts`: o de lá é
 * `<c r="..."([^>]*)>(.*?)</c>`, que não prevê CÉLULA VAZIA AUTOFECHADA
 * (`<c r="P47" s="9"/>`) — e esta planilha está cheia delas. Sem a alternativa
 * `/>`, o `(.*?)</c>` atravessa as autofechadas até o próximo `</c>` de
 * verdade e engole as células do caminho. O sintoma é traiçoeiro: não dá erro,
 * só some dado. Aqui eram 3 e-mails (O37, N46, N47) que sumiam calados.
 */
function lerPlanilha(caminho: string): Record<string, string>[] {
  const py = `
import sys, zipfile, re, html, json
z = zipfile.ZipFile(sys.argv[1])
x = z.read('xl/sharedStrings.xml').decode('utf-8')
ss = [html.unescape(''.join(re.findall(r'<t[^>]*>([^<]*)</t>', si))) for si in re.findall(r'<si>(.*?)</si>', x, re.S)]
out = []
for row in re.findall(r'<row[^>]*>(.*?)</row>', z.read('xl/worksheets/sheet1.xml').decode('utf-8'), re.S):
    cs = {}
    for m in re.finditer(r'<c r="([A-Z]+)\\d+"([^>]*?)(?:/>|>(.*?)</c>)', row, re.S):
        ref, attrs, corpo = m.group(1), m.group(2), m.group(3) or ''
        t = re.search(r't="(\\w+)"', attrs)
        v = re.search(r'<v>(.*?)</v>', corpo, re.S)
        if v is not None and t is not None and t.group(1) == 's':
            val = ss[int(v.group(1))]
        elif t is not None and t.group(1) == 'inlineStr':
            # Texto digitado direto na célula, fora da tabela de strings.
            val = ''.join(re.findall(r'<t[^>]*>([^<]*)</t>', corpo))
        else:
            val = v.group(1) if v is not None else ''
        cs[ref] = html.unescape(val).strip()
    if any(cs.values()): out.append(cs)
print(json.dumps(out))
`
  const saida = execFileSync('python3', ['-c', py, caminho], {
    encoding: 'utf-8',
    maxBuffer: 64 * 1024 * 1024,
  })
  return JSON.parse(saida) as Record<string, string>[]
}

/* ───────────────────────────── Conversões ──────────────────────────────── */

const EPOCA_EXCEL = Date.UTC(1899, 11, 30)

function iso(d: Date): string {
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(d.getUTCDate()).padStart(2, '0')
  return `${d.getUTCFullYear()}-${mm}-${dd}`
}

/**
 * Serial do Excel → ISO, com a faixa passada pelo chamador.
 *
 * A faixa é parâmetro porque as duas colunas de data precisam de limites
 * diferentes: `dataDaPlanilha()` do frontend usa piso 1990 para impedir que um
 * salário (3500) vire data, mas 5 aniversários REAIS desta planilha são dos anos
 * 80 (30652 = 02/12/1983) e o piso de 1990 os apagaria em silêncio.
 */
function doSerial(bruto: string | undefined, min: number, max: number): string | null {
  const n = Number(String(bruto ?? '').trim())
  if (!Number.isFinite(n) || n < min || n > max) return null
  return iso(new Date(EPOCA_EXCEL + Math.trunc(n) * 86_400_000))
}

/** Faixas: nascimento 1940–2010 · início/saída 2015–2030. */
const NASCIMENTO = [14611, 40178] as const
const EVENTO = [42005, 47484] as const

function deTexto(bruto: string | undefined, ordem: 'dmy' | 'mdy'): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(bruto ?? '').trim())
  if (!m) return null
  const a = Number(m[1])
  const b = Number(m[2])
  const ano = Number(m[3])
  const [dia, mes] = ordem === 'dmy' ? [a, b] : [b, a]
  const d = new Date(Date.UTC(ano, mes - 1, dia))
  if (d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) return null
  return iso(d)
}

/**
 * A data que o protótipo guarda é dd/mm/aaaa; a da planilha, serial ou m/d/aaaa.
 *
 * O PROTÓTIPO GANHA, e isso foi medido, não escolhido por gosto: em 9 das 46
 * pessoas as duas fontes divergem, e a divergência é sempre dia↔mês na planilha
 * — Jean Marlon entrou em 30/03 e a planilha diz que saiu em 04/08, o protótipo
 * em 08/04; Gustavo tem saída 02/11/2026, três meses no futuro, contra 11/02/2026.
 * Em TODOS os 9 casos a data do protótipo cai depois do início e antes de hoje, e
 * a da planilha não. Confiar na planilha gravaria 9 datas de saída erradas.
 */
function dataDeSaida(doProtótipo: string | undefined, daPlanilha: string | undefined): string | null {
  return (
    deTexto(doProtótipo, 'dmy') ??
    doSerial(daPlanilha, ...EVENTO) ??
    deTexto(daPlanilha, 'mdy')
  )
}

const MOTIVOS: Record<string, MotivoDesligamento> = {
  'a pedido do prestador': 'a_pedido_prestador',
  'a pedido da empresa': 'a_pedido_empresa',
}

/**
 * O motivo do protótipo, ou 'pendente'.
 *
 * 'pendente' é o valor que a migration 0060 abriu para exatamente este caso: a
 * planilha não tem coluna de motivo e o do protótipo só sai por exportação
 * manual do `localStorage`. Escolher 'a_pedido_empresa' ou 'a_pedido_prestador'
 * no lugar gravaria 34 motivos inventados, indistinguíveis dos 6 reais — e o
 * turnover leria isso como fato. 'pendente' aparece na aba Desligados com um
 * botão para o RH corrigir, e o cabeçalho mostra quantos faltam.
 */
function motivoCanonico(bruto: string | undefined): MotivoDesligamento {
  return MOTIVOS[String(bruto ?? '').trim().toLowerCase()] ?? 'pendente'
}

/** Nome → parte local de e-mail: 'José Fernando da S. Barros' → 'jose.fernando.da.s.barros' */
function slug(nome: string): string {
  return (
    nome
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '.')
      .replace(/^\.+|\.+$/g, '') || 'sem.nome'
  )
}

/* ────────────────────────────── A mesclagem ────────────────────────────── */

/** Colunas da planilha (aba única). */
const COL = {
  nome: 'A', funcao: 'B', setor: 'C', nascimento: 'D', contrato: 'E',
  inicio: 'F', calcado: 'G', blusa: 'H', saida: 'I',
} as const

interface Pessoa {
  nome: string
  cargo: string | null
  setor: string | null
  email: string
  emailReal: boolean
  nascimento: string | null
  inicio: string | null
  saida: string | null
  motivo: MotivoDesligamento
  obs: string | null
  valor: number | null
  calcado: string | null
  blusa: string | null
  /** Campos de ficha que só o protótipo tem (7 pessoas). */
  extra: Record<string, unknown>
}

function texto(v: unknown): string | null {
  const s = String(v ?? '').replace(/ /g, ' ').trim()
  return s === '' ? null : s
}

function juntar(): { pessoas: Pessoa[]; semSaida: Pessoa[] } {
  const linhas = lerPlanilha(exigir('PLANILHA'))
  const semente = lerSementeDoProtótipo(exigir('SISTEMA_ANTIGO'))

  // O export do localStorage é opcional na leitura, mas é ELE que traz o motivo:
  // sem ele, 37 das 43 fichas vêm com motivo vazio e a importação para.
  const caminhoLs = process.env.FICHAS_LS
  const doLs = caminhoLs
    ? (JSON.parse(readFileSync(caminhoLs, 'utf-8')) as Record<string, FichaAntiga>)
    : {}

  // A mesma mesclagem que o protótipo faz na tela: semente, LS por cima.
  const antigo = new Map<string, FichaAntiga>()
  for (const [nome, f] of Object.entries(semente)) antigo.set(chaveNome(nome), f)
  for (const [nome, f] of Object.entries(doLs)) {
    const k = chaveNome(nome)
    const base = antigo.get(k) ?? {}
    antigo.set(k, { ...base, ...f, deslig: { ...(base.deslig ?? {}), ...(f.deslig ?? {}) } })
  }

  const pessoas: Pessoa[] = []
  const semSaida: Pessoa[] = []
  const vistos = new Set<string>()

  for (const l of linhas) {
    const nome = texto(l[COL.nome])
    if (!nome || nome.toLowerCase() === 'nome') continue // cabeçalho
    const k = chaveNome(nome)
    if (vistos.has(k)) continue
    vistos.add(k)

    const a = antigo.get(k) ?? {}
    const d = a.deslig ?? {}
    const v = valorMensal(texto(l[COL.contrato]))

    // Campos de ficha que só existem no protótipo, com o nome que a tabela usa.
    const extra: Record<string, unknown> = {}
    const de = (chave: string, coluna: string) => {
      const val = texto(a[chave])
      if (val != null) extra[coluna] = val
    }
    de('email', 'email_pessoal'); de('rg', 'rg'); de('cpf', 'cpf'); de('cnpj', 'cnpj')
    de('banco', 'banco'); de('pix', 'pix'); de('celular', 'celular'); de('fixo', 'fixo')
    de('endereco', 'endereco'); de('bairro', 'bairro'); de('cep', 'cep')
    de('emergencia', 'emergencia'); de('filhos', 'familia'); de('alimentar', 'restricao_alimentar')
    de('medica', 'recomendacao_medica'); de('medicacao', 'medicacao'); de('calca', 'tam_calca')
    de('hobbys', 'hobbys'); de('indispensavel', 'indispensavel'); de('naoAdmite', 'nao_admite')
    de('genero', 'genero')

    const emailDaFicha = emailValido(texto(a.email))
    // A planilha espalha o e-mail por colunas que variam de linha para linha
    // (o arquivo foi editado à mão): vale a primeira célula que for e-mail.
    const emailDaPlanilha = emailValido(
      Object.values(l).find((c) => emailValido(c) != null),
    )
    const real = emailDaPlanilha ?? emailDaFicha

    const p: Pessoa = {
      nome,
      cargo: texto(l[COL.funcao]) ?? texto(a.funcao),
      setor: setorCanonico(texto(l[COL.setor]) ?? texto(a.setor)),
      email: real ?? `${slug(nome)}@${DOMINIO_SEM_EMAIL}`,
      emailReal: real != null,
      nascimento:
        doSerial(l[COL.nascimento], ...NASCIMENTO) ??
        deTexto(l[COL.nascimento], 'mdy') ??
        deTexto(texto(a.nasc) ?? undefined, 'dmy'),
      inicio:
        doSerial(l[COL.inicio], ...EVENTO) ??
        deTexto(l[COL.inicio], 'mdy') ??
        deTexto(texto(a.dataContrato) ?? undefined, 'dmy'),
      saida: dataDeSaida(d.data, l[COL.saida]),
      motivo: motivoCanonico(d.motivo),
      obs: texto(d.obs),
      valor: v.numero ?? (texto(a.valor) ? valorMensal(texto(a.valor)).numero : null),
      calcado: texto(l[COL.calcado]),
      blusa: texto(l[COL.blusa]),
      extra,
    }
    ;(p.saida ? pessoas : semSaida).push(p)
  }
  return { pessoas, semSaida }
}

/* ────────────────────────────── A escrita ──────────────────────────────── */

/** Cria conta banida + perfil + ficha + desligamento. `null` se o e-mail existir. */
async function importar(p: Pessoa): Promise<string | null> {
  const { data: criado, error } = await supabaseAdmin.auth.admin.createUser({
    email: p.email,
    // Senha aleatória e NUNCA divulgada: a conta nasce banida e não é um acesso.
    password: randomUUID() + randomUUID(),
    email_confirm: true,
    user_metadata: { nome: p.nome },
    ban_duration: SEM_PRAZO,
  })
  if (error) {
    if (/already|registered|exists/i.test(error.message)) return null
    throw error
  }
  const id = criado.user.id

  // O trigger handle_new_user já criou a linha; aqui completamos.
  const { error: erroPerfil } = await supabaseAdmin
    .from('profiles')
    .update({
      nome: p.nome,
      cargo: p.cargo,
      setor: p.setor,
      papel: 'colaborador',
      data_contrato: p.inicio,
    })
    .eq('id', id)
  if (erroPerfil) throw erroPerfil

  const { error: erroFicha } = await supabaseAdmin.from('fichas').upsert(
    {
      user_id: id,
      nascimento: p.nascimento,
      valor_mensal: p.valor,
      num_calcado: p.calcado,
      tam_blusa: p.blusa,
      ...p.extra,
    },
    { onConflict: 'user_id' },
  )
  if (erroFicha) throw erroFicha

  // Por último: é esta linha que move a pessoa para a aba Desligados. Se algo
  // acima falhar, a pessoa fica como ativa e o RH vê — melhor que o inverso.
  const { error: erroDeslig } = await supabaseAdmin.from('desligamentos').insert({
    user_id: id,
    motivo: p.motivo,
    data: p.saida,
    obs: p.obs,
  })
  if (erroDeslig) throw erroDeslig

  return id
}

async function main() {
  const { pessoas, semSaida } = juntar()

  // Idempotência: quem já tem perfil com o mesmo nome não entra de novo. É o
  // que faz Laine, Letícia e Luiza ficarem de fora sem lista fixa no código —
  // elas já estão no banco, já desligadas.
  const { data: perfis, error } = await supabaseAdmin.from('profiles').select('id, nome')
  if (error) throw error
  const jaExiste = new Set((perfis ?? []).map((x) => chaveNome(x.nome as string | null)))

  const novos = pessoas.filter((p) => !jaExiste.has(chaveNome(p.nome)))
  const repetidos = pessoas.filter((p) => jaExiste.has(chaveNome(p.nome)))
  const pendentes = novos.filter((p) => p.motivo === 'pendente')

  console.log(`\n${'═'.repeat(88)}`)
  console.log(APLICAR ? '  APLICANDO — vai escrever no banco' : '  DRY-RUN — nada será escrito')
  console.log(`  Banco: ${process.env.SUPABASE_URL ?? '(sem SUPABASE_URL)'}`)
  console.log(`  Motivo: ${process.env.FICHAS_LS ? 'com FICHAS_LS' : '⚠️ SEM FICHAS_LS — só a semente'}`)
  console.log('═'.repeat(88))
  console.log(`\nNa planilha:            ${pessoas.length + semSaida.length}`)
  console.log(`  já no banco (pulados): ${repetidos.length}`)
  console.log(`  sem data de saída:     ${semSaida.length}`)
  console.log(`  entram:                ${novos.length}`)

  if (repetidos.length > 0) {
    console.log('\nJá cadastrados — não toco:')
    for (const p of repetidos) console.log(`   · ${p.nome}`)
  }

  if (semSaida.length > 0) {
    console.log('\n⚠️ Sem data de saída em fonte nenhuma — `desligamentos.data` é NOT NULL,')
    console.log('   então estes NÃO entram. Complete a data e rode de novo:')
    for (const p of semSaida) console.log(`   · ${p.nome} · ${p.setor ?? 'sem setor'}`)
  }

  if (pendentes.length > 0) {
    console.log(`\n${pendentes.length} entram com motivo "pendente" — a planilha não tem essa coluna`)
    console.log('   e o motivo real do protótipo só sai por FICHAS_LS. O RH corrige pela aba')
    console.log('   Desligados, que mostra "Pendente — definir" e conta quantos faltam.')
    if (!process.env.FICHAS_LS) {
      console.log('   ⚠️ Sem FICHAS_LS: passe o export do localStorage para trazer o motivo real.')
    }
  }

  console.log(`\n${'─'.repeat(88)}`)
  console.log('QUEM ENTRA'.padEnd(36) + 'SETOR'.padEnd(18) + 'SAÍDA'.padEnd(12) + 'MOTIVO'.padEnd(20) + 'E-MAIL')
  console.log('─'.repeat(88))
  for (const p of novos) {
    console.log(
      p.nome.slice(0, 34).padEnd(36) +
        (p.setor ?? '—').slice(0, 16).padEnd(18) +
        (p.saida ?? '—').padEnd(12) +
        (p.motivo ?? '—').padEnd(20) +
        (p.emailReal ? p.email : 'fictício'),
    )
  }
  console.log('─'.repeat(88))
  console.log(`\nCom e-mail real: ${novos.filter((p) => p.emailReal).length}`)
  console.log(`Com e-mail fictício em @${DOMINIO_SEM_EMAIL}: ${novos.filter((p) => !p.emailReal).length}`)

  if (!APLICAR) {
    console.log('\nDry-run: nada foi escrito. Para valer, rode com --aplicar.\n')
    return
  }

  console.log('\nAplicando…\n')
  const criados: string[] = []
  const pulados: string[] = []
  const erros: string[] = []
  for (const p of novos) {
    try {
      const id = await importar(p)
      if (id == null) {
        pulados.push(`${p.nome} (e-mail ${p.email} já cadastrado)`)
        continue
      }
      criados.push(p.nome)
      console.log(`   ✓ ${p.nome}`)
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      erros.push(`${p.nome}: ${msg}`)
      console.log(`   ✗ ${p.nome}: ${msg}`)
    }
  }

  console.log(`\nCriados: ${criados.length}`)
  if (pulados.length > 0) {
    console.log(`Pulados: ${pulados.length}`)
    for (const s of pulados) console.log(`   - ${s}`)
  }
  if (erros.length > 0) {
    console.log(`\nErros: ${erros.length}`)
    for (const s of erros) console.log(`   ✗ ${s}`)
  }
  console.log()
}

main().catch((e) => {
  console.error('\nFalhou:', e)
  process.exit(1)
})
