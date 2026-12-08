import { createClient } from '@supabase/supabase-js'
import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { normalizarDocumento } from '../../_shared/documento.ts'
import { AppError } from '../../_shared/errors.ts'

/**
 * Login por CNPJ (prestador PJ) ou CPF (CLT), como no protótipo.
 *
 * POR QUE ISTO EXISTE NO BACKEND
 *   O Supabase Auth é baseado em e-mail — não há login por documento. Então o
 *   servidor resolve documento → e-mail lendo `fichas` com service_role (a RLS
 *   dessa tabela só libera o dono e o RH, e quem tenta entrar ainda não é
 *   ninguém), e só então autentica.
 *
 * POR QUE NÃO E-MAIL SINTÉTICO (<cnpj>@prestador.local)
 *   Amarraria a identidade de login ao documento: corrigir um CNPJ digitado
 *   errado obrigaria a trocar o e-mail da conta no Auth. E a pessoa só entraria
 *   pelo documento usado no cadastro, quando o pedido é aceitar CPF OU CNPJ.
 */

/**
 * URL e anon key com fail-fast.
 *
 * `Deno.env.get(...) ?? ''` — como está no conta.service — faria o
 * `signInWithPassword` falhar contra um host vazio, e o usuário veria
 * "Documento ou senha incorretos" enquanto o problema é configuração.
 */
function exigirEnv(nome: string): string {
  const v = Deno.env.get(nome)
  if (!v) throw new Error(`Variável ${nome} ausente nos secrets da Edge Function.`)
  return v
}

export class LoginError extends AppError {
  constructor(status: number, message: string) {
    super(status, message)
    this.name = 'LoginError'
  }
}

/**
 * Mensagem ÚNICA para todo caminho de falha.
 *
 * Documento inexistente e senha errada respondem igual, de propósito: distinguir
 * os dois transformaria a rota num oráculo que confirma quais CNPJs estão
 * cadastrados na BRL — e ela é pública, sem token nenhum.
 */
const RECUSA = 'Documento ou senha incorretos.'

export interface SessaoLogin {
  access_token: string
  refresh_token: string
}

/**
 * POST /api/public/login — autentica por documento.
 *
 * O e-mail continua funcionando pelo caminho normal, direto no Supabase pelo
 * frontend; esta rota existe só para o caso do documento.
 */
export async function loginPorDocumento(
  documentoBruto: unknown,
  senhaBruta: unknown,
): Promise<SessaoLogin> {
  const senha = typeof senhaBruta === 'string' ? senhaBruta : ''
  const doc = normalizarDocumento(typeof documentoBruto === 'string' ? documentoBruto : '')
  if (doc == null || senha === '') throw new LoginError(401, RECUSA)

  const email = await emailDoDocumento(doc.digitos)
  if (email == null) throw new LoginError(401, RECUSA)

  // Client novo e descartável: o `supabaseAdmin` é compartilhado pelo processo
  // e um signInWithPassword nele trocaria o estado de auth de quem valida os
  // tokens de todo mundo. Mesmo cuidado do `senhaAtualConfere` em conta.service.
  const client = createClient(exigirEnv('SUPABASE_URL'), exigirEnv('SUPABASE_ANON_KEY'), {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data, error } = await client.auth.signInWithPassword({ email, password: senha })
  if (error || !data.session) throw new LoginError(401, RECUSA)

  return {
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  }
}

/**
 * Acha o e-mail de quem tem esse documento.
 *
 * A comparação é por DÍGITOS, não pelo texto da coluna: as fichas vieram de
 * planilha e o mesmo CNPJ aparece como "65.867.249/0001-44" ou
 * "65867249000144". Um `eq` na coluna crua acharia um e não o outro.
 *
 * Como não dá para normalizar dentro do Postgres sem uma coluna gerada, a
 * varredura é em memória — são dezenas de fichas, não milhões.
 */
async function emailDoDocumento(digitos: string): Promise<string | null> {
  const { data, error } = await supabaseAdmin
    .from('fichas')
    .select('user_id, cpf, cnpj, email_pessoal')
  if (error) throw error

  const candidatas = (data ?? []).filter((f) => {
    const cpf = normalizarDocumento(f.cpf as string | null)
    const cnpj = normalizarDocumento(f.cnpj as string | null)
    return cpf?.digitos === digitos || cnpj?.digitos === digitos
  })

  // Dois donos para o mesmo documento é dado quebrado, não um login válido.
  // Recusar é o único desfecho seguro: escolher "o primeiro" deixaria alguém
  // entrar na conta de outra pessoa.
  if (candidatas.length !== 1) return null

  const ficha = candidatas[0]
  // O e-mail de LOGIN é o do Auth, não o `email_pessoal` da ficha — eles podem
  // divergir, e é o do Auth que autentica.
  const { data: usuario, error: erroUsuario } = await supabaseAdmin.auth.admin.getUserById(
    ficha.user_id as string,
  )
  if (erroUsuario || !usuario.user?.email) return null
  return usuario.user.email
}
