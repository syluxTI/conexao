import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { senhaDeNascimento, validarCnpj, validarCpf } from '../../_shared/documento.ts'
import { problemaNaFoto } from '../../_shared/fotoPerfil.ts'
import {
  CadastroError,
  extrairFichaPublica,
  anexarArquivoFicha,
  problemaNoDocumentoDaFicha,
  salvarFotoPrestador,
  type ArquivoUpload,
} from './cadastro.service.ts'

/**
 * Convite de autocadastro: o RH gera um link nominal, envia ao prestador, e ele
 * preenche a própria ficha.
 *
 * Antes o RH digitava as 33 chaves da ficha por outra pessoa. Agora quem sabe o
 * dado é quem preenche — e o que o RH sabe (cargo, setor, tipo de contrato,
 * data de contratação) viaja no convite, para o prestador não declarar o próprio
 * cargo nem escolher se é PJ ou CLT (essa escolha decide se o login dele será
 * por CNPJ ou por CPF).
 */

/** Quanto tempo a senha de aniversário vale depois do cadastro. */
const DIAS_SENHA_PROVISORIA = 15

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export interface Convite {
  id: string
  nome: string
  tipo_contrato: 'pj' | 'clt'
  cargo: string | null
  setor: string | null
  data_contrato: string | null
  expira_em: string | null
}

function texto(valor: unknown): string {
  return typeof valor === 'string' ? valor.trim() : ''
}

/**
 * Token do link e o hash que vai para o banco.
 *
 * `crypto.getRandomValues` e `crypto.subtle` são globais no Node 22 e no Deno —
 * usá-los mantém este arquivo IDÊNTICO nos dois backends, que é o que o
 * CLAUDE.md pede. O token cru só existe na resposta que o cria; a tabela guarda
 * apenas o sha256, para que um dump não vire um molho de chaves.
 */
export function gerarToken(): string {
  const bytes = new Uint8Array(32)
  globalThis.crypto.getRandomValues(bytes)
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

export async function hashToken(token: string): Promise<string> {
  const buf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** POST /api/cadastro/convites (RH) — cria o convite e devolve o token UMA vez. */
export async function gerarConvite(
  autorId: string,
  body: Record<string, unknown>,
): Promise<{ convite: Convite; token: string }> {
  const nome = texto(body.nome)
  if (!nome) throw new CadastroError(400, 'Informe o nome do prestador que vai receber o link.')

  const tipoContrato = texto(body.tipo_contrato) || 'pj'
  if (tipoContrato !== 'pj' && tipoContrato !== 'clt') {
    throw new CadastroError(400, 'Tipo de contrato inválido. Use pj ou clt.')
  }

  const dataContrato = texto(body.data_contrato)
  if (dataContrato !== '' && !DATE_RE.test(dataContrato)) {
    throw new CadastroError(400, 'Data de contratação inválida. Use o formato AAAA-MM-DD.')
  }

  // O valor combinado viaja no convite porque a ficha o mostra em LEITURA para
  // a pessoa conferir. Valor digitado por quem está sendo contratado é acordo
  // de uma parte só.
  const valorBruto = body.valor_mensal
  const valorMensal =
    valorBruto == null || valorBruto === '' ? null : Number(valorBruto)
  if (valorMensal != null && (!Number.isFinite(valorMensal) || valorMensal < 0)) {
    throw new CadastroError(400, 'Valor mensal inválido. Informe um número maior ou igual a zero.')
  }

  const token = gerarToken()
  const { data, error } = await supabaseAdmin
    .from('convites_cadastro')
    .insert({
      token_hash: await hashToken(token),
      nome,
      tipo_contrato: tipoContrato,
      cargo: texto(body.cargo) || null,
      setor: texto(body.setor) || null,
      data_contrato: dataContrato || null,
      valor_mensal: valorMensal,
      // Sem prazo (0048): o que limita o convite é o uso único e a revogação.
      expira_em: null,
      criado_por: autorId,
    })
    .select('id, nome, tipo_contrato, cargo, setor, data_contrato, expira_em')
    .single()
  if (error) throw error

  return { convite: data as Convite, token }
}

/** DELETE /api/cadastro/convites/:id (RH) — revoga sem apagar a trilha. */
export async function revogarConvite(id: string): Promise<void> {
  const { error } = await supabaseAdmin
    .from('convites_cadastro')
    .update({ revogado_em: new Date().toISOString() })
    .eq('id', id)
    .is('usado_em', null)
  if (error) throw error
}

/**
 * GET /api/public/convites/:token — o que a página pública pode saber.
 *
 * Devolve o MÍNIMO: primeiro nome (só para a pessoa reconhecer que o link é
 * dela) e o tipo de contrato (decide se o formulário pede CNPJ ou CPF). Nada de
 * nome completo, cargo, salário ou quem criou — se o link for encaminhado, o
 * estrago informacional é um primeiro nome.
 *
 * Inexistente, expirado, usado ou revogado devolvem o MESMO 404, como faz
 * `vagaPublica`: mensagens diferentes contariam a quem tem um token qualquer se
 * ele já existiu.
 */
export async function convitePublico(
  token: string,
): Promise<{
  primeiro_nome: string
  tipo_contrato: 'pj' | 'clt'
  cargo: string | null
  setor: string | null
  data_contrato: string | null
  valor_mensal: number | null
  expira_em: string | null
}> {
  const naoServe = new CadastroError(
    404,
    'Este link de cadastro não é válido ou já expirou. Fale com o RH.',
  )
  if (!token) throw naoServe

  const { data, error } = await supabaseAdmin
    .from('convites_cadastro')
    .select('nome, tipo_contrato, cargo, setor, data_contrato, valor_mensal, expira_em, usado_em, revogado_em')
    .eq('token_hash', await hashToken(token))
    .maybeSingle()
  if (error) throw error
  if (!data) throw naoServe

  const c = data as {
    nome: string
    tipo_contrato: 'pj' | 'clt'
    cargo: string | null
    setor: string | null
    data_contrato: string | null
    valor_mensal: number | null
    expira_em: string | null
    usado_em: string | null
    revogado_em: string | null
  }
  if (c.usado_em != null || c.revogado_em != null) {
    throw naoServe
  }

  return {
    primeiro_nome: c.nome.trim().split(/\s+/)[0] ?? c.nome,
    tipo_contrato: c.tipo_contrato,
    // O que o RH combinou, para a pessoa CONFERIR — nunca editar.
    cargo: c.cargo,
    setor: c.setor,
    data_contrato: c.data_contrato,
    valor_mensal: c.valor_mensal,
    expira_em: c.expira_em,
  }
}

/**
 * POST /api/public/convites/:token/cadastro — o prestador cria a própria conta.
 *
 * Rota PÚBLICA: nada aqui pode confiar no corpo. Em especial, `extrairPerfil`
 * NÃO é usada — ela aceita `papel` no body, o que seria um caminho aberto para
 * alguém se promover a RH. O que vai para `profiles` é whitelist literal, e
 * cargo/setor vêm do CONVITE, não do que a pessoa digitou.
 */
export async function criarContaPorConvite(
  token: string,
  body: Record<string, unknown>,
  foto: ArquivoUpload | undefined,
  docIdentidade: ArquivoUpload | undefined,
  docResidencia: ArquivoUpload | undefined,
): Promise<{ ok: true }> {
  const naoServe = new CadastroError(
    404,
    'Este link de cadastro não é válido ou já expirou. Fale com o RH.',
  )

  /* ---- 1. Valida a FORMA antes de tocar no convite ---- */

  const nomeDigitado = texto(body.nome)

  const email = texto(body.email_pessoal)
  if (!EMAIL_RE.test(email)) {
    throw new CadastroError(400, 'Informe um e-mail válido — é por ele que o RH fala com você.')
  }

  const nascimento = texto(body.nascimento)
  if (!DATE_RE.test(nascimento)) {
    throw new CadastroError(400, 'Informe a sua data de nascimento.')
  }
  const senha = senhaDeNascimento(nascimento)
  if (senha == null) throw new CadastroError(400, 'Data de nascimento inválida.')

  if (foto) {
    const problemaFoto = problemaNaFoto(foto)
    if (problemaFoto != null) throw new CadastroError(400, problemaFoto)
  }
  if (docIdentidade) {
    const problemaIdentidade = problemaNoDocumentoDaFicha(docIdentidade, 'o RG ou a CNH')
    if (problemaIdentidade != null) throw new CadastroError(400, problemaIdentidade)
  }
  if (docResidencia) {
    const problemaResidencia = problemaNoDocumentoDaFicha(docResidencia, 'o comprovante de residência')
    if (problemaResidencia != null) throw new CadastroError(400, problemaResidencia)
  }

  /* ---- 2. Claim ATÔMICO do convite ---- */
  // O predicado é a trava: de dois envios simultâneos, o segundo reavalia depois
  // do commit do primeiro, encontra `usado_em` preenchido e afeta zero linhas.
  // `select` + `if` + `update` é onde nasceriam duas contas para a mesma pessoa.
  const agora = new Date().toISOString()
  const { data: convite, error: erroClaim } = await supabaseAdmin
    .from('convites_cadastro')
    .update({ usado_em: agora })
    .eq('token_hash', await hashToken(token))
    .is('usado_em', null)
    .is('revogado_em', null)
    .select('id, nome, tipo_contrato, cargo, setor, data_contrato, valor_mensal')
    .maybeSingle()
  if (erroClaim) throw erroClaim
  if (!convite) throw naoServe

  const c = convite as {
    id: string
    nome: string
    tipo_contrato: 'pj' | 'clt'
    cargo: string | null
    setor: string | null
    data_contrato: string | null
    valor_mensal: number | null
  }
  const nome = nomeDigitado || c.nome

  /** Devolve o convite à fila — só vale ANTES de a conta existir. */
  const soltarConvite = async (): Promise<void> => {
    await supabaseAdmin.from('convites_cadastro').update({ usado_em: null }).eq('id', c.id)
  }

  /* ---- 3. Documento: o tipo de contrato manda ---- */

  const cpf = texto(body.cpf)
  const cnpj = texto(body.cnpj)

  if (cnpj !== '' && !validarCnpj(cnpj)) {
    await soltarConvite()
    throw new CadastroError(400, 'CNPJ inválido. Confira os números e tente de novo.')
  }
  if (cpf !== '' && !validarCpf(cpf)) {
    await soltarConvite()
    throw new CadastroError(
      400,
      c.tipo_contrato === 'pj'
        ? 'CPF do sócio responsável inválido. Confira os números e tente de novo.'
        : 'CPF inválido. Confira os números e tente de novo.',
    )
  }

  const ficha = extrairFichaPublica({ ...body, tipo_contrato: c.tipo_contrato })
  const documentos = [ficha.cpf, ficha.cnpj].filter(
    (d): d is string => typeof d === 'string' && d !== '',
  )

  if (documentos.length > 0) {
    const { data: jaExiste, error: erroBusca } = await supabaseAdmin
      .from('fichas')
      .select('user_id')
      .or(documentos.map((d) => `cpf.eq.${d},cnpj.eq.${d}`).join(','))
      .maybeSingle()
    if (erroBusca) {
      await soltarConvite()
      throw erroBusca
    }
    if (jaExiste) {
      await soltarConvite()
      throw new CadastroError(409, 'Já existe cadastro com este documento. Fale com o RH.')
    }
  }

  /* ---- 4. Cria a conta ---- */

  const { data: criado, error: erroAuth } = await supabaseAdmin.auth.admin.createUser({
    email,
    password: senha,
    email_confirm: true,
    user_metadata: { nome },
  })
  if (erroAuth || !criado.user) {
    // Ainda dá para tentar de novo com o mesmo link: a conta não existe.
    await soltarConvite()
    const msg = erroAuth?.message ?? ''
    if (/already|registered|exists/i.test(msg)) {
      throw new CadastroError(400, 'Já existe uma conta com este e-mail. Fale com o RH.')
    }
    throw new CadastroError(400, `Não foi possível concluir o cadastro: ${msg || 'erro desconhecido'}.`)
  }
  const userId = criado.user.id

  // Daqui para baixo o convite NÃO é solto: a conta já existe, e soltar
  // permitiria uma segunda conta para a mesma pessoa. Se algo falhar, o RH
  // termina a ficha pelo formulário manual, que continua existindo.

  /* ---- 5. profiles: whitelist literal, cargo/setor vindos do CONVITE ---- */

  const { error: erroPerfil } = await supabaseAdmin
    .from('profiles')
    .update({
      nome,
      papel: 'colaborador',
      cargo: c.cargo,
      setor: c.setor,
      data_contrato: c.data_contrato,
      senha_provisoria: true,
      senha_provisoria_expira_em: new Date(
        Date.now() + DIAS_SENHA_PROVISORIA * 86_400_000,
      ).toISOString(),
    })
    .eq('id', userId)
  if (erroPerfil) throw erroPerfil

  /* ---- 6. fichas + foto ---- */

  // `valor_mensal` vem do CONVITE, depois do spread da ficha: se algum dia o
  // corpo trouxer esse campo, o do RH é que vale. Ninguém escreve o próprio
  // valor de contrato.
  const { error: erroFicha } = await supabaseAdmin
    .from('fichas')
    .insert({ user_id: userId, ...ficha, valor_mensal: c.valor_mensal })
  if (erroFicha) throw erroFicha

  if (foto) await salvarFotoPrestador(userId, foto)
  /*
   * Os documentos entram como anexos da ficha, com `enviado_por` = a própria
   * pessoa. É a diferença deste caminho para o do RH: quem anexou foi quem se
   * cadastrou, e a trilha registra isso.
   */
  if (docIdentidade) await anexarArquivoFicha(userId, 'identidade', docIdentidade, userId)
  if (docResidencia) await anexarArquivoFicha(userId, 'residencia', docResidencia, userId)

  await supabaseAdmin.from('convites_cadastro').update({ user_id: userId }).eq('id', c.id)

  // Resposta sem sessão, sem senha e sem id: a pessoa vai para o login e entra
  // com o documento e a data de nascimento.
  return { ok: true }
}
