import { rhIrrestrito } from '../../_shared/rhIrrestrito.ts'
import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { AppError } from '../../_shared/errors.ts'
import { BUCKET_FOTOS } from '../../_shared/fotoPerfil.ts'
import { urlDeImagem } from '../../_shared/imagem.ts'
import type { AuthUser } from '../../_shared/types.ts'

/**
 * Service do módulo Destaques do mês.
 *
 * ATENÇÃO: o client supabaseAdmin usa a service_role key e IGNORA o RLS.
 * Toda autorização (gestor do alvo, RH/C-Level, autor da indicação) é REVALIDADA
 * aqui, manualmente, a partir do usuário autenticado — nunca confie no frontend.
 *
 * Regra de autor: um líder destaca quem ele lidera (gestor_id) ou quem é do
 * SETOR dele — ver `autorizarAlvo`; RH/C-Level destacam qualquer um. Cada autor
 * tem UMA indicação por competência e categoria (unique autor_id+competencia+
 * categoria) — indicar de novo na MESMA categoria SUBSTITUI a do mês.
 */

/** Erro de domínio com status HTTP — o controller traduz em `{ error }`. */
export class DestaquesError extends AppError {
  constructor(status: number, message: string) {
    super(status, message)
    this.name = 'DestaquesError'
  }
}

export type DestaquesBody = Record<string, unknown>

const SIGNED_URL_SEGUNDOS = 300

export const CATEGORIAS = ['desempenho', 'valores', 'superacao', 'colaboracao'] as const
export type Categoria = (typeof CATEGORIAS)[number]

interface Destaque {
  id: string
  user_id: string
  autor_id: string
  categoria: Categoria
  setor: string | null
  justificativa: string | null
  competencia: string
  publicado_em: string | null
  publicado_por: string | null
  created_at: string
}

/** '' e undefined viram null; strings são aparadas. */
function textoOuNull(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const aparado = value.trim()
  return aparado === '' ? null : aparado
}

/** Hoje (ou a data dada) → 'AAAA-MM-01', a competência do mês de referência. */
export function primeiroDiaDoMes(date: Date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`
}

/**
 * Categoria do reconhecimento. Ausente vira 'desempenho' — é a que o original
 * deixa marcada por padrão, e recusar o envio por causa dela transformaria um
 * campo com valor default numa barreira.
 */
function normalizarCategoria(value: unknown): Categoria {
  const texto = textoOuNull(value)
  if (texto == null) return 'desempenho'
  if ((CATEGORIAS as readonly string[]).includes(texto)) return texto as Categoria
  throw new DestaquesError(
    400,
    `Categoria inválida. Use uma de: ${CATEGORIAS.join(', ')}.`,
  )
}

const COMPETENCIA_MES_RE = /^\d{4}-(0[1-9]|1[0-2])$/
const COMPETENCIA_DIA_RE = /^\d{4}-(0[1-9]|1[0-2])-01$/

/**
 * Normaliza a competência do body: aceita 'AAAA-MM' ou 'AAAA-MM-01' (sempre o
 * 1º dia do mês); ausente vira o mês atual. 400 quando o formato é inválido.
 */
function normalizarCompetencia(value: unknown): string {
  const texto = textoOuNull(value)
  if (texto == null) return primeiroDiaDoMes()
  if (COMPETENCIA_MES_RE.test(texto)) return `${texto}-01`
  if (COMPETENCIA_DIA_RE.test(texto)) return texto
  throw new DestaquesError(
    400,
    'Competência inválida. Use AAAA-MM ou AAAA-MM-01 (1º dia do mês de referência).',
  )
}

/**
 * Autoriza o autor a destacar o alvo e devolve o setor do alvo. 404 se o alvo
 * não existir.
 *
 * RH/C-Level destacam qualquer um. O LÍDER destaca quem ele lidera (`gestor_id`
 * apontando para ele) OU quem é do SETOR dele — a mesma régua que a 0056 já usa
 * para premiar um TIME ("o líder premia o time do setor dele, e é ele quem
 * responde por esse setor"). Premiar o time inteiro do Comercial já podia;
 * reconhecer UMA pessoa do Comercial é que não podia.
 *
 * É a razão de existir da 0087: onde o `gestor_id` não está preenchido — e ele
 * é campo de ficha, não obrigatório em lugar nenhum — a régua do gestor direto
 * sozinha esvazia o select do líder, e ele fica sem ter a quem reconhecer.
 *
 * NINGUÉM SE DESTACA, e a regra precisa ser explícita agora. Antes ela saía de
 * graça do `isGestorDe` (ninguém é gestor de si mesmo); a régua do setor tiraria
 * essa trava justamente do líder, que é do próprio setor. É a mesma regra que a
 * premiação já aplica com `siMesmo = 'nunca'`.
 */
async function autorizarAlvo(user: AuthUser, alvoId: string): Promise<{ setor: string | null }> {
  if (alvoId === user.id) {
    if (!rhIrrestrito(user)) {
      throw new DestaquesError(403, 'Você não pode destacar a si mesmo.')
    }
  }

  // `gestor_id` sai junto do setor, numa consulta só. O `isGestorDe` que morava
  // aqui fazia uma segunda ida ao banco para ler outra coluna da MESMA linha.
  const { data, error } = await supabaseAdmin
    .from('profiles')
    .select('id, setor, gestor_id')
    .eq('id', alvoId)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new DestaquesError(404, 'Colaborador não encontrado.')

  const setor = data.setor ?? null
  if (user.papel === 'rh' || user.papel === 'cfo') return { setor }
  if (data.gestor_id === user.id) return { setor }
  if (user.papel === 'lider' && user.setor != null && setor === user.setor) return { setor }
  if (!rhIrrestrito(user)) {
    throw new DestaquesError(
      403,
      'Você só pode destacar colaboradores liderados por você ou do seu setor.',
    )
  }
  /*
   * O RH IRRESTRITO cai aqui, e o retorno existe para o compilador: todos os
   * outros caminhos acima ou retornaram ou lançaram. Na prática o `rh` já saiu
   * no `return` de papel lá em cima — esta linha é o que o `tsc` precisa para
   * provar que a função não acaba sem valor.
   */
  return { setor }
}

/**
 * POST /api/destaques — líder/RH/C-Level reconhece um colaborador no mês.
 *
 * Upsert por (autor_id, competencia, CATEGORIA): o líder envia vários no mesmo
 * mês, um por categoria, como no original. Reenviar dentro da MESMA categoria
 * substitui — é correção, não um segundo reconhecimento.
 */
export async function indicarDestaque(user: AuthUser, body: DestaquesBody): Promise<Destaque> {
  const alvoId = textoOuNull(body.user_id)
  if (!alvoId) {
    throw new DestaquesError(400, 'Informe o user_id do colaborador destacado.')
  }

  const competencia = normalizarCompetencia(body.competencia)
  const categoria = normalizarCategoria(body.categoria)
  const { setor } = await autorizarAlvo(user, alvoId)

  const { data, error } = await supabaseAdmin
    .from('destaques')
    .upsert(
      {
        user_id: alvoId,
        autor_id: user.id,
        categoria,
        setor,
        justificativa: textoOuNull(body.justificativa),
        competencia,
      },
      { onConflict: 'autor_id,competencia,categoria' },
    )
    .select('*')
    .single()
  if (error) throw error
  return data as Destaque
}

/**
 * DELETE /api/destaques/:id — remove a indicação. Autorizado para o autor da
 * indicação e para RH/C-Level; o mês do autor volta a ficar pendente.
 */
export async function removerDestaque(user: AuthUser, id: string): Promise<void> {
  const { data, error } = await supabaseAdmin
    .from('destaques')
    .select('*')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new DestaquesError(404, 'Destaque não encontrado.')

  const destaque = data as Destaque
  if (destaque.autor_id !== user.id && user.papel !== 'rh' && user.papel !== 'cfo') {
    if (!rhIrrestrito(user)) {
      throw new DestaquesError(403, 'Apenas quem indicou o destaque ou o RH podem removê-lo.')
    }
  }

  const { error: delError } = await supabaseAdmin.from('destaques').delete().eq('id', id)
  if (delError) throw delError
}

const COMPETENCIA_PUBLICAVEL_RE = /^\d{4}-\d{2}-01$/

const COMPETENCIA_INVALIDA =
  'Competência inválida. Use AAAA-MM-01 (1º dia do mês de referência).'

function competenciaPublicavel(value: unknown): string {
  const texto = textoOuNull(value)
  if (texto == null || !COMPETENCIA_PUBLICAVEL_RE.test(texto)) {
    throw new DestaquesError(400, COMPETENCIA_INVALIDA)
  }
  const data = new Date(`${texto}T00:00:00.000Z`)
  if (Number.isNaN(data.getTime()) || data.toISOString().slice(0, 10) !== texto) {
    throw new DestaquesError(400, COMPETENCIA_INVALIDA)
  }
  return texto
}

function pedidoDePublicacao(value: unknown): boolean {
  if (typeof value !== 'boolean') {
    throw new DestaquesError(
      400,
      'Informe publicar: true para publicar o mês ou false para recolher a publicação.',
    )
  }
  return value
}

async function estampar(competencia: string, autorId: string): Promise<number> {
  const { data, error } = await supabaseAdmin
    .from('destaques')
    .update({ publicado_em: new Date().toISOString(), publicado_por: autorId })
    .eq('competencia', competencia)
    .is('publicado_em', null)
    .select('id')
  if (error) throw error
  return data?.length ?? 0
}

async function recolher(competencia: string): Promise<number> {
  const { data, error } = await supabaseAdmin
    .from('destaques')
    .update({ publicado_em: null, publicado_por: null })
    .eq('competencia', competencia)
    .not('publicado_em', 'is', null)
    .select('id')
  if (error) throw error
  return data?.length ?? 0
}

async function contarDaCompetencia(
  competencia: string,
): Promise<{ publicados: number; total: number }> {
  const { data, error } = await supabaseAdmin
    .from('destaques')
    .select('publicado_em')
    .eq('competencia', competencia)
  if (error) throw error
  const linhas = (data ?? []) as { publicado_em: string | null }[]
  return {
    publicados: linhas.filter((linha) => linha.publicado_em != null).length,
    total: linhas.length,
  }
}

export interface ResultadoDaPublicacao {
  ok: true
  alterados: number
  publicados: number
  total: number
}

export async function publicarDestaques(
  user: AuthUser,
  body: DestaquesBody,
): Promise<ResultadoDaPublicacao> {
  const competencia = competenciaPublicavel(body.competencia)
  const publicar = pedidoDePublicacao(body.publicar)

  const alterados = publicar
    ? await estampar(competencia, user.id)
    : await recolher(competencia)

  const { publicados, total } = await contarDaCompetencia(competencia)
  return { ok: true, alterados, publicados, total }
}

async function temDestaquePublicado(id: string, competencia: string): Promise<boolean> {
  if (id === '') return false

  const { data: saiu, error: erroSaiu } = await supabaseAdmin
    .from('desligamentos')
    .select('user_id')
    .eq('user_id', id)
    .maybeSingle()
  if (erroSaiu) throw erroSaiu
  if (saiu) return false

  const { data, error } = await supabaseAdmin
    .from('destaques')
    .select('id')
    .eq('user_id', id)
    .eq('competencia', competencia)
    .not('publicado_em', 'is', null)
    .limit(1)
  if (error) throw error
  return (data?.length ?? 0) > 0
}

export async function fotoDoDestaque(
  id: string,
  competencia: string = primeiroDiaDoMes(),
): Promise<{ url: string }> {
  if (!(await temDestaquePublicado(id, competencia))) {
    throw new DestaquesError(404, 'Esta pessoa não está nos destaques publicados deste mês.')
  }

  const { data, error } = await supabaseAdmin
    .from('fichas')
    .select('foto_path')
    .eq('user_id', id)
    .maybeSingle()
  if (error) throw error

  const fotoPath = (data?.foto_path as string | null | undefined) ?? null
  if (!fotoPath) throw new DestaquesError(404, 'Esta pessoa não tem foto anexada.')

  const url = await urlDeImagem(supabaseAdmin.storage, {
    bucket: BUCKET_FOTOS,
    path: fotoPath,
    medida: 'rosto',
    segundos: SIGNED_URL_SEGUNDOS,
  })
  return { url }
}
