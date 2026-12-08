import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { AppError } from '../../_shared/errors.ts'
import type { AuthUser } from '../../_shared/types.ts'

/**
 * Service do módulo Treinamentos (catálogo / plano de desenvolvimento).
 *
 * ATENÇÃO: o client supabaseAdmin usa a service_role key e IGNORA o RLS.
 * A autorização de escrita (líder/RH/C-Level) é garantida pelo requireRole nas
 * rotas; aqui validamos a FORMA dos campos — nunca confie no frontend.
 *
 * O catálogo é visível a todos os logados (leitura direta no Supabase, RLS
 * com select livre); criar, editar e excluir passam por aqui.
 */

/** Erro de domínio com status HTTP — o controller traduz em `{ error }`. */
export class TreinamentosError extends AppError {
  constructor(status: number, message: string) {
    super(status, message)
    this.name = 'TreinamentosError'
  }
}

export type TreinamentosBody = Record<string, unknown>

interface Treinamento {
  id: string
  nome: string
  carga: string | null
  formato: 'presencial' | 'virtual' | null
  validade: '6_meses' | '12_meses' | null
  lider_responsavel: string | null
  setor: string | null
  data: string | null
  participantes_label: string | null
  n_participantes: number | null
  objetivo: string | null
  conteudo: string | null
  criado_por: string | null
  created_at: string
}

const FORMATOS = ['presencial', 'virtual'] as const
const VALIDADES = ['6_meses', '12_meses'] as const
const DATA_RE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/

/** '' e undefined viram null; strings são aparadas. */
function textoOuNull(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const aparado = value.trim()
  return aparado === '' ? null : aparado
}

/** Formato do treinamento: null ou um dos valores permitidos. 400 se inválido. */
function normalizarFormato(value: unknown): Treinamento['formato'] {
  const texto = textoOuNull(value)
  if (texto == null) return null
  if ((FORMATOS as readonly string[]).includes(texto)) return texto as Treinamento['formato']
  throw new TreinamentosError(400, 'Formato inválido. Use "presencial" ou "virtual".')
}

/** Validade do certificado: null ou um dos valores permitidos. 400 se inválida. */
function normalizarValidade(value: unknown): Treinamento['validade'] {
  const texto = textoOuNull(value)
  if (texto == null) return null
  if ((VALIDADES as readonly string[]).includes(texto)) return texto as Treinamento['validade']
  throw new TreinamentosError(400, 'Validade inválida. Use "6_meses" ou "12_meses".')
}

/** Data do treinamento: null ou 'AAAA-MM-DD'. 400 se o formato for inválido. */
function normalizarData(value: unknown): string | null {
  const texto = textoOuNull(value)
  if (texto == null) return null
  if (DATA_RE.test(texto)) return texto
  throw new TreinamentosError(400, 'Data inválida. Use o formato AAAA-MM-DD.')
}

/** Nº de participantes: null ou inteiro ≥ 0. 400 se inválido. */
function normalizarParticipantes(value: unknown): number | null {
  if (value == null || value === '') return null
  const num = Number(value)
  if (!Number.isInteger(num) || num < 0) {
    throw new TreinamentosError(
      400,
      'Número de participantes inválido. Informe um inteiro maior ou igual a zero.',
    )
  }
  return num
}

/**
 * Body → colunas da tabela, validando apenas os campos PRESENTES no body
 * (o PUT edita parcialmente). `exigirNome` força nome não vazio no POST.
 */
function montarCampos(body: TreinamentosBody, exigirNome: boolean): Record<string, unknown> {
  const campos: Record<string, unknown> = {}

  if (exigirNome || 'nome' in body) {
    const nome = textoOuNull(body.nome)
    if (!nome) throw new TreinamentosError(400, 'Informe o nome do treinamento.')
    campos.nome = nome
  }
  if ('carga' in body) campos.carga = textoOuNull(body.carga)
  if ('formato' in body) campos.formato = normalizarFormato(body.formato)
  if ('validade' in body) campos.validade = normalizarValidade(body.validade)
  if ('lider_responsavel' in body) campos.lider_responsavel = textoOuNull(body.lider_responsavel)
  if ('setor' in body) campos.setor = textoOuNull(body.setor)
  if ('data' in body) campos.data = normalizarData(body.data)
  if ('participantes_label' in body) {
    campos.participantes_label = textoOuNull(body.participantes_label)
  }
  if ('n_participantes' in body) {
    campos.n_participantes = normalizarParticipantes(body.n_participantes)
  }
  if ('objetivo' in body) campos.objetivo = textoOuNull(body.objetivo)
  if ('conteudo' in body) campos.conteudo = textoOuNull(body.conteudo)

  return campos
}

/** 404 se o treinamento não existir. */
async function exigirExistente(id: string): Promise<void> {
  const { data, error } = await supabaseAdmin
    .from('treinamentos')
    .select('id')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new TreinamentosError(404, 'Treinamento não encontrado.')
}

/** POST /api/treinamentos (líder/RH/C-Level) — cria um treinamento no catálogo. */
export async function criarTreinamento(user: AuthUser, body: TreinamentosBody): Promise<Treinamento> {
  const campos = montarCampos(body, true)
  const { data, error } = await supabaseAdmin
    .from('treinamentos')
    .insert({ ...campos, criado_por: user.id })
    .select('*')
    .single()
  if (error) throw error
  return data as Treinamento
}

/** PUT /api/treinamentos/:id (líder/RH/C-Level) — edita os campos presentes no body. */
export async function editarTreinamento(id: string, body: TreinamentosBody): Promise<Treinamento> {
  await exigirExistente(id)
  const campos = montarCampos(body, false)
  if (Object.keys(campos).length === 0) {
    throw new TreinamentosError(400, 'Informe ao menos um campo para editar.')
  }
  const { data, error } = await supabaseAdmin
    .from('treinamentos')
    .update(campos)
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  return data as Treinamento
}

/** DELETE /api/treinamentos/:id (líder/RH/C-Level) — remove do catálogo. */
export async function removerTreinamento(id: string): Promise<void> {
  await exigirExistente(id)
  const { error } = await supabaseAdmin.from('treinamentos').delete().eq('id', id)
  if (error) throw error
}
