import { rhIrrestrito } from '../../_shared/rhIrrestrito.ts'
import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { AppError } from '../../_shared/errors.ts'
import type { AuthUser } from '../../_shared/types.ts'

/**
 * Service do módulo Plano de saúde (adesão + dependentes).
 *
 * ATENÇÃO: o client supabaseAdmin usa a service_role key e IGNORA o RLS.
 * Dado de SAÚDE é sensível (LGPD): as leituras vão pelo Supabase no frontend
 * (RLS = dono + rh/cfo); as escritas passam por aqui atrás de requireAuth,
 * e a mudança de status por requireRole('rh','cfo').
 */

/** Erro de domínio com status HTTP — o controller traduz em `{ error }`. */
export class PlanoSaudeError extends AppError {
  constructor(status: number, message: string) {
    super(status, message)
    this.name = 'PlanoSaudeError'
  }
}

export const VINCULOS = ['clt', 'pj', 'outro'] as const
export type Vinculo = (typeof VINCULOS)[number]

export const PRODUTOS = ['bronze_regional', 'prata_nacional_qc', 's750_nacional_apto', 'outro'] as const
export type Produto = (typeof PRODUTOS)[number]

export const STATUS_ADESAO = ['solicitado', 'em_cotacao', 'ativo', 'recusado', 'cancelado'] as const
export type StatusAdesao = (typeof STATUS_ADESAO)[number]

export interface Adesao {
  id: string
  user_id: string
  email: string | null
  nascimento: string | null
  celular: string | null
  vinculo: Vinculo | null
  vinculo_outro: string | null
  abertura_cnpj: string | null
  cnpj: string | null
  estado_civil: string | null
  produto: Produto | null
  produto_outro: string | null
  confirmado: boolean
  status: StatusAdesao
  status_obs: string | null
  decidido_por: string | null
  created_at: string
  updated_at: string
}

export interface Dependente {
  id: string
  adesao_id: string
  nome: string
  parentesco: string | null
  data_nascimento: string | null
  cpf: string | null
  created_at: string
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** '' e undefined viram null; strings são aparadas. */
function textoOuNull(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const aparado = value.trim()
  return aparado === '' ? null : aparado
}

/** Data opcional 'AAAA-MM-DD' (null quando ausente; 400 quando malformada). */
function dataOuNull(value: unknown, campo: string): string | null {
  const texto = textoOuNull(value)
  if (texto == null) return null
  if (!DATE_RE.test(texto)) {
    throw new PlanoSaudeError(400, `Data inválida em "${campo}". Use o formato AAAA-MM-DD.`)
  }
  return texto
}

/* ──────────────────────────────── Adesão ─────────────────────────────────── */

export interface NovaAdesao {
  email?: unknown
  nascimento?: unknown
  celular?: unknown
  vinculo?: unknown
  vinculo_outro?: unknown
  abertura_cnpj?: unknown
  cnpj?: unknown
  estado_civil?: unknown
  produto?: unknown
  produto_outro?: unknown
  confirmado?: unknown
  dependentes?: unknown
}

export interface AdesaoComDependentes {
  adesao: Adesao
  dependentes: Dependente[]
}

/**
 * POST /api/plano-saude/adesao — o PRÓPRIO colaborador manifesta interesse.
 * O user_id vem SEMPRE do usuário autenticado (nunca do body). Upsert por
 * user_id: na criação o status é 'solicitado'; na atualização o status ATUAL é
 * preservado (a decisão é do RH/C-Level). Os dependentes são substituídos.
 */
export async function salvarAdesao(user: AuthUser, input: NovaAdesao): Promise<AdesaoComDependentes> {
  const vinculo = textoOuNull(input.vinculo)
  if (vinculo != null && !(VINCULOS as readonly string[]).includes(vinculo)) {
    throw new PlanoSaudeError(400, 'Vínculo inválido. Use clt, pj ou outro.')
  }
  const vinculoOutro = textoOuNull(input.vinculo_outro)
  if (vinculo === 'outro' && vinculoOutro == null) {
    throw new PlanoSaudeError(400, 'Descreva o vínculo quando escolher "Outro".')
  }

  const produto = textoOuNull(input.produto)
  if (produto != null && !(PRODUTOS as readonly string[]).includes(produto)) {
    throw new PlanoSaudeError(400, 'Produto de interesse inválido.')
  }
  const produtoOutro = textoOuNull(input.produto_outro)
  if (produto === 'outro' && produtoOutro == null) {
    throw new PlanoSaudeError(400, 'Descreva o produto quando escolher "Outro".')
  }

  if (input.confirmado !== true) {
    throw new PlanoSaudeError(400, 'Confirme a veracidade das informações para enviar a adesão.')
  }

  const nascimento = dataOuNull(input.nascimento, 'nascimento')
  const aberturaCnpj = dataOuNull(input.abertura_cnpj, 'abertura_cnpj')

  // Dependentes: nome obrigatório; datas validadas.
  const brutos = Array.isArray(input.dependentes) ? input.dependentes : []
  const dependentes = brutos.map((d: unknown, i: number) => {
    const dep = (d ?? {}) as Record<string, unknown>
    const nome = textoOuNull(dep.nome)
    if (nome == null) {
      throw new PlanoSaudeError(400, `Informe o nome do dependente ${i + 1}.`)
    }
    return {
      nome,
      parentesco: textoOuNull(dep.parentesco),
      data_nascimento: dataOuNull(dep.data_nascimento, `data de nascimento do dependente ${i + 1}`),
      cpf: textoOuNull(dep.cpf),
    }
  })

  // Preserva o status atual em atualizações (a decisão pertence ao RH/C-Level).
  const { data: existente, error: existenteError } = await supabaseAdmin
    .from('plano_saude_adesao')
    .select('status')
    .eq('user_id', user.id)
    .maybeSingle()
  if (existenteError) throw existenteError

  const { data: adesao, error } = await supabaseAdmin
    .from('plano_saude_adesao')
    .upsert(
      {
        user_id: user.id,
        email: textoOuNull(input.email),
        nascimento,
        celular: textoOuNull(input.celular),
        vinculo,
        vinculo_outro: vinculo === 'outro' ? vinculoOutro : null,
        abertura_cnpj: aberturaCnpj,
        cnpj: textoOuNull(input.cnpj),
        estado_civil: textoOuNull(input.estado_civil),
        produto,
        produto_outro: produto === 'outro' ? produtoOutro : null,
        confirmado: true,
        status: existente?.status ?? 'solicitado',
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' },
    )
    .select('*')
    .single()
  if (error) throw error

  // Substitui os dependentes da adesão (delete + insert).
  const { error: delError } = await supabaseAdmin
    .from('plano_saude_dependente')
    .delete()
    .eq('adesao_id', adesao.id)
  if (delError) throw delError

  let novos: Dependente[] = []
  if (dependentes.length > 0) {
    const { data: inseridos, error: insError } = await supabaseAdmin
      .from('plano_saude_dependente')
      .insert(dependentes.map((d) => ({ ...d, adesao_id: adesao.id as string })))
      .select('*')
    if (insError) throw insError
    novos = (inseridos ?? []) as Dependente[]
  }

  return { adesao: adesao as Adesao, dependentes: novos }
}

async function buscarAdesao(id: string): Promise<Adesao> {
  const { data, error } = await supabaseAdmin
    .from('plano_saude_adesao')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new PlanoSaudeError(404, 'Adesão ao plano de saúde não encontrada.')
  return data as Adesao
}

/**
 * PUT /api/plano-saude/adesao/:id/status (RH/C-Level) — define a situação da
 * adesão (solicitado → em cotação → ativo/recusado/cancelado) com observação.
 */
export async function definirStatusAdesao(
  user: AuthUser,
  id: string,
  body: Record<string, unknown>,
): Promise<Adesao> {
  const status = textoOuNull(body.status)
  if (status == null || !(STATUS_ADESAO as readonly string[]).includes(status)) {
    throw new PlanoSaudeError(400, 'Status inválido para a adesão ao plano de saúde.')
  }

  await buscarAdesao(id) // 404 quando não existe

  const { data, error } = await supabaseAdmin
    .from('plano_saude_adesao')
    .update({
      status,
      status_obs: textoOuNull(body.status_obs),
      decidido_por: user.id,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  return data as Adesao
}

/**
 * DELETE /api/plano-saude/adesao/:id — o dono cancela a própria adesão ou o
 * RH/C-Level remove qualquer uma. Dependentes caem em cascata (FK on delete cascade).
 */
export async function removerAdesao(user: AuthUser, id: string): Promise<void> {
  const adesao = await buscarAdesao(id)
  const ehGestao = user.papel === 'rh' || user.papel === 'cfo'
  if (adesao.user_id !== user.id && !ehGestao) {
    if (!rhIrrestrito(user)) {
      throw new PlanoSaudeError(403, 'Você não pode remover a adesão de outra pessoa.')
    }
  }

  const { error } = await supabaseAdmin.from('plano_saude_adesao').delete().eq('id', id)
  if (error) throw error
}
