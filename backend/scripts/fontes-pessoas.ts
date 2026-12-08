/**
 * Lê e mescla as três fontes de dados das pessoas da BRL.
 *
 * 1. `Admissão e demissão (3).xlsx` — abas "Ativos" (quem está na empresa) e
 *    "Cadastro" (o formulário de admissão completo).
 * 2. `brlrh:fichas` do localStorage do protótipo, exportado à mão.
 * 3. `fonte/fichas.json` do protótipo.
 *
 * POR QUE TRÊS FONTES, E NESSA ORDEM:
 *   A planilha é o que o RH exportou hoje. O localStorage é o protótipo como
 *   ele está sendo usado. O `fichas.json` é o arquivo do repositório do
 *   protótipo — mais antigo, mas com campos que os outros perderam.
 *
 *   Medido antes de escrever uma linha: 105 campos existem só no arquivo, 9 só
 *   no localStorage e 100 divergem entre os dois. Nenhuma fonte é "a certa".
 *   Por isso a regra é POR CAMPO: vale o primeiro valor não vazio, na ordem
 *   acima. Eleger uma fonte vencedora apagaria dado real das outras duas.
 */

import { readFileSync } from 'fs'
import { emailValido } from '../../frontend/src/shared/lib/importacao'
import { execFileSync } from 'child_process'

export interface Pessoa {
  nome: string
  cargo: string | null
  setor: string | null
  email: string | null
  /** 'AAAA-MM-DD' */
  nascimento: string | null
  dataContrato: string | null
  valorBruto: string | null
  rg: string | null
  cpf: string | null
  cnpj: string | null
  celular: string | null
  fixo: string | null
  pix: string | null
  banco: string | null
  endereco: string | null
  bairro: string | null
  cidade: string | null
  cep: string | null
  familia: string | null
  emergencia: string | null
  restricaoAlimentar: string | null
  recomendacaoMedica: string | null
  medicacao: string | null
  numCalcado: string | null
  tamBlusa: string | null
  hobbys: string | null
  indispensavel: string | null
  naoAdmite: string | null
  genero: string | null
}

/** Nome normalizado para casar as fontes: sem acento, sem caixa, sem espaço extra. */
export function chaveNome(nome: string | null | undefined): string {
  return (nome ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
}

function texto(v: unknown): string | null {
  const s = String(v ?? '').replace(/ /g, ' ').trim()
  return s === '' ? null : s
}

/**
 * Primeiro e-mail VÁLIDO entre os candidatos.
 *
 * Separado do `primeiro()` porque a coluna "Email" da planilha tem um serial de
 * data numa das linhas. Pegar "o primeiro não vazio" levaria esse lixo adiante
 * e a conta falharia lá na frente, longe da causa.
 */
function primeiroEmail(...valores: (string | null | undefined)[]): string | null {
  for (const v of valores) {
    const e = emailValido(v)
    if (e != null) return e
  }
  return null
}

/** Primeiro valor não vazio — a regra de mesclagem, num lugar só. */
function primeiro(...valores: (string | null | undefined)[]): string | null {
  for (const v of valores) {
    const t = texto(v)
    if (t != null) return t
  }
  return null
}

/* ─────────────────────────── Leitura do XLSX ───────────────────────────── */

/**
 * Lê a planilha via Python (o `zipfile` da stdlib), em vez de trazer uma
 * dependência de XLSX só para um script que roda uma vez.
 */
function lerPlanilha(caminho: string): Record<string, Record<string, string>[]> {
  const py = `
import sys, zipfile, re, html, json
z = zipfile.ZipFile(sys.argv[1])
x = z.read('xl/sharedStrings.xml').decode('utf-8')
ss = [html.unescape(''.join(re.findall(r'<t[^>]*>([^<]*)</t>', si))) for si in re.findall(r'<si>(.*?)</si>', x, re.S)]
def linhas(sheet):
    x = z.read(sheet).decode('utf-8'); out = []
    for row in re.findall(r'<row[^>]*>(.*?)</row>', x, re.S):
        cs = {}
        for m in re.finditer(r'<c r="([A-Z]+)\\d+"([^>]*)>(.*?)</c>', row, re.S):
            ref, attrs, corpo = m.group(1), m.group(2), m.group(3)
            t = re.search(r't="(\\w+)"', attrs); v = re.search(r'<v>(.*?)</v>', corpo, re.S)
            val = v.group(1) if v else ''
            if v and t and t.group(1) == 's': val = ss[int(val)]
            cs[ref] = html.unescape(val).strip()
        if any(cs.values()): out.append(cs)
    return out
print(json.dumps({'ativos': linhas('xl/worksheets/sheet1.xml'), 'cadastro': linhas('xl/worksheets/sheet3.xml')}))
`
  const saida = execFileSync('python3', ['-c', py, caminho], {
    encoding: 'utf-8',
    maxBuffer: 64 * 1024 * 1024,
  })
  return JSON.parse(saida) as Record<string, Record<string, string>[]>
}

/* ───────────────────────────── A mesclagem ─────────────────────────────── */

interface Opcoes {
  planilha: string
  localStorage: string
  fichasJson: string
}

/** Os ativos da planilha, com os campos completados pelas outras duas fontes. */
export function carregarPessoas(op: Opcoes): Pessoa[] {
  const { ativos, cadastro } = lerPlanilha(op.planilha) as {
    ativos: Record<string, string>[]
    cadastro: Record<string, string>[]
  }
  const ls = JSON.parse(readFileSync(op.localStorage, 'utf-8')) as Record<string, Record<string, string>>
  const arq = JSON.parse(readFileSync(op.fichasJson, 'utf-8')) as Record<string, Record<string, string>>

  const lsPorNome = new Map(Object.entries(ls).map(([k, v]) => [chaveNome(k), v]))
  const arqPorNome = new Map(Object.entries(arq).map(([k, v]) => [chaveNome(k), v]))

  // A aba Cadastro tem dois layouts (o formulário mudou): nome em B ou em AN.
  const cadPorNome = new Map<string, Record<string, string>>()
  for (const linha of cadastro.slice(1)) {
    const nome = linha.B || linha.AN
    if (!nome) continue
    const k = chaveNome(nome)
    if (!cadPorNome.has(k)) cadPorNome.set(k, linha)
  }

  const pessoas: Pessoa[] = []
  for (const linha of ativos.slice(1)) {
    const nome = texto(linha.A)
    if (nome == null) continue
    const k = chaveNome(nome)
    const c = cadPorNome.get(k) ?? {}
    const l = lsPorNome.get(k) ?? {}
    const a = arqPorNome.get(k) ?? {}

    // CPF/CNPJ: no localStorage o protótipo move o valor para `cpfBloq`/
    // `cnpjBloq` quando trava o campo. Sem esse fallback, 6 pessoas perderiam
    // documento na importação — conferido antes de escrever.
    const lsCpf = primeiro(l.cpf, l.cpfBloq)
    const lsCnpj = primeiro(l.cnpj, l.cnpjBloq)

    pessoas.push({
      nome,
      cargo: primeiro(linha.B, l.funcao, a.funcao, c.AC, c.AT),
      setor: primeiro(linha.C, l.setor),
      email: primeiroEmail(linha.N, c.C, c.AO, l.email, a.email),
      nascimento: null, // preenchido pelo chamador, que tem os conversores
      dataContrato: null,
      valorBruto: primeiro(l.valor, a.valor, c.AB, c.AV),
      rg: primeiro(c.E, c.AQ, l.rg, a.rg),
      cpf: primeiro(c.F, c.AR, lsCpf, a.cpf),
      cnpj: primeiro(c.G, c.AS, lsCnpj, a.cnpj),
      celular: primeiro(c.H, c.AY, l.celular, a.celular),
      fixo: primeiro(c.I, c.AZ, l.fixo, a.fixo),
      pix: primeiro(c.AF, l.pix, a.pix),
      banco: primeiro(c.AE, c.AG, c.AW, l.banco, a.banco),
      endereco: primeiro(c.J, c.BA, l.endereco, a.endereco),
      bairro: primeiro(c.AM, c.BB, l.bairro, a.bairro),
      cidade: null,
      cep: primeiro(c.AK, c.BC, l.cep, a.cep),
      familia: primeiro(c.K, l.filhos, a.filhos),
      emergencia: primeiro(c.P, c.BE, c.N, l.emergencia, a.emergencia),
      restricaoAlimentar: primeiro(c.Q, c.BF, l.alimentar, a.alimentar),
      recomendacaoMedica: primeiro(c.R, c.BG, l.medica, a.medica),
      medicacao: primeiro(c.S, c.BH, l.medicacao, a.medicacao),
      numCalcado: primeiro(linha.G, c.T, c.BI, l.calcado, a.calca),
      tamBlusa: primeiro(linha.H, c.AJ, c.BJ, l.blusa, a.blusa),
      hobbys: primeiro(c.U, c.BK, l.hobbys, a.hobbys),
      indispensavel: primeiro(c.V, c.BL, l.indispensavel, a.indispensavel),
      naoAdmite: primeiro(c.W, c.BM, l.naoAdmite, a.naoAdmite),
      genero: primeiro(l.genero, a.genero),
    })
  }
  return pessoas
}

/** As datas brutas de cada pessoa, para o chamador converter. */
export function datasBrutas(
  op: Opcoes,
): Map<string, { nascPlanilha: string; nascProto: string; contratoPlanilha: string; contratoProto: string }> {
  const { ativos } = lerPlanilha(op.planilha) as { ativos: Record<string, string>[] }
  const ls = JSON.parse(readFileSync(op.localStorage, 'utf-8')) as Record<string, Record<string, string>>
  const arq = JSON.parse(readFileSync(op.fichasJson, 'utf-8')) as Record<string, Record<string, string>>
  const lsN = new Map(Object.entries(ls).map(([k, v]) => [chaveNome(k), v]))
  const arqN = new Map(Object.entries(arq).map(([k, v]) => [chaveNome(k), v]))

  const mapa = new Map<string, { nascPlanilha: string; nascProto: string; contratoPlanilha: string; contratoProto: string }>()
  for (const linha of ativos.slice(1)) {
    const nome = texto(linha.A)
    if (nome == null) continue
    const k = chaveNome(nome)
    const l = lsN.get(k) ?? {}
    const a = arqN.get(k) ?? {}
    mapa.set(k, {
      nascPlanilha: linha.D ?? '',
      nascProto: primeiro(l.nasc, a.nasc) ?? '',
      // "Contrato" (col. E) e "Início" (col. F) — a E mistura valor e data.
      contratoPlanilha: primeiro(linha.F, linha.E) ?? '',
      contratoProto: primeiro(l.dataContrato, a.dataContrato) ?? '',
    })
  }
  return mapa
}
