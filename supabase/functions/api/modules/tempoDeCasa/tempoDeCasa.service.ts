import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { AppError } from '../../_shared/errors.ts'
import { BUCKET_FOTOS } from '../../_shared/fotoPerfil.ts'
import { urlsDeImagens } from '../../_shared/imagem.ts'

const SIGNED_URL_SEGUNDOS = 300

export class TempoDeCasaError extends AppError {
  constructor(status: number, message: string) {
    super(status, message)
    this.name = 'TempoDeCasaError'
  }
}

export interface PessoaNoCronograma {
  id: string
  nome: string | null
  cargo: string | null
  setor: string | null
  admissao: string | null
  fotoUrl: string | null
}

async function fotosDoQuadro(ids: string[]): Promise<Map<string, string>> {
  const porUsuario = new Map<string, string>()
  if (ids.length === 0) return porUsuario

  const { data, error } = await supabaseAdmin
    .from('fichas')
    .select('user_id, foto_path')
    .not('foto_path', 'is', null)
  if (error) throw error

  const doQuadro = new Set(ids)
  const donoDoCaminho = new Map<string, string>()
  for (const f of (data ?? []) as Array<{ user_id: string; foto_path: string | null }>) {
    if (f.foto_path && doQuadro.has(f.user_id)) donoDoCaminho.set(f.foto_path, f.user_id)
  }
  if (donoDoCaminho.size === 0) return porUsuario

  const assinadas = await urlsDeImagens(
    supabaseAdmin.storage,
    BUCKET_FOTOS,
    [...donoDoCaminho.keys()],
    'rosto',
    SIGNED_URL_SEGUNDOS,
  )

  for (const [caminho, url] of assinadas) {
    const dono = donoDoCaminho.get(caminho)
    if (dono != null) porUsuario.set(dono, url)
  }
  return porUsuario
}

export async function listarCronograma(): Promise<{ pessoas: PessoaNoCronograma[] }> {
  const { data, error } = await supabaseAdmin
    .from('profiles')
    .select('id, nome, cargo, setor, data_contrato')
    .order('nome', { ascending: true })
  if (error) throw error

  const { data: saidas, error: erroSaidas } = await supabaseAdmin
    .from('desligamentos')
    .select('user_id')
  if (erroSaidas) throw erroSaidas
  const desligados = new Set((saidas ?? []).map((s) => (s as { user_id: string }).user_id))

  type Perfil = {
    id: string
    nome: string | null
    cargo: string | null
    setor: string | null
    data_contrato: string | null
  }
  const ativos = ((data ?? []) as Perfil[]).filter((p) => !desligados.has(p.id))
  const fotos = await fotosDoQuadro(ativos.map((p) => p.id))

  const pessoas = ativos.map((p) => ({
    id: p.id,
    nome: p.nome,
    cargo: p.cargo,
    setor: p.setor,
    admissao: p.data_contrato,
    fotoUrl: fotos.get(p.id) ?? null,
  }))
  return { pessoas }
}
