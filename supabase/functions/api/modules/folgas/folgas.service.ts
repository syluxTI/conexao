import { rhIrrestrito } from '../../_shared/rhIrrestrito.ts'
import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { AppError } from '../../_shared/errors.ts'
import { isRole, type AuthUser, type Role } from '../../_shared/types.ts'
import {
  comQuemEsta,
  ehMesaFinanceira,
  nasceAprovada,
  podeCancelarAusencia,
  podeDecidirAusencia,
  type ContextoDecisao,
  type FuncaoDecisao,
} from './decisao.ts'

/**
 * A função que conta na decisão de AUSÊNCIA.
 *
 * `decisao.ts` só conhece as duas funções do financeiro, e é de propósito: o
 * CRO (`aprovador_cro`, 0099) é função de uma etapa só — a diária de evento — e
 * não decide folga. Traduzido aqui, na borda, e não na regra: `decisao.ts` é
 * cópia tripla, e o que ela não precisa saber ela não sabe.
 */
function funcaoNaFolga(funcao: AuthUser['funcao']): FuncaoDecisao | null {
  return funcao === 'financeiro' || funcao === 'aprovador_financeiro' ? funcao : null
}

/**
 * Service do módulo Folgas & recessos.
 *
 * ATENÇÃO: o client supabaseAdmin usa a service_role key e IGNORA o RLS.
 * Toda autorização é REVALIDADA aqui, manualmente, a partir do usuário
 * autenticado — nunca confie no frontend.
 */

/** Erro de domínio com status HTTP — o controller traduz em `{ error }`. */
export class FolgasError extends AppError {
  constructor(status: number, message: string) {
    super(status, message)
    this.name = 'FolgasError'
  }
}

export const TIPOS = ['recesso', 'folga', 'liberacao', 'falta'] as const
export type Tipo = (typeof TIPOS)[number]

/**
 * Tipos que o COLABORADOR pode pedir para si.
 *
 * `falta` fica de fora, e a exclusão é o ponto: não se solicita uma falta —
 * ela é registrada pelo RH depois do fato, e desconta em folha. Deixá-la na
 * lista geral abriria um caminho para alguém se auto-lançar um desconto (ou,
 * pior, para alguém lançar e o gestor deferir sem entender o que estava
 * aprovando).
 */
export const TIPOS_SOLICITAVEIS = ['recesso', 'folga', 'liberacao'] as const

export const PERIODOS = ['dia_todo', 'meio_periodo', 'manha', 'tarde'] as const
export type Periodo = (typeof PERIODOS)[number]

export interface NovaAusencia {
  tipo: Tipo
  data_inicio: string
  data_fim: string
  periodo: Periodo | null
  motivo: string | null
}

interface Ausencia {
  id: string
  user_id: string
  tipo: Tipo
  data_inicio: string
  data_fim: string
  periodo: Periodo | null
  dias: number
  motivo: string | null
  status: 'pendente' | 'aguardando_rh' | 'aprovada' | 'recusada' | 'cancelada'
  decidido_por: string | null
  justificativa: string | null
  decidido_em: string | null
  origem: 'colaborador' | 'rh_retroativo'
  created_at: string
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function parseDate(value: string): Date {
  const [y, m, d] = value.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/**
 * Valida e normaliza uma solicitação de ausência; calcula `dias`.
 * Regras: folga é sempre de 1 dia (fim = início); período só existe em liberação
 * (meio período/manhã/tarde contam 0.5 dia); recesso e falta contam dias
 * corridos. `permitirFalta` só é ligado pelo lançamento do RH.
 */
function normalizarAusencia(
  input: NovaAusencia,
  { permitirFalta = false }: { permitirFalta?: boolean } = {},
): NovaAusencia & { dias: number } {
  const { tipo, data_inicio, motivo } = input
  let { data_fim, periodo } = input

  if (!TIPOS.includes(tipo)) {
    throw new FolgasError(400, `Tipo de ausência inválido. Use ${TIPOS.join(', ')}.`)
  }
  if (tipo === 'falta' && !permitirFalta) {
    throw new FolgasError(
      400,
      'Falta não é solicitada: ela é registrada pelo RH, e desconta em folha.',
    )
  }
  if (!data_inicio || !DATE_RE.test(data_inicio)) {
    throw new FolgasError(400, 'Data de início inválida. Use o formato AAAA-MM-DD.')
  }

  if (tipo === 'folga' || !data_fim) {
    data_fim = data_inicio // folga é sempre de 1 dia
  }
  if (!DATE_RE.test(data_fim)) {
    throw new FolgasError(400, 'Data de fim inválida. Use o formato AAAA-MM-DD.')
  }
  if (parseDate(data_inicio).getTime() > parseDate(data_fim).getTime()) {
    throw new FolgasError(400, 'A data de início deve ser anterior ou igual à data de fim.')
  }

  if (tipo !== 'liberacao') {
    periodo = null // período só se aplica a liberação
  } else if (periodo != null && !PERIODOS.includes(periodo)) {
    throw new FolgasError(400, 'Período inválido. Use dia_todo, meio_periodo, manha ou tarde.')
  }

  let dias: number
  // Falta conta dias corridos, como o recesso: o RH informa o intervalo em que
  // a pessoa não veio. Para dias soltos (faltou sexta e segunda), são dois
  // lançamentos — um intervalo de sexta a segunda cobraria o fim de semana.
  if (tipo === 'recesso' || tipo === 'falta') {
    const ms = parseDate(data_fim).getTime() - parseDate(data_inicio).getTime()
    dias = Math.round(ms / 86_400_000) + 1 // dias corridos
  } else if (tipo === 'folga') {
    dias = 1
  } else {
    dias = periodo === 'meio_periodo' || periodo === 'manha' || periodo === 'tarde' ? 0.5 : 1
  }

  return { tipo, data_inicio, data_fim, periodo: periodo ?? null, motivo: motivo ?? null, dias }
}

/**
 * O gestor do dono: se sou eu, e se existe algum.
 *
 * As duas coisas na mesma leitura de propósito: são a entrada da regra de
 * decisão, e buscá-las separado abriria janela para uma responder sobre um
 * estado e a outra sobre outro.
 */
async function contextoDoGestor(
  userId: string,
  donoId: string,
): Promise<{ souGestorDoDono: boolean; donoTemGestor: boolean }> {
  const { data, error } = await supabaseAdmin
    .from('profiles')
    .select('gestor_id')
    .eq('id', donoId)
    .maybeSingle()
  if (error) throw error

  const gestor = (data?.gestor_id as string | null | undefined) ?? null
  // Alguém apontado como gestor de si mesmo não conta: `podeDecidir` já barra o
  // próprio pedido, e tratar isso como "tem gestor" tiraria o RH do caminho e
  // deixaria a solicitação sem ninguém.
  const valido = gestor != null && gestor !== donoId
  return { souGestorDoDono: valido && gestor === userId, donoTemGestor: valido }
}

async function buscarAusencia(id: string): Promise<Ausencia> {
  const { data, error } = await supabaseAdmin
    .from('ausencias')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new FolgasError(404, 'Solicitação de ausência não encontrada.')
  return data as Ausencia
}

/** Papel do dono da solicitação (profiles.papel), lido via supabaseAdmin. */
async function papelDoDono(donoId: string): Promise<Role> {
  const { data, error } = await supabaseAdmin
    .from('profiles')
    .select('papel')
    .eq('id', donoId)
    .maybeSingle()
  if (error) throw error
  if (!data || !isRole(data.papel)) {
    throw new FolgasError(404, 'Perfil do solicitante não encontrado.')
  }
  return data.papel
}

/**
 * Barreira de autorização da decisão. A REGRA mora em `decisao.ts`, espelhada
 * com o frontend; aqui só buscamos o contexto e traduzimos "não pode" em 403
 * com uma mensagem que diz de quem é a vez.
 *
 * Só solicitação PENDENTE é decidível: a etapa de homologação deixou de existir
 * (o líder aprova e está valendo, recesso incluído).
 */
async function podeDecidir(user: AuthUser, ausencia: Ausencia, papelDono: Role): Promise<void> {
  if (ausencia.status !== 'pendente') {
    throw new FolgasError(409, 'Esta solicitação não está mais aberta para decisão.')
  }

  const gestor = await contextoDoGestor(user.id, ausencia.user_id)
  const contexto: ContextoDecisao = {
    meuPapel: user.papel,
    minhaFuncao: funcaoNaFolga(user.funcao),
    papelDono,
    ehMeuProprioPedido: ausencia.user_id === user.id,
    ...gestor,
  }
  if (podeDecidirAusencia(contexto)) return

  if (contexto.ehMeuProprioPedido) {
    if (!rhIrrestrito(user)) {
      throw new FolgasError(403, 'Você não pode decidir a própria solicitação.')
    }
  }
  if (!rhIrrestrito(user)) {
    throw new FolgasError(403, `Esta solicitação não é sua para decidir. ${comQuemEsta(contexto)}.`)
  }
}

/**
 * POST /api/folgas — o próprio usuário solicita uma ausência.
 *
 * O pedido do RH já nasce aprovado (`nasceAprovada`), com ele mesmo em
 * `decidido_por`: é essa marca que deixa o dono ainda cancelá-lo depois (ver
 * `podeCancelarAusencia`). O papel é o de `req.user`, o real — a prévia "Ver
 * como" do frontend não chega aqui.
 */
export async function criarSolicitacao(user: AuthUser, input: NovaAusencia): Promise<Ausencia> {
  const norm = normalizarAusencia(input)
  const aprovada = nasceAprovada(user.papel)
  const { data, error } = await supabaseAdmin
    .from('ausencias')
    .insert({
      user_id: user.id,
      tipo: norm.tipo,
      data_inicio: norm.data_inicio,
      data_fim: norm.data_fim,
      periodo: norm.periodo,
      dias: norm.dias,
      motivo: norm.motivo,
      status: aprovada ? 'aprovada' : 'pendente',
      origem: 'colaborador',
      ...(aprovada ? { decidido_por: user.id, decidido_em: new Date().toISOString() } : {}),
    })
    .select('*')
    .single()
  if (error) throw error
  return data as Ausencia
}

/**
 * POST /api/folgas/:id/aprovar — decisão ÚNICA. Quem aprova é o líder do setor
 * do solicitante; quando o setor não tem líder, e nos pedidos de líder/RH/C-Level,
 * é o RH (ver `decisao.ts`). Recesso não tem mais etapa de homologação.
 */
export async function aprovar(user: AuthUser, id: string): Promise<Ausencia> {
  const ausencia = await buscarAusencia(id)
  if (ausencia.status !== 'pendente') {
    throw new FolgasError(409, 'Apenas solicitações pendentes podem ser aprovadas.')
  }
  const papelDono = await papelDoDono(ausencia.user_id)
  await podeDecidir(user, ausencia, papelDono)

  // Sempre 'aprovada': não há mais homologação. Antes, recesso e pedido de
  // liderança passavam por 'aguardando_rh' e uma segunda decisão do RH.
  const novoStatus = 'aprovada'
  const { data, error } = await supabaseAdmin
    .from('ausencias')
    .update({ status: novoStatus, decidido_por: user.id, decidido_em: new Date().toISOString() })
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  return data as Ausencia
}

/**
 * POST /api/folgas/:id/recusar — mesma autorização de aprovar, com justificativa
 * obrigatória. Recusar é o outro lado da mesma decisão.
 */
export async function recusar(user: AuthUser, id: string, justificativa: string): Promise<Ausencia> {
  const ausencia = await buscarAusencia(id)
  if (ausencia.status !== 'pendente') {
    throw new FolgasError(409, 'Apenas solicitações pendentes podem ser recusadas.')
  }
  await podeDecidir(user, ausencia, await papelDoDono(ausencia.user_id))

  const { data, error } = await supabaseAdmin
    .from('ausencias')
    .update({
      status: 'recusada',
      justificativa,
      decidido_por: user.id,
      decidido_em: new Date().toISOString(),
    })
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  return data as Ausencia
}

/**
 * POST /api/folgas/:id/cancelar — só o dono, enquanto pendente ou quando o
 * pedido nasceu aprovado (o do RH). A regra é `podeCancelarAusencia`.
 */
export async function cancelar(user: AuthUser, id: string): Promise<Ausencia> {
  const ausencia = await buscarAusencia(id)
  if (ausencia.user_id !== user.id) {
    if (!rhIrrestrito(user)) {
      throw new FolgasError(403, 'Apenas o solicitante pode cancelar a própria solicitação.')
    }
  }
  if (!podeCancelarAusencia(ausencia, user.id)) {
    throw new FolgasError(409, 'Esta solicitação já foi decidida e não pode mais ser cancelada.')
  }

  const { data, error } = await supabaseAdmin
    .from('ausencias')
    .update({ status: 'cancelada' })
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  return data as Ausencia
}

/** POST /api/folgas/retroativo — RH/C-Level lança ausência já ocorrida, direto como aprovada. */
export async function criarRetroativo(
  user: AuthUser,
  donos: string[],
  input: NovaAusencia,
): Promise<Ausencia[]> {
  const alvos = [...new Set(donos.filter((id) => id !== ''))]
  if (alvos.length === 0) throw new FolgasError(400, 'Informe ao menos um colaborador.')

  // O ÚNICO ponto que aceita falta: é o RH lançando para outra pessoa, e a rota
  // já exige requireRole('rh').
  const norm = normalizarAusencia(input, { permitirFalta: true })

  const { data: encontrados, error: donoError } = await supabaseAdmin
    .from('profiles')
    .select('id')
    .in('id', alvos)
  if (donoError) throw donoError
  if ((encontrados ?? []).length !== alvos.length) {
    throw new FolgasError(404, 'Colaborador não encontrado.')
  }

  const agora = new Date().toISOString()
  // Um único insert para a lista inteira, e não um laço de inserts: no lançamento
  // "para todos", falhar no meio do laço deixaria metade do time com o recesso
  // registrado e a outra metade sem — e o RH não teria como saber onde parou.
  const { data, error } = await supabaseAdmin
    .from('ausencias')
    .insert(
      alvos.map((donoId) => ({
        user_id: donoId,
        tipo: norm.tipo,
        data_inicio: norm.data_inicio,
        data_fim: norm.data_fim,
        periodo: norm.periodo,
        dias: norm.dias,
        motivo: norm.motivo,
        status: 'aprovada',
        origem: 'rh_retroativo',
        decidido_por: user.id,
        decidido_em: agora,
      })),
    )
    .select('*')
  if (error) throw error
  return (data ?? []) as Ausencia[]
}

/**
 * DELETE /api/folgas/retroativo/:id — desfaz um lançamento retroativo.
 *
 * Só o que o próprio RH lançou (`origem = 'rh_retroativo'`). Pedido de
 * colaborador não se apaga: ele tem histórico de decisão — quem aprovou, quando,
 * com que justificativa — e apagar isso reescreveria o registro de uma decisão
 * tomada. Para esses existe recusar/cancelar, que preservam a linha.
 */
export async function removerRetroativo(id: string): Promise<void> {
  const ausencia = await buscarAusencia(id)
  if (ausencia.origem !== 'rh_retroativo') {
    throw new FolgasError(
      409,
      'Esta ausência veio de uma solicitação do colaborador e não pode ser removida aqui.',
    )
  }

  const { error } = await supabaseAdmin.from('ausencias').delete().eq('id', id)
  if (error) throw error
}

/** O que `retirarDoCalendario` fez com a linha — a tela usa para escolher a frase. */
export type RetiradaDoCalendario = { ok: true; modo: 'removida' | 'cancelada' }

/**
 * DELETE /api/folgas/ausencia/:id (RH) — tira uma ausência do mapa do time.
 *
 * Existe porque o pop-up de um dia do mapa passou a listar os TRÊS tipos de
 * chip da célula, e o RH precisa poder desfazer qualquer um deles de onde ele
 * aparece. As duas rotas que já havia não serviam:
 *
 *   `removerRetroativo` recusa o que veio do colaborador;
 *   `cancelar` exige ser o DONO (`podeCancelarAusencia`), então o RH não
 *   alcança a ausência de outra pessoa.
 *
 * E O HISTÓRICO DA DECISÃO NÃO SE APAGA. É a regra do `removerRetroativo`, e
 * ela continua valendo — por isso o desfecho depende da ORIGEM:
 *
 *   `rh_retroativo`  → DELETE. Foi lançamento do próprio RH, não há decisão de
 *                      ninguém para preservar: é o mesmo caminho da aba
 *                      Retroativo, só alcançado de outro lugar.
 *   `colaborador`    → status 'cancelada'. A linha FICA, com quem aprovou,
 *                      quando e com que justificativa. O mapa pinta só
 *                      `status = 'aprovada'`, então o chip sai do calendário —
 *                      que é o que foi pedido — sem reescrever o registro de uma
 *                      decisão que outra pessoa tomou.
 *
 * `decidido_por` e `justificativa` não são tocados no cancelamento, de
 * propósito: sobrescrevê-los com quem cancelou apagaria quem aprovou, e aí o
 * caminho "preserva a linha" preservaria uma linha que mente.
 */
export async function retirarDoCalendario(id: string): Promise<RetiradaDoCalendario> {
  const ausencia = await buscarAusencia(id)

  if (ausencia.origem === 'rh_retroativo') {
    const { error } = await supabaseAdmin.from('ausencias').delete().eq('id', id)
    if (error) throw error
    return { ok: true, modo: 'removida' }
  }

  if (ausencia.status === 'cancelada') {
    throw new FolgasError(409, 'Esta ausência já está fora do calendário.')
  }

  const { error } = await supabaseAdmin
    .from('ausencias')
    .update({ status: 'cancelada' })
    .eq('id', id)
  if (error) throw error
  return { ok: true, modo: 'cancelada' }
}

export interface Saldo {
  vested: number
  usados: number
  saldo: number
  aviso?: string
}

/** Meses completos entre duas datas (o "aniversário" do dia precisa ter passado). */
function mesesCompletos(desde: Date, ate: Date): number {
  let meses = (ate.getFullYear() - desde.getFullYear()) * 12 + (ate.getMonth() - desde.getMonth())
  if (ate.getDate() < desde.getDate()) meses -= 1
  return Math.max(0, meses)
}

/**
 * GET /api/folgas/saldo — saldo de recesso: 10 dias a cada 6 meses completos
 * de casa (data_contrato), abatendo os recessos aprovados já usufruídos.
 */
export async function calcularSaldo(user: AuthUser, alvoId: string): Promise<Saldo> {
  // O escopo acompanha quem decide: sem isto o gestor aprovaria um recesso sem
  // conseguir ver o saldo de quem pediu — decidir às cegas. A mesa financeira
  // entra pela MESMA razão: ela decide qualquer pedido desde a mudança em
  // `decisao.ts`, e sem esta linha veria o botão e não o saldo.
  const autorizado =
    alvoId === user.id ||
    user.papel === 'rh' ||
    ehMesaFinanceira(user.papel, funcaoNaFolga(user.funcao)) ||
    (await contextoDoGestor(user.id, alvoId)).souGestorDoDono
  if (!autorizado) {
    if (!rhIrrestrito(user)) {
      throw new FolgasError(403, 'Você não tem permissão para ver o saldo deste colaborador.')
    }
  }

  const { data: perfil, error: perfilError } = await supabaseAdmin
    .from('profiles')
    .select('data_contrato')
    .eq('id', alvoId)
    .maybeSingle()
  if (perfilError) throw perfilError
  if (!perfil) throw new FolgasError(404, 'Colaborador não encontrado.')

  if (!perfil.data_contrato) {
    return {
      vested: 0,
      usados: 0,
      saldo: 0,
      aviso: 'Sem data de contratação cadastrada — peça ao RH para preencher a ficha.',
    }
  }

  const vested = Math.floor(mesesCompletos(parseDate(perfil.data_contrato), new Date()) / 6) * 10

  const { data: recessos, error: recessosError } = await supabaseAdmin
    .from('ausencias')
    .select('dias')
    .eq('user_id', alvoId)
    .eq('tipo', 'recesso')
    .eq('status', 'aprovada')
  if (recessosError) throw recessosError

  const usados = (recessos ?? []).reduce((soma, r) => soma + Number(r.dias), 0)
  return { vested, usados, saldo: vested - usados }
}

export interface VencimentoRecesso {
  user_id: string
  nome: string
  data_contrato: string
  /** Dias já vencidos (10 a cada 6 meses completos de casa). */
  vencidos: number
  usados: number
  saldo: number
  /** Próximas datas de vencimento, em ISO — as 4 seguintes, como no original. */
  proximos: string[]
}

/** Soma `n` meses preservando o dia — `addM` do original. */
function somarMeses(base: Date, n: number): Date {
  return new Date(base.getFullYear(), base.getMonth() + n, base.getDate())
}

function isoDe(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${mm}-${dd}`
}

/**
 * GET /api/folgas/recessos — o quadro "Recessos de 10 dias · vencimentos".
 *
 * Mesma conta do saldo individual, para todo mundo que o solicitante já pode
 * enxergar: RH e a mesa financeira (C-Level, CFO e financeiro) veem a empresa;
 * o gestor, os liderados diretos (o mesmo escopo de quem ele decide); o
 * colaborador, só a si.
 */
export async function vencimentosRecesso(user: AuthUser): Promise<VencimentoRecesso[]> {
  // `ehMesaFinanceira` já cobre o papel 'cfo'; o 'rh' fica explícito ao lado.
  const ehGestao = user.papel === 'rh' || ehMesaFinanceira(user.papel, funcaoNaFolga(user.funcao))

  let consulta = supabaseAdmin.from('profiles').select('id, nome, data_contrato')
  if (!ehGestao) {
    // `or` do PostgREST: eu mesmo, ou quem me tem como gestor.
    consulta = consulta.or(`id.eq.${user.id},gestor_id.eq.${user.id}`)
  }
  const { data: perfis, error: perfisError } = await consulta
  if (perfisError) throw perfisError

  const alvos = (perfis ?? []).filter((p) => p.data_contrato)
  if (alvos.length === 0) return []

  const ids = alvos.map((p) => p.id as string)

  // Desligado sai do quadro: saldo de recesso de quem não está mais na empresa
  // é assunto de rescisão, não de planejamento de ausência.
  const { data: desligados, error: desligadosError } = await supabaseAdmin
    .from('desligamentos')
    .select('user_id')
    .in('user_id', ids)
  if (desligadosError) throw desligadosError
  const saiu = new Set((desligados ?? []).map((d) => d.user_id as string))

  const { data: recessos, error: recessosError } = await supabaseAdmin
    .from('ausencias')
    .select('user_id, dias')
    .in('user_id', ids)
    .eq('tipo', 'recesso')
    .eq('status', 'aprovada')
  if (recessosError) throw recessosError

  const usadosPor = new Map<string, number>()
  for (const r of recessos ?? []) {
    const chave = r.user_id as string
    usadosPor.set(chave, (usadosPor.get(chave) ?? 0) + Number(r.dias))
  }

  const hoje = new Date()
  return alvos
    .filter((p) => !saiu.has(p.id as string))
    .map((p) => {
      const contrato = parseDate(p.data_contrato as string)
      // A MESMA fórmula de `calcularSaldo`, de propósito. O original conta os
      // vencimentos num laço que para em 12 (6 anos) — copiar esse teto faria
      // este quadro mostrar menos dias do que o saldo da aba Solicitar para
      // quem passou de 6 anos de casa, e duas telas do mesmo módulo se
      // contradizendo é pior do que qualquer uma das duas estar errada.
      const ciclosVencidos = Math.floor(mesesCompletos(contrato, hoje) / 6)
      const vencidos = ciclosVencidos * 10
      const usados = usadosPor.get(p.id as string) ?? 0

      // Começa no ciclo seguinte ao último vencido, em vez de varrer desde o
      // primeiro descartando os passados: quem tem 20 anos de casa esvaziaria
      // a coluna se o laço tivesse teto.
      const proximos = [1, 2, 3, 4].map((k) => isoDe(somarMeses(contrato, 6 * (ciclosVencidos + k))))

      return {
        user_id: p.id as string,
        nome: (p.nome as string | null) ?? '—',
        data_contrato: p.data_contrato as string,
        vencidos,
        usados,
        saldo: vencidos - usados,
        proximos,
      }
    })
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
}
