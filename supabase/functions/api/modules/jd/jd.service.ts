import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { AppError } from '../../_shared/errors.ts'
import type { AuthUser } from '../../_shared/types.ts'

/**
 * Service do módulo Job Description (catálogo de descrições de cargo).
 *
 * ATENÇÃO: o client supabaseAdmin usa a service_role key e IGNORA o RLS.
 * A autorização de escrita (RH) é garantida pelo requireRole nas rotas;
 * aqui validamos a FORMA dos campos — nunca confie no frontend.
 *
 * A leitura é feita pelo frontend direto no Supabase (RLS restringe o
 * SELECT a RH/C-Level — as faixas salariais são confidenciais); criar, editar
 * e excluir passam por aqui.
 */

/** Erro de domínio com status HTTP — o controller traduz em `{ error }`. */
export class JdError extends AppError {
  constructor(status: number, message: string) {
    super(status, message)
    this.name = 'JdError'
  }
}

export type JdBody = Record<string, unknown>

interface JobDescription {
  id: string
  dept: string | null
  cargo: string
  missao: string | null
  perfil_comp: string | null
  perfil_tec: string | null
  anuncio: string | null
  metas: unknown[]
  escolaridade: unknown[]
  conhecimentos: unknown[]
  dia_a_dia: unknown[]
  ordem: number
  criado_por: string | null
  created_at: string
  updated_at: string
}

/** Campos jsonb de lista da tabela, com o rótulo usado nas mensagens de erro. */
const CAMPOS_LISTA = [
  ['metas', 'metas'],
  ['escolaridade', 'escolaridade'],
  ['conhecimentos', 'conhecimentos'],
  ['dia_a_dia', 'dia a dia'],
] as const

/** '' e undefined viram null; strings são aparadas. */
function textoOuNull(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const aparado = value.trim()
  return aparado === '' ? null : aparado
}

/** Listas jsonb: null/undefined viram []; qualquer não-array é 400. */
function normalizarLista(value: unknown, rotulo: string): unknown[] {
  if (value == null) return []
  if (Array.isArray(value)) return value
  throw new JdError(400, `O campo "${rotulo}" deve ser uma lista.`)
}

/** Ordem de exibição: inteiro ≥ 0 (aceita string numérica). 400 se inválida. */
function normalizarOrdem(value: unknown): number {
  const num = Number(value)
  if (!Number.isInteger(num) || num < 0) {
    throw new JdError(400, 'Ordem inválida. Informe um inteiro maior ou igual a zero.')
  }
  return num
}

/**
 * Body → colunas da tabela, validando apenas os campos PRESENTES no body
 * (o PUT edita parcialmente). `exigirCargo` força cargo não vazio no POST.
 */
function montarCampos(body: JdBody, exigirCargo: boolean): Record<string, unknown> {
  const campos: Record<string, unknown> = {}

  if (exigirCargo || 'cargo' in body) {
    const cargo = textoOuNull(body.cargo)
    if (!cargo) throw new JdError(400, 'Informe o nome do cargo.')
    campos.cargo = cargo
  }
  if ('dept' in body) campos.dept = textoOuNull(body.dept)
  if ('missao' in body) campos.missao = textoOuNull(body.missao)
  if ('perfil_comp' in body) campos.perfil_comp = textoOuNull(body.perfil_comp)
  if ('perfil_tec' in body) campos.perfil_tec = textoOuNull(body.perfil_tec)
  if ('anuncio' in body) campos.anuncio = textoOuNull(body.anuncio)
  for (const [campo, rotulo] of CAMPOS_LISTA) {
    if (campo in body) campos[campo] = normalizarLista(body[campo], rotulo)
  }
  if ('ordem' in body) campos.ordem = normalizarOrdem(body.ordem)

  return campos
}

/** 409 se já existir OUTRA descrição com o mesmo cargo (unique na tabela). */
async function exigirCargoLivre(cargo: string, ignorarId?: string): Promise<void> {
  let query = supabaseAdmin.from('job_descriptions').select('id').eq('cargo', cargo)
  if (ignorarId != null) query = query.neq('id', ignorarId)
  const { data, error } = await query.maybeSingle()
  if (error) throw error
  if (data) throw new JdError(409, 'Já existe uma descrição para este cargo.')
}

/** 404 se a descrição não existir. */
async function exigirExistente(id: string): Promise<void> {
  const { data, error } = await supabaseAdmin
    .from('job_descriptions')
    .select('id')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new JdError(404, 'Descrição de cargo não encontrada.')
}

/** POST /api/jd (RH) — cria uma descrição de cargo no catálogo. */
export async function criarJd(user: AuthUser, body: JdBody): Promise<JobDescription> {
  const campos = montarCampos(body, true)
  await exigirCargoLivre(campos.cargo as string)
  const { data, error } = await supabaseAdmin
    .from('job_descriptions')
    .insert({ ...campos, criado_por: user.id })
    .select('*')
    .single()
  if (error) throw error
  return data as JobDescription
}

/** PUT /api/jd/:id (RH) — edita os campos presentes no body. */
export async function editarJd(id: string, body: JdBody): Promise<JobDescription> {
  await exigirExistente(id)
  const campos = montarCampos(body, false)
  if (Object.keys(campos).length === 0) {
    throw new JdError(400, 'Informe ao menos um campo para editar.')
  }
  if (typeof campos.cargo === 'string') await exigirCargoLivre(campos.cargo, id)
  const { data, error } = await supabaseAdmin
    .from('job_descriptions')
    .update({ ...campos, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  return data as JobDescription
}

/** DELETE /api/jd/:id (RH) — remove do catálogo. */
export async function removerJd(id: string): Promise<void> {
  await exigirExistente(id)
  const { error } = await supabaseAdmin.from('job_descriptions').delete().eq('id', id)
  if (error) throw error
}
