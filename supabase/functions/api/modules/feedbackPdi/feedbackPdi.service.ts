import { rhIrrestrito } from '../../_shared/rhIrrestrito.ts'
import { randomUUID } from 'node:crypto'
import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { lidera } from '../../_shared/time.ts'
import { AppError } from '../../_shared/errors.ts'
import type { ArquivoUpload } from '../../_shared/multipart.ts'
import type { AuthUser } from '../../_shared/types.ts'

/**
 * Service do módulo Feedback & PDI.
 *
 * ATENÇÃO: o client supabaseAdmin usa a service_role key e IGNORA o RLS.
 * Toda autorização (dono, gestor do dono, RH/C-Level) é REVALIDADA aqui,
 * manualmente, a partir do usuário autenticado — nunca confie no frontend.
 *
 * Regra de autor: um líder só registra/edita para o TIME dele — quem tem ele
 * como gestor direto, é da squad que ele lidera (0098) ou é colaborador do
 * setor dele (0102) — tudo em `lidera`; RH/C-Level
 * registram/editam para qualquer um. O colaborador só edita o
 * campo comentario_colaborador do PRÓPRIO plano — que o RH e o C-Level também
 * escrevem, porque são eles que conduzem a conversa de PDI e registram o que a
 * pessoa disse.
 */

/** Erro de domínio com status HTTP — o controller traduz em `{ error }`. */
export class FeedbackPdiError extends AppError {
  constructor(status: number, message: string) {
    super(status, message)
    this.name = 'FeedbackPdiError'
  }
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export const TIPOS_FEEDBACK = ['reconhecimento', 'melhoria', 'continuo'] as const
export type TipoFeedback = (typeof TIPOS_FEEDBACK)[number]

export const STATUS_PDI = ['rascunho', 'ativo', 'encerrado'] as const
export type StatusPdi = (typeof STATUS_PDI)[number]

/**
 * Etapas do ciclo de desenvolvimento, na ordem. Eixo INDEPENDENTE de
 * `STATUS_PDI`: aquele diz se o plano está ativo, este diz onde a pessoa está
 * no ciclo — um plano ativo pode estar na primeira etapa ou na quinta.
 */
export const ETAPAS_PDI = [
  'diagnostico',
  'conversa_1a1',
  'plano',
  'execucao',
  'checkpoints',
  'fechamento',
] as const
export type EtapaPdi = (typeof ETAPAS_PDI)[number]

export const CATEGORIAS_META_PDI = ['comportamental', 'tecnica'] as const
export type CategoriaMetaPdi = (typeof CATEGORIAS_META_PDI)[number]

export const TRILHAS = ['30_dias', '60_dias', '90_dias'] as const
export type Trilha = (typeof TRILHAS)[number]

export const ORIGENS_META_PDI = ['manual', 'solides_gap', 'a360'] as const
export type OrigemMetaPdi = (typeof ORIGENS_META_PDI)[number]

export const STATUS_META_PDI = ['a_iniciar', 'em_andamento', 'concluida'] as const
export type StatusMetaPdi = (typeof STATUS_META_PDI)[number]

/**
 * Os desfechos que a meta objetiva pode receber. `vencida` NÃO entra aqui: é
 * derivada da data pelo frontend, para a meta que passou do prazo sem que
 * ninguém tenha fechado. Espelhado em `frontend/src/modules/feedback-pdi/lib.ts`
 * e no check da coluna (migration 0084).
 */
export const STATUS_META = ['andamento', 'cumprida', 'atrasada', 'inconclusa'] as const
export type StatusMeta = (typeof STATUS_META)[number]

/**
 * Desfechos que registram a data de fechamento em `concluida_em`.
 *
 * `atrasada` entra porque a entrega ACONTECEU — só veio fora do prazo, e a data
 * em que veio é justamente o que o relatório precisa. `inconclusa` fica de
 * fora: não houve entrega, e carimbar uma data ali diria que houve.
 */
const STATUS_META_ENTREGUE: readonly string[] = ['cumprida', 'atrasada']

export type FeedbackPdiBody = Record<string, unknown>

/** '' e undefined viram null; strings são aparadas. */
function textoOuNull(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const aparado = value.trim()
  return aparado === '' ? null : aparado
}

/** Data AAAA-MM-DD ou null; 400 com o rótulo do campo quando inválida. */
function dataOuNull(value: unknown, rotulo: string): string | null {
  const data = textoOuNull(value)
  if (data != null && !DATE_RE.test(data)) {
    throw new FeedbackPdiError(400, `${rotulo} inválida. Use o formato AAAA-MM-DD.`)
  }
  return data
}

/** Hoje em AAAA-MM-DD (para concluida_em). */
function hojeIso(): string {
  return new Date().toISOString().slice(0, 10)
}

/**
 * Autoriza o autor a registrar/editar para o alvo: RH/C-Level para qualquer um;
 * líder apenas para o time dele (gestor direto ou squad, 0098). 404 se o alvo
 * não existir.
 */
async function autorizarAlvo(user: AuthUser, alvoId: string): Promise<void> {
  const { data, error } = await supabaseAdmin
    .from('profiles')
    .select('id')
    .eq('id', alvoId)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new FeedbackPdiError(404, 'Colaborador não encontrado.')

  /*
   * DESLIGADO NÃO É ALVO — nem para o RH.
   *
   * Vem ANTES da liberação do RH de propósito: "admin geral" é sobre alcançar a
   * empresa inteira, não sobre registrar meta e PDI para quem não trabalha mais
   * aqui. Isso é dado nascendo errado, e ninguém vai perceber depois.
   */
  const { data: saida, error: erroSaida } = await supabaseAdmin
    .from('desligamentos')
    .select('user_id')
    .eq('user_id', alvoId)
    .maybeSingle()
  if (erroSaida) throw erroSaida
  if (saida) {
    throw new FeedbackPdiError(409, 'Este colaborador foi desligado. Não é possível registrar para ele.')
  }

  if (user.papel === 'rh' || user.papel === 'cfo') return
  if (await lidera(user.id, alvoId)) return
  if (!rhIrrestrito(user)) {
    throw new FeedbackPdiError(403, 'Você só pode registrar para colaboradores liderados por você.')
  }
}

/** 'Customer Success ' e 'customer success' são o mesmo setor. */
function chaveDoSetor(setor: string | null | undefined): string {
  return (setor ?? '').trim().toLowerCase()
}

/** O setor da ficha de quem está pedindo. NULL quando o Cadastro não o preencheu. */
async function setorDoUsuario(userId: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin
    .from('profiles')
    .select('setor')
    .eq('id', userId)
    .maybeSingle()
  if (error) throw error
  return (data as { setor: string | null } | null)?.setor ?? null
}

/**
 * Autoriza o autor a registrar/editar a meta DE UM SETOR (0105).
 *
 * É a régua que a aba "Metas por setor" tinha e que veio com ela: o RH e o
 * C-Level em qualquer setor, o líder só no PRÓPRIO. Não há `desligados` a
 * conferir aqui — setor não se desliga —, e é essa a diferença em relação a
 * `autorizarAlvo`.
 *
 * SETOR EM BRANCO NA FICHA DO LÍDER é recusa, não liberação: comparar '' com ''
 * daria verdadeiro e abriria todo setor cujo nome também estivesse vazio.
 */
async function autorizarSetorDaMeta(user: AuthUser, setor: string): Promise<void> {
  if (user.papel === 'rh' || user.papel === 'cfo') return
  if (user.papel !== 'lider') {
    if (!rhIrrestrito(user)) {
      throw new FeedbackPdiError(403, 'Apenas líderes, o RH e o C-Level registram meta de setor.')
    }
  }
  const meu = chaveDoSetor(await setorDoUsuario(user.id))
  if (meu !== '' && meu === chaveDoSetor(setor)) return
  if (!rhIrrestrito(user)) {
    throw new FeedbackPdiError(403, 'Você só pode registrar meta para o seu próprio setor.')
  }
}

/* ────────────────────────────── Feedback SBI ───────────────────────────── */

interface Feedback {
  id: string
  user_id: string
  autor_id: string
  tipo: TipoFeedback
  situacao: string | null
  comportamento: string | null
  impacto: string | null
  pergunta: string | null
  fortes: string | null
  desenvolver: string | null
  plano: string | null
  prazo_retorno: string | null
  prox_conversa: string | null
  percepcao: string | null
  created_at: string
}

/**
 * POST /api/feedback-pdi/feedbacks — líder/RH/C-Level registra um feedback SBI
 * para um alvo autorizado. Exige tipo válido e pelo menos um dos campos
 * Situação/Comportamento/Impacto preenchido.
 */
export async function criarFeedback(user: AuthUser, body: FeedbackPdiBody): Promise<Feedback> {
  const alvoId = textoOuNull(body.user_id)
  if (!alvoId) {
    throw new FeedbackPdiError(400, 'Informe o user_id do colaborador alvo do feedback.')
  }

  const tipo = textoOuNull(body.tipo)
  if (tipo == null || !(TIPOS_FEEDBACK as readonly string[]).includes(tipo)) {
    throw new FeedbackPdiError(400, 'Tipo de feedback inválido. Use reconhecimento, melhoria ou continuo.')
  }

  const situacao = textoOuNull(body.situacao)
  const comportamento = textoOuNull(body.comportamento)
  const impacto = textoOuNull(body.impacto)
  if (situacao == null && comportamento == null && impacto == null) {
    throw new FeedbackPdiError(
      400,
      'Preencha pelo menos um dos campos do SBI: situação, comportamento ou impacto.',
    )
  }

  await autorizarAlvo(user, alvoId)

  const { data, error } = await supabaseAdmin
    .from('feedbacks')
    .insert({
      user_id: alvoId,
      autor_id: user.id,
      tipo,
      situacao,
      comportamento,
      impacto,
      pergunta: textoOuNull(body.pergunta),
      fortes: textoOuNull(body.fortes),
      desenvolver: textoOuNull(body.desenvolver),
      plano: textoOuNull(body.plano),
      prazo_retorno: dataOuNull(body.prazo_retorno, 'Data do prazo de retorno'),
      prox_conversa: dataOuNull(body.prox_conversa, 'Data da próxima conversa'),
      percepcao: textoOuNull(body.percepcao),
    })
    .select('*')
    .single()
  if (error) throw error
  return data as Feedback
}

/* ─────────────────────────────────── PDI ───────────────────────────────── */

interface PdiPlano {
  id: string
  user_id: string
  autor_id: string
  ciclo: string | null
  data_inicio: string | null
  etapa: EtapaPdi | null
  cargo: string | null
  perfil: string | null
  status: StatusPdi
  comentario_colaborador: string | null
  aval_entregas: string | null
  aval_desenvolvimento: string | null
  aval_recomendacao: string | null
  created_at: string
  updated_at: string
}

interface PdiMeta {
  id: string
  pdi_id: string
  categoria: CategoriaMetaPdi
  ponto_atencao: string | null
  descricao: string
  trilha: Trilha | null
  origem: OrigemMetaPdi
  status: StatusMetaPdi
  ordem: number
}

interface PdiCheckin {
  id: string
  pdi_id: string
  marco: string
  data: string | null
  texto: string | null
}

interface PdiCompleto {
  plano: PdiPlano
  metas: PdiMeta[]
  checkins: PdiCheckin[]
}

/**
 * Quem pode escrever em `comentario_colaborador`: o dono, o RH e o C-Level.
 *
 * O campo é a voz do colaborador, mas quem conduz a conversa de PDI é o RH — e
 * é ele quem registra o que a pessoa disse. O LÍDER fica de fora no plano dos
 * outros: ele já tem `aval_entregas`, `aval_desenvolvimento` e
 * `aval_recomendacao` para a leitura dele. No plano dele mesmo escreve, como
 * qualquer dono.
 *
 * Espelha `podeEditarComentarioDoPdi` do frontend. A decisão é aqui.
 */
function podeEscreverComentario(user: AuthUser, donoId: string): boolean {
  return user.id === donoId || user.papel === 'rh' || user.papel === 'cfo'
}

/**
 * O comentário do colaborador, se a chave veio no body E quem envia pode
 * escrevê-la.
 *
 * AUSENTE É DIFERENTE DE VAZIO: sem a chave, a coluna não entra no update e
 * fica como está. É o que impede o salvamento de um líder — que nem vê o campo
 * habilitado — de apagar o que o colaborador escreveu.
 */
function comentarioDoBody(
  user: AuthUser,
  donoId: string,
  body: FeedbackPdiBody,
): { comentario_colaborador: string | null } | Record<string, never> {
  if (!('comentario_colaborador' in body)) return {}
  if (!podeEscreverComentario(user, donoId)) return {}
  return { comentario_colaborador: textoOuNull(body.comentario_colaborador) }
}

/** Campos do cabeçalho do plano aceitos no body (sem comentario_colaborador). */
function extrairPlano(body: FeedbackPdiBody): Record<string, string | null> {
  const status = textoOuNull(body.status) ?? 'ativo'
  if (!(STATUS_PDI as readonly string[]).includes(status)) {
    throw new FeedbackPdiError(400, 'Status do PDI inválido. Use rascunho, ativo ou encerrado.')
  }
  const etapa = textoOuNull(body.etapa)
  if (etapa != null && !(ETAPAS_PDI as readonly string[]).includes(etapa)) {
    throw new FeedbackPdiError(
      400,
      `Etapa do ciclo inválida. Use uma de: ${ETAPAS_PDI.join(', ')}.`,
    )
  }
  return {
    ciclo: textoOuNull(body.ciclo),
    data_inicio: dataOuNull(body.data_inicio, 'Data de início do ciclo'),
    etapa,
    cargo: textoOuNull(body.cargo),
    perfil: textoOuNull(body.perfil),
    status,
    aval_entregas: textoOuNull(body.aval_entregas),
    aval_desenvolvimento: textoOuNull(body.aval_desenvolvimento),
    aval_recomendacao: textoOuNull(body.aval_recomendacao),
  }
}

/** Valida e normaliza as metas do body (`metas: []`); `ordem` segue a posição. */
function extrairMetas(body: FeedbackPdiBody): Omit<PdiMeta, 'id' | 'pdi_id'>[] {
  const brutas = body.metas
  if (brutas == null) return []
  if (!Array.isArray(brutas)) {
    throw new FeedbackPdiError(400, 'Formato inválido: metas deve ser uma lista.')
  }
  return brutas.map((bruta, indice) => {
    const meta = (bruta ?? {}) as FeedbackPdiBody
    const categoria = textoOuNull(meta.categoria)
    if (categoria == null || !(CATEGORIAS_META_PDI as readonly string[]).includes(categoria)) {
      throw new FeedbackPdiError(400, 'Categoria de meta inválida. Use comportamental ou tecnica.')
    }
    const descricao = textoOuNull(meta.descricao)
    if (!descricao) {
      throw new FeedbackPdiError(400, 'Toda meta do PDI precisa de uma descrição.')
    }
    const trilha = textoOuNull(meta.trilha)
    if (trilha != null && !(TRILHAS as readonly string[]).includes(trilha)) {
      throw new FeedbackPdiError(
        400,
        `Trilha inválida. Use ${TRILHAS.join(', ')}.`,
      )
    }
    const origem = textoOuNull(meta.origem) ?? 'manual'
    if (!(ORIGENS_META_PDI as readonly string[]).includes(origem)) {
      throw new FeedbackPdiError(400, 'Origem da meta inválida. Use manual, solides_gap ou a360.')
    }
    const status = textoOuNull(meta.status) ?? 'a_iniciar'
    if (!(STATUS_META_PDI as readonly string[]).includes(status)) {
      throw new FeedbackPdiError(400, 'Status de meta inválido. Use a_iniciar, em_andamento ou concluida.')
    }
    return {
      categoria: categoria as CategoriaMetaPdi,
      ponto_atencao: textoOuNull(meta.ponto_atencao),
      descricao,
      trilha: (trilha as Trilha | null) ?? null,
      origem: origem as OrigemMetaPdi,
      status: status as StatusMetaPdi,
      ordem: indice,
    }
  })
}

/** Valida e normaliza os check-ins do body (`checkins: []`). */
function extrairCheckins(body: FeedbackPdiBody): Omit<PdiCheckin, 'id' | 'pdi_id'>[] {
  const brutos = body.checkins
  if (brutos == null) return []
  if (!Array.isArray(brutos)) {
    throw new FeedbackPdiError(400, 'Formato inválido: checkins deve ser uma lista.')
  }
  return brutos.map((bruto) => {
    const checkin = (bruto ?? {}) as FeedbackPdiBody
    const marco = textoOuNull(checkin.marco)
    if (!marco) {
      throw new FeedbackPdiError(400, 'Todo check-in do PDI precisa do marco (ex.: 30 dias).')
    }
    return {
      marco,
      data: dataOuNull(checkin.data, 'Data do check-in'),
      texto: textoOuNull(checkin.texto),
    }
  })
}

/** Busca o plano de PDI; 404 se não existir. */
async function buscarPlano(id: string): Promise<PdiPlano> {
  const { data, error } = await supabaseAdmin
    .from('pdi_planos')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new FeedbackPdiError(404, 'Plano de PDI não encontrado.')
  return data as PdiPlano
}

/** Insere as filhas (metas e check-ins) de um plano e as devolve. */
async function inserirFilhas(
  pdiId: string,
  metas: Omit<PdiMeta, 'id' | 'pdi_id'>[],
  checkins: Omit<PdiCheckin, 'id' | 'pdi_id'>[],
): Promise<{ metas: PdiMeta[]; checkins: PdiCheckin[] }> {
  let metasInseridas: PdiMeta[] = []
  if (metas.length > 0) {
    const { data, error } = await supabaseAdmin
      .from('pdi_metas')
      .insert(metas.map((m) => ({ ...m, pdi_id: pdiId })))
      .select('*')
    if (error) throw error
    metasInseridas = (data ?? []) as PdiMeta[]
  }

  let checkinsInseridos: PdiCheckin[] = []
  if (checkins.length > 0) {
    const { data, error } = await supabaseAdmin
      .from('pdi_checkins')
      .insert(checkins.map((c) => ({ ...c, pdi_id: pdiId })))
      .select('*')
    if (error) throw error
    checkinsInseridos = (data ?? []) as PdiCheckin[]
  }

  return { metas: metasInseridas, checkins: checkinsInseridos }
}

/**
 * POST /api/feedback-pdi/pdi — líder/RH/C-Level cria o plano de PDI de um alvo
 * autorizado, com metas e check-ins opcionais no mesmo body.
 */
export async function criarPdi(user: AuthUser, body: FeedbackPdiBody): Promise<PdiCompleto> {
  const alvoId = textoOuNull(body.user_id)
  if (!alvoId) {
    throw new FeedbackPdiError(400, 'Informe o user_id do colaborador dono do PDI.')
  }
  await autorizarAlvo(user, alvoId)

  const metas = extrairMetas(body)
  const checkins = extrairCheckins(body)

  const { data, error } = await supabaseAdmin
    .from('pdi_planos')
    .insert({
      user_id: alvoId,
      autor_id: user.id,
      ...extrairPlano(body),
      ...comentarioDoBody(user, alvoId, body),
    })
    .select('*')
    .single()
  if (error) throw error
  const plano = data as PdiPlano

  const filhas = await inserirFilhas(plano.id, metas, checkins)
  return { plano, ...filhas }
}

/**
 * PUT /api/feedback-pdi/pdi/:id — atualiza o cabeçalho do plano e SUBSTITUI
 * as filhas (delete + insert de metas e check-ins, no escopo do plano).
 * Autoriza pelo dono do plano (gestor do dono ou RH/C-Level).
 */
export async function atualizarPdi(
  user: AuthUser,
  id: string,
  body: FeedbackPdiBody,
): Promise<PdiCompleto> {
  const existente = await buscarPlano(id)
  await autorizarAlvo(user, existente.user_id)

  const metas = extrairMetas(body)
  const checkins = extrairCheckins(body)

  const { data, error } = await supabaseAdmin
    .from('pdi_planos')
    .update({
      ...extrairPlano(body),
      ...comentarioDoBody(user, existente.user_id, body),
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  const plano = data as PdiPlano

  const { error: delMetasError } = await supabaseAdmin.from('pdi_metas').delete().eq('pdi_id', id)
  if (delMetasError) throw delMetasError
  const { error: delCheckinsError } = await supabaseAdmin
    .from('pdi_checkins')
    .delete()
    .eq('pdi_id', id)
  if (delCheckinsError) throw delCheckinsError

  const filhas = await inserirFilhas(id, metas, checkins)
  return { plano, ...filhas }
}

/**
 * PATCH /api/feedback-pdi/pdi/:id/comentario — qualquer autenticado, mas só
 * quem `podeEscreverComentario` grava: o dono, o RH e o C-Level.
 */
export async function comentarPdi(
  user: AuthUser,
  id: string,
  comentario: string | null,
): Promise<PdiPlano> {
  const plano = await buscarPlano(id)
  // Mesma régua do salvamento do plano: sem isto a coluna teria duas portas com
  // permissões diferentes, e a mensagem de erro mentiria sobre quem pode.
  if (!podeEscreverComentario(user, plano.user_id)) {
    if (!rhIrrestrito(user)) {
      throw new FeedbackPdiError(
        403,
        'Só o dono do PDI, o RH ou o C-Level podem editar o comentário do colaborador.',
      )
    }
  }

  const { data, error } = await supabaseAdmin
    .from('pdi_planos')
    .update({ comentario_colaborador: comentario, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  return data as PdiPlano
}

/* ──────────────────────────── Metas objetivas ──────────────────────────── */

interface Meta {
  id: string
  /** Dono PESSOA. NULL quando a meta é do setor (0105). */
  user_id: string | null
  /** Dono SETOR — o texto de `profiles.setor`. NULL na meta individual (0105). */
  setor: string | null
  autor_id: string
  titulo: string | null
  descricao: string
  data_venc: string | null
  status: StatusMeta
  observacao: string | null
  concluida_em: string | null
  /** Quem registrou o desfecho, e quando (0086). NULL enquanto está em andamento. */
  baixa_por: string | null
  baixa_em: string | null
  /** Anexo no bucket privado `metas-anexos` (0086). Key + nome original. */
  anexo_path: string | null
  anexo_nome: string | null
  created_at: string
}

/** Bucket PRIVADO dos anexos de meta. Sem policy: só o backend entra (0086). */
export const BUCKET_METAS_ANEXOS = 'metas-anexos'

/** Teto do anexo, em bytes — o mesmo do comprovante de despesa e dos anexos de ficha. */
export const ANEXO_META_MAX = 10 * 1024 * 1024

/** Quanto vale a signed URL entregue à tela. Minutos, como manda a ARCHITECTURE §6. */
const SIGNED_URL_SEGUNDOS = 300

/**
 * O que a meta aceita como anexo, por EXTENSÃO e por mimetype.
 *
 * A dupla checagem não é zelo: o mimetype vem do navegador e é palpite dele —
 * um .docx sai como `application/octet-stream` em mais de um cliente, e um
 * .tiff varia entre `image/tiff` e `image/tif`. A extensão é o que a pessoa
 * escolheu; o mimetype é o que o navegador achou. Exigir os dois recusaria
 * arquivo legítimo; aceitar só o mimetype deixaria passar qualquer coisa
 * rotulada de octet-stream. Então a EXTENSÃO manda, e o mimetype entra como
 * segunda porta para quem manda extensão estranha com tipo reconhecido.
 */
export const EXTENSOES_ANEXO_META = [
  '.pdf',
  '.docx',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.tiff',
] as const

const MIMETYPES_ANEXO_META = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/tiff',
]

/**
 * Arquivo recebido via multipart. Aqui o buffer é `Uint8Array` e não `Buffer` —
 * é a mesma divergência de import que o resto das cópias tem, e o tipo
 * compartilhado já a resolve.
 */
export type ArquivoDeMeta = ArquivoUpload

/** Nome de arquivo seguro para a key do Storage (mesma regra do Cadastro). */
function sanitizarNomeArquivo(nome: string): string {
  const limpo = nome
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_{2,}/g, '_')
    .slice(-80)
  return limpo === '' ? 'anexo' : limpo
}

/**
 * Valida o anexo da meta: uma das extensões combinadas, até 10 MB.
 *
 * `size === 0` é checado porque um multipart truncado chega como arquivo de
 * zero byte e seria gravado sem erro nenhum — a mesma armadilha que
 * `problemaNaFoto` documenta no módulo de foto.
 */
function validarAnexo(file: ArquivoDeMeta | undefined): ArquivoDeMeta {
  if (!file) throw new FeedbackPdiError(400, 'Escolha o arquivo a anexar.')
  const nome = file.originalname.toLowerCase()
  const extensaoOk = EXTENSOES_ANEXO_META.some((ext) => nome.endsWith(ext))
  if (!extensaoOk && !MIMETYPES_ANEXO_META.includes(file.mimetype)) {
    throw new FeedbackPdiError(
      400,
      `Formato não aceito. Envie um arquivo ${EXTENSOES_ANEXO_META.join(', ')}.`,
    )
  }
  if (file.size === 0) {
    throw new FeedbackPdiError(400, 'O arquivo chegou vazio. Envie o anexo de novo.')
  }
  if (file.size > ANEXO_META_MAX) {
    throw new FeedbackPdiError(400, 'Arquivo muito grande. O tamanho máximo é 10 MB.')
  }
  return file
}

/** Busca a meta objetiva; 404 se não existir. */
async function buscarMeta(id: string): Promise<Meta> {
  const { data, error } = await supabaseAdmin.from('metas').select('*').eq('id', id).maybeSingle()
  if (error) throw error
  if (!data) throw new FeedbackPdiError(404, 'Meta não encontrada.')
  return data as Meta
}

/**
 * POST /api/feedback-pdi/metas — líder/RH/C-Level cria uma meta objetiva.
 *
 * O DONO É UMA PESSOA **OU** UM SETOR (0105), nunca os dois e nunca nenhum —
 * é o `check` da tabela, repetido aqui para a recusa vir em português em vez de
 * como violação de constraint. Cada caso tem a sua autorização: `autorizarAlvo`
 * para a pessoa, `autorizarSetorDaMeta` para o setor.
 */
export async function criarMeta(user: AuthUser, body: FeedbackPdiBody): Promise<Meta> {
  const alvoId = textoOuNull(body.user_id)
  const setor = textoOuNull(body.setor)
  if (alvoId != null && setor != null) {
    throw new FeedbackPdiError(400, 'A meta é de um colaborador OU de um setor, não dos dois.')
  }
  if (alvoId == null && setor == null) {
    throw new FeedbackPdiError(400, 'Informe o colaborador ou o setor dono da meta.')
  }
  const descricao = textoOuNull(body.descricao)
  if (!descricao) {
    throw new FeedbackPdiError(400, 'Informe a descrição da meta.')
  }
  if (alvoId != null) await autorizarAlvo(user, alvoId)
  else await autorizarSetorDaMeta(user, setor as string)

  const { data, error } = await supabaseAdmin
    .from('metas')
    .insert({
      user_id: alvoId,
      setor,
      autor_id: user.id,
      titulo: textoOuNull(body.titulo),
      descricao,
      data_venc: dataOuNull(body.data_venc, 'Data de vencimento'),
      observacao: textoOuNull(body.observacao),
      status: 'andamento',
      // `created_at` (a data de abertura) e `autor_id` (quem abriu) são o
      // default da tabela e a linha acima: a tela só não os exibia.
    })
    .select('*')
    .single()
  if (error) throw error
  return data as Meta
}

/**
 * Quem pode DAR BAIXA numa meta: líder, C-Level e RH — em qualquer meta, e
 * independente de quem a criou.
 *
 * É uma régua de PAPEL, e não de gestão, e a diferença é o ponto. Antes a baixa
 * exigia ser o gestor direto do dono (`autorizarAlvo`), o que dependia de
 * `profiles.gestor_id` — campo de ficha, em branco em boa parte do quadro. Na
 * prática o líder não via botão de desfecho em lugar nenhum, nem nas metas do
 * próprio time. A leitura foi alargada junto, na policy da 0086: autorizar a
 * baixa sem alargar a leitura não teria efeito, porque não se fecha o que não
 * aparece na tela.
 *
 * O COLABORADOR continua de fora. Ele lê as metas dele, e a baixa é a avaliação
 * de quem acompanha o trabalho — não é autoavaliação.
 */
function autorizarBaixa(user: AuthUser): void {
  if (user.papel === 'lider' || user.papel === 'rh' || user.papel === 'cfo') return
  if (!rhIrrestrito(user)) {
    throw new FeedbackPdiError(403, 'Apenas líderes, o RH e o C-Level podem dar baixa em metas.')
  }
}

/**
 * Quem mexe no CONTEÚDO da meta — título, descrição, vencimento e anexo.
 *
 * Despacha pelo dono, porque são duas réguas: a meta da PESSOA é do líder dela
 * (`autorizarAlvo`); a do SETOR é do líder daquele setor
 * (`autorizarSetorDaMeta`). O `check` da 0105 garante que exatamente um dos
 * dois donos está preenchido, e é por isso que o `else` pode confiar no
 * `user_id`.
 */
async function autorizarConteudoDaMeta(user: AuthUser, meta: Meta): Promise<void> {
  if (meta.setor != null) return autorizarSetorDaMeta(user, meta.setor)
  return autorizarAlvo(user, meta.user_id as string)
}

/**
 * PATCH /api/feedback-pdi/metas/:id — atualiza a meta.
 *
 * DUAS AUTORIZAÇÕES, de propósito, porque são duas coisas diferentes:
 *
 *   CONTEÚDO (título, descrição, vencimento) → `autorizarAlvo`: continua sendo
 *   o LÍDER do dono — gestor direto ou líder da squad dele (0098) —, ou o
 *   RH/C-Level. Reescrever a meta de alguém é
 *   mexer no combinado dele, e isso não virou assunto de qualquer líder só
 *   porque a baixa virou.
 *
 *   DESFECHO (status, observação) → `autorizarBaixa`: líder, RH e C-Level, em
 *   qualquer meta.
 *
 * 'cumprida' e 'atrasada' gravam `concluida_em` (houve entrega, e a data
 * importa); 'andamento' e 'inconclusa' limpam. `baixa_por`/`baixa_em` registram
 * QUEM fechou e QUANDO, em qualquer desfecho — inclusive `inconclusa`, que
 * antes não deixava vestígio nenhum de autoria.
 */
export async function atualizarMeta(
  user: AuthUser,
  id: string,
  body: FeedbackPdiBody,
): Promise<Meta> {
  const meta = await buscarMeta(id)

  const mexeNoConteudo = 'titulo' in body || 'descricao' in body || 'data_venc' in body
  const mexeNoDesfecho = 'status' in body || 'observacao' in body
  if (mexeNoConteudo) await autorizarConteudoDaMeta(user, meta)
  if (mexeNoDesfecho) autorizarBaixa(user)

  const update: Record<string, string | null> = {}
  // `titulo` aceita ficar vazio: é rótulo opcional, e a `descricao` continua
  // respondendo pelo conteúdo da meta.
  if ('titulo' in body) update.titulo = textoOuNull(body.titulo)
  if ('descricao' in body) {
    const descricao = textoOuNull(body.descricao)
    if (!descricao) throw new FeedbackPdiError(400, 'A descrição da meta não pode ficar vazia.')
    update.descricao = descricao
  }
  if ('data_venc' in body) update.data_venc = dataOuNull(body.data_venc, 'Data de vencimento')
  if ('observacao' in body) update.observacao = textoOuNull(body.observacao)
  if ('status' in body) {
    const status = textoOuNull(body.status)
    if (status == null || !(STATUS_META as readonly string[]).includes(status)) {
      throw new FeedbackPdiError(
        400,
        'Status de meta inválido. Use andamento, cumprida, atrasada ou inconclusa.',
      )
    }
    update.status = status
    update.concluida_em = STATUS_META_ENTREGUE.includes(status) ? hojeIso() : null
    /*
     * Reabrir a meta APAGA a baixa anterior, e é o certo: a meta voltou a estar
     * aberta, e manter "baixada por Ana em março" ao lado de "em andamento"
     * seria duas verdades sobre a mesma linha. A próxima baixa grava de novo.
     */
    const aberta = status === 'andamento'
    update.baixa_por = aberta ? null : user.id
    update.baixa_em = aberta ? null : new Date().toISOString()
  }
  if (Object.keys(update).length === 0) {
    throw new FeedbackPdiError(400, 'Nenhum campo para atualizar na meta.')
  }

  const { data, error } = await supabaseAdmin
    .from('metas')
    .update(update)
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  return data as Meta
}

/**
 * POST /api/feedback-pdi/metas/:id/anexo — anexa (ou substitui) o arquivo.
 *
 * Rota própria, e não um campo do POST de criação, por dois motivos: a meta
 * criada sem anexo pode receber um depois (a evidência da entrega costuma
 * chegar no fim, não no começo), e um multipart no create obrigaria o caminho
 * mais usado — meta sem arquivo — a passar pelo parser de upload à toa.
 *
 * Autoriza como CONTEÚDO da meta (`autorizarAlvo`), e não como baixa: o anexo
 * é a evidência que acompanha o combinado, e quem cuida do combinado é quem
 * pode editá-lo.
 *
 * O upload vem ANTES do update. Ao contrário, uma falha no Storage deixaria a
 * linha apontando para um objeto que não existe, e a tela ofereceria um
 * download que devolve 404.
 */
export async function anexarNaMeta(
  user: AuthUser,
  id: string,
  file: ArquivoDeMeta | undefined,
): Promise<Meta> {
  const meta = await buscarMeta(id)
  await autorizarConteudoDaMeta(user, meta)
  const anexo = validarAnexo(file)

  /*
   * A pasta é o DONO. Na meta do setor (0105) não há `user_id`, e o nome do
   * setor não serve de pasta: ele é texto livre do Cadastro, muda quando alguém
   * reescreve a ficha, e os objetos já gravados ficariam órfãos numa pasta com
   * o nome antigo. O id da meta não muda nunca.
   */
  const pasta = meta.user_id ?? `setores/${meta.id}`
  const path = `${pasta}/${randomUUID()}-${sanitizarNomeArquivo(anexo.originalname)}`
  const { error: erroUpload } = await supabaseAdmin.storage
    .from(BUCKET_METAS_ANEXOS)
    .upload(path, anexo.buffer, { contentType: anexo.mimetype, upsert: false })
  if (erroUpload) throw erroUpload

  const { data, error } = await supabaseAdmin
    .from('metas')
    .update({ anexo_path: path, anexo_nome: anexo.originalname })
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error

  /*
   * O arquivo anterior sai do bucket DEPOIS que a linha já aponta para o novo.
   * Nesta ordem, uma falha aqui deixa um objeto órfão — desperdício de espaço;
   * na ordem inversa, deixaria a meta apontando para um objeto apagado, que é
   * um download quebrado na cara de quem for abrir.
   */
  if (meta.anexo_path != null) {
    await supabaseAdmin.storage.from(BUCKET_METAS_ANEXOS).remove([meta.anexo_path])
  }
  return data as Meta
}

/**
 * GET /api/feedback-pdi/metas/:id/anexo — signed URL de 5 min do arquivo.
 *
 * Quem pode BAIXAR é quem pode LER a meta, e esta é a única função em que essa
 * pergunta existe em código: o resto da leitura passa por RLS, que este caminho
 * não vê (service_role). As duas listas têm de dizer a mesma coisa — o espelho
 * aqui é a policy `metas_select` (0005, alargada na 0086 e na 0098):
 *
 *     o dono  ·  RH/C-Level  ·  qualquer líder  ·  o líder do dono (gestor ou squad)
 */
export async function anexoDaMetaSignedUrl(
  user: AuthUser,
  id: string,
): Promise<{ url: string; nome: string }> {
  const meta = await buscarMeta(id)
  if (meta.anexo_path == null) {
    throw new FeedbackPdiError(404, 'Esta meta não tem arquivo anexado.')
  }

  const papelAmplo = user.papel === 'rh' || user.papel === 'cfo' || user.papel === 'lider'
  const podeLer = papelAmplo
    ? true
    : meta.setor != null
      ? // Meta do setor: quem é daquele setor. A cláusula que a 0105 acrescentou
        // à policy `metas_select`, dita de novo porque este caminho usa
        // service_role e não vê RLS.
        chaveDoSetor(await setorDoUsuario(user.id)) === chaveDoSetor(meta.setor)
      : meta.user_id === user.id || (await lidera(user.id, meta.user_id as string))
  if (!podeLer && !rhIrrestrito(user)) {
    throw new FeedbackPdiError(403, 'Você não tem acesso a esta meta.')
  }

  const { data, error } = await supabaseAdmin.storage
    .from(BUCKET_METAS_ANEXOS)
    .createSignedUrl(meta.anexo_path, SIGNED_URL_SEGUNDOS)
  if (error) throw error
  return { url: data.signedUrl, nome: meta.anexo_nome ?? 'anexo' }
}
