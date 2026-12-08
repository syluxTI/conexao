import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { AppError } from '../../_shared/errors.ts'
import type { AuthUser } from '../../_shared/types.ts'

/**
 * Service do Kanban do RH (0116) — o quadro de controle de demandas.
 *
 * ATENÇÃO: o client supabaseAdmin usa a service_role key e IGNORA o RLS. Quem
 * chega aqui já passou por `requireRole('rh')` na rota: o quadro é "assunto
 * exclusivo do RH", sem recorte por pessoa — todo o RH vê e mexe no mesmo
 * quadro. Por isso não há checagem de papel no service.
 *
 * UM QUADRO SÓ. As colunas saem na ordem de `posicao`, com a de concluídos
 * sempre por último; os cartões, na ordem de `posicao` dentro da coluna.
 */

/** Erro de domínio com status HTTP — o controller traduz em `{ error }`. */
export class KanbanError extends AppError {
  constructor(status: number, message: string) {
    super(status, message)
    this.name = 'KanbanError'
  }
}

export type KanbanBody = Record<string, unknown>

export interface KanbanColuna {
  id: string
  nome: string
  cor: string
  posicao: number
  concluidos: boolean
  created_at: string
  updated_at: string
}

export interface KanbanCartao {
  id: string
  coluna_id: string
  titulo: string
  descricao: string | null
  vencimento: string | null
  posicao: number
  concluido_em: string | null
  criado_por: string | null
  created_at: string
  updated_at: string
}

export interface KanbanQuadro {
  colunas: KanbanColuna[]
  cartoes: KanbanCartao[]
}

/** Os mesmos tetos dos checks da 0116 — aqui para a mensagem sair em português. */
const NOME_MAX = 60
const TITULO_MAX = 200
const DESCRICAO_MAX = 2000
/** A cor de uma coluna nova quando a tela não manda nenhuma. */
const COR_PADRAO = '#2A4E8C'

/* ───────────────────────────── Validação ───────────────────────────── */

/** Texto obrigatório, aparado, com teto; 400 com o nome do campo. */
function textoObrigatorio(value: unknown, campo: string, max: number): string {
  const texto = typeof value === 'string' ? value.trim() : ''
  if (texto === '') throw new KanbanError(400, `Informe ${campo}.`)
  if (texto.length > max) {
    throw new KanbanError(400, `${campo[0].toUpperCase()}${campo.slice(1)} passa de ${max} caracteres.`)
  }
  return texto
}

/** Descrição: opcional; vazia vira null. */
function descricaoOuNull(value: unknown): string | null {
  if (value == null) return null
  if (typeof value !== 'string') throw new KanbanError(400, 'Descrição inválida.')
  const texto = value.trim()
  if (texto === '') return null
  if (texto.length > DESCRICAO_MAX) {
    throw new KanbanError(400, `A descrição passa de ${DESCRICAO_MAX} caracteres.`)
  }
  return texto
}

/**
 * Data de vencimento 'AAAA-MM-DD', ou null. Confere que a data EXISTE: '2026-02-30'
 * passa no formato e o Postgres a recusaria com 500, em vez de um 400 legível.
 */
function vencimentoOuNull(value: unknown): string | null {
  if (value == null || value === '') return null
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new KanbanError(400, 'Data de vencimento inválida. Use o formato AAAA-MM-DD.')
  }
  const [ano, mes, dia] = value.split('-').map(Number)
  const data = new Date(Date.UTC(ano, mes - 1, dia))
  if (data.getUTCFullYear() !== ano || data.getUTCMonth() !== mes - 1 || data.getUTCDate() !== dia) {
    throw new KanbanError(400, 'Data de vencimento inválida.')
  }
  return value
}

/** Cor '#RRGGBB' — o mesmo check da 0116. Vai num `style` da tela. */
function corValida(value: unknown): string {
  if (typeof value !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(value)) {
    throw new KanbanError(400, 'Cor inválida. Use o formato #RRGGBB.')
  }
  return value.toUpperCase()
}

/** Índice de destino de um cartão movido; ausente = fim da coluna. */
function indiceOuFim(value: unknown): number | null {
  if (value == null || value === '') return null
  const n = typeof value === 'number' ? value : Number(value)
  if (!Number.isInteger(n) || n < 0) throw new KanbanError(400, 'Posição inválida.')
  return n
}

function idTexto(value: unknown, campo: string): string {
  const id = typeof value === 'string' ? value.trim() : ''
  if (id === '') throw new KanbanError(400, `Escolha ${campo}.`)
  return id
}

/* ───────────────────────────── Leituras ───────────────────────────── */

async function buscarColuna(id: string): Promise<KanbanColuna> {
  const { data, error } = await supabaseAdmin
    .from('kanban_colunas')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new KanbanError(404, 'Coluna não encontrada.')
  return data as KanbanColuna
}

async function buscarCartao(id: string): Promise<KanbanCartao> {
  const { data, error } = await supabaseAdmin
    .from('kanban_cartoes')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new KanbanError(404, 'Cartão não encontrado.')
  return data as KanbanCartao
}

/** Os cartões de uma coluna, na ordem do quadro. */
async function cartoesDa(colunaId: string): Promise<KanbanCartao[]> {
  const { data, error } = await supabaseAdmin
    .from('kanban_cartoes')
    .select('*')
    .eq('coluna_id', colunaId)
    .order('posicao', { ascending: true })
    .order('created_at', { ascending: true })
  if (error) throw error
  return (data ?? []) as KanbanCartao[]
}

/**
 * GET /api/kanban — o quadro inteiro.
 *
 * A coluna de concluídos sai sempre por ÚLTIMO, seja qual for a `posicao`
 * dela: é o fim do fluxo, e uma coluna nova não pode entrar depois dela.
 */
export async function listarQuadro(): Promise<KanbanQuadro> {
  const [colunas, cartoes] = await Promise.all([
    supabaseAdmin
      .from('kanban_colunas')
      .select('*')
      .order('concluidos', { ascending: true })
      .order('posicao', { ascending: true })
      .order('created_at', { ascending: true }),
    supabaseAdmin
      .from('kanban_cartoes')
      .select('*')
      .order('posicao', { ascending: true })
      .order('created_at', { ascending: true }),
  ])
  if (colunas.error) throw colunas.error
  if (cartoes.error) throw cartoes.error
  return {
    colunas: (colunas.data ?? []) as KanbanColuna[],
    cartoes: (cartoes.data ?? []) as KanbanCartao[],
  }
}

/* ───────────────────────────── Colunas ───────────────────────────── */

/** POST /api/kanban/colunas — coluna nova, no fim (antes da de concluídos). */
export async function criarColuna(body: KanbanBody): Promise<KanbanColuna> {
  const nome = textoObrigatorio(body.nome, 'o nome da coluna', NOME_MAX)
  const cor = body.cor == null || body.cor === '' ? COR_PADRAO : corValida(body.cor)

  const { data: ultima, error: erroUltima } = await supabaseAdmin
    .from('kanban_colunas')
    .select('posicao')
    .eq('concluidos', false)
    .order('posicao', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (erroUltima) throw erroUltima

  const { data, error } = await supabaseAdmin
    .from('kanban_colunas')
    .insert({ nome, cor, posicao: ((ultima?.posicao as number | undefined) ?? -1) + 1 })
    .select('*')
    .single()
  if (error) throw error
  return data as KanbanColuna
}

/** PATCH /api/kanban/colunas/:id — renomeia e/ou troca a cor. */
export async function editarColuna(id: string, body: KanbanBody): Promise<KanbanColuna> {
  await buscarColuna(id)
  const campos: Record<string, unknown> = {}
  if (body.nome !== undefined) campos.nome = textoObrigatorio(body.nome, 'o nome da coluna', NOME_MAX)
  if (body.cor !== undefined) campos.cor = corValida(body.cor)
  if (Object.keys(campos).length === 0) throw new KanbanError(400, 'Nada para alterar nesta coluna.')

  const { data, error } = await supabaseAdmin
    .from('kanban_colunas')
    .update({ ...campos, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  return data as KanbanColuna
}

/**
 * DELETE /api/kanban/colunas/:id — a coluna e os cartões dela (cascade da 0116).
 *
 * A de concluídos não sai: é para ela que o "concluir" manda o cartão, e sem
 * ela o botão não teria destino.
 */
export async function excluirColuna(id: string): Promise<KanbanColuna> {
  const coluna = await buscarColuna(id)
  if (coluna.concluidos) {
    throw new KanbanError(
      400,
      'A coluna de concluídos não pode ser excluída: é para ela que o “concluir” manda o cartão.',
    )
  }
  const { error } = await supabaseAdmin.from('kanban_colunas').delete().eq('id', id)
  if (error) throw error
  return coluna
}

/* ───────────────────────────── Cartões ───────────────────────────── */

/**
 * Põe o cartão na coluna `destino`, na posição `indice` (null = fim), e
 * renumera a coluna de destino. A de origem fica com um buraco na numeração,
 * que não muda a ordem de ninguém.
 *
 * `concluido_em` acompanha a coluna: carimbado ao entrar na de concluídos,
 * limpo ao sair dela — o "concluído" é estar lá, e não um campo que possa
 * discordar da coluna.
 */
async function posicionar(
  cartao: KanbanCartao,
  destino: KanbanColuna,
  indice: number | null,
): Promise<KanbanCartao> {
  const outros = (await cartoesDa(destino.id)).filter((c) => c.id !== cartao.id)
  const alvo = indice == null ? outros.length : Math.min(indice, outros.length)
  const ordem = [...outros.slice(0, alvo), cartao, ...outros.slice(alvo)]

  const concluidoEm = destino.concluidos
    ? cartao.coluna_id === destino.id && cartao.concluido_em != null
      ? cartao.concluido_em
      : new Date().toISOString()
    : null

  // Só quem MUDOU de posição é regravado; o cartão movido, sempre.
  const atualizacoes = ordem
    .map((c, i) => ({ c, i }))
    .filter(({ c, i }) => c.id === cartao.id || c.posicao !== i)
    .map(({ c, i }) =>
      c.id === cartao.id
        ? supabaseAdmin
            .from('kanban_cartoes')
            .update({
              coluna_id: destino.id,
              posicao: i,
              concluido_em: concluidoEm,
              updated_at: new Date().toISOString(),
            })
            .eq('id', c.id)
            .select('*')
            .single()
        : supabaseAdmin.from('kanban_cartoes').update({ posicao: i }).eq('id', c.id).select('*').single(),
    )
  const resultados = await Promise.all(atualizacoes)
  for (const r of resultados) if (r.error) throw r.error

  const movido = resultados.find((r) => (r.data as KanbanCartao | null)?.id === cartao.id)
  return movido?.data as KanbanCartao
}

/** POST /api/kanban/cartoes — cartão novo, no fim da coluna. */
export async function criarCartao(user: AuthUser, body: KanbanBody): Promise<KanbanCartao> {
  const coluna = await buscarColuna(idTexto(body.coluna_id, 'a coluna'))
  const titulo = textoObrigatorio(body.titulo, 'o título do cartão', TITULO_MAX)
  const descricao = descricaoOuNull(body.descricao)
  const vencimento = vencimentoOuNull(body.vencimento)
  const fim = (await cartoesDa(coluna.id)).length

  const { data, error } = await supabaseAdmin
    .from('kanban_cartoes')
    .insert({
      coluna_id: coluna.id,
      titulo,
      descricao,
      vencimento,
      posicao: fim,
      concluido_em: coluna.concluidos ? new Date().toISOString() : null,
      criado_por: user.id,
    })
    .select('*')
    .single()
  if (error) throw error
  return data as KanbanCartao
}

/**
 * PATCH /api/kanban/cartoes/:id — título, descrição e vencimento; e, se vier
 * uma `coluna_id` diferente, o cartão vai para o fim dela (o "Coluna" do
 * formulário, que é como se move sem arrastar — no celular, por exemplo).
 */
export async function editarCartao(id: string, body: KanbanBody): Promise<KanbanCartao> {
  const atual = await buscarCartao(id)
  const campos: Record<string, unknown> = {}
  if (body.titulo !== undefined) {
    campos.titulo = textoObrigatorio(body.titulo, 'o título do cartão', TITULO_MAX)
  }
  if (body.descricao !== undefined) campos.descricao = descricaoOuNull(body.descricao)
  if (body.vencimento !== undefined) campos.vencimento = vencimentoOuNull(body.vencimento)
  const novaColuna =
    body.coluna_id !== undefined && body.coluna_id !== atual.coluna_id
      ? await buscarColuna(idTexto(body.coluna_id, 'a coluna'))
      : null
  if (Object.keys(campos).length === 0 && novaColuna == null) {
    throw new KanbanError(400, 'Nada para alterar neste cartão.')
  }

  let cartao = atual
  if (Object.keys(campos).length > 0) {
    const { data, error } = await supabaseAdmin
      .from('kanban_cartoes')
      .update({ ...campos, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select('*')
      .single()
    if (error) throw error
    cartao = data as KanbanCartao
  }
  return novaColuna != null ? posicionar(cartao, novaColuna, null) : cartao
}

/**
 * POST /api/kanban/cartoes/:id/mover — o arrastar e soltar: a coluna de
 * destino e a posição nela (ausente = fim).
 */
export async function moverCartao(id: string, body: KanbanBody): Promise<KanbanCartao> {
  const cartao = await buscarCartao(id)
  const destino = await buscarColuna(idTexto(body.coluna_id, 'a coluna'))
  return posicionar(cartao, destino, indiceOuFim(body.indice))
}

/**
 * POST /api/kanban/cartoes/:id/concluir — leva o cartão ao TOPO da coluna de
 * concluídos: o que acabou de ser concluído é o que se procura primeiro nela.
 */
export async function concluirCartao(id: string): Promise<KanbanCartao> {
  const cartao = await buscarCartao(id)
  const { data, error } = await supabaseAdmin
    .from('kanban_colunas')
    .select('*')
    .eq('concluidos', true)
    .maybeSingle()
  if (error) throw error
  if (!data) {
    throw new KanbanError(400, 'O quadro não tem coluna de concluídos para receber o cartão.')
  }
  const concluidos = data as KanbanColuna
  if (cartao.coluna_id === concluidos.id) return cartao
  return posicionar(cartao, concluidos, 0)
}

/** DELETE /api/kanban/cartoes/:id */
export async function excluirCartao(id: string): Promise<KanbanCartao> {
  const cartao = await buscarCartao(id)
  const { error } = await supabaseAdmin.from('kanban_cartoes').delete().eq('id', id)
  if (error) throw error
  return cartao
}
