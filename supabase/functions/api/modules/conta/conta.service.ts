import { randomUUID } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'
import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { senhaDeNascimento } from '../../_shared/documento.ts'
import { AppError } from '../../_shared/errors.ts'
import { BUCKET_FOTOS, problemaNaFoto, type ArquivoDeFoto } from '../../_shared/fotoPerfil.ts'
import { urlDeImagem } from '../../_shared/imagem.ts'

export class ContaError extends AppError {
  constructor(status: number, message: string) {
    super(status, message)
    this.name = 'ContaError'
  }
}

/**
 * No Edge Runtime a URL e a chave anônima são injetadas pela plataforma
 * (no Express elas vêm do env validado em config/env.ts).
 */
const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? ''
const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY') ?? ''

/** Tamanho mínimo da senha escolhida pelo usuário. */
export const SENHA_MIN = 8

/** Mesma regra do frontend; aqui é a autoridade — o cliente só antecipa o aviso. */
export function validarSenhaNova(senhaAtual: string, senhaNova: string): string | null {
  if (senhaNova.length < SENHA_MIN) return `A nova senha precisa ter ao menos ${SENHA_MIN} caracteres.`
  if (senhaNova.trim() === '') return 'A nova senha não pode ser só espaços.'
  if (senhaNova === senhaAtual) return 'A nova senha precisa ser diferente da atual.'
  return null
}

/**
 * Confere a senha atual do próprio usuário.
 *
 * O `secure_password_change` do Supabase está DESLIGADO neste projeto, então
 * `updateUser({ password })` trocaria a senha sem reautenticar — quem sentasse
 * numa sessão aberta trocaria a senha sem saber a antiga. A verificação, então,
 * é nossa: um login descartável com a senha informada.
 *
 * Client novo a cada chamada, com a chave anônima: o `supabaseAdmin` é
 * compartilhado por todo o processo e um `signInWithPassword` nele trocaria o
 * estado de auth do client que valida os tokens de todo mundo.
 */
async function senhaAtualConfere(email: string, senha: string): Promise<boolean> {
  const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { error } = await client.auth.signInWithPassword({ email, password: senha })
  // `scope: 'local'` de propósito: o padrão do signOut é 'global' e revogaria
  // TODAS as sessões do usuário — inclusive a aba de onde ele pediu a troca.
  // O refresh token que este login criou fica só na memória deste processo.
  await client.auth.signOut({ scope: 'local' })
  return error == null
}

/**
 * POST /api/conta/senha — troca a senha do próprio usuário autenticado.
 * Exige a senha atual. Não existe caminho para trocar a senha de outra pessoa
 * por aqui: o id vem de `req.user`, nunca do corpo.
 */
export async function trocarSenha(
  userId: string,
  email: string | null,
  body: { senha_atual?: unknown; senha_nova?: unknown },
): Promise<void> {
  const senhaAtual = typeof body.senha_atual === 'string' ? body.senha_atual : ''
  const senhaNova = typeof body.senha_nova === 'string' ? body.senha_nova : ''

  if (senhaAtual === '') throw new ContaError(400, 'Informe a senha atual.')
  if (senhaNova === '') throw new ContaError(400, 'Informe a nova senha.')

  const problema = validarSenhaNova(senhaAtual, senhaNova)
  if (problema) throw new ContaError(400, problema)

  if (!email) {
    throw new ContaError(400, 'Sua conta não tem e-mail de acesso. Fale com o RH.')
  }
  if (!(await senhaAtualConfere(email, senhaAtual))) {
    throw new ContaError(400, 'Senha atual incorreta.')
  }

  const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, { password: senhaNova })
  if (error) {
    throw new ContaError(400, `Não foi possível trocar a senha: ${error.message}`)
  }
}

/**
 * POST /api/conta/primeira-senha — a saída do gate.
 *
 * NÃO pede a senha atual, de propósito: a sessão já é a prova de que a pessoa
 * tinha a credencial provisória (foi com ela que entrou), e pedir de novo o
 * aniversário que ela acabou de digitar é atrito sem ganho.
 *
 * Recusa senha igual à data de nascimento — sem isso o gate seria teatro: a
 * pessoa "criaria" a senha repetindo justamente a que qualquer colega adivinha.
 */
export async function definirPrimeiraSenha(
  userId: string,
  body: { senha_nova?: unknown; confirmacao?: unknown },
): Promise<void> {
  const senhaNova = typeof body.senha_nova === 'string' ? body.senha_nova : ''
  const confirmacao = typeof body.confirmacao === 'string' ? body.confirmacao : ''

  if (senhaNova === '') throw new ContaError(400, 'Informe a nova senha.')
  if (senhaNova.length < SENHA_MIN) {
    throw new ContaError(400, `A nova senha precisa ter ao menos ${SENHA_MIN} caracteres.`)
  }
  if (senhaNova.trim() === '') throw new ContaError(400, 'A nova senha não pode ser só espaços.')
  if (senhaNova !== confirmacao) {
    throw new ContaError(400, 'A confirmação não confere com a nova senha.')
  }

  const { data: ficha, error: erroFicha } = await supabaseAdmin
    .from('fichas')
    .select('nascimento')
    .eq('user_id', userId)
    .maybeSingle()
  if (erroFicha) throw erroFicha

  const nascimento = senhaDeNascimento((ficha?.nascimento as string | null | undefined) ?? null)
  if (nascimento != null && senhaNova === nascimento) {
    throw new ContaError(
      400,
      'Escolha uma senha diferente da sua data de nascimento — ela é a senha provisória.',
    )
  }

  // Ordem importa: a senha PRIMEIRO. Se o update do perfil falhar depois, a
  // pessoa fica no gate já com a senha nova e é só repetir. Na ordem inversa,
  // ela sairia do gate sem ter senha própria — bem pior.
  const { error } = await supabaseAdmin.auth.admin.updateUserById(userId, { password: senhaNova })
  if (error) throw new ContaError(400, `Não foi possível criar a senha: ${error.message}`)

  const { error: erroPerfil } = await supabaseAdmin
    .from('profiles')
    .update({
      senha_provisoria: false,
      senha_provisoria_expira_em: null,
      senha_definida_em: new Date().toISOString(),
    })
    .eq('id', userId)
  if (erroPerfil) throw erroPerfil
}

/* ─────────────────────────── Foto de perfil ────────────────────────────── */

/**
 * A foto de rosto da pessoa, a mesma que o RH vê na ficha: `fichas.foto_path`,
 * no bucket privado `fotos-prestadores`.
 *
 * POR QUE ESTAS DUAS ROTAS EXISTEM
 *   Subir foto só era possível pelo RH (`POST /cadastro/prestadores/:id/foto`,
 *   `requireRole('rh')`) ou no autocadastro por convite. Quem já estava dentro
 *   do portal não tinha como trocar a própria foto, nem como VER a que está lá:
 *   a leitura também é RH/C-Level.
 *
 * O ID SAI DO TOKEN, sempre — como em todo o módulo Conta. Não há `:id` para
 * trocar, então não existe forma de mexer na foto de outra pessoa.
 */

/** Segundos de validade da URL assinada da própria foto. */
const FOTO_URL_SEGUNDOS = 300

/**
 * Nome de arquivo seguro para virar chave no Storage — cópia local, como nos
 * outros módulos que sobem arquivo.
 */
function sanitizarNomeArquivo(nome: string): string {
  const limpo = nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // remove acentos (marcas combinantes do NFD)
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_{2,}/g, '_')
    .slice(-80) // preserva o fim (extensão)
  return limpo === '' ? 'foto' : limpo
}

/** GET /api/conta/foto — URL assinada da própria foto, ou `url: null`. */
export async function minhaFotoUrl(userId: string): Promise<{ url: string | null }> {
  const { data, error } = await supabaseAdmin
    .from('fichas')
    .select('foto_path')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw error

  const caminho = (data?.foto_path as string | null | undefined) ?? null
  // Sem foto NÃO é erro: é o estado de quase todo mundo hoje, e um 404 aqui
  // faria a tela pintar mensagem de falha onde só falta a pessoa enviar uma.
  if (!caminho) return { url: null }

  const url = await urlDeImagem(supabaseAdmin.storage, {
    bucket: BUCKET_FOTOS,
    path: caminho,
    medida: 'rostoGrande',
    segundos: FOTO_URL_SEGUNDOS,
  })
  return { url }
}

/**
 * POST /api/conta/foto (multipart, campo `foto`) — troca a própria foto.
 *
 * A ficha pode não existir ainda (perfil criado sem dossiê), então é upsert.
 * A foto antiga só é apagada DEPOIS que a nova está gravada na ficha: se a
 * ordem fosse a inversa e o update falhasse, a pessoa ficaria apontando para um
 * objeto que já não existe — sem foto nenhuma, e sem volta.
 */
export async function trocarMinhaFoto(
  userId: string,
  arquivo: ArquivoDeFoto & { buffer: Uint8Array },
): Promise<{ url: string | null }> {
  const problema = problemaNaFoto(arquivo)
  if (problema != null) throw new ContaError(400, problema)

  const { data: ficha, error: erroFicha } = await supabaseAdmin
    .from('fichas')
    .select('user_id, foto_path')
    .eq('user_id', userId)
    .maybeSingle()
  if (erroFicha) throw erroFicha
  const anterior = (ficha?.foto_path as string | null | undefined) ?? null

  // O nome original nunca vira a chave: UUID na frente e nome sanitizado. Dois
  // "foto.jpg" não se sobrescrevem, e nome de arquivo não vira caminho.
  const chave = `${userId}/${randomUUID()}-${sanitizarNomeArquivo(arquivo.originalname)}`
  const { error: erroUpload } = await supabaseAdmin.storage
    .from(BUCKET_FOTOS)
    .upload(chave, arquivo.buffer, { contentType: arquivo.mimetype })
  if (erroUpload) throw erroUpload

  const { error: erroGravar } = await supabaseAdmin.from('fichas').upsert(
    { user_id: userId, foto_path: chave, foto_nome: arquivo.originalname },
    { onConflict: 'user_id' },
  )
  if (erroGravar) throw erroGravar

  if (anterior) {
    // Falha aqui não desfaz a troca: a foto nova já é a da pessoa. Deixar um
    // objeto órfão no bucket é bem melhor que devolver erro numa troca que deu
    // certo — por isso o erro é registrado, e não propagado.
    const { error } = await supabaseAdmin.storage.from(BUCKET_FOTOS).remove([anterior])
    if (error) console.error('[conta] foto antiga não removida:', anterior, error)
  }

  return minhaFotoUrl(userId)
}
