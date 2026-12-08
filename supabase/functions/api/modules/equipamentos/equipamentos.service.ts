import { randomUUID } from 'node:crypto'
import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { AppError } from '../../_shared/errors.ts'
import type { ArquivoUpload } from '../../_shared/multipart.ts'
import type { AuthUser } from '../../_shared/types.ts'
import {
  lerAtualizacao,
  lerEntrega,
  sanitizarNomeArquivo,
  validarTermo,
  type Corpo,
} from './equipamentos.regras.ts'

/**
 * Service do Controle de equipamentos (0109) — o que cada pessoa recebeu ao
 * entrar e o que devolveu ao sair, um item por linha.
 *
 * ATENÇÃO: o client supabaseAdmin usa a service_role key e IGNORA o RLS. Quem
 * chega aqui já passou pelo `requireAcesso` das rotas (RH, C-Level e a função
 * Financeiro — os três leem e escrevem). As regras de cada campo moram em
 * `equipamentos.regras.ts`, idêntico nos dois backends.
 */

/** Erro de domínio com status HTTP — o controller traduz em `{ error }`. */
export class EquipamentosError extends AppError {
  constructor(status: number, message: string) {
    super(status, message)
    this.name = 'EquipamentosError'
  }
}

export interface Equipamento {
  id: string
  user_id: string
  descricao: string
  quantidade: number
  numero_serie: string | null
  valor: number | null
  entregue_em: string | null
  estado_entrega: string | null
  termo_path: string | null
  termo_nome: string | null
  status: string
  devolvido_em: string | null
  estado_devolucao: string | null
  observacao: string | null
  registrado_por: string | null
  baixa_por: string | null
  created_at: string
  updated_at: string
}

/** Quem pode receber equipamento — ativo ou desligado. */
export interface PessoaDoControle {
  id: string
  nome: string | null
  cargo: string | null
  setor: string | null
  data_contrato: string | null
  /** Data da saída, ou null para quem está ativo. */
  desligado_em: string | null
}

export const BUCKET_TERMOS = 'equipamentos-termos'
const SIGNED_URL_SEGUNDOS = 300

function hoje(): string {
  return new Date().toISOString().slice(0, 10)
}

async function buscar(id: string): Promise<Equipamento> {
  const { data, error } = await supabaseAdmin
    .from('equipamentos')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new EquipamentosError(404, 'Equipamento não encontrado.')
  return data as Equipamento
}

function exigirTermoValido(file: ArquivoUpload): void {
  const erro = validarTermo(file)
  if (erro != null) throw new EquipamentosError(400, erro)
}

/** Sobe o termo e devolve a key. A pasta é por pessoa (§6 da ARCHITECTURE). */
async function subirTermo(userId: string, file: ArquivoUpload): Promise<string> {
  const path = `${userId}/${randomUUID()}-${sanitizarNomeArquivo(file.originalname)}`
  const { error } = await supabaseAdmin.storage
    .from(BUCKET_TERMOS)
    .upload(path, file.buffer, { contentType: file.mimetype, upsert: false })
  if (error) throw error
  return path
}

/**
 * Apaga um termo do Storage sem derrubar a operação: a linha do banco já é a
 * verdade, e um arquivo órfão no bucket privado não aparece para ninguém.
 */
async function apagarTermo(path: string | null): Promise<void> {
  if (path == null) return
  await supabaseAdmin.storage.from(BUCKET_TERMOS).remove([path])
}

/**
 * GET /api/equipamentos — todos os itens e as pessoas que podem recebê-los.
 *
 * As pessoas vêm daqui, e não do frontend direto, porque a função Financeiro
 * é `colaborador` no papel: a policy de `profiles` devolveria só a linha dela,
 * e a tela mostraria "—" no lugar de todos os nomes.
 *
 * A conta protegida (a de administração) fica de fora, como no Cadastro.
 */
export async function listar(): Promise<{
  equipamentos: Equipamento[]
  pessoas: PessoaDoControle[]
}> {
  const [equipRes, perfisRes, desligRes] = await Promise.all([
    supabaseAdmin
      .from('equipamentos')
      .select('*')
      .order('created_at', { ascending: false }),
    supabaseAdmin
      .from('profiles')
      .select('id, nome, cargo, setor, data_contrato, protegido')
      .order('nome', { ascending: true }),
    supabaseAdmin.from('desligamentos').select('user_id, data'),
  ])
  if (equipRes.error) throw equipRes.error
  if (perfisRes.error) throw perfisRes.error
  if (desligRes.error) throw desligRes.error

  const saida = new Map<string, string>()
  for (const d of (desligRes.data ?? []) as { user_id: string; data: string }[]) {
    saida.set(d.user_id, d.data)
  }

  type Perfil = Omit<PessoaDoControle, 'desligado_em'> & { protegido?: boolean | null }
  const pessoas = ((perfisRes.data ?? []) as Perfil[])
    .filter((p) => p.protegido !== true)
    .map(({ protegido: _, ...p }) => ({ ...p, desligado_em: saida.get(p.id) ?? null }))

  return { equipamentos: (equipRes.data ?? []) as Equipamento[], pessoas }
}

/**
 * POST /api/equipamentos — registra a entrega de um item, com o termo opcional.
 *
 * O UPLOAD VEM ANTES DO INSERT: ao contrário, uma falha no Storage deixaria a
 * linha afirmando que há termo sem o arquivo existir. Se o insert falhar
 * depois, o arquivo recém-subido é apagado.
 */
export async function registrar(
  user: AuthUser,
  body: Corpo,
  file: ArquivoUpload | undefined,
): Promise<Equipamento> {
  const lido = lerEntrega(body)
  if (!lido.ok) throw new EquipamentosError(400, lido.erro)
  const campos = lido.valor

  const { data: pessoa, error: erroPessoa } = await supabaseAdmin
    .from('profiles')
    .select('id')
    .eq('id', campos.user_id)
    .maybeSingle()
  if (erroPessoa) throw erroPessoa
  if (!pessoa) throw new EquipamentosError(404, 'Pessoa não encontrada.')

  if (file) exigirTermoValido(file)
  const termoPath = file ? await subirTermo(campos.user_id, file) : null

  const { data, error } = await supabaseAdmin
    .from('equipamentos')
    .insert({
      ...campos,
      termo_path: termoPath,
      termo_nome: file ? file.originalname : null,
      registrado_por: user.id,
    })
    .select('*')
    .single()
  if (error) {
    await apagarTermo(termoPath)
    throw error
  }
  return data as Equipamento
}

/**
 * PATCH /api/equipamentos/:id — edita os dados ou dá a baixa.
 *
 * `baixa_por` acompanha o status: quem marca devolvido ou não devolvido fica
 * registrado, e voltar o item para "em uso" apaga o nome junto com a data.
 */
export async function atualizar(user: AuthUser, id: string, body: Corpo): Promise<Equipamento> {
  const atual = await buscar(id)
  const lido = lerAtualizacao(body, atual, hoje())
  if (!lido.ok) throw new EquipamentosError(400, lido.erro)
  const campos = lido.valor
  if ('status' in campos) campos.baixa_por = campos.status === 'em_uso' ? null : user.id

  const { data, error } = await supabaseAdmin
    .from('equipamentos')
    .update(campos)
    .eq('id', id)
    .select('*')
    .single()
  if (error) throw error
  return data as Equipamento
}

/**
 * POST /api/equipamentos/:id/termo — anexa ou SUBSTITUI o termo de entrega.
 *
 * Substitui porque o termo é um só por item: o anexo errado se corrige
 * mandando o certo. O arquivo antigo só sai do bucket depois que a linha já
 * aponta para o novo.
 */
export async function anexarTermo(
  id: string,
  file: ArquivoUpload | undefined,
): Promise<Equipamento> {
  if (!file) throw new EquipamentosError(400, 'Escolha o arquivo do termo de entrega.')
  exigirTermoValido(file)
  const atual = await buscar(id)
  const path = await subirTermo(atual.user_id, file)

  const { data, error } = await supabaseAdmin
    .from('equipamentos')
    .update({ termo_path: path, termo_nome: file.originalname })
    .eq('id', id)
    .select('*')
    .single()
  if (error) {
    await apagarTermo(path)
    throw error
  }
  await apagarTermo(atual.termo_path)
  return data as Equipamento
}

/** GET /api/equipamentos/:id/termo — signed URL de 5 minutos, como anexo. */
export async function termoSignedUrl(id: string): Promise<{ url: string; nome: string }> {
  const atual = await buscar(id)
  if (atual.termo_path == null) {
    throw new EquipamentosError(404, 'Este equipamento não tem termo de entrega anexado.')
  }
  const nome = atual.termo_nome ?? 'termo'
  const { data, error } = await supabaseAdmin.storage
    .from(BUCKET_TERMOS)
    .createSignedUrl(atual.termo_path, SIGNED_URL_SEGUNDOS, { download: nome })
  if (error) throw error
  return { url: data.signedUrl, nome }
}

/**
 * DELETE /api/equipamentos/:id — apaga o item digitado errado, e o termo dele.
 *
 * DELETE físico: um registro por engano não é histórico. O item real que não
 * voltou se marca "não devolvido" — não se apaga dívida por aqui.
 */
export async function excluir(id: string): Promise<void> {
  const atual = await buscar(id)
  const { error } = await supabaseAdmin.from('equipamentos').delete().eq('id', id)
  if (error) throw error
  await apagarTermo(atual.termo_path)
}
