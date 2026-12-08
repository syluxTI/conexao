import { rhIrrestrito } from '../../_shared/rhIrrestrito.ts'
import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { AppError } from '../../_shared/errors.ts'
import type { AuthUser } from '../../_shared/types.ts'

/**
 * Service do módulo Ponto eletrônico (jornada dos colaboradores CLT).
 *
 * ATENÇÃO: o client supabaseAdmin usa a service_role key e IGNORA o RLS.
 * Quem é CLT vem de fichas.tipo_contrato = 'clt'; a jornada fica em
 * ponto_config. Desde a 0115 o próprio CLT marca o ponto (ponto_batidas, só
 * inserção) e pede ajuste (ponto_ajustes), que o RH decide; o espelho junta
 * os dois. A folha de quatro colunas (ponto_registros, 0016) só vale para o
 * dia sem batida nenhuma — o que o RH lançou antes.
 */

/** Erro de domínio com status HTTP — o controller traduz em `{ error }`. */
export class PontoError extends AppError {
  constructor(status: number, message: string) {
    super(status, message)
    this.name = 'PontoError'
  }
}

export const TIPOS_CONTRATO = ['pj', 'clt'] as const
export type TipoContrato = (typeof TIPOS_CONTRATO)[number]

export interface CltResumo {
  user_id: string
  nome: string | null
  cargo: string | null
  /** Para a lista mostrar "Nome · Setor", como toda lista de pessoas do portal. */
  setor: string | null
}

export interface PontoConfig {
  user_id: string
  horas_semana: number
  dias_trabalho: number[]
  tolerancia_min: number
  created_at: string
}

export interface PontoRegistro {
  id: string
  user_id: string
  data: string
  entrada: string | null
  saida_intervalo: string | null
  retorno: string | null
  saida: string | null
  editado_por: string | null
  updated_at: string
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
/** 'HH:MM' (ou 'HH:MM:SS', como o Postgres devolve `time`). */
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/

/** '' e undefined viram null; strings são aparadas. */
function textoOuNull(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const aparado = value.trim()
  return aparado === '' ? null : aparado
}

/** Garante que o colaborador existe em `profiles` (404 caso contrário). */
async function garantirPerfil(userId: string): Promise<void> {
  const { data, error } = await supabaseAdmin
    .from('profiles')
    .select('id')
    .eq('id', userId)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new PontoError(404, 'Colaborador não encontrado.')
}

/* ─────────────────────────────── CLTs ──────────────────────────────────── */

/**
 * GET /api/ponto/clts (RH/C-Level) — colaboradores com fichas.tipo_contrato='clt',
 * com nome/cargo vindos de `profiles`, ordenados por nome.
 */
export async function listarClts(): Promise<CltResumo[]> {
  const [fichasRes, perfisRes] = await Promise.all([
    supabaseAdmin.from('fichas').select('user_id').eq('tipo_contrato', 'clt'),
    supabaseAdmin.from('profiles').select('id, nome, cargo, setor'),
  ])
  if (fichasRes.error) throw fichasRes.error
  if (perfisRes.error) throw perfisRes.error

  const perfilPorId = new Map<string, { nome: string | null; cargo: string | null; setor: string | null }>()
  for (const p of perfisRes.data ?? []) {
    perfilPorId.set(p.id as string, {
      nome: (p.nome as string | null) ?? null,
      cargo: (p.cargo as string | null) ?? null,
      setor: (p.setor as string | null) ?? null,
    })
  }

  return (fichasRes.data ?? [])
    .map((f) => {
      const userId = f.user_id as string
      const perfil = perfilPorId.get(userId)
      return { user_id: userId, nome: perfil?.nome ?? null, cargo: perfil?.cargo ?? null, setor: perfil?.setor ?? null }
    })
    .sort((a, b) => (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR'))
}

/**
 * PUT /api/ponto/tipo-contrato (RH) — define se o colaborador é CLT ou PJ.
 * Upsert em `fichas` (a pessoa pode ainda não ter ficha cadastrada).
 */
export async function definirTipoContrato(body: Record<string, unknown>): Promise<{
  user_id: string
  tipo_contrato: TipoContrato
}> {
  const userId = textoOuNull(body.user_id)
  if (userId == null) {
    throw new PontoError(400, 'Informe o user_id do colaborador.')
  }
  const tipo = textoOuNull(body.tipo_contrato)
  if (tipo == null || !(TIPOS_CONTRATO as readonly string[]).includes(tipo)) {
    throw new PontoError(400, 'Tipo de contrato inválido. Use "clt" ou "pj".')
  }

  await garantirPerfil(userId)

  const { data, error } = await supabaseAdmin
    .from('fichas')
    .upsert({ user_id: userId, tipo_contrato: tipo }, { onConflict: 'user_id' })
    .select('user_id, tipo_contrato')
    .single()
  if (error) throw error
  return data as { user_id: string; tipo_contrato: TipoContrato }
}

/* ─────────────────────────── Config de jornada ─────────────────────────── */

/**
 * PUT /api/ponto/config (RH) — upsert da jornada contratada do CLT.
 * Apenas os campos enviados são atualizados; os demais mantêm o valor atual
 * (ou o default da tabela, na criação).
 */
export async function salvarConfig(body: Record<string, unknown>): Promise<PontoConfig> {
  const userId = textoOuNull(body.user_id)
  if (userId == null) {
    throw new PontoError(400, 'Informe o user_id do colaborador.')
  }

  const payload: Record<string, unknown> = { user_id: userId }

  if (body.horas_semana !== undefined) {
    const horas = Number(body.horas_semana)
    if (!Number.isInteger(horas) || horas < 1 || horas > 168) {
      throw new PontoError(400, 'Horas semanais inválidas. Informe um inteiro entre 1 e 168.')
    }
    payload.horas_semana = horas
  }

  if (body.dias_trabalho !== undefined) {
    const dias = body.dias_trabalho
    if (
      !Array.isArray(dias) ||
      !dias.every((d) => Number.isInteger(d) && Number(d) >= 0 && Number(d) <= 6)
    ) {
      throw new PontoError(400, 'Dias de trabalho inválidos. Use inteiros de 0 (domingo) a 6 (sábado).')
    }
    payload.dias_trabalho = dias
  }

  if (body.tolerancia_min !== undefined) {
    const tolerancia = Number(body.tolerancia_min)
    if (!Number.isInteger(tolerancia) || tolerancia < 0) {
      throw new PontoError(400, 'Tolerância inválida. Informe um inteiro maior ou igual a zero.')
    }
    payload.tolerancia_min = tolerancia
  }

  await garantirPerfil(userId)

  const { data, error } = await supabaseAdmin
    .from('ponto_config')
    .upsert(payload, { onConflict: 'user_id' })
    .select('*')
    .single()
  if (error) throw error
  return data as PontoConfig
}

/* ─────────────────────────── Registros do dia ──────────────────────────── */

/** Batidas aceitas no upsert de ponto_registros. */
const CAMPOS_BATIDA = ['entrada', 'saida_intervalo', 'retorno', 'saida'] as const

/**
 * PUT /api/ponto/registros (RH) — upsert das batidas de um colaborador × dia.
 * Cada batida enviada é gravada ('HH:MM') ou limpa (null/''); batidas ausentes
 * do body não são alteradas. Grava a auditoria (editado_por/updated_at).
 */
export async function salvarRegistro(
  user: AuthUser,
  body: Record<string, unknown>,
): Promise<PontoRegistro> {
  const userId = textoOuNull(body.user_id)
  if (userId == null) {
    throw new PontoError(400, 'Informe o user_id do colaborador.')
  }
  const data = textoOuNull(body.data)
  if (data == null || !DATE_RE.test(data)) {
    throw new PontoError(400, 'Data inválida. Use o formato AAAA-MM-DD.')
  }

  const payload: Record<string, unknown> = {
    user_id: userId,
    data,
    editado_por: user.id,
    updated_at: new Date().toISOString(),
  }

  for (const campo of CAMPOS_BATIDA) {
    if (body[campo] === undefined) continue
    const hora = textoOuNull(body[campo])
    if (hora != null && !TIME_RE.test(hora)) {
      throw new PontoError(400, `Horário inválido em "${campo}". Use o formato HH:MM.`)
    }
    payload[campo] = hora
  }

  await garantirPerfil(userId)

  const { data: registro, error } = await supabaseAdmin
    .from('ponto_registros')
    .upsert(payload, { onConflict: 'user_id,data' })
    .select('*')
    .single()
  if (error) throw error
  return registro as PontoRegistro
}

/* ──────────────── O ponto do próprio colaborador CLT (0115) ──────────────── */

/**
 * O FUSO DO PONTO. O dia e a hora da marcação saem do relógio do SERVIDOR,
 * convertidos para São Paulo — nunca do aparelho de quem bate, que pode estar
 * errado ou ser adiantado de propósito.
 */
const FUSO = 'America/Sao_Paulo'

/** Uma batida a menos disto da anterior é um toque repetido, não uma marcação. */
const INTERVALO_MINIMO_MS = 60_000

/** Quantas marcações um pedido de ajuste inclui, no máximo. */
const MAX_INCLUSOES = 12

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MES_RE = /^(\d{4})-(0[1-9]|1[0-2])$/

export const STATUS_AJUSTE = ['pendente', 'aprovado', 'recusado', 'cancelado'] as const
export type StatusAjuste = (typeof STATUS_AJUSTE)[number]

/** 'registro' = o colaborador bateu; 'ajuste' = pedido aprovado; 'legado' = folha da 0016. */
export type OrigemMarcacao = 'registro' | 'ajuste' | 'legado'

export interface MarcacaoDoDia {
  /** `ponto_batidas.id`; null na folha antiga (0016), que não tem batida. */
  id: string | null
  /** 'HH:MM', no fuso de São Paulo. */
  hora: string
  origem: OrigemMarcacao
}

export interface AjustePonto {
  id: string
  user_id: string
  nome: string | null
  data: string
  /** Marcações a incluir, 'HH:MM'. */
  incluir: string[]
  /** Batidas a desconsiderar, com o horário de cada uma. */
  desconsiderar: { id: string; hora: string | null }[]
  justificativa: string
  status: StatusAjuste
  /** O RH lançou direto no ponto da pessoa, em vez de ela pedir. */
  lancadoPeloRh: boolean
  solicitado_por_nome: string | null
  resposta: string | null
  decidido_por_nome: string | null
  decidido_em: string | null
  created_at: string
  /** Como o dia está agora — só nos pendentes, que é o que o RH compara. */
  marcacoesAtuais?: string[]
}

export interface DiaDoEspelho {
  data: string
  /** As marcações que contam, na ordem: entrada, saída, entrada, saída… */
  marcacoes: MarcacaoDoDia[]
  /** Batidas que um ajuste aprovado mandou desconsiderar. Não somem: param de contar. */
  desconsideradas: MarcacaoDoDia[]
  ajustes: AjustePonto[]
}

type Jornada = Pick<PontoConfig, 'horas_semana' | 'dias_trabalho' | 'tolerancia_min'>

interface BatidaLinha {
  id: string
  data: string
  marcado_em: string
  origem: 'registro' | 'ajuste'
}

interface AjusteLinha {
  id: string
  user_id: string
  data: string
  incluir: string[]
  desconsiderar: string[]
  justificativa: string
  status: StatusAjuste
  solicitado_por: string
  resposta: string | null
  decidido_por: string | null
  decidido_em: string | null
  created_at: string
}

const formatoDoFuso = new Intl.DateTimeFormat('en-CA', {
  timeZone: FUSO,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** 'AAAA-MM-DD' e 'HH:MM' de um instante, no fuso de São Paulo. */
function noFuso(instante: Date): { data: string; hora: string } {
  const partes = Object.fromEntries(formatoDoFuso.formatToParts(instante).map((p) => [p.type, p.value]))
  return {
    data: `${partes.year}-${partes.month}-${partes.day}`,
    hora: `${partes.hour}:${partes.minute}`,
  }
}

/** 'HH:MM:SS' do Postgres → 'HH:MM'. */
function hhmm(hora: string): string {
  return hora.slice(0, 5)
}

/** A data existe de verdade, e não só no formato? '2026-02-30' não existe. */
function dataValida(iso: string): boolean {
  if (!DATE_RE.test(iso)) return false
  const [a, m, d] = iso.split('-').map(Number)
  const dt = new Date(Date.UTC(a, m - 1, d))
  return dt.getUTCFullYear() === a && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
}

/** É CLT? A mesma regra da lista do RH: `fichas.tipo_contrato = 'clt'`. */
async function ehClt(userId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin
    .from('fichas')
    .select('tipo_contrato')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw error
  return (data?.tipo_contrato as string | undefined) === 'clt'
}

async function lerJornada(userId: string): Promise<Jornada | null> {
  const { data, error } = await supabaseAdmin
    .from('ponto_config')
    .select('horas_semana, dias_trabalho, tolerancia_min')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw error
  return (data as Jornada | null) ?? null
}

/** id → nome, em lotes de 200 (o `.in()` vai na URL). */
async function nomesDe(ids: string[]): Promise<Map<string, string | null>> {
  const nomes = new Map<string, string | null>()
  const unicos = [...new Set(ids)]
  for (let i = 0; i < unicos.length; i += 200) {
    const { data, error } = await supabaseAdmin
      .from('profiles')
      .select('id, nome')
      .in('id', unicos.slice(i, i + 200))
    if (error) throw error
    for (const p of (data ?? []) as { id: string; nome: string | null }[]) nomes.set(p.id, p.nome)
  }
  return nomes
}

/** id da batida → 'HH:MM', para mostrar o que um pedido manda desconsiderar. */
async function horasDasBatidas(ids: string[]): Promise<Map<string, string>> {
  const horas = new Map<string, string>()
  const unicos = [...new Set(ids)]
  for (let i = 0; i < unicos.length; i += 200) {
    const { data, error } = await supabaseAdmin
      .from('ponto_batidas')
      .select('id, marcado_em')
      .in('id', unicos.slice(i, i + 200))
    if (error) throw error
    for (const b of (data ?? []) as { id: string; marcado_em: string }[]) {
      horas.set(b.id, noFuso(new Date(b.marcado_em)).hora)
    }
  }
  return horas
}

/** As linhas de `ponto_ajustes` como a tela as lê: com nomes e horários. */
async function visoesDosAjustes(
  linhas: AjusteLinha[],
  horaDe?: Map<string, string>,
): Promise<AjustePonto[]> {
  const pessoas = linhas.flatMap((l) => [l.user_id, l.solicitado_por, l.decidido_por ?? l.user_id])
  const [nomes, horas] = await Promise.all([
    nomesDe(pessoas),
    horaDe ?? horasDasBatidas(linhas.flatMap((l) => l.desconsiderar)),
  ])
  return linhas.map((l) => ({
    id: l.id,
    user_id: l.user_id,
    nome: nomes.get(l.user_id) ?? null,
    data: l.data,
    incluir: (l.incluir ?? []).map(hhmm).sort(),
    desconsiderar: (l.desconsiderar ?? []).map((id) => ({ id, hora: horas.get(id) ?? null })),
    justificativa: l.justificativa,
    status: l.status,
    lancadoPeloRh: l.solicitado_por !== l.user_id,
    solicitado_por_nome: nomes.get(l.solicitado_por) ?? null,
    resposta: l.resposta,
    decidido_por_nome: l.decidido_por != null ? (nomes.get(l.decidido_por) ?? null) : null,
    decidido_em: l.decidido_em,
    created_at: l.created_at,
  }))
}

/**
 * Os dias de uma pessoa entre `inicio` e `fim` (inclusive), como o espelho os
 * mostra. Só vêm os dias que têm alguma coisa.
 *
 * A REGRA DO DIA:
 *   - tem batida (qualquer uma, até desconsiderada) → valem as batidas que
 *     nenhum ajuste aprovado desconsiderou, em ordem;
 *   - não tem → vale a folha antiga de quatro colunas (0016), se houver.
 * Um dia nunca mistura as duas fontes: o ajuste num dia da folha antiga inclui
 * o dia inteiro, e daí em diante as batidas mandam.
 */
async function lerDias(userId: string, inicio: string, fim: string): Promise<Map<string, DiaDoEspelho>> {
  const [batidas, ajustes, legado] = await Promise.all([
    supabaseAdmin
      .from('ponto_batidas')
      .select('id, data, marcado_em, origem')
      .eq('user_id', userId)
      .gte('data', inicio)
      .lte('data', fim)
      .order('marcado_em', { ascending: true })
      .order('id', { ascending: true }),
    supabaseAdmin
      .from('ponto_ajustes')
      .select('*')
      .eq('user_id', userId)
      .gte('data', inicio)
      .lte('data', fim)
      .order('created_at', { ascending: true }),
    supabaseAdmin
      .from('ponto_registros')
      .select('data, entrada, saida_intervalo, retorno, saida')
      .eq('user_id', userId)
      .gte('data', inicio)
      .lte('data', fim),
  ])
  if (batidas.error) throw batidas.error
  if (ajustes.error) throw ajustes.error
  if (legado.error) throw legado.error

  const linhasBatida = (batidas.data ?? []) as BatidaLinha[]
  const linhasAjuste = (ajustes.data ?? []) as AjusteLinha[]
  const desconsideradas = new Set(
    linhasAjuste.filter((a) => a.status === 'aprovado').flatMap((a) => a.desconsiderar ?? []),
  )
  const horaDe = new Map(linhasBatida.map((b) => [b.id, noFuso(new Date(b.marcado_em)).hora]))

  const dias = new Map<string, DiaDoEspelho>()
  const dia = (data: string): DiaDoEspelho => {
    let d = dias.get(data)
    if (d == null) {
      d = { data, marcacoes: [], desconsideradas: [], ajustes: [] }
      dias.set(data, d)
    }
    return d
  }

  for (const b of linhasBatida) {
    const m: MarcacaoDoDia = { id: b.id, hora: horaDe.get(b.id) as string, origem: b.origem }
    if (desconsideradas.has(b.id)) dia(b.data).desconsideradas.push(m)
    else dia(b.data).marcacoes.push(m)
  }

  const comBatida = new Set(linhasBatida.map((b) => b.data))
  for (const r of (legado.data ?? []) as Omit<PontoRegistro, 'id' | 'user_id' | 'editado_por' | 'updated_at'>[]) {
    if (comBatida.has(r.data)) continue
    const horas = [r.entrada, r.saida_intervalo, r.retorno, r.saida].filter((h): h is string => h != null)
    if (horas.length === 0) continue
    dia(r.data).marcacoes = horas.map((h) => ({ id: null, hora: hhmm(h), origem: 'legado' }))
  }

  for (const v of await visoesDosAjustes(linhasAjuste, horaDe)) dia(v.data).ajustes.push(v)
  return dias
}

export interface MeuPonto {
  /** Tem contrato CLT? Sem ele, o resto vem vazio e a tela explica. */
  clt: boolean
  /** O dia e a hora do servidor, no fuso de São Paulo. */
  hoje: string
  agora: string
  config: Jornada | null
  marcacoesDeHoje: MarcacaoDoDia[]
  /** A próxima marcação é de entrada ou de saída — pela quantidade das que contam. */
  proxima: 'entrada' | 'saida'
}

/** GET /api/ponto/meu (qualquer autenticado) — o dia de hoje de quem está logado. */
export async function meuPonto(user: AuthUser): Promise<MeuPonto> {
  const { data: hoje, hora } = noFuso(new Date())
  if (!(await ehClt(user.id))) {
    return { clt: false, hoje, agora: hora, config: null, marcacoesDeHoje: [], proxima: 'entrada' }
  }
  const [config, dias] = await Promise.all([lerJornada(user.id), lerDias(user.id, hoje, hoje)])
  const marcacoes = dias.get(hoje)?.marcacoes ?? []
  return {
    clt: true,
    hoje,
    agora: hora,
    config,
    marcacoesDeHoje: marcacoes,
    proxima: marcacoes.length % 2 === 0 ? 'entrada' : 'saida',
  }
}

/**
 * POST /api/ponto/bater (qualquer autenticado; o service exige CLT) — registra
 * uma marcação com o horário do servidor. Não há limite de marcações no dia:
 * elas se alternam entre entrada e saída, e quem decide qual é qual é a ordem.
 *
 * O dia e o instante saem do MESMO relógio, lido uma vez — perto da meia-noite,
 * ler duas vezes poderia gravar 23:59 no dia seguinte.
 */
export async function baterPonto(
  user: AuthUser,
): Promise<{ tipo: 'entrada' | 'saida'; hora: string; marcacoes: MarcacaoDoDia[] }> {
  if (!(await ehClt(user.id)) && !rhIrrestrito(user)) {
    throw new PontoError(
      403,
      'Só quem tem contrato CLT bate ponto. Se o seu contrato mudou, fale com o RH.',
    )
  }

  const { data: ultima, error: erroUltima } = await supabaseAdmin
    .from('ponto_batidas')
    .select('criado_em')
    .eq('user_id', user.id)
    .eq('origem', 'registro')
    .order('criado_em', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (erroUltima) throw erroUltima
  const agora = new Date()
  if (ultima != null && agora.getTime() - new Date(ultima.criado_em as string).getTime() < INTERVALO_MINIMO_MS) {
    throw new PontoError(409, 'Você acabou de registrar uma marcação. Aguarde um minuto para a próxima.')
  }

  const { data: dia, hora } = noFuso(agora)
  const { data: nova, error } = await supabaseAdmin
    .from('ponto_batidas')
    .insert({ user_id: user.id, data: dia, marcado_em: agora.toISOString(), criado_em: agora.toISOString() })
    .select('id')
    .single()
  if (error) throw error

  const marcacoes = (await lerDias(user.id, dia, dia)).get(dia)?.marcacoes ?? []
  const posicao = marcacoes.findIndex((m) => m.id === (nova as { id: string }).id)
  return { tipo: posicao % 2 === 0 ? 'entrada' : 'saida', hora, marcacoes }
}

export interface Feriado {
  data: string
  nome: string
}

export interface Espelho {
  user_id: string
  nome: string | null
  cargo: string | null
  clt: boolean
  /** 'AAAA-MM' */
  mes: string
  /** Hoje no servidor — o que separa falta de dia que ainda não chegou. */
  hoje: string
  config: Jornada | null
  dias: DiaDoEspelho[]
  feriados: Feriado[]
}

async function lerFeriados(inicio: string, fim: string): Promise<Feriado[]> {
  const { data, error } = await supabaseAdmin
    .from('ponto_feriados')
    .select('data, nome')
    .gte('data', inicio)
    .lte('data', fim)
    .order('data', { ascending: true })
  if (error) throw error
  return (data ?? []) as Feriado[]
}

/**
 * GET /api/ponto/espelho?mes=AAAA-MM[&user_id=] — o espelho do mês.
 * Sem `user_id`, o de quem está logado; o de outra pessoa, só RH e C-Level.
 */
export async function espelho(user: AuthUser, query: Record<string, unknown>): Promise<Espelho> {
  const mes = textoOuNull(query.mes)
  const casa = mes?.match(MES_RE)
  if (mes == null || casa == null) throw new PontoError(400, 'Informe o mês no formato AAAA-MM.')
  const alvo = textoOuNull(query.user_id) ?? user.id
  const podeVerOutros = rhIrrestrito(user) || user.papel === 'cfo'
  if (alvo !== user.id && !podeVerOutros) {
    throw new PontoError(403, 'Você só vê o próprio espelho de ponto.')
  }
  if (!UUID_RE.test(alvo)) throw new PontoError(404, 'Colaborador não encontrado.')

  const ultimoDia = new Date(Date.UTC(Number(casa[1]), Number(casa[2]), 0)).getUTCDate()
  const inicio = `${mes}-01`
  const fim = `${mes}-${String(ultimoDia).padStart(2, '0')}`
  const [perfil, clt, config, dias, feriados] = await Promise.all([
    supabaseAdmin.from('profiles').select('nome, cargo').eq('id', alvo).maybeSingle(),
    ehClt(alvo),
    lerJornada(alvo),
    lerDias(alvo, inicio, fim),
    lerFeriados(inicio, fim),
  ])
  if (perfil.error) throw perfil.error
  if (perfil.data == null) throw new PontoError(404, 'Colaborador não encontrado.')

  return {
    user_id: alvo,
    nome: (perfil.data as { nome: string | null }).nome,
    cargo: (perfil.data as { cargo: string | null }).cargo,
    clt,
    mes,
    hoje: noFuso(new Date()).data,
    config,
    dias: [...dias.values()].sort((a, b) => a.data.localeCompare(b.data)),
    feriados,
  }
}

/**
 * GET /api/ponto/ajustes[?status=&user_id=] — os pedidos de ajuste, do mais
 * novo para o mais antigo. RH e C-Level veem os de todos; os demais, os seus.
 * Os pendentes vêm com as marcações atuais do dia, para o RH comparar.
 */
export async function listarAjustes(
  user: AuthUser,
  query: Record<string, unknown>,
): Promise<AjustePonto[]> {
  const status = textoOuNull(query.status)
  if (status != null && !(STATUS_AJUSTE as readonly string[]).includes(status)) {
    throw new PontoError(400, 'Status de ajuste inválido.')
  }
  const veTodos = rhIrrestrito(user) || user.papel === 'cfo'
  const filtroPessoa = veTodos ? textoOuNull(query.user_id) : user.id

  let consulta = supabaseAdmin
    .from('ponto_ajustes')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200)
  if (filtroPessoa != null) consulta = consulta.eq('user_id', filtroPessoa)
  if (status != null) consulta = consulta.eq('status', status)
  const { data, error } = await consulta
  if (error) throw error

  const visoes = await visoesDosAjustes((data ?? []) as AjusteLinha[])

  const pendentesPorPessoa = new Map<string, AjustePonto[]>()
  for (const v of visoes.filter((x) => x.status === 'pendente')) {
    pendentesPorPessoa.set(v.user_id, [...(pendentesPorPessoa.get(v.user_id) ?? []), v])
  }
  await Promise.all(
    [...pendentesPorPessoa.entries()].map(async ([pessoa, pendentes]) => {
      const datas = pendentes.map((p) => p.data).sort()
      const dias = await lerDias(pessoa, datas[0], datas[datas.length - 1])
      for (const p of pendentes) p.marcacoesAtuais = (dias.get(p.data)?.marcacoes ?? []).map((m) => m.hora)
    }),
  )
  return visoes
}

/** Aprova pela função do banco (0115): inclusões e decisão numa transação só. */
async function aprovar(id: string, decididoPor: string, resposta: string | null): Promise<AjusteLinha> {
  const { data, error } = await supabaseAdmin.rpc('ponto_aprovar_ajuste', {
    p_ajuste: id,
    p_decidido_por: decididoPor,
    p_resposta: resposta,
  })
  if (error) {
    const msg = error.message ?? ''
    if (msg.includes('ajuste_inexistente')) throw new PontoError(404, 'Pedido de ajuste não encontrado.')
    if (msg.includes('ajuste_ja_decidido')) throw new PontoError(409, 'Este pedido de ajuste já foi decidido.')
    if (msg.includes('desconsiderar_invalido')) {
      throw new PontoError(409, 'Uma das marcações a desconsiderar não é deste dia. Recuse o pedido.')
    }
    throw error
  }
  return data as AjusteLinha
}

/**
 * POST /api/ponto/ajustes — pede (ou, o RH, lança) um ajuste no ponto de um dia.
 *
 * Sem `user_id`, ou com o próprio: o colaborador CLT PEDE, e o pedido fica
 * pendente até o RH decidir. Com o `user_id` de outra pessoa: só o RH, e o
 * ajuste já entra aprovado — é a correção que antes ele fazia digitando na
 * folha, agora com justificativa e sem apagar a batida original.
 *
 * `incluir`: horários 'HH:MM' que faltaram. `desconsiderar`: ids de batidas do
 * dia que não devem contar. Corrigir um horário é as duas coisas juntas.
 */
export async function solicitarAjuste(
  user: AuthUser,
  body: Record<string, unknown>,
): Promise<AjustePonto> {
  const alvo = textoOuNull(body.user_id) ?? user.id
  const lancamentoDoRh = alvo !== user.id
  if (lancamentoDoRh && !rhIrrestrito(user)) {
    throw new PontoError(403, 'Só o RH lança ajuste no ponto de outra pessoa.')
  }
  if (!lancamentoDoRh && !(await ehClt(user.id)) && !rhIrrestrito(user)) {
    throw new PontoError(403, 'Só quem tem contrato CLT pede ajuste de ponto.')
  }

  const data = textoOuNull(body.data)
  if (data == null || !dataValida(data)) {
    throw new PontoError(400, 'Data inválida. Use o formato AAAA-MM-DD.')
  }
  const { data: hoje, hora: agora } = noFuso(new Date())
  if (data > hoje) throw new PontoError(400, 'Não dá para ajustar um dia que ainda não chegou.')

  if (body.incluir != null && !Array.isArray(body.incluir)) {
    throw new PontoError(400, 'As marcações a incluir vão numa lista.')
  }
  if (body.desconsiderar != null && !Array.isArray(body.desconsiderar)) {
    throw new PontoError(400, 'As marcações a desconsiderar vão numa lista.')
  }
  const incluirBruto = ((body.incluir as unknown[] | undefined) ?? []).map((h) =>
    typeof h === 'string' ? h.trim() : '',
  )
  const invalida = incluirBruto.find((h) => !TIME_RE.test(h))
  if (invalida != null) {
    throw new PontoError(400, `Horário inválido: "${invalida}". Use o formato HH:MM.`)
  }
  const incluir = [...new Set(incluirBruto.map(hhmm))].sort()
  if (incluir.length > MAX_INCLUSOES) {
    throw new PontoError(400, `Um pedido inclui no máximo ${MAX_INCLUSOES} marcações.`)
  }
  if (data === hoje && incluir.some((h) => h > agora)) {
    throw new PontoError(400, 'Não dá para incluir uma marcação num horário que ainda não chegou.')
  }

  const desconsiderar = [
    ...new Set(((body.desconsiderar as unknown[] | undefined) ?? []).map((id) => String(id))),
  ]
  if (desconsiderar.some((id) => !UUID_RE.test(id))) {
    throw new PontoError(400, 'Marcação a desconsiderar inválida.')
  }
  if (incluir.length + desconsiderar.length === 0) {
    throw new PontoError(400, 'Diga o que ajustar: inclua uma marcação ou desconsidere alguma.')
  }

  const justificativa = textoOuNull(body.justificativa)
  if (justificativa == null || justificativa.length < 3) {
    throw new PontoError(400, 'Escreva a justificativa do ajuste.')
  }
  if (justificativa.length > 1000) {
    throw new PontoError(400, 'A justificativa passou de 1000 caracteres.')
  }

  if (lancamentoDoRh) await garantirPerfil(alvo)

  const marcacoes = (await lerDias(alvo, data, data)).get(data)?.marcacoes ?? []
  const contam = new Set(marcacoes.map((m) => m.id).filter((id): id is string => id != null))
  if (desconsiderar.some((id) => !contam.has(id))) {
    throw new PontoError(409, 'Uma das marcações a desconsiderar não está mais no dia. Atualize a página.')
  }
  // A folha antiga não fica: o ajuste num dia dela inclui o dia inteiro.
  const ficam = marcacoes
    .filter((m) => m.origem !== 'legado' && !desconsiderar.includes(m.id as string))
    .map((m) => m.hora)
  const repetida = incluir.find((h) => ficam.includes(h))
  if (repetida != null) {
    throw new PontoError(409, `Já existe uma marcação às ${repetida} neste dia.`)
  }

  const { data: linha, error } = await supabaseAdmin
    .from('ponto_ajustes')
    .insert({ user_id: alvo, data, incluir, desconsiderar, justificativa, solicitado_por: user.id })
    .select('*')
    .single()
  if ((error as { code?: string } | null)?.code === '23505') {
    throw new PontoError(
      409,
      lancamentoDoRh
        ? 'Este dia tem um pedido de ajuste pendente do colaborador. Decida o pedido antes de lançar outro ajuste.'
        : 'Você já tem um pedido de ajuste pendente para este dia. Cancele-o ou aguarde o RH.',
    )
  }
  if (error) throw error

  const final = lancamentoDoRh ? await aprovar((linha as AjusteLinha).id, user.id, null) : (linha as AjusteLinha)
  return (await visoesDosAjustes([final]))[0]
}

/** POST /api/ponto/ajustes/:id/decidir (RH) — `{ decisao: 'aprovado' | 'recusado', resposta }`. */
export async function decidirAjuste(
  user: AuthUser,
  id: string,
  body: Record<string, unknown>,
): Promise<AjustePonto> {
  if (!UUID_RE.test(id)) throw new PontoError(404, 'Pedido de ajuste não encontrado.')
  const decisao = textoOuNull(body.decisao)
  if (decisao !== 'aprovado' && decisao !== 'recusado') {
    throw new PontoError(400, 'Decida o pedido: aprovado ou recusado.')
  }
  const resposta = textoOuNull(body.resposta)
  if (resposta != null && resposta.length > 1000) {
    throw new PontoError(400, 'A resposta passou de 1000 caracteres.')
  }

  if (decisao === 'aprovado') return (await visoesDosAjustes([await aprovar(id, user.id, resposta)]))[0]

  if (resposta == null) {
    throw new PontoError(400, 'Escreva o motivo da recusa — o colaborador vai ler.')
  }
  const { data, error } = await supabaseAdmin
    .from('ponto_ajustes')
    .update({ status: 'recusado', resposta, decidido_por: user.id, decidido_em: new Date().toISOString() })
    .eq('id', id)
    .eq('status', 'pendente')
    .select('*')
    .maybeSingle()
  if (error) throw error
  if (data == null) await recusarSeNaoPendente(id, null)
  return (await visoesDosAjustes([data as AjusteLinha]))[0]
}

/** POST /api/ponto/ajustes/:id/cancelar — quem pediu desiste, enquanto está pendente. */
export async function cancelarAjuste(user: AuthUser, id: string): Promise<AjustePonto> {
  if (!UUID_RE.test(id)) throw new PontoError(404, 'Pedido de ajuste não encontrado.')
  const { data, error } = await supabaseAdmin
    .from('ponto_ajustes')
    .update({ status: 'cancelado', decidido_em: new Date().toISOString() })
    .eq('id', id)
    .eq('user_id', user.id)
    .eq('solicitado_por', user.id)
    .eq('status', 'pendente')
    .select('*')
    .maybeSingle()
  if (error) throw error
  if (data == null) await recusarSeNaoPendente(id, user.id)
  return (await visoesDosAjustes([data as AjusteLinha]))[0]
}

/** O update não pegou linha: 404 se o pedido não existe (para esta pessoa), 409 se já saiu de pendente. */
async function recusarSeNaoPendente(id: string, dono: string | null): Promise<never> {
  let consulta = supabaseAdmin.from('ponto_ajustes').select('status').eq('id', id)
  if (dono != null) consulta = consulta.eq('user_id', dono).eq('solicitado_por', dono)
  const { data, error } = await consulta.maybeSingle()
  if (error) throw error
  if (data == null) throw new PontoError(404, 'Pedido de ajuste não encontrado.')
  throw new PontoError(409, 'Este pedido de ajuste já foi decidido.')
}
