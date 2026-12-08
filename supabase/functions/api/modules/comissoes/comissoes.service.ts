import { randomUUID } from 'node:crypto'
import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { AppError } from '../../_shared/errors.ts'
import type { ArquivoUpload } from '../../_shared/multipart.ts'
import type { AuthUser } from '../../_shared/types.ts'
import { lerLinhasDaComissao, matrizDaPlanilha } from './planilha.ts'
import type { ErroDeLinha } from './planilha.ts'

/**
 * Service do módulo Comissões (§5) — importação da planilha do Financeiro.
 *
 * ATENÇÃO: o client supabaseAdmin usa a service_role key e IGNORA o RLS.
 * A rota é `requireAcesso({ funcoes: ['financeiro'] })`, e é a única escrita
 * deste módulo.
 *
 * NÃO É UMA SOLICITAÇÃO. Ninguém pede uma comissão: o Financeiro sobe o que já
 * foi apurado. Sem prazo de 48h, sem CFO, sem status — ver o cabeçalho da 0058.
 *
 * TUDO OU NADA. Se alguma linha não casar com uma pessoa, nada é gravado e o
 * erro volta com o número da linha. A alternativa — importar as boas e listar
 * as ruins — deixaria a planilha e a folha divergindo silenciosamente, e
 * comissão que não foi paga não reclama sozinha.
 */

/** Erro de domínio com status HTTP — o controller traduz em `{ error }`. */
export class ComissoesError extends AppError {
  constructor(
    status: number,
    message: string,
    /** Erros por linha, quando o problema é a planilha e não a requisição. */
    public readonly linhas?: ErroDeLinha[],
  ) {
    super(status, message)
    this.name = 'ComissoesError'
  }
}

/** Arquivo de upload (buffer: Uint8Array) — reexporta o tipo compartilhado. */
export type { ArquivoUpload }

const BUCKET_COMPROVANTES = 'comprovantes'
const PLANILHA_MAX = 10 * 1024 * 1024

/**
 * Formatos aceitos. O `.csv` entra de graça — o mesmo leitor abre os dois — e
 * é a saída de quem exporta de outro sistema.
 *
 * A lista inclui `application/octet-stream` porque é o que alguns navegadores
 * mandam para .xlsx vindo do Drive. Recusar por mimetype ali barraria arquivo
 * legítimo; quem realmente decide é o parser, que falha se não for planilha.
 */
const MIMETYPES_PLANILHA = [
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-excel',
  'text/csv',
  'application/csv',
  'application/octet-stream',
]

const COMPETENCIA_MES_RE = /^\d{4}-(0[1-9]|1[0-2])$/
const COMPETENCIA_DIA_RE = /^\d{4}-(0[1-9]|1[0-2])-01$/

function normalizarCompetencia(value: unknown): string {
  const texto = typeof value === 'string' ? value.trim() : ''
  if (COMPETENCIA_MES_RE.test(texto)) return `${texto}-01`
  if (COMPETENCIA_DIA_RE.test(texto)) return texto
  throw new ComissoesError(
    400,
    'Competência inválida. Use AAAA-MM ou AAAA-MM-01 (1º dia do mês de referência).',
  )
}

/** Nome de arquivo seguro para a key do Storage (mesma regra do Cadastro). */
function sanitizarNomeArquivo(nome: string): string {
  const limpo = nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_{2,}/g, '_')
    .slice(-80)
  return limpo === '' ? 'planilha' : limpo
}

export interface ImportacaoComissao {
  id: string
  competencia: string
  arquivo_path: string
  arquivo_nome: string
  enviado_por: string
  total_linhas: number
  total_valor: number
  created_at: string
}

/** Uma pessoa da planilha já casada com o portal. */
interface Casada {
  linha: number
  userId: string
  valor: number
}

/**
 * Casa as linhas com pessoas do portal, por CPF ou e-mail.
 *
 * Duas fontes de identidade, porque o portal tem as duas: `fichas.cpf` (só
 * dígitos desde a 0026) e `profiles`/`fichas.email_pessoal`. Quem casar por
 * qualquer uma serve — a planilha escolhe qual coluna traz.
 *
 * Desligado NÃO casa: pagar comissão a quem saiu é um caso que precisa de
 * decisão humana (rescisão), não de uma planilha que passou batida.
 */
async function casarComPessoas(
  linhas: { linha: number; cpf: string | null; email: string | null; valor: number }[],
): Promise<{ casadas: Casada[]; erros: ErroDeLinha[] }> {
  const [fichasRes, perfisRes, desligRes] = await Promise.all([
    supabaseAdmin.from('fichas').select('user_id, cpf, cnpj, email_pessoal'),
    supabaseAdmin.from('profiles').select('id, nome'),
    supabaseAdmin.from('desligamentos').select('user_id'),
  ])
  for (const res of [fichasRes, perfisRes, desligRes]) {
    if (res.error) throw res.error
  }

  const desligados = new Set((desligRes.data ?? []).map((d) => d.user_id as string))
  const porDocumento = new Map<string, string>()
  const porEmail = new Map<string, string>()
  for (const f of (fichasRes.data ?? []) as {
    user_id: string
    cpf: string | null
    cnpj: string | null
    email_pessoal: string | null
  }[]) {
    // CPF e CNPJ na mesma tabela: o PJ costuma mandar o CNPJ na planilha, e os
    // dois são só-dígitos no banco, então não colidem.
    for (const doc of [f.cpf, f.cnpj]) {
      const digitos = (doc ?? '').replace(/\D/g, '')
      if (digitos !== '') porDocumento.set(digitos, f.user_id)
    }
    const email = (f.email_pessoal ?? '').trim().toLowerCase()
    if (email !== '') porEmail.set(email, f.user_id)
  }

  const casadas: Casada[] = []
  const erros: ErroDeLinha[] = []
  for (const l of linhas) {
    const userId =
      (l.cpf != null ? porDocumento.get(l.cpf) : undefined) ??
      (l.email != null ? porEmail.get(l.email) : undefined)

    if (userId == null) {
      const como = l.cpf != null ? `CPF ${l.cpf}` : `e-mail ${l.email}`
      erros.push({ linha: l.linha, problema: `Nenhum prestador cadastrado com ${como}.` })
      continue
    }
    if (desligados.has(userId)) {
      erros.push({
        linha: l.linha,
        problema: 'Este prestador foi desligado — a comissão dele entra no distrato, não na folha.',
      })
      continue
    }
    casadas.push({ linha: l.linha, userId, valor: l.valor })
  }
  return { casadas, erros }
}

/**
 * POST /api/comissoes/importar (função financeiro) — sobe a planilha do mês.
 *
 * A ordem importa: parse → casamento → SÓ ENTÃO grava. O arquivo só sobe ao
 * Storage depois que se sabe que a planilha inteira é boa, para não acumular
 * lixo de tentativas frustradas num bucket que ninguém limpa.
 */
export async function importarComissoes(
  user: AuthUser,
  body: Record<string, unknown>,
  file: ArquivoUpload | undefined,
): Promise<{ importacao: ImportacaoComissao; itens: number }> {
  if (!file) throw new ComissoesError(400, 'Envie a planilha no campo "planilha".')
  if (file.size === 0) {
    throw new ComissoesError(400, 'O arquivo chegou vazio. Envie a planilha de novo.')
  }
  if (file.size > PLANILHA_MAX) {
    throw new ComissoesError(400, 'Arquivo muito grande. O tamanho máximo é 10 MB.')
  }
  if (!MIMETYPES_PLANILHA.includes(file.mimetype)) {
    throw new ComissoesError(400, 'Formato inválido. Envie uma planilha .xlsx ou .csv.')
  }

  const competencia = normalizarCompetencia(body.competencia)

  let matriz
  try {
    matriz = matrizDaPlanilha(file.buffer)
  } catch {
    // O parser explode com arquivo que não é planilha (um PDF renomeado, por
    // exemplo). Vira 400 com texto útil em vez de 500 com stack do xlsx.
    throw new ComissoesError(400, 'Não consegui ler este arquivo como planilha.')
  }

  const leitura = lerLinhasDaComissao(matriz)
  if (leitura.erroGeral != null) throw new ComissoesError(400, leitura.erroGeral)

  const { casadas, erros: errosDeCasamento } = await casarComPessoas(leitura.linhas)
  const todosOsErros = [...leitura.erros, ...errosDeCasamento].sort((a, b) => a.linha - b.linha)

  if (todosOsErros.length > 0) {
    throw new ComissoesError(
      400,
      `A planilha tem ${todosOsErros.length} ${todosOsErros.length === 1 ? 'linha' : 'linhas'} com problema. Corrija e envie de novo — nada foi importado.`,
      todosOsErros,
    )
  }
  if (casadas.length === 0) {
    throw new ComissoesError(400, 'A planilha não tem nenhuma linha para importar.')
  }

  const path = `comissoes/${randomUUID()}-${sanitizarNomeArquivo(file.originalname)}`
  const { error: erroUpload } = await supabaseAdmin.storage
    .from(BUCKET_COMPROVANTES)
    .upload(path, file.buffer, { contentType: file.mimetype, upsert: false })
  if (erroUpload) throw erroUpload

  const total = casadas.reduce((soma, c) => soma + c.valor, 0)
  const { data, error } = await supabaseAdmin
    .from('comissao_importacoes')
    .insert({
      competencia,
      arquivo_path: path,
      arquivo_nome: file.originalname,
      enviado_por: user.id,
      total_linhas: casadas.length,
      total_valor: Math.round(total * 100) / 100,
    })
    .select('*')
    .single()
  if (error) throw error

  const importacao = data as ImportacaoComissao
  const { error: erroItens } = await supabaseAdmin.from('comissao_itens').insert(
    casadas.map((c) => ({
      importacao_id: importacao.id,
      user_id: c.userId,
      valor: c.valor,
      linha_planilha: c.linha,
    })),
  )
  if (erroItens) {
    // Importação sem itens é uma linha que promete valores que não existem, e
    // a folha não a enxergaria. Desfaz — o cascade da 0058 leva o que houver.
    await supabaseAdmin.from('comissao_importacoes').delete().eq('id', importacao.id)
    throw erroItens
  }

  return { importacao, itens: casadas.length }
}

/**
 * DELETE /api/comissoes/:id (função financeiro) — desfaz uma importação.
 *
 * Existe porque o §5 não previu correção e a realidade prevê: planilha do mês
 * errado, valor apurado errado, arquivo trocado. Sem isto, a única saída seria
 * lançar o contrário à mão em `folha_ajustes`, que é exatamente o lançamento
 * manual que este módulo veio eliminar.
 *
 * O cascade da 0058 leva os itens junto, e a folha volta a refletir sozinha —
 * ela é derivada a cada consulta.
 */
export async function removerImportacao(id: string): Promise<void> {
  const { data, error } = await supabaseAdmin
    .from('comissao_importacoes')
    .select('id, arquivo_path')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new ComissoesError(404, 'Importação não encontrada.')

  const { error: erroDelete } = await supabaseAdmin
    .from('comissao_importacoes')
    .delete()
    .eq('id', id)
  if (erroDelete) throw erroDelete

  // O arquivo sai depois da linha: se o Storage falhar, sobra um objeto órfão
  // no bucket — barato. Na ordem inversa, uma falha no delete da linha
  // deixaria uma importação apontando para um arquivo que não existe mais.
  await supabaseAdmin.storage.from(BUCKET_COMPROVANTES).remove([data.arquivo_path as string])
}

/** GET /api/comissoes/:id/arquivo — signed URL de 5 min da planilha original. */
export async function arquivoSignedUrl(id: string): Promise<{ url: string; nome: string }> {
  const { data, error } = await supabaseAdmin
    .from('comissao_importacoes')
    .select('arquivo_path, arquivo_nome')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new ComissoesError(404, 'Importação não encontrada.')

  const { data: signed, error: erroSigned } = await supabaseAdmin.storage
    .from(BUCKET_COMPROVANTES)
    .createSignedUrl(data.arquivo_path as string, 300)
  if (erroSigned) throw erroSigned
  return { url: signed.signedUrl, nome: data.arquivo_nome as string }
}
