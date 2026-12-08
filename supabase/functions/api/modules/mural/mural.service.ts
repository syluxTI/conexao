import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { AppError } from '../../_shared/errors.ts'
import { BUCKET_FOTOS } from '../../_shared/fotoPerfil.ts'
import { urlDeImagem } from '../../_shared/imagem.ts'

/** Signed URL curta, como em todo o resto do portal. */
const SIGNED_URL_SEGUNDOS = 300

export class MuralError extends AppError {
  constructor(status: number, message: string) {
    super(status, message)
    this.name = 'MuralError'
  }
}

/** 'AAAA-MM-DD' de hoje. Recebido de fora nos testes; em produção é o relógio. */
function hojeIso(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/**
 * A pessoa está no mural do mês de `referencia`?
 *
 * ESTA É A AUTORIZAÇÃO DA ROTA, e por isso ela é feita aqui e não na tela.
 *
 * A foto vive em bucket PRIVADO e até hoje só RH/C-Level conseguia uma URL
 * assinada dela (`GET /api/cadastro/prestadores/:id/foto`, restrita por
 * `requireRole`). O mural precisa mostrar a foto de quem faz aniversário para a
 * empresa inteira — mas isso não pode virar "qualquer pessoa logada baixa a
 * foto de qualquer pessoa". Se fosse só trocar o `requireRole` por
 * `requireAuth` na rota que já existe, era exatamente isso que aconteceria.
 *
 * Então a permissão não é do CHAMADOR, é do ALVO: assina-se a foto de quem está
 * no mural deste mês, e de mais ninguém. Quem não está recebe 404 — o mesmo que
 * quem não tem foto, para a resposta não servir de sonda ("esta pessoa existe e
 * tem foto, só não posso ver").
 *
 * A conta é refeita aqui em vez de chamar `mural_do_mes()`: aquela função é
 * SECURITY DEFINER e se apoia em `auth.uid()`, que não existe do lado do
 * service_role. Repetir a regra em dois lugares é ruim, e por isso os dois
 * lados têm teste em cima da MESMA lista de casos (ver `mural.test.ts`).
 */
async function estaNoMural(id: string, referencia: string): Promise<boolean> {
  const [ano, mes] = referencia.split('-')

  // Desligado não está no mural, nem que faça aniversário hoje.
  const { data: saiu, error: erroSaiu } = await supabaseAdmin
    .from('desligamentos')
    .select('user_id')
    .eq('user_id', id)
    .maybeSingle()
  if (erroSaiu) throw erroSaiu
  if (saiu) return false

  const { data: perfil, error: erroPerfil } = await supabaseAdmin
    .from('profiles')
    .select('data_contrato')
    .eq('id', id)
    .maybeSingle()
  if (erroPerfil) throw erroPerfil

  // Boas-vindas: contratado NESTE mês deste ano.
  const contrato = (perfil?.data_contrato as string | null | undefined) ?? null
  if (contrato != null && contrato.slice(0, 7) === `${ano}-${mes}`) return true

  const { data: ficha, error: erroFicha } = await supabaseAdmin
    .from('fichas')
    .select('nascimento')
    .eq('user_id', id)
    .maybeSingle()
  if (erroFicha) throw erroFicha

  // Aniversário: o MÊS bate; o ano, de propósito, não entra na conta.
  const nascimento = (ficha?.nascimento as string | null | undefined) ?? null
  return nascimento != null && nascimento.slice(5, 7) === mes
}

/**
 * GET /api/mural/:id/foto — signed URL da foto de quem está no mural do mês.
 * 404 tanto para quem não está no mural quanto para quem não tem foto.
 */
export async function fotoDoMural(
  id: string,
  referencia: string = hojeIso(),
): Promise<{ url: string }> {
  if (!(await estaNoMural(id, referencia))) {
    throw new MuralError(404, 'Esta pessoa não está no mural deste mês.')
  }

  const { data, error } = await supabaseAdmin
    .from('fichas')
    .select('foto_path')
    .eq('user_id', id)
    .maybeSingle()
  if (error) throw error

  const fotoPath = (data?.foto_path as string | null | undefined) ?? null
  if (!fotoPath) throw new MuralError(404, 'Esta pessoa não tem foto anexada.')

  const url = await urlDeImagem(supabaseAdmin.storage, {
    bucket: BUCKET_FOTOS,
    path: fotoPath,
    medida: 'rosto',
    segundos: SIGNED_URL_SEGUNDOS,
  })
  return { url }
}
