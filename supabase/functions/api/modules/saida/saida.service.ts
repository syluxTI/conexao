import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { AppError } from '../../_shared/errors.ts'
import type { AuthUser } from '../../_shared/types.ts'

/**
 * Service do módulo Saída (offboarding) — o processo entre o botão "Desligar" e
 * o fim: o checklist de etapas e a leitura dos equipamentos a devolver.
 *
 * ATENÇÃO: o client supabaseAdmin usa a service_role key e IGNORA o RLS. Todas
 * as escritas deste módulo passam por requireRole('rh'); as leituras do
 * frontend vão direto ao Supabase e são escopadas pelo RLS da 0079
 * (RH/C-Level + as duas funções do financeiro).
 *
 * O MODELO É COPIADO, NÃO REFERENCIADO. `abrirChecklist` grava título,
 * descrição e responsável dentro de `saida_checklist`. Editar o modelo depois
 * não reescreve saída nenhuma — ver o cabeçalho da 0079.
 */

/** Erro de domínio com status HTTP — o controller traduz em `{ error }`. */
export class SaidaError extends AppError {
  constructor(status: number, message: string) {
    super(status, message)
    this.name = 'SaidaError'
  }
}

export type SaidaBody = Record<string, unknown>

export const RESPONSAVEIS = ['rh', 'lider', 'financeiro', 'ti'] as const
export const STATUS_ITEM = ['pendente', 'concluido', 'nao_aplica'] as const

export interface ItemModelo {
  id: string
  ordem: number
  titulo: string
  descricao: string | null
  responsavel: string | null
  obrigatorio: boolean
  ativo: boolean
  created_at: string
  updated_at: string
}

export interface ItemChecklist {
  id: string
  user_id: string
  modelo_id: string | null
  ordem: number
  titulo: string
  descricao: string | null
  responsavel: string | null
  obrigatorio: boolean
  status: string
  observacao: string | null
  concluido_por: string | null
  concluido_em: string | null
  created_at: string
}

/** Um item de `equipamentos` (0109), do jeito que a saída o devolve. */
export interface Equipamento {
  id: string
  user_id: string
  descricao: string
  quantidade: number
  numero_serie: string | null
  valor: number | null
  entregue_em: string | null
  status: string
  devolvido_em: string | null
  estado_devolucao: string | null
  observacao: string | null
  registrado_por: string | null
  created_at: string
}

/** Texto aparado, ou null quando vazio/ausente. */
function textoOuNull(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const limpo = value.trim()
  return limpo === '' ? null : limpo
}

/** Valida um valor contra um vocabulário fechado, devolvendo a lista no erro. */
function daLista(value: unknown, lista: readonly string[], campo: string): string {
  const texto = textoOuNull(value)
  if (texto == null || !lista.includes(texto)) {
    throw new SaidaError(400, `${campo} inválido. Use: ${lista.join(', ')}.`)
  }
  return texto
}

/**
 * A pessoa tem linha em `desligamentos`?
 *
 * A FK da 0079 já recusaria o insert, mas um 404 em português explica o que
 * aconteceu; o erro do Postgres diria "violates foreign key constraint" na
 * tela do RH.
 */
async function exigirDesligamento(userId: string): Promise<void> {
  const { data, error } = await supabaseAdmin
    .from('desligamentos')
    .select('user_id')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw error
  if (!data) {
    throw new SaidaError(404, 'Esta pessoa não está desligada — não há saída para conduzir.')
  }
}

/* ───────────────────────────── O modelo (RH) ───────────────────────────── */

/** GET /api/saida/modelo — os itens do modelo, ativos primeiro, na ordem. */
export async function listarModelo(incluirInativos: boolean): Promise<ItemModelo[]> {
  let consulta = supabaseAdmin
    .from('saida_itens_modelo')
    .select('*')
    .order('ordem', { ascending: true })
    .order('created_at', { ascending: true })
  if (!incluirInativos) consulta = consulta.eq('ativo', true)

  const { data, error } = await consulta
  if (error) throw error
  return (data ?? []) as ItemModelo[]
}

/** Os campos do item do modelo vindos do body. `exigirTudo` no POST. */
function extrairItemModelo(body: SaidaBody, exigirTudo: boolean): Record<string, unknown> {
  const campos: Record<string, unknown> = {}

  if (exigirTudo || 'titulo' in body) {
    const titulo = textoOuNull(body.titulo)
    if (titulo == null) throw new SaidaError(400, 'A etapa precisa de um título.')
    campos.titulo = titulo
  }
  if (exigirTudo || 'descricao' in body) campos.descricao = textoOuNull(body.descricao)
  if (exigirTudo || 'responsavel' in body) {
    // Responsável é OPCIONAL — etapa sem dono declarado é legítima, e por isso
    // o null passa sem ir à `daLista`, que recusaria.
    const responsavel = textoOuNull(body.responsavel)
    campos.responsavel = responsavel == null ? null : daLista(responsavel, RESPONSAVEIS, 'Responsável')
  }
  if (exigirTudo || 'obrigatorio' in body) campos.obrigatorio = body.obrigatorio !== false
  if ('ordem' in body) {
    const ordem = Number(body.ordem)
    if (!Number.isInteger(ordem)) throw new SaidaError(400, 'A ordem precisa ser um número inteiro.')
    campos.ordem = ordem
  }
  if ('ativo' in body) campos.ativo = body.ativo !== false
  return campos
}

/** POST /api/saida/modelo (RH) — acrescenta uma etapa ao modelo. */
export async function criarItemModelo(body: SaidaBody): Promise<ItemModelo> {
  const campos = extrairItemModelo(body, true)

  const { data, error } = await supabaseAdmin
    .from('saida_itens_modelo')
    .insert(campos)
    .select('*')
    .single()
  if (error) throw error
  return data as ItemModelo
}

/** PUT /api/saida/modelo/:id (RH) — edita uma etapa do modelo. */
export async function atualizarItemModelo(id: string, body: SaidaBody): Promise<ItemModelo> {
  const campos = extrairItemModelo(body, false)
  if (Object.keys(campos).length === 0) {
    throw new SaidaError(400, 'Informe ao menos um campo para atualizar.')
  }
  campos.updated_at = new Date().toISOString()

  const { data, error } = await supabaseAdmin
    .from('saida_itens_modelo')
    .update(campos)
    .eq('id', id)
    .select('*')
    .maybeSingle()
  if (error) throw error
  if (!data) throw new SaidaError(404, 'Etapa do modelo não encontrada.')
  return data as ItemModelo
}

/**
 * DELETE /api/saida/modelo/:id (RH) — tira a etapa do modelo.
 *
 * NÃO É DELETE de verdade, e a rota mantém o verbo porque é o que a operação
 * SIGNIFICA para quem chama. Checklists já abertos referenciam esta linha por
 * `modelo_id`, e apagá-la reescreveria a procedência de saídas concluídas para
 * arrumar uma lista do presente. Ver o comentário de `ativo` na 0079.
 */
export async function desativarItemModelo(id: string): Promise<void> {
  const { data, error } = await supabaseAdmin
    .from('saida_itens_modelo')
    .update({ ativo: false, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('id')
    .maybeSingle()
  if (error) throw error
  if (!data) throw new SaidaError(404, 'Etapa do modelo não encontrada.')
}

/* ─────────────────────────── O checklist da saída ──────────────────────── */

/**
 * POST /api/saida/:userId/abrir (RH) — instancia os itens ativos do modelo.
 *
 * IDEMPOTENTE POR DUAS CAMADAS. Aqui, devolvendo o que já existe em vez de
 * inserir de novo; e no banco, pelo índice único (user_id, modelo_id) da 0079,
 * que barra a corrida de dois cliques simultâneos. A primeira dá a mensagem
 * certa ao RH; a segunda é a que garante.
 *
 * Reabrir DEPOIS de o RH editar o modelo acrescenta as etapas novas e deixa as
 * antigas como estão — é por isso que o insert filtra as que já existem em vez
 * de recriar o conjunto inteiro. Um item removido do modelo não some da saída
 * que já o continha.
 */
export async function abrirChecklist(userId: string): Promise<ItemChecklist[]> {
  await exigirDesligamento(userId)

  const modelo = await listarModelo(false)

  const { data: existentes, error: erroExistentes } = await supabaseAdmin
    .from('saida_checklist')
    .select('modelo_id')
    .eq('user_id', userId)
  if (erroExistentes) throw erroExistentes

  const jaTem = new Set((existentes ?? []).map((i) => (i as { modelo_id: string | null }).modelo_id))
  const faltando = modelo.filter((item) => !jaTem.has(item.id))

  if (faltando.length > 0) {
    const { error } = await supabaseAdmin.from('saida_checklist').insert(
      faltando.map((item) => ({
        user_id: userId,
        modelo_id: item.id,
        ordem: item.ordem,
        // As CÓPIAS. Ver o cabeçalho deste arquivo e o da 0079.
        titulo: item.titulo,
        descricao: item.descricao,
        responsavel: item.responsavel,
        obrigatorio: item.obrigatorio,
      })),
    )
    if (error) throw error
  }

  return listarChecklist(userId)
}

/** Os itens de uma saída, na ordem em que as etapas acontecem. */
export async function listarChecklist(userId: string): Promise<ItemChecklist[]> {
  const { data, error } = await supabaseAdmin
    .from('saida_checklist')
    .select('*')
    .eq('user_id', userId)
    .order('ordem', { ascending: true })
    .order('created_at', { ascending: true })
  if (error) throw error
  return (data ?? []) as ItemChecklist[]
}

/**
 * PATCH /api/saida/itens/:id (RH) — marca a etapa e registra quem conferiu.
 *
 * Voltar para 'pendente' LIMPA `concluido_por`/`concluido_em`. Sem isso a tela
 * mostraria um conferente para uma etapa que ninguém conferiu — e seria o
 * nome de quem a conferiu antes, o que é pior do que mostrar nada.
 */
export async function marcarItem(
  user: AuthUser,
  id: string,
  body: SaidaBody,
): Promise<ItemChecklist> {
  const campos: Record<string, unknown> = {}

  if ('status' in body) {
    const status = daLista(body.status, STATUS_ITEM, 'Status da etapa')
    campos.status = status
    const resolvido = status !== 'pendente'
    campos.concluido_por = resolvido ? user.id : null
    campos.concluido_em = resolvido ? new Date().toISOString() : null
  }
  if ('observacao' in body) campos.observacao = textoOuNull(body.observacao)

  if (Object.keys(campos).length === 0) {
    throw new SaidaError(400, 'Informe o status ou a observação da etapa.')
  }

  const { data, error } = await supabaseAdmin
    .from('saida_checklist')
    .update(campos)
    .eq('id', id)
    .select('*')
    .maybeSingle()
  if (error) throw error
  if (!data) throw new SaidaError(404, 'Etapa não encontrada.')
  return data as ItemChecklist
}

/**
 * POST /api/saida/:userId/itens (RH) — uma etapa avulsa, só desta saída.
 *
 * Nasce com `modelo_id` NULL: não veio de modelo nenhum, e é por isso que o
 * índice único da 0079 a ignora — acrescentar duas etapas à mão é legítimo.
 */
export async function acrescentarItem(userId: string, body: SaidaBody): Promise<ItemChecklist> {
  await exigirDesligamento(userId)

  const titulo = textoOuNull(body.titulo)
  if (titulo == null) throw new SaidaError(400, 'A etapa precisa de um título.')
  const responsavel = textoOuNull(body.responsavel)

  const { data, error } = await supabaseAdmin
    .from('saida_checklist')
    .insert({
      user_id: userId,
      modelo_id: null,
      // No fim da lista: etapa acrescentada à mão é a que se lembrou depois.
      ordem: 999,
      titulo,
      descricao: textoOuNull(body.descricao),
      responsavel: responsavel == null ? null : daLista(responsavel, RESPONSAVEIS, 'Responsável'),
      obrigatorio: body.obrigatorio !== false,
    })
    .select('*')
    .single()
  if (error) throw error
  return data as ItemChecklist
}

/* ──────────────────────────── Os equipamentos ──────────────────────────── */

/**
 * Os equipamentos da pessoa, na ordem em que foram registrados.
 *
 * Lidos de `equipamentos` (0109), a mesma tabela do Controle de equipamentos:
 * o que foi entregue na entrada e não voltou já aparece aqui, sem ninguém
 * redigitar. Escrever (acrescentar, dar baixa, excluir) é pelas rotas de
 * `/api/equipamentos` — a saída não tem mais escrita própria de equipamento.
 */
export async function listarEquipamentos(userId: string): Promise<Equipamento[]> {
  const { data, error } = await supabaseAdmin
    .from('equipamentos')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: true })
  if (error) throw error
  return (data ?? []) as Equipamento[]
}
