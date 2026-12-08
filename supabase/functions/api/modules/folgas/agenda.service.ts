import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import type { AuthUser } from '../../_shared/types.ts'
import { FolgasError } from './folgas.service.ts'

/**
 * Agenda do mapa do time — os eventos que o RH mantém pela tela.
 *
 * A LEITURA NÃO PASSA POR AQUI: o frontend lê `agenda_eventos` direto do
 * Supabase com a anon key, e a policy de select libera todo autenticado. Só a
 * ESCRITA vem ao backend, porque a tabela não tem policy de insert/delete —
 * quem escreve é a service_role, depois de a rota conferir `requireRole('rh')`.
 *
 * Deixar a autorização na rota, e não numa policy, é a forma do projeto: o papel
 * mora em `profiles`, e uma policy que precise consultá-lo dispararia a RLS de
 * `profiles` (ver o comentário da migration 0001).
 */

export const TIPOS_AGENDA = ['marca', 'contexto', 'rh_day'] as const
export type TipoAgenda = (typeof TIPOS_AGENDA)[number]

const DATA_RE = /^\d{4}-\d{2}-\d{2}$/
/** Hex de 6 dígitos. `#fff` fica de fora: o `textoSobre` da tela exige 6. */
const COR_RE = /^#[0-9a-fA-F]{6}$/

/** Limite de texto: o chip do calendário não comporta um parágrafo. */
const MAX_TITULO = 80
/**
 * Emoji cabe em poucos code points, mas alguns são compostos — 🏖️ é base +
 * seletor de variação, e uma família chega a 11. O teto generoso aceita esses e
 * ainda barra alguém mandando um texto inteiro pelo campo.
 */
const MAX_EMOJI = 16

export interface EventoAgenda {
  id: string
  data: string
  tipo: TipoAgenda
  titulo: string
  cor: string
  emoji: string
}

function texto(valor: unknown, limite: number): string | null {
  if (typeof valor !== 'string') return null
  const aparado = valor.trim().slice(0, limite)
  return aparado === '' ? null : aparado
}

/** Os campos gravaveis de um evento, já conferidos. */
type CamposDoEvento = Omit<EventoAgenda, 'id'>

/**
 * Confere o corpo e devolve os campos prontos para gravar.
 *
 * A validação é repetida aqui e não só na tela porque a rota aceita qualquer
 * corpo: sem isto, um POST à mão gravaria um evento sem título, que vira um
 * chip vazio no calendário de todo mundo.
 *
 * É UMA FUNÇÃO SÓ para criar e editar de propósito. Com a validação copiada nas
 * duas, o PATCH poderia aceitar o que o POST recusa — e seria o caminho curto
 * para um evento sem título, criado válido e esvaziado por uma edição.
 */
function conferirEvento(body: Record<string, unknown>): CamposDoEvento {
  const data = texto(body.data, 10)
  if (data == null || !DATA_RE.test(data)) {
    throw new FolgasError(400, 'Data inválida. Use o formato AAAA-MM-DD.')
  }

  const tipo = texto(body.tipo, 20)
  if (tipo == null || !(TIPOS_AGENDA as readonly string[]).includes(tipo)) {
    throw new FolgasError(400, 'Tipo inválido. Use marca, contexto ou rh_day.')
  }

  const titulo = texto(body.titulo, MAX_TITULO)
  if (titulo == null) throw new FolgasError(400, 'Informe o título do evento.')

  // A cor vira estilo inline no chip do calendário. Sem esta checagem, um valor
  // como `red; content: url(...)` entraria na folha de estilo de todo mundo —
  // por isso hex estrito, e não "qualquer string não vazia".
  const cor = texto(body.cor, 7)
  if (cor == null || !COR_RE.test(cor)) {
    throw new FolgasError(400, 'Cor inválida. Use hexadecimal, como #C0392B.')
  }

  // O emoji é conferido pelo TAMANHO, não por lista fechada: a tela oferece os
  // do original, mas prender o banco a essa lista faria qualquer emoji novo
  // exigir deploy — o oposto do motivo desta tabela existir.
  const emoji = texto(body.emoji, MAX_EMOJI) ?? '✦'

  return { data, tipo: tipo as TipoAgenda, titulo, cor, emoji }
}

/** POST /api/folgas/agenda (RH) — cria um evento. */
export async function criarEvento(
  user: AuthUser,
  body: Record<string, unknown>,
): Promise<EventoAgenda> {
  const campos = conferirEvento(body)

  const { data: criado, error } = await supabaseAdmin
    .from('agenda_eventos')
    .insert({ ...campos, criado_por: user.id })
    .select('id, data, tipo, titulo, cor, emoji')
    .single()
  if (error) throw error
  return criado as unknown as EventoAgenda
}

/**
 * PATCH /api/folgas/agenda/:id (RH) — edita um evento que já existe.
 *
 * Substitui os cinco campos, inclusive a DATA: corrigir o dia de um evento é
 * justamente o erro mais comum ("Salus é dia 15, não 14"), e sem isso a
 * correção seria apagar e redigitar nome, tipo, cor e emoji.
 *
 * `criado_por` NÃO é reescrito. Ele é rastro de quem lançou o evento, não de
 * quem o mexeu por último — sobrescrever perderia a única informação que a
 * tabela guarda sobre a origem da linha.
 */
export async function atualizarEvento(
  id: string,
  body: Record<string, unknown>,
): Promise<EventoAgenda> {
  const campos = conferirEvento(body)

  const { data, error } = await supabaseAdmin
    .from('agenda_eventos')
    .update(campos)
    .eq('id', id)
    .select('id, data, tipo, titulo, cor, emoji')
  if (error) throw error
  const [atualizado] = (data ?? []) as unknown as EventoAgenda[]
  // `.single()` devolveria erro do PostgREST aqui, com mensagem de biblioteca.
  // Esta checagem existe para a tela receber a frase certa quando o evento foi
  // removido por outra pessoa enquanto este RH tinha o pop-up aberto.
  if (atualizado == null) {
    throw new FolgasError(404, 'Este evento não existe mais na agenda.')
  }
  return atualizado
}

/**
 * DELETE /api/folgas/agenda/:id (RH) — remove um evento.
 *
 * Devolve JSON, e não 204: o `apiFetch` do frontend faz `res.json()` em toda
 * resposta, e um corpo vazio estoura com "Unexpected end of JSON input" DEPOIS
 * de a linha já ter sido apagada — o pior desfecho possível, porque a tela
 * mostra erro numa operação que deu certo.
 */
export async function removerEvento(id: string): Promise<{ ok: true }> {
  const { data, error } = await supabaseAdmin
    .from('agenda_eventos')
    .delete()
    .eq('id', id)
    .select('id')
  if (error) throw error
  if ((data ?? []).length === 0) {
    throw new FolgasError(404, 'Este evento não existe mais na agenda.')
  }
  return { ok: true }
}

/* ───────────────────── Aniversário fora do mapa (0126) ─────────────────── */

/**
 * POST /api/folgas/aniversario/:id/ocultar (RH) — tira um aniversário do mapa.
 *
 * O aniversário é DERIVADO de `fichas.nascimento` (ver `aniversarios_visiveis`,
 * 0034): não há linha de evento para apagar. Ocultar é uma linha em
 * `agenda_aniversarios_ocultos`, e NÃO toca na ficha — limpar a data de
 * nascimento para limpar o calendário destruiria cadastro por aparência.
 *
 * `upsert` com `ignoreDuplicates`, e não `insert`: a chave é o `user_id`, então
 * ocultar duas vezes (dois cliques, duas abas) é a mesma linha. Sem isto o
 * segundo clique devolveria erro de chave duplicada numa operação idempotente.
 */
export async function ocultarAniversario(
  user: AuthUser,
  userId: string,
): Promise<{ ok: true }> {
  const { error } = await supabaseAdmin
    .from('agenda_aniversarios_ocultos')
    .upsert({ user_id: userId, oculto_por: user.id }, { onConflict: 'user_id', ignoreDuplicates: true })
  if (error) throw error
  return { ok: true }
}

/**
 * DELETE /api/folgas/aniversario/:id/ocultar (RH) — devolve o aniversário ao mapa.
 *
 * Não reclama se a linha já não existe: o resultado pedido ("este aniversário
 * aparece no mapa") é o mesmo nos dois casos, e um 404 aqui só confundiria quem
 * clicou duas vezes.
 */
export async function mostrarAniversario(userId: string): Promise<{ ok: true }> {
  const { error } = await supabaseAdmin
    .from('agenda_aniversarios_ocultos')
    .delete()
    .eq('user_id', userId)
  if (error) throw error
  return { ok: true }
}
