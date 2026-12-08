import { randomUUID } from 'node:crypto'
import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { AppError } from '../../_shared/errors.ts'
import type { ArquivoUpload } from '../../_shared/multipart.ts'
import type { AuthUser } from '../../_shared/types.ts'

/**
 * Service do módulo Vagas: recrutamento (RH/C-Level) + candidatura PÚBLICA.
 *
 * ⚠️ CANDIDATURA SEM IDENTIDADE INTERNA: a rota de candidatura é pública (sem
 * login) e este service NUNCA recebe req.user, IP ou headers dela — apenas os
 * dados que o próprio candidato digitou e o arquivo do currículo.
 *
 * ATENÇÃO: o client supabaseAdmin usa a service_role key e IGNORA o RLS.
 * A autorização das rotas de gestão é garantida pelos middlewares
 * (requireAuth + requireRole('rh','cfo')); aqui validamos a FORMA dos campos —
 * nunca confie no frontend.
 */

/** Erro de domínio com status HTTP — o controller traduz em `{ error }`. */
export class VagasError extends AppError {
  constructor(status: number, message: string) {
    super(status, message)
    this.name = 'VagasError'
  }
}

export type VagasBody = Record<string, unknown>

const TIPOS_CONTRATO = ['clt', 'pj', 'estagio', 'temporario'] as const
const MODELOS_TRABALHO = ['presencial', 'hibrido', 'remoto'] as const
const ETAPAS = [
  'divulgacao',
  'triagem',
  'entrevistas',
  'testes',
  'proposta',
  'pausada',
  'cancelada',
] as const
const STATUS = ['aberta', 'fechada'] as const
const VISIBILIDADES = ['visivel', 'sigilosa'] as const

/**
 * Interna: contratação da própria BRL. Externa: recrutamento vendido a um
 * cliente da BRL Talentos — gera receita e, pela policy da 0061, o líder não
 * a enxerga.
 */
const TIPOS_VAGA = ['interna', 'externa'] as const

const BUCKET_CURRICULOS = 'curriculos'
const CV_TAMANHO_MAX = 5 * 1024 * 1024 // 5 MB

/** Tipos de arquivo aceitos para o currículo: PDF, Word (.doc/.docx) e imagens. */
const CV_MIMETYPES = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
] as const

interface Vaga {
  id: string
  cargo: string
  setor: string | null
  descricao: string | null
  requisitos: string | null
  responsabilidades: string | null
  tipo_contrato: (typeof TIPOS_CONTRATO)[number] | null
  modelo_trabalho: (typeof MODELOS_TRABALHO)[number] | null
  faixa_salarial: string | null
  lider_responsavel: string | null
  sla_dias: number | null
  etapa: (typeof ETAPAS)[number]
  status: (typeof STATUS)[number]
  visibilidade: (typeof VISIBILIDADES)[number]
  tipo: (typeof TIPOS_VAGA)[number]
  cliente: string | null
  valor_abertura: number | null
  valor_fechamento: number | null
  prioridade: boolean
  abertura: string | null
  preenchimento: string | null
  preenchido_por: string | null
  criado_por: string | null
  created_at: string
}

/** Recorte PÚBLICO da vaga — só o que o candidato precisa ver, nada de gestão. */
interface VagaPublica {
  cargo: string
  setor: string | null
  descricao: string | null
  requisitos: string | null
  responsabilidades: string | null
  tipo_contrato: string | null
  modelo_trabalho: string | null
}

/** Arquivo recebido pelo multer (memória) — só os campos que usamos. */
/** Arquivo de upload (buffer: Uint8Array) — reexporta o tipo compartilhado. */
export type { ArquivoUpload }
export type ArquivoCv = ArquivoUpload

/** '' e undefined viram null; strings são aparadas. */
function textoOuNull(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const aparado = value.trim()
  return aparado === '' ? null : aparado
}

/** Data de hoje em 'AAAA-MM-DD' (colunas DATE). */
function hoje(): string {
  return new Date().toISOString().slice(0, 10)
}

/**
 * Data em 'AAAA-MM-DD', ou null. Valida a FORMA e a EXISTÊNCIA do dia: sem a
 * segunda checagem, '2026-02-31' passaria no regex, o Postgres recusaria a
 * linha e o RH leria um erro de driver no lugar de uma frase.
 */
function dataOuNull(value: unknown, rotulo: string): string | null {
  const texto = textoOuNull(value)
  if (texto == null) return null
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) {
    throw new VagasError(400, `${rotulo} deve estar no formato AAAA-MM-DD.`)
  }
  const data = new Date(`${texto}T00:00:00Z`)
  if (Number.isNaN(data.getTime()) || data.toISOString().slice(0, 10) !== texto) {
    throw new VagasError(400, `${rotulo} não é uma data válida.`)
  }
  return texto
}

/** Valida um campo de domínio fechado (check constraint espelhado no service). */
function opcaoOuNull(
  value: unknown,
  opcoes: readonly string[],
  rotulo: string,
): string | null {
  const texto = textoOuNull(value)
  if (texto == null) return null
  if (!opcoes.includes(texto)) {
    throw new VagasError(400, `${rotulo} inválido. Use: ${opcoes.join(', ')}.`)
  }
  return texto
}

/** Extrai e valida os campos editáveis da vaga a partir do body. */
function extrairCamposVaga(body: VagasBody, { parcial }: { parcial: boolean }): Record<string, unknown> {
  const campos: Record<string, unknown> = {}

  if (!parcial || 'cargo' in body) {
    const cargo = textoOuNull(body.cargo)
    if (cargo == null) throw new VagasError(400, 'Informe o cargo da vaga.')
    campos.cargo = cargo
  }
  if ('setor' in body) campos.setor = textoOuNull(body.setor)
  if ('descricao' in body) campos.descricao = textoOuNull(body.descricao)
  if ('requisitos' in body) campos.requisitos = textoOuNull(body.requisitos)
  if ('responsabilidades' in body) campos.responsabilidades = textoOuNull(body.responsabilidades)
  if ('faixa_salarial' in body) campos.faixa_salarial = textoOuNull(body.faixa_salarial)
  if ('lider_responsavel' in body) campos.lider_responsavel = textoOuNull(body.lider_responsavel)
  if ('tipo_contrato' in body) {
    campos.tipo_contrato = opcaoOuNull(body.tipo_contrato, TIPOS_CONTRATO, 'Tipo de contrato')
  }
  if ('modelo_trabalho' in body) {
    campos.modelo_trabalho = opcaoOuNull(body.modelo_trabalho, MODELOS_TRABALHO, 'Modelo de trabalho')
  }
  if ('sla_dias' in body) {
    const bruto = body.sla_dias
    if (bruto == null || bruto === '') {
      campos.sla_dias = null
    } else {
      const numero = Number(bruto)
      if (!Number.isInteger(numero) || numero < 0) {
        throw new VagasError(400, 'SLA (dias) deve ser um número inteiro não negativo.')
      }
      campos.sla_dias = numero
    }
  }
  if ('etapa' in body) {
    const etapa = opcaoOuNull(body.etapa, ETAPAS, 'Etapa')
    if (etapa != null) campos.etapa = etapa
  }
  if ('visibilidade' in body) {
    const visibilidade = opcaoOuNull(body.visibilidade, VISIBILIDADES, 'Visibilidade')
    if (visibilidade != null) campos.visibilidade = visibilidade
  }
  if ('status' in body) {
    const status = opcaoOuNull(body.status, STATUS, 'Status')
    if (status != null) campos.status = status
  }
  if ('abertura' in body) campos.abertura = textoOuNull(body.abertura)
  if ('prioridade' in body) campos.prioridade = body.prioridade === true

  /*
   * O EIXO INTERNA × EXTERNA.
   *
   * Cliente e valores são zerados quando o tipo é interna, e não apenas
   * ignorados: o `check` da 0061 recusa a linha inteira se uma interna trouxer
   * valor, e uma vaga editada de externa para interna carregaria o cliente
   * antigo para sempre. Limpar aqui é o que faz a troca de tipo ser completa.
   */
  if ('tipo' in body) {
    const tipo = opcaoOuNull(body.tipo, TIPOS_VAGA, 'Tipo de vaga')
    if (tipo != null) campos.tipo = tipo
  }
  const tipoFinal = campos.tipo as string | undefined
  if (tipoFinal === 'interna') {
    campos.cliente = null
    campos.valor_abertura = null
    campos.valor_fechamento = null
  } else {
    if ('cliente' in body) campos.cliente = textoOuNull(body.cliente)
    if ('valor_abertura' in body) campos.valor_abertura = valorOuNull(body.valor_abertura, 'Valor de abertura')
    if ('valor_fechamento' in body) {
      campos.valor_fechamento = valorOuNull(body.valor_fechamento, 'Valor de fechamento')
    }
    // Externa sem cliente é receita órfã: o banco recusa, e a mensagem dele
    // ("violates check constraint") não diria ao RH o que fazer.
    if (tipoFinal === 'externa' && campos.cliente == null && !parcial) {
      throw new VagasError(400, 'Informe o cliente da vaga externa.')
    }
  }

  return campos
}

/** Valor em reais do corpo: nulo, ou número >= 0. */
function valorOuNull(bruto: unknown, campo: string): number | null {
  if (bruto == null || bruto === '') return null
  const numero = Number(bruto)
  if (!Number.isFinite(numero) || numero < 0) {
    throw new VagasError(400, `${campo} deve ser um número maior ou igual a zero.`)
  }
  return Math.round(numero * 100) / 100
}

/** POST /api/vagas (RH/C-Level) — cria a vaga com o autor carimbado. */
export async function criarVaga(user: AuthUser, body: VagasBody): Promise<Vaga> {
  const campos = extrairCamposVaga(body, { parcial: false })

  const { data, error } = await supabaseAdmin
    .from('vagas')
    .insert({ ...campos, criado_por: user.id })
    .select('*')
    .single()
  if (error) throw error
  return data as Vaga
}

/** PUT /api/vagas/:id (RH/C-Level) — edita; fechar a vaga carimba quem e quando. */
export async function editarVaga(id: string, body: VagasBody): Promise<Vaga> {
  const campos = extrairCamposVaga(body, { parcial: true })
  if (Object.keys(campos).length === 0) {
    throw new VagasError(400, 'Informe ao menos um campo para atualizar.')
  }

  /*
   * FECHAR = PREENCHER, e preencher tem um nome e um dia.
   *
   * O nome é OBRIGATÓRIO aqui, e não só na tela: a lista de fechadas existe
   * para responder "quem entrou nesta posição", e vaga fechada sem nome é uma
   * linha que não responde. A data cai em hoje quando não vem — o RH fecha a
   * vaga no dia em que a proposta é aceita, e o caso comum não deve exigir
   * preenchimento.
   *
   * A edição normal de uma vaga já fechada NÃO passa por aqui: ela não manda
   * `status`, e o nome gravado permanece.
   */
  if (campos.status === 'fechada') {
    const preenchidoPor = textoOuNull(body.preenchido_por)
    if (preenchidoPor == null) {
      throw new VagasError(400, 'Informe quem preencheu a vaga.')
    }
    campos.preenchido_por = preenchidoPor
    campos.preenchimento = dataOuNull(body.preenchimento, 'Data do preenchimento') ?? hoje()
  }

  /*
   * REABRIR limpa os dois, e é o desfazer do clique errado em "Preencher".
   *
   * Sem esta limpeza a vaga voltaria para a lista de abertas carregando o nome
   * e a data de um preenchimento que não aconteceu — e o check
   * `vagas_preenchido_por_so_na_fechada` (0082) recusaria a linha, com uma
   * mensagem de constraint no lugar de uma vaga reaberta.
   */
  if (campos.status === 'aberta') {
    campos.preenchido_por = null
    campos.preenchimento = null
  }

  const { data: existente, error: erroBusca } = await supabaseAdmin
    .from('vagas')
    .select('id')
    .eq('id', id)
    .maybeSingle()
  if (erroBusca) throw erroBusca
  if (!existente) throw new VagasError(404, 'Vaga não encontrada.')

  const { data, error } = await supabaseAdmin
    .from('vagas')
    .update(campos)
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  return data as Vaga
}

/** DELETE /api/vagas/:id (RH/C-Level) — remove a vaga (candidaturas caem em cascata). */
export async function removerVaga(id: string): Promise<void> {
  const { data: existente, error: erroBusca } = await supabaseAdmin
    .from('vagas')
    .select('id')
    .eq('id', id)
    .maybeSingle()
  if (erroBusca) throw erroBusca
  if (!existente) throw new VagasError(404, 'Vaga não encontrada.')

  const { error } = await supabaseAdmin.from('vagas').delete().eq('id', id)
  if (error) throw error
}

/**
 * GET /api/public/vagas/:id (PÚBLICO) — recorte da vaga para a página de
 * candidatura. Vaga inexistente ou fechada respondem o MESMO 404, para não
 * vazar a existência de vagas encerradas ou sigilosas.
 */
export async function vagaPublica(id: string): Promise<VagaPublica> {
  const { data, error } = await supabaseAdmin
    .from('vagas')
    .select('cargo, setor, descricao, requisitos, responsabilidades, tipo_contrato, modelo_trabalho, status')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data || data.status !== 'aberta') {
    throw new VagasError(404, 'Vaga não encontrada ou encerrada.')
  }
  const { status: _status, ...publica } = data
  return publica as VagaPublica
}

/** Nome de arquivo seguro para a key do Storage (sem acentos/caracteres especiais). */
function sanitizarNomeArquivo(nome: string): string {
  const limpo = nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // remove acentos (marcas combinantes do NFD)
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_{2,}/g, '_')
    .slice(-80) // preserva o fim (extensão)
  return limpo === '' ? 'curriculo' : limpo
}

/**
 * Guarda a ficha + o currículo. Serve à candidatura por vaga e ao banco de
 * talentos: a única diferença entre os dois é `vagaId` — NULL é o banco (0064).
 *
 * As duas entradas são PÚBLICAS e nenhuma captura identidade além do que a
 * pessoa digitou.
 */
async function guardarCurriculo(
  dados: VagasBody,
  file: ArquivoCv | undefined,
  vagaId: string | null,
): Promise<{ ok: true }> {
  const nome = textoOuNull(dados.nome)
  if (nome == null) throw new VagasError(400, 'Informe o seu nome completo.')

  const email = textoOuNull(dados.email)
  const whatsapp = textoOuNull(dados.whatsapp)
  if (email == null && whatsapp == null) {
    throw new VagasError(400, 'Informe ao menos um contato: e-mail ou WhatsApp.')
  }

  if (!file) throw new VagasError(400, 'Anexe o seu currículo (campo "cv").')
  const mimetypeAceito =
    (CV_MIMETYPES as readonly string[]).includes(file.mimetype) || file.mimetype.startsWith('image/')
  if (!mimetypeAceito) {
    throw new VagasError(400, 'Formato de currículo inválido. Envie PDF, Word ou imagem.')
  }
  if (file.size > CV_TAMANHO_MAX) {
    throw new VagasError(400, 'Currículo muito grande. O tamanho máximo é 5 MB.')
  }

  const pasta = vagaId ?? 'banco-de-talentos'
  const key = `${pasta}/${randomUUID()}-${sanitizarNomeArquivo(file.originalname)}`
  const { error: erroUpload } = await supabaseAdmin.storage
    .from(BUCKET_CURRICULOS)
    .upload(key, file.buffer, { contentType: file.mimetype })
  if (erroUpload) throw erroUpload

  const { error: erroInsert } = await supabaseAdmin.from('candidaturas').insert({
    vaga_id: vagaId,
    nome,
    email,
    whatsapp,
    area: textoOuNull(dados.area),
    cv_path: key,
    cv_nome: file.originalname,
  })
  if (erroInsert) throw erroInsert

  return { ok: true }
}

/**
 * POST /api/public/candidaturas (PÚBLICO) — candidatura a uma vaga aberta.
 *
 * A vaga é conferida aqui, e não no frontend: o link circula por fora do
 * portal e continua funcionando depois que a vaga fecha.
 */
export async function criarCandidatura(
  dados: VagasBody,
  file: ArquivoCv | undefined,
): Promise<{ ok: true }> {
  const vagaId = textoOuNull(dados.vaga_id)
  if (vagaId == null) throw new VagasError(400, 'Informe a vaga da candidatura.')

  const { data: vaga, error: erroVaga } = await supabaseAdmin
    .from('vagas')
    .select('id, status')
    .eq('id', vagaId)
    .maybeSingle()
  if (erroVaga) throw erroVaga
  if (!vaga || vaga.status !== 'aberta') {
    throw new VagasError(404, 'Vaga não encontrada ou encerrada.')
  }

  return guardarCurriculo(dados, file, vagaId)
}

/**
 * POST /api/public/banco-talentos (PÚBLICO) — currículo sem vaga.
 *
 * Não há nada a validar antes: o banco de talentos está sempre aberto, que é
 * a razão de existir dele.
 */
export async function criarFichaDeTalento(
  dados: VagasBody,
  file: ArquivoCv | undefined,
): Promise<{ ok: true }> {
  return guardarCurriculo(dados, file, null)
}

/**
 * POST /api/vagas/candidaturas/:id/para-talentos (RH/C-Level).
 *
 * Bom candidato reprovado numa vaga serve para a próxima. Soltar o `vaga_id`
 * é o bastante: a ficha e o arquivo ficam onde estão, e a linha passa a ser do
 * banco de talentos. Também é o que a salva do `on delete cascade` no dia em
 * que a vaga for apagada.
 */
export async function moverParaTalentos(id: string): Promise<void> {
  const { data, error } = await supabaseAdmin
    .from('candidaturas')
    .update({ vaga_id: null })
    .eq('id', id)
    .select('id')
    .maybeSingle()
  if (error) throw error
  if (!data) throw new VagasError(404, 'Candidatura não encontrada.')
}

/** GET /api/vagas/candidaturas/:id/cv (RH/C-Level) — signed URL de curta duração (120s). */
export async function cvSignedUrl(candidaturaId: string): Promise<{ url: string }> {
  const { data: candidatura, error: erroBusca } = await supabaseAdmin
    .from('candidaturas')
    .select('id, cv_path')
    .eq('id', candidaturaId)
    .maybeSingle()
  if (erroBusca) throw erroBusca
  if (!candidatura) throw new VagasError(404, 'Candidatura não encontrada.')
  if (!candidatura.cv_path) throw new VagasError(404, 'Esta candidatura não tem currículo anexado.')

  const { data, error } = await supabaseAdmin.storage
    .from(BUCKET_CURRICULOS)
    .createSignedUrl(candidatura.cv_path, 120)
  if (error) throw error
  return { url: data.signedUrl }
}

/** DELETE /api/vagas/candidaturas/:id (RH/C-Level) — apaga o CV do Storage e a linha. */
export async function removerCandidatura(id: string): Promise<void> {
  const { data: candidatura, error: erroBusca } = await supabaseAdmin
    .from('candidaturas')
    .select('id, cv_path')
    .eq('id', id)
    .maybeSingle()
  if (erroBusca) throw erroBusca
  if (!candidatura) throw new VagasError(404, 'Candidatura não encontrada.')

  if (candidatura.cv_path) {
    const { error: erroStorage } = await supabaseAdmin.storage
      .from(BUCKET_CURRICULOS)
      .remove([candidatura.cv_path])
    if (erroStorage) throw erroStorage
  }

  const { error } = await supabaseAdmin.from('candidaturas').delete().eq('id', id)
  if (error) throw error
}
/* ─────────────────── Candidatos entregues (0063) ───────────────────────── */

const DECISOES = ['pendente', 'aprovado', 'reprovado'] as const

interface CandidatoEntregue {
  id: string
  nome: string
  cargo: string | null
  data_entrega: string
  status: (typeof DECISOES)[number]
  motivo_reprovacao: string | null
  registrado_por: string | null
  decidido_por: string | null
  decidido_em: string | null
  created_at: string
}

/**
 * POST /api/vagas/candidatos-entregues (RH/C-Level) — registra a entrega.
 *
 * A data é opcional e cai em hoje: o RH registra no dia em que entrega, e
 * obrigar a preencher a data só cria um campo a mais para errar. O cargo é
 * texto livre de propósito (ver o cabeçalho da 0063).
 */
export async function registrarCandidatoEntregue(
  usuario: AuthUser,
  body: VagasBody,
): Promise<CandidatoEntregue> {
  const nome = textoOuNull(body.nome)
  if (nome == null) throw new VagasError(400, 'Informe o nome do candidato.')

  const { data, error } = await supabaseAdmin
    .from('candidatos_entregues')
    .insert({
      nome,
      cargo: textoOuNull(body.cargo),
      data_entrega: textoOuNull(body.data_entrega) ?? hoje(),
      registrado_por: usuario.id,
    })
    .select('*')
    .single()
  if (error) throw error
  return data as CandidatoEntregue
}

/**
 * PATCH /api/vagas/candidatos-entregues/:id (RH/C-Level) — decide.
 *
 * Reprovar EXIGE motivo, e o banco também cobra (0063) — a validação aqui
 * existe para devolver uma frase em vez de um erro de constraint.
 *
 * Reverter para pendente LIMPA o motivo, e não é gentileza: o check
 * `motivo_so_na_reprovacao` recusa a linha que mantivesse a justificativa
 * antiga pendurada. Quem escrever isto de outro jeito descobre pelo 500.
 */
export async function decidirCandidatoEntregue(
  usuario: AuthUser,
  id: string,
  body: VagasBody,
): Promise<CandidatoEntregue> {
  const status = opcaoOuNull(body.status, DECISOES, 'Status')
  if (status == null) throw new VagasError(400, 'Informe a decisão.')

  const motivo = textoOuNull(body.motivo_reprovacao)
  if (status === 'reprovado' && motivo == null) {
    throw new VagasError(400, 'Informe o motivo da reprovação.')
  }

  const { data, error } = await supabaseAdmin
    .from('candidatos_entregues')
    .update({
      status,
      motivo_reprovacao: status === 'reprovado' ? motivo : null,
      decidido_por: status === 'pendente' ? null : usuario.id,
      decidido_em: status === 'pendente' ? null : new Date().toISOString(),
    })
    .eq('id', id)
    .select('*')
    .maybeSingle()
  if (error) throw error
  if (!data) throw new VagasError(404, 'Candidato não encontrado.')
  return data as CandidatoEntregue
}

/** DELETE /api/vagas/candidatos-entregues/:id (RH/C-Level) — apaga o registro. */
export async function removerCandidatoEntregue(id: string): Promise<void> {
  const { error, count } = await supabaseAdmin
    .from('candidatos_entregues')
    .delete({ count: 'exact' })
    .eq('id', id)
  if (error) throw error
  if (count === 0) throw new VagasError(404, 'Candidato não encontrado.')
}
