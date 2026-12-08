import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { AppError } from '../../_shared/errors.ts'

/**
 * Service do módulo Canal de denúncia (100% ANÔNIMO).
 *
 * ⚠️ ANONIMATO: a identidade é deliberadamente descartada; nunca gravar/logar
 * quem enviou. Este service NÃO recebe c.get('user'), NÃO recebe IP nem headers —
 * apenas o CONTEÚDO do relato. A tabela `denuncias` não tem coluna de
 * identidade e o `created_at` é DATE (sem hora) para impedir correlação por
 * timestamp. Qualquer mudança que aproxime identidade deste arquivo quebra a
 * garantia central do módulo.
 *
 * ATENÇÃO: o client supabaseAdmin usa a service_role key e IGNORA o RLS.
 * A autorização é garantida pelos middlewares nas rotas; aqui validamos a
 * FORMA dos campos — nunca confie no frontend.
 */

/** Erro de domínio com status HTTP — o controller traduz em `{ error }`. */
export class DenunciaError extends AppError {
  constructor(status: number, message: string) {
    super(status, message)
    this.name = 'DenunciaError'
  }
}

export type DenunciaBody = Record<string, unknown>

const TEMAS = [
  'assedio_moral',
  'assedio_sexual',
  'discriminacao',
  'fraude_corrupcao',
  'conflito_interesses',
  'violacao_codigo',
  'saude_seguranca',
  'vazamento_dados',
  'outros',
] as const

const STATUS = ['recebida', 'em_apuracao', 'concluida'] as const

type TemaDenuncia = (typeof TEMAS)[number]
type StatusDenuncia = (typeof STATUS)[number]

interface Denuncia {
  id: string
  protocolo: string
  tema: TemaDenuncia
  area: string | null
  ocorrencia_texto: string | null
  descricao: string
  status: StatusDenuncia
  resposta: string | null
  resposta_data: string | null
  created_at: string
}

/** Recibo devolvido ao denunciante após o envio (sem id interno). */
interface DenunciaRecibo {
  protocolo: string
  status: StatusDenuncia
  created_at: string
}

/**
 * Acompanhamento por protocolo: campos LIMITADOS — sem `descricao`, sem `id`,
 * sem `area`/`ocorrencia_texto`. Quem tem o código vê apenas o andamento.
 */
interface DenunciaAcompanhamento {
  protocolo: string
  tema: TemaDenuncia
  status: StatusDenuncia
  created_at: string
  resposta: string | null
  resposta_data: string | null
}

/** '' e undefined viram null; strings são aparadas. */
function textoOuNull(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const aparado = value.trim()
  return aparado === '' ? null : aparado
}

/** POST /api/denuncia — insere SÓ o conteúdo; o protocolo vem do default da tabela. */
export async function criarDenuncia(conteudo: DenunciaBody): Promise<DenunciaRecibo> {
  const tema = textoOuNull(conteudo.tema)
  if (tema == null || !(TEMAS as readonly string[]).includes(tema)) {
    throw new DenunciaError(400, 'Tema inválido. Escolha um dos temas do canal.')
  }
  const descricao = typeof conteudo.descricao === 'string' ? conteudo.descricao.trim() : ''
  if (descricao.length < 15) {
    throw new DenunciaError(400, 'A descrição deve ter pelo menos 15 caracteres.')
  }

  const { data, error } = await supabaseAdmin
    .from('denuncias')
    .insert({
      tema,
      area: textoOuNull(conteudo.area),
      ocorrencia_texto: textoOuNull(conteudo.ocorrencia_texto),
      descricao,
    })
    .select('protocolo, status, created_at')
    .single()
  if (error) throw error
  return data as DenunciaRecibo
}

/** GET /api/denuncia/acompanhar — busca por protocolo, devolvendo campos limitados. */
export async function acompanharDenuncia(protocolo: unknown): Promise<DenunciaAcompanhamento> {
  const codigo = textoOuNull(protocolo)?.toUpperCase() ?? null
  if (codigo == null) {
    throw new DenunciaError(400, 'Informe o protocolo da denúncia.')
  }

  const { data, error } = await supabaseAdmin
    .from('denuncias')
    .select('protocolo, tema, status, created_at, resposta, resposta_data')
    .eq('protocolo', codigo)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new DenunciaError(404, 'Protocolo não encontrado.')
  return data as DenunciaAcompanhamento
}

/** PATCH /api/denuncia/:id (RH/C-Level) — atualiza status e/ou registra a resposta. */
export async function atualizarDenuncia(id: string, body: DenunciaBody): Promise<Denuncia> {
  const campos: Record<string, unknown> = {}

  if ('status' in body) {
    const status = textoOuNull(body.status)
    if (status == null || !(STATUS as readonly string[]).includes(status)) {
      throw new DenunciaError(400, 'Status inválido. Use "recebida", "em_apuracao" ou "concluida".')
    }
    campos.status = status
  }
  if ('resposta' in body) {
    const resposta = textoOuNull(body.resposta)
    campos.resposta = resposta
    // Resposta registrada carimba a data (DATE, sem hora); limpar a resposta limpa a data.
    campos.resposta_data = resposta != null ? new Date().toISOString().slice(0, 10) : null
  }
  if (Object.keys(campos).length === 0) {
    throw new DenunciaError(400, 'Informe ao menos um campo para atualizar.')
  }

  const { data: existente, error: erroBusca } = await supabaseAdmin
    .from('denuncias')
    .select('id')
    .eq('id', id)
    .maybeSingle()
  if (erroBusca) throw erroBusca
  if (!existente) throw new DenunciaError(404, 'Denúncia não encontrada.')

  const { data, error } = await supabaseAdmin
    .from('denuncias')
    .update(campos)
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  return data as Denuncia
}
