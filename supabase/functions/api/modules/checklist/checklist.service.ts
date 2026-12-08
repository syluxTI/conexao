import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { AppError } from '../../_shared/errors.ts'
import type { AuthUser } from '../../_shared/types.ts'

/**
 * Service dos Checklists do RH (0121) — checklists operacionais, como os de
 * admissão e demissão.
 *
 * ATENÇÃO: o client supabaseAdmin usa a service_role key e IGNORA o RLS. Quem
 * chega aqui já passou por `requireRole('rh')` na rota: é "assunto exclusivo do
 * RH", sem recorte por pessoa — todo o RH vê e marca todos os checklists. Por
 * isso não há checagem de papel no service.
 *
 * O RESPONSÁVEL de cada checklist é uma pessoa do RH (papel `rh`), trocável a
 * qualquer momento. Marcar um item guarda quem marcou e quando — inclusive o
 * nome, para o histórico sobreviver à exclusão da conta.
 */

/** Erro de domínio com status HTTP — o controller traduz em `{ error }`. */
export class ChecklistError extends AppError {
  constructor(status: number, message: string) {
    super(status, message)
    this.name = 'ChecklistError'
  }
}

export type ChecklistBody = Record<string, unknown>

/**
 * Os ícones que um item pode ter — os mesmos de `ICONES_DO_ITEM` na tela. O
 * nome vai num componente, nunca em HTML; ícone desconhecido vira 'check'.
 */
export const ICONES = [
  'check',
  'mail',
  'pencil',
  'user',
  'users',
  'user-minus',
  'heart',
  'file',
  'table',
  'monitor',
  'download',
  'signature',
  'key',
  'calendar',
  'link',
  'laptop',
  'wallet',
  'archive',
  'phone',
] as const

export interface ChecklistItem {
  id: string
  checklist_id: string
  posicao: number
  texto: string
  icone: string
  feito_em: string | null
  feito_por: string | null
  feito_por_nome: string | null
  created_at: string
}

export interface Checklist {
  id: string
  titulo: string
  modelo: string | null
  responsavel_id: string | null
  responsavel_nome: string | null
  posicao: number
  criado_por: string | null
  created_at: string
  updated_at: string
  itens: ChecklistItem[]
}

export interface ItemDeModelo {
  texto: string
  icone: string
}

export interface ChecklistModelo {
  id: string
  nome: string
  itens: ItemDeModelo[]
  posicao: number
  created_at: string
  updated_at: string
}

export interface Responsavel {
  id: string
  nome: string | null
  /** Para a lista mostrar "Nome · Setor", como toda lista de pessoas do portal. */
  setor?: string | null
}

export interface PainelDeChecklists {
  checklists: Checklist[]
  modelos: ChecklistModelo[]
  /** Quem pode ser responsável: as pessoas com papel `rh`. */
  responsaveis: Responsavel[]
}

/** Os mesmos tetos dos checks da 0121 — aqui para a mensagem sair em português. */
const TITULO_MAX = 120
const TEXTO_MAX = 300
const NOME_MODELO_MAX = 80
const ITENS_MAX = 100

/** O teto do PostgREST por leitura (`max_rows` do config.toml). */
const PAGINA = 1000

/** Lê TODAS as linhas de uma consulta, de mil em mil. `consulta` precisa de ordem estável. */
async function lerTudo<T>(
  consulta: (de: number, ate: number) => PromiseLike<{ data: unknown; error: unknown }>,
): Promise<T[]> {
  const linhas: T[] = []
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await consulta(de, de + PAGINA - 1)
    if (error) throw error
    const pagina = (data ?? []) as T[]
    linhas.push(...pagina)
    if (pagina.length < PAGINA) return linhas
  }
}

/* ───────────────────────────── Validação ───────────────────────────── */

/** Texto obrigatório, aparado, com teto; 400 com o nome do campo. */
function textoObrigatorio(value: unknown, campo: string, max: number): string {
  const texto = typeof value === 'string' ? value.trim() : ''
  if (texto === '') throw new ChecklistError(400, `Informe ${campo}.`)
  if (texto.length > max) {
    throw new ChecklistError(400, `${campo[0].toUpperCase()}${campo.slice(1)} passa de ${max} caracteres.`)
  }
  return texto
}

function icone(value: unknown): string {
  if (value == null || value === '') return 'check'
  if (typeof value !== 'string' || !(ICONES as readonly string[]).includes(value)) {
    throw new ChecklistError(400, 'Ícone inválido.')
  }
  return value
}

/** O responsável: null (sem responsável) ou uma pessoa com papel `rh`. */
async function responsavelValido(value: unknown): Promise<string | null> {
  if (value == null || value === '') return null
  if (typeof value !== 'string') throw new ChecklistError(400, 'Responsável inválido.')
  const { data, error } = await supabaseAdmin.from('profiles').select('id, papel').eq('id', value).maybeSingle()
  if (error) throw error
  if (!data) throw new ChecklistError(404, 'Responsável não encontrado.')
  if (data.papel !== 'rh') throw new ChecklistError(400, 'O responsável precisa ser alguém do RH.')
  return value
}

/* ───────────────────────────── Leituras ───────────────────────────── */

async function nomesDe(ids: string[]): Promise<Map<string, string | null>> {
  const nomes = new Map<string, string | null>()
  const unicos = [...new Set(ids)]
  for (let i = 0; i < unicos.length; i += 200) {
    const { data, error } = await supabaseAdmin.from('profiles').select('id, nome').in('id', unicos.slice(i, i + 200))
    if (error) throw error
    for (const p of (data ?? []) as Responsavel[]) nomes.set(p.id, p.nome)
  }
  return nomes
}

async function buscarChecklistLinha(id: string): Promise<Omit<Checklist, 'itens' | 'responsavel_nome'>> {
  const { data, error } = await supabaseAdmin.from('checklists').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  if (!data) throw new ChecklistError(404, 'Checklist não encontrado.')
  return data as Omit<Checklist, 'itens' | 'responsavel_nome'>
}

async function itensDo(checklistId: string): Promise<ChecklistItem[]> {
  const { data, error } = await supabaseAdmin
    .from('checklist_itens')
    .select('*')
    .eq('checklist_id', checklistId)
    .order('posicao', { ascending: true })
    .order('created_at', { ascending: true })
  if (error) throw error
  return (data ?? []) as ChecklistItem[]
}

async function buscarItem(id: string): Promise<ChecklistItem> {
  const { data, error } = await supabaseAdmin.from('checklist_itens').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  if (!data) throw new ChecklistError(404, 'Item não encontrado.')
  return data as ChecklistItem
}

/** O checklist com os itens e o nome do responsável — o que a tela desenha. */
async function checklistCompleto(id: string): Promise<Checklist> {
  const [linha, itens] = await Promise.all([buscarChecklistLinha(id), itensDo(id)])
  const nomes = linha.responsavel_id ? await nomesDe([linha.responsavel_id]) : new Map()
  return { ...linha, responsavel_nome: linha.responsavel_id ? (nomes.get(linha.responsavel_id) ?? null) : null, itens }
}

/** Marca o checklist como mexido agora (a lista mostra o mais recente). */
async function tocar(checklistId: string): Promise<void> {
  const { error } = await supabaseAdmin.from('checklists').update({ updated_at: new Date().toISOString() }).eq('id', checklistId)
  if (error) throw error
}

/** GET /api/checklists — os checklists com os itens, os modelos e quem pode ser responsável. */
export async function listarPainel(): Promise<PainelDeChecklists> {
  const [checklists, itens, modelos, rh] = await Promise.all([
    lerTudo<Omit<Checklist, 'itens' | 'responsavel_nome'>>((de, ate) =>
      supabaseAdmin
        .from('checklists')
        .select('*')
        .order('posicao', { ascending: true })
        .order('created_at', { ascending: true })
        .order('id', { ascending: true })
        .range(de, ate),
    ),
    lerTudo<ChecklistItem>((de, ate) =>
      supabaseAdmin
        .from('checklist_itens')
        .select('*')
        .order('checklist_id', { ascending: true })
        .order('posicao', { ascending: true })
        .order('id', { ascending: true })
        .range(de, ate),
    ),
    supabaseAdmin.from('checklist_modelos').select('*').order('posicao', { ascending: true }).order('nome', { ascending: true }),
    supabaseAdmin.from('profiles').select('id, nome, setor').eq('papel', 'rh').order('nome', { ascending: true }),
  ])
  if (modelos.error) throw modelos.error
  if (rh.error) throw rh.error

  const responsaveis = (rh.data ?? []) as Responsavel[]
  // Responsável que deixou de ser do RH continua aparecendo com o nome no checklist
  const conhecidos = new Map(responsaveis.map((r) => [r.id, r.nome]))
  const faltando = checklists.map((c) => c.responsavel_id).filter((id): id is string => id != null && !conhecidos.has(id))
  for (const [id, nome] of await nomesDe(faltando)) conhecidos.set(id, nome)

  const porChecklist = new Map<string, ChecklistItem[]>()
  for (const item of itens) porChecklist.set(item.checklist_id, [...(porChecklist.get(item.checklist_id) ?? []), item])

  return {
    checklists: checklists.map((c) => ({
      ...c,
      responsavel_nome: c.responsavel_id ? (conhecidos.get(c.responsavel_id) ?? null) : null,
      itens: porChecklist.get(c.id) ?? [],
    })),
    modelos: (modelos.data ?? []) as ChecklistModelo[],
    responsaveis,
  }
}

/* ───────────────────────────── Checklists ───────────────────────────── */

/**
 * POST /api/checklists — checklist novo, no fim da lista. Com `modelo_id`, os
 * itens são COPIADOS do modelo: mudar o modelo depois não mexe neste checklist.
 */
export async function criarChecklist(user: AuthUser, body: ChecklistBody): Promise<Checklist> {
  const titulo = textoObrigatorio(body.titulo, 'o título do checklist', TITULO_MAX)
  const responsavelId = await responsavelValido(body.responsavel_id)

  let modelo: ChecklistModelo | null = null
  if (body.modelo_id != null && body.modelo_id !== '') {
    const { data, error } = await supabaseAdmin.from('checklist_modelos').select('*').eq('id', String(body.modelo_id)).maybeSingle()
    if (error) throw error
    if (!data) throw new ChecklistError(404, 'Modelo não encontrado.')
    modelo = data as ChecklistModelo
  }

  const { data: ultimo, error: erroUltimo } = await supabaseAdmin
    .from('checklists')
    .select('posicao')
    .order('posicao', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (erroUltimo) throw erroUltimo

  const { data: criado, error } = await supabaseAdmin
    .from('checklists')
    .insert({
      titulo,
      modelo: modelo?.nome ?? null,
      responsavel_id: responsavelId,
      posicao: ((ultimo?.posicao as number | undefined) ?? -1) + 1,
      criado_por: user.id,
    })
    .select('id')
    .single()
  if (error) throw error
  const id = (criado as { id: string }).id

  const itens = (modelo?.itens ?? []).slice(0, ITENS_MAX).filter((i) => String(i?.texto ?? '').trim())
  if (itens.length) {
    const { error: erroItens } = await supabaseAdmin.from('checklist_itens').insert(
      itens.map((i, posicao) => ({
        checklist_id: id,
        posicao,
        texto: String(i.texto).trim().slice(0, TEXTO_MAX),
        icone: (ICONES as readonly string[]).includes(i.icone) ? i.icone : 'check',
      })),
    )
    if (erroItens) {
      // Sem os itens o checklist nasceria vazio sem ninguém saber: desfaz
      await supabaseAdmin.from('checklists').delete().eq('id', id)
      throw erroItens
    }
  }
  return checklistCompleto(id)
}

/** PATCH /api/checklists/:id — título e/ou responsável (null tira o responsável). */
export async function editarChecklist(id: string, body: ChecklistBody): Promise<Checklist> {
  await buscarChecklistLinha(id)
  const campos: Record<string, unknown> = {}
  if (body.titulo !== undefined) campos.titulo = textoObrigatorio(body.titulo, 'o título do checklist', TITULO_MAX)
  if (body.responsavel_id !== undefined) campos.responsavel_id = await responsavelValido(body.responsavel_id)
  if (Object.keys(campos).length === 0) throw new ChecklistError(400, 'Nada para alterar neste checklist.')

  const { error } = await supabaseAdmin
    .from('checklists')
    .update({ ...campos, updated_at: new Date().toISOString() })
    .eq('id', id)
  if (error) throw error
  return checklistCompleto(id)
}

/** DELETE /api/checklists/:id — o checklist e os itens (cascade da 0121). */
export async function excluirChecklist(id: string): Promise<void> {
  await buscarChecklistLinha(id)
  const { error } = await supabaseAdmin.from('checklists').delete().eq('id', id)
  if (error) throw error
}

/* ───────────────────────────── Itens ───────────────────────────── */

/** POST /api/checklists/:id/itens — item novo, no fim. */
export async function adicionarItem(checklistId: string, body: ChecklistBody): Promise<Checklist> {
  await buscarChecklistLinha(checklistId)
  const texto = textoObrigatorio(body.texto, 'o texto do item', TEXTO_MAX)
  const itens = await itensDo(checklistId)
  if (itens.length >= ITENS_MAX) throw new ChecklistError(400, `Um checklist tem no máximo ${ITENS_MAX} itens.`)
  const posicao = itens.reduce((max, i) => Math.max(max, i.posicao), -1) + 1
  const { error } = await supabaseAdmin
    .from('checklist_itens')
    .insert({ checklist_id: checklistId, posicao, texto, icone: icone(body.icone) })
  if (error) throw error
  await tocar(checklistId)
  return checklistCompleto(checklistId)
}

/**
 * PATCH /api/checklists/itens/:id — texto, ícone e/ou marcação.
 *
 * `feito: true` carimba agora, quem marcou e o nome dessa pessoa; `feito: false`
 * limpa os três. Marcar de novo um item já marcado não troca quem marcou.
 */
export async function editarItem(user: AuthUser, id: string, body: ChecklistBody): Promise<Checklist> {
  const item = await buscarItem(id)
  const campos: Record<string, unknown> = {}
  if (body.texto !== undefined) campos.texto = textoObrigatorio(body.texto, 'o texto do item', TEXTO_MAX)
  if (body.icone !== undefined) campos.icone = icone(body.icone)
  if (body.feito !== undefined) {
    if (typeof body.feito !== 'boolean') throw new ChecklistError(400, 'Marcação inválida.')
    if (body.feito && item.feito_em == null) {
      const nomes = await nomesDe([user.id])
      Object.assign(campos, {
        feito_em: new Date().toISOString(),
        feito_por: user.id,
        feito_por_nome: (nomes.get(user.id) ?? user.email ?? null)?.slice(0, 120) ?? null,
      })
    } else if (!body.feito) {
      Object.assign(campos, { feito_em: null, feito_por: null, feito_por_nome: null })
    }
  }
  if (Object.keys(campos).length) {
    const { error } = await supabaseAdmin.from('checklist_itens').update(campos).eq('id', id)
    if (error) throw error
    await tocar(item.checklist_id)
  }
  return checklistCompleto(item.checklist_id)
}

/** POST /api/checklists/itens/:id/mover — `{ direcao: 'cima' | 'baixo' }`, e renumera o checklist. */
export async function moverItem(id: string, body: ChecklistBody): Promise<Checklist> {
  const item = await buscarItem(id)
  if (body.direcao !== 'cima' && body.direcao !== 'baixo') throw new ChecklistError(400, 'Direção inválida.')
  const itens = await itensDo(item.checklist_id)
  const de = itens.findIndex((i) => i.id === id)
  const para = body.direcao === 'cima' ? de - 1 : de + 1
  if (para >= 0 && para < itens.length) {
    ;[itens[de], itens[para]] = [itens[para], itens[de]]
    const resultados = await Promise.all(
      itens
        .map((i, posicao) => ({ i, posicao }))
        .filter(({ i, posicao }) => i.posicao !== posicao)
        .map(({ i, posicao }) => supabaseAdmin.from('checklist_itens').update({ posicao }).eq('id', i.id)),
    )
    for (const r of resultados) if (r.error) throw r.error
    await tocar(item.checklist_id)
  }
  return checklistCompleto(item.checklist_id)
}

/** DELETE /api/checklists/itens/:id */
export async function excluirItem(id: string): Promise<Checklist> {
  const item = await buscarItem(id)
  const { error } = await supabaseAdmin.from('checklist_itens').delete().eq('id', id)
  if (error) throw error
  await tocar(item.checklist_id)
  return checklistCompleto(item.checklist_id)
}

/* ───────────────────────────── Modelos ───────────────────────────── */

/**
 * POST /api/checklists/:id/modelo — salva os itens deste checklist como modelo.
 * Um nome que já existe ATUALIZA aquele modelo (os checklists feitos com ele
 * não mudam: eles têm cópia dos itens).
 */
export async function salvarComoModelo(checklistId: string, body: ChecklistBody): Promise<ChecklistModelo> {
  const linha = await buscarChecklistLinha(checklistId)
  const nome = textoObrigatorio(body.nome ?? linha.titulo, 'o nome do modelo', NOME_MODELO_MAX)
  const itens: ItemDeModelo[] = (await itensDo(checklistId)).map((i) => ({ texto: i.texto, icone: i.icone }))
  if (!itens.length) throw new ChecklistError(400, 'Adicione pelo menos um item antes de salvar como modelo.')

  const { data: existentes, error: erroBusca } = await supabaseAdmin.from('checklist_modelos').select('id, nome, posicao')
  if (erroBusca) throw erroBusca
  const lista = (existentes ?? []) as Pick<ChecklistModelo, 'id' | 'nome' | 'posicao'>[]
  const mesmo = lista.find((m) => m.nome.trim().toLowerCase() === nome.toLowerCase())

  const agora = new Date().toISOString()
  const { data, error } = mesmo
    ? await supabaseAdmin.from('checklist_modelos').update({ itens, updated_at: agora }).eq('id', mesmo.id).select('*').single()
    : await supabaseAdmin
        .from('checklist_modelos')
        .insert({ nome, itens, posicao: lista.reduce((max, m) => Math.max(max, m.posicao), -1) + 1 })
        .select('*')
        .single()
  if ((error as { code?: string } | null)?.code === '23505') {
    throw new ChecklistError(409, 'Outro modelo com esse nome acabou de ser salvo. Tente de novo.')
  }
  if (error) throw error
  return data as ChecklistModelo
}

/** DELETE /api/checklists/modelos/:id — os checklists feitos com ele continuam como estão. */
export async function excluirModelo(id: string): Promise<void> {
  const { data, error } = await supabaseAdmin.from('checklist_modelos').delete().eq('id', id).select('id')
  if (error) throw error
  if (!data?.length) throw new ChecklistError(404, 'Modelo não encontrado.')
}
