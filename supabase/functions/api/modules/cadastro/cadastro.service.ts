import { randomInt, randomUUID } from 'node:crypto'
import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import { AppError } from '../../_shared/errors.ts'
import { BUCKET_FOTOS, FOTO_MAX, problemaNaFoto } from '../../_shared/fotoPerfil.ts'
import { urlDeImagem, type NomeDeMedida } from '../../_shared/imagem.ts'
import type { ArquivoUpload } from '../../_shared/multipart.ts'
import { FUNCOES, isFuncao, isRole, type AuthUser } from '../../_shared/types.ts'
import { SENHA_MIN } from '../conta/conta.service.ts'
import {
  abrirConviteDeSaida,
  cancelarConviteAberto,
  enviarAcessoDaSaida,
  type AcessoEnviado,
} from '../pesquisas/saida.service.ts'

/**
 * Service do módulo Cadastro (gestão de prestadores PJ).
 *
 * ATENÇÃO: o client supabaseAdmin usa a service_role key e IGNORA o RLS.
 * Todas as rotas deste módulo já passam por requireRole('rh') — as leituras
 * do frontend vão direto ao Supabase e são escopadas pelo RLS (RH/C-Level/dono).
 */

/** Erro de domínio com status HTTP — o controller traduz em `{ error }`. */
export class CadastroError extends AppError {
  constructor(status: number, message: string) {
    super(status, message)
    this.name = 'CadastroError'
  }
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const PIX_TIPOS = ['cpf', 'cnpj', 'telefone', 'email', 'aleatoria'] as const

/** Tipos de chave Pix cujo valor é numérico (o resto vai como texto). */
const PIX_NUMERICO = new Set<string>(['cpf', 'cnpj', 'telefone'])

/**
 * Campos gravados SÓ COM DÍGITOS, e o limite de cada um (ver 0026).
 *
 * O formulário já manda assim, mas ele não é fronteira de confiança: quem chama
 * esta API escreve com a service_role, direto na tabela. Normalizamos em vez de
 * rejeitar com 400 de propósito — a coluna é `text` livre e tem dado legado
 * formatado ('01310-930 (casa)'), então um 400 quebraria o RH ao salvar uma
 * ficha por causa de um campo que ele nem tocou. Limpar converge o histórico.
 *
 * `rg` fica FORA: em São Paulo o dígito verificador pode ser a letra X
 * ('12.345.678-X') e um filtro só-dígitos apagaria dado válido.
 */
const DIGITOS_FICHA: Record<string, number> = {
  cpf: 11,
  cnpj: 14,
  cep: 8,
  celular: 11,
  fixo: 11,
  tam_calca: 2,
  num_calcado: 2,
}

/**
 * Só dígitos e separadores de máscara? Ficha legada guarda texto livre nesses
 * campos ('a combinar' num telefone); normalizar isso devolveria null e apagaria
 * o dado. Quando não casa, o valor é gravado como veio.
 */
const SO_NUMERICO_RE = /^[0-9.\-/() ]+$/

/** Mantém só os dígitos, limitado a `max`. String vazia vira null. */
function soDigitos(texto: string, max: number): string | null {
  const digitos = texto.replace(/\D/g, '').slice(0, max)
  return digitos === '' ? null : digitos
}

/** Normaliza para só-dígitos, mas preserva texto legado não numérico. */
function digitosOuLegado(texto: string | null, max: number): string | null {
  if (texto == null || !SO_NUMERICO_RE.test(texto)) return texto
  return soDigitos(texto, max)
}

/*
 * `BUCKET_FOTOS` e `FOTO_MAX` vêm de `_shared/fotoPerfil.ts` — eram declarados
 * aqui, e o resultado é o que a própria lib avisa: régua frouxa num caminho
 * anula a do outro. Este era o único módulo do edge que ainda os redeclarava.
 */
/** Anexos do bloco 10 da ficha — bucket privado criado pela migration 0002. */
const BUCKET_DOCS_PESSOAIS = 'documentos-pessoais'
const SIGNED_URL_SEGUNDOS = 300

/** Arquivo de upload (buffer: Uint8Array) — reexporta o tipo compartilhado. */
export type { ArquivoUpload }

/**
 * 'pendente' entra só por importação do histórico (ver a migration 0060): a
 * planilha de desligamentos não tem coluna de motivo, e inventar um para 34
 * pessoas gravaria dado de RH errado indistinguível do certo.
 *
 * `MOTIVOS_AO_DESLIGAR` é o que a rota ACEITA de quem desliga pela tela, e não
 * inclui 'pendente' — quem aperta o botão sabe o motivo. Já `MOTIVOS_DESLIGAMENTO`
 * é o domínio completo da coluna, usado para tipar o que VEM do banco.
 */
export const MOTIVOS_DESLIGAMENTO = ['a_pedido_prestador', 'a_pedido_empresa', 'pendente'] as const
export const MOTIVOS_AO_DESLIGAR = ['a_pedido_prestador', 'a_pedido_empresa'] as const
export type MotivoDesligamento = (typeof MOTIVOS_DESLIGAMENTO)[number]

/** Campos do dossiê aceitos no body (espelham as colunas da tabela `fichas`). */
const CAMPOS_FICHA = [
  'email_pessoal',
  'nascimento',
  'genero',
  'rg',
  'cpf',
  'cnpj',
  'valor_mensal',
  'tipo_contrato',
  'banco',
  'agencia',
  'conta',
  'pix',
  'pix_tipo',
  'celular',
  'fixo',
  'emergencia',
  'endereco',
  'bairro',
  'cidade',
  'estado',
  'cep',
  'familia',
  'restricao_alimentar',
  'recomendacao_medica',
  'medicacao',
  'tam_calca',
  'num_calcado',
  'tam_blusa',
  'hobbys',
  'indispensavel',
  'nao_admite',
  'doc_residencia_url',
  'doc_identidade_url',
  'foto_url',
] as const

/** Campos de `profiles` editáveis pelo RH via este módulo. */
interface PerfilInput {
  papel?: unknown
  funcao_especifica?: unknown
  cargo?: unknown
  setor?: unknown
  data_contrato?: unknown
  gestor_id?: unknown
}

export type CadastroBody = Record<string, unknown>

/** Perfil retornado ao frontend após criar/atualizar. */
interface Prestador {
  id: string
  nome: string | null
  papel: string
  setor: string | null
  cargo: string | null
  gestor_id: string | null
  data_contrato: string | null
}

const COLUNAS_PRESTADOR =
  'id, nome, papel, funcao_especifica, setor, cargo, gestor_id, data_contrato, protegido'

/**
 * Senha temporária forte: 14 caracteres com pelo menos uma maiúscula, uma
 * minúscula, um dígito e um símbolo, sorteados com o CSPRNG do node:crypto.
 */
export function gerarSenha(): string {
  const MAIUSCULAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  const MINUSCULAS = 'abcdefghijkmnpqrstuvwxyz'
  const DIGITOS = '23456789'
  const SIMBOLOS = '!@#$%&*+-_?'
  const classes = [MAIUSCULAS, MINUSCULAS, DIGITOS, SIMBOLOS]
  const todos = classes.join('')

  // Garante ao menos um caractere de cada classe e completa até 14.
  const chars = classes.map((classe) => classe[randomInt(classe.length)])
  while (chars.length < 14) chars.push(todos[randomInt(todos.length)])

  // Embaralha (Fisher–Yates) para não fixar as classes nas primeiras posições.
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }
  return chars.join('')
}

/** '' e undefined viram null; strings são aparadas. */
function textoOuNull(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const aparado = value.trim()
  return aparado === '' ? null : aparado
}

/** Extrai do body apenas os campos da ficha PRESENTES (whitelist de colunas). */
function extrairFicha(body: CadastroBody): Record<string, string | number | null> {
  const ficha: Record<string, string | number | null> = {}
  for (const campo of CAMPOS_FICHA) {
    if (!(campo in body)) continue
    const valor = body[campo]
    if (campo === 'valor_mensal') {
      const num = valor == null || valor === '' ? null : Number(valor)
      if (num != null && (!Number.isFinite(num) || num < 0)) {
        throw new CadastroError(400, 'Valor mensal inválido. Informe um número maior ou igual a zero.')
      }
      ficha[campo] = num
      continue
    }
    if (campo === 'nascimento') {
      const data = textoOuNull(valor)
      if (data != null && !DATE_RE.test(data)) {
        throw new CadastroError(400, 'Data de nascimento inválida. Use o formato AAAA-MM-DD.')
      }
      ficha[campo] = data
      continue
    }
    if (campo === 'tipo_contrato') {
      const tipo = textoOuNull(valor)
      if (tipo != null && tipo !== 'pj' && tipo !== 'clt') {
        throw new CadastroError(400, 'Tipo de contrato inválido. Use pj ou clt.')
      }
      ficha[campo] = tipo ?? 'pj'
      continue
    }
    if (campo === 'pix_tipo') {
      const tipo = textoOuNull(valor)
      if (tipo != null && !(PIX_TIPOS as readonly string[]).includes(tipo)) {
        throw new CadastroError(
          400,
          'Tipo de chave Pix inválido. Use cpf, cnpj, telefone, email ou aleatoria.',
        )
      }
      ficha[campo] = tipo
      continue
    }
    if (campo === 'pix') {
      // O formato da chave depende do tipo, que vem no MESMO body. Lê de `body`
      // e não do acumulador `ficha` para não depender da ordem do loop.
      const chave = textoOuNull(valor)
      const tipo = textoOuNull(body.pix_tipo)
      ficha[campo] =
        chave != null && tipo != null && PIX_NUMERICO.has(tipo)
          ? digitosOuLegado(chave, tipo === 'cnpj' ? 14 : 11)
          : chave
      continue
    }
    if (campo in DIGITOS_FICHA) {
      ficha[campo] = digitosOuLegado(textoOuNull(valor), DIGITOS_FICHA[campo])
      continue
    }
    ficha[campo] = textoOuNull(valor)
  }
  return ficha
}

/**
 * Campos que o PRESTADOR pode gravar no autocadastro.
 *
 * Recorte de `CAMPOS_FICHA`: fora `valor_mensal` (ninguém define o próprio
 * valor de contrato) e os três `*_url` legados, que são links soltos de antes
 * da 0028. `tipo_contrato` também sai do corpo — quem manda nele é o convite.
 */
const CAMPOS_FICHA_AUTOCADASTRO = CAMPOS_FICHA.filter(
  (c) => !['valor_mensal', 'doc_residencia_url', 'doc_identidade_url', 'foto_url'].includes(c),
)

/** `extrairFicha` restrito ao que a rota PÚBLICA aceita. */
export function extrairFichaPublica(
  body: CadastroBody,
): Record<string, string | number | null> {
  const permitido: CadastroBody = {}
  for (const campo of CAMPOS_FICHA_AUTOCADASTRO) {
    if (campo in body) permitido[campo] = body[campo]
  }
  // O convite decide PJ/CLT; o corpo não tem voz aqui.
  permitido.tipo_contrato = body.tipo_contrato
  return extrairFicha(permitido)
}
/** Extrai do body os campos de `profiles` PRESENTES, já validados. */
function extrairPerfil(body: PerfilInput): Record<string, string | null> {
  const perfil: Record<string, string | null> = {}
  if ('papel' in body) {
    const papel = textoOuNull(body.papel)
    if (papel != null && !isRole(papel)) {
      throw new CadastroError(400, 'Papel inválido. Use colaborador, lider, rh ou cfo.')
    }
    if (papel != null) perfil.papel = papel
  }
  if ('funcao_especifica' in body) {
    const funcao = textoOuNull(body.funcao_especifica)
    if (funcao != null && !isFuncao(funcao)) {
      throw new CadastroError(
        400,
        `Função específica inválida. Use ${FUNCOES.join(', ')} ou deixe vazio.`,
      )
    }
    /**
     * Grava o `null`, ao contrário do `papel` logo acima.
     *
     * O papel nunca pode ficar vazio, então lá o null é ignorado. Aqui o null é
     * a única forma de REMOVER a função de alguém — sem ele, o campo entraria
     * pela ficha e nunca mais sairia.
     */
    perfil.funcao_especifica = funcao
  }
  if ('cargo' in body) perfil.cargo = textoOuNull(body.cargo)
  if ('setor' in body) perfil.setor = textoOuNull(body.setor)
  if ('data_contrato' in body) {
    const data = textoOuNull(body.data_contrato)
    if (data != null && !DATE_RE.test(data)) {
      throw new CadastroError(400, 'Data de contrato inválida. Use o formato AAAA-MM-DD.')
    }
    perfil.data_contrato = data
  }
  if ('gestor_id' in body) perfil.gestor_id = textoOuNull(body.gestor_id)
  return perfil
}

/** Busca o perfil do prestador; 404 se não existir. */
/**
 * Recusa a ação quando o alvo é uma CONTA PROTEGIDA (`profiles.protegido`).
 *
 * Não existe "excluir prestador" neste portal, mas existem três ações do RH que
 * trancam alguém para fora, e duas são irreversíveis para a própria vítima:
 * desligar (bane no Auth e tira o papel no mesmo instante, e reverter exige o
 * papel que acabou de sumir), trocar o papel de 'rh' para 'colaborador' (tira o
 * módulo que devolveria o papel) e redefinir a senha.
 *
 * Qualquer pessoa com papel 'rh' pode fazer as três em qualquer outra. Numa
 * equipe de RH com mais de uma pessoa, isso é um pé-de-cabra apontado para quem
 * administra o sistema — e é o que esta guarda desarma.
 *
 * A marca só entra e sai por migration (0074). Se a tela pudesse desmarcá-la,
 * seriam dois cliques em vez de um, e a proteção não protegeria.
 */
export async function recusarSeProtegida(id: string, acao: string): Promise<void> {
  const prestador = await buscarPrestador(id)
  if ((prestador as unknown as { protegido?: boolean }).protegido === true) {
    throw new CadastroError(
      403,
      `Esta é a conta de administração do portal e não pode ${acao}. A mudança exige uma migration.`,
    )
  }
}

async function buscarPrestador(id: string): Promise<Prestador> {
  const { data, error } = await supabaseAdmin
    .from('profiles')
    .select(COLUNAS_PRESTADOR)
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new CadastroError(404, 'Prestador não encontrado.')
  return data as Prestador
}

/**
 * POST /api/cadastro/prestadores — cria o usuário no Auth (senha temporária),
 * completa o profile (o trigger handle_new_user já criou a linha) e grava a ficha.
 * Devolve a senha temporária UMA única vez para o RH repassar ao prestador.
 */
export async function criarPrestador(
  body: CadastroBody,
): Promise<{ prestador: Prestador; senha_temporaria: string }> {
  const email = textoOuNull(body.email)
  const nome = textoOuNull(body.nome)
  if (!email || !EMAIL_RE.test(email)) {
    throw new CadastroError(400, 'E-mail de acesso inválido. Informe um e-mail válido.')
  }
  if (!nome) {
    throw new CadastroError(400, 'Informe o nome completo do prestador.')
  }

  const senha = gerarSenha()
  const { data: criado, error: criarError } = await supabaseAdmin.auth.admin.createUser({
    email,
    password: senha,
    email_confirm: true,
    user_metadata: { nome },
  })
  if (criarError || !criado.user) {
    const msg = criarError?.message ?? ''
    if (/already|registered|exists/i.test(msg)) {
      // O e-mail vai na mensagem de propósito: o preenchimento automático do
      // navegador já trocou este campo pelo login de quem cadastrava, e sem
      // dizer QUAL endereço colidiu o erro não bate com o que está na tela.
      throw new CadastroError(400, `Já existe um usuário cadastrado com o e-mail ${email}.`)
    }
    throw new CadastroError(400, `Não foi possível criar o usuário no Auth: ${msg || 'erro desconhecido'}.`)
  }
  const userId = criado.user.id

  // O trigger handle_new_user já inseriu o profile; aqui completamos os campos.
  const perfilUpdate = extrairPerfil(body)
  perfilUpdate.papel = perfilUpdate.papel ?? 'colaborador'

  // Mesmo tratamento do autocadastro: a senha que o RH repassa é provisória.
  // Objeto à parte porque `extrairPerfil` devolve só colunas de texto.
  const perfilComGate = {
    ...perfilUpdate,
    senha_provisoria: true,
    senha_provisoria_expira_em: new Date(Date.now() + 7 * 86_400_000).toISOString(),
  }

  const { data: perfil, error: perfilError } = await supabaseAdmin
    .from('profiles')
    .update(perfilComGate)
    .eq('id', userId)
    .select(COLUNAS_PRESTADOR)
    .maybeSingle()
  if (perfilError) throw perfilError
  if (!perfil) {
    // Fallback defensivo caso o trigger não tenha rodado (ambiente sem 0001).
    const { data: inserido, error: insertError } = await supabaseAdmin
      .from('profiles')
      .upsert({ id: userId, nome, ...perfilComGate })
      .select(COLUNAS_PRESTADOR)
      .single()
    if (insertError) throw insertError
    const { error: fichaError } = await supabaseAdmin
      .from('fichas')
      .insert({ user_id: userId, ...extrairFicha(body) })
    if (fichaError) throw fichaError
    return { prestador: inserido as Prestador, senha_temporaria: senha }
  }

  const { error: fichaError } = await supabaseAdmin
    .from('fichas')
    .insert({ user_id: userId, ...extrairFicha(body) })
  if (fichaError) throw fichaError

  return { prestador: perfil as Prestador, senha_temporaria: senha }
}

/**
 * POST /api/cadastro/prestadores/:id/senha (RH) — gera uma nova senha para o
 * prestador e devolve UMA única vez, para o RH repassar.
 *
 * É o caminho de quem perdeu o acesso: não há e-mail de recuperação neste
 * projeto (SMTP desligado), então quem destrava é o RH. Não pede a senha antiga
 * — o RH não a conhece; a autorização é o papel, conferido na rota.
 *
 * O SMTP SEGUE DESLIGADO depois da 0123, e esta frase não envelheceu: o único
 * e-mail que o portal manda é o acesso da entrevista de saída, e ele sai POR
 * FORA do Auth (Resend, `lib/email.ts`). Recuperar senha continua sendo aqui.
 */
export function problemaNaSenhaEscolhida(senha: string): string | null {
  if (senha.length < SENHA_MIN) return `A nova senha precisa ter ao menos ${SENHA_MIN} caracteres.`
  if (senha.trim() === '') return 'A nova senha não pode ser só espaços.'
  return null
}

export async function redefinirSenha(
  id: string,
  body: { senha?: unknown } = {},
): Promise<{ senha_temporaria: string }> {
  // 404 antes de mexer no Auth: garante que o id é de um prestador do portal, e
  // não um uuid qualquer de auth.users. E 403 se a conta for protegida.
  await recusarSeProtegida(id, 'ter a senha redefinida')

  const escolhida = typeof body.senha === 'string' ? body.senha : ''
  if (escolhida !== '') {
    const problema = problemaNaSenhaEscolhida(escolhida)
    if (problema != null) throw new CadastroError(400, problema)
  }
  const senha = escolhida !== '' ? escolhida : gerarSenha()
  const { error } = await supabaseAdmin.auth.admin.updateUserById(id, { password: senha })
  if (error) {
    throw new CadastroError(400, `Não foi possível redefinir a senha: ${error.message}`)
  }

  // Volta a ser provisória: a senha que o RH repassa não pode virar a senha
  // definitiva da pessoa, e o prazo evita que um bilhete antigo abra a conta
  // meses depois.
  const { error: erroPerfil } = await supabaseAdmin
    .from('profiles')
    .update({
      senha_provisoria: true,
      senha_provisoria_expira_em: new Date(Date.now() + 7 * 86_400_000).toISOString(),
    })
    .eq('id', id)
  if (erroPerfil) throw erroPerfil

  return { senha_temporaria: senha }
}

/**
 * PUT /api/cadastro/prestadores/:id — atualiza os campos de `profiles`
 * (cargo/setor/data_contrato/gestor_id/papel) e faz upsert do dossiê em `fichas`.
 */
export async function atualizarPrestador(id: string, body: CadastroBody): Promise<Prestador> {
  await buscarPrestador(id)

  const perfilUpdate = extrairPerfil(body)
  /*
   * A ficha de uma conta protegida continua editável — endereço muda, telefone
   * muda. O que NÃO muda é o acesso: rebaixar o papel de 'rh' para
   * 'colaborador' tira o módulo Cadastro, e é o próprio Cadastro que devolveria
   * o papel. A pessoa ficaria sem caminho de volta.
   */
  if ('papel' in perfilUpdate || 'funcao_especifica' in perfilUpdate) {
    await recusarSeProtegida(id, 'ter o perfil de acesso alterado')
  }
  if ('nome' in body) perfilUpdate.nome = textoOuNull(body.nome)
  if (Object.keys(perfilUpdate).length > 0) {
    const { error } = await supabaseAdmin.from('profiles').update(perfilUpdate).eq('id', id)
    if (error) throw error
  }

  const ficha = extrairFicha(body)
  if (Object.keys(ficha).length > 0) {
    const { error } = await supabaseAdmin
      .from('fichas')
      .upsert({ user_id: id, ...ficha, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
    if (error) throw error
  }

  return buscarPrestador(id)
}

export interface Desligamento {
  user_id: string
  motivo: MotivoDesligamento
  data: string
  obs: string | null
  decidido_por: string | null
  created_at: string
}

/**
 * O que a rota do desligamento devolve.
 *
 * `acesso` é o resultado do e-mail com link, login e senha (0123). `null`
 * quando não houve o que enviar, e são dois casos bem diferentes: o RH veio
 * CORRIGIR um registro (a pessoa já está respondendo, ou já foi banida), ou não
 * existe Entrevista de Desligamento ativa no banco — e aí não há formulário
 * para onde mandar ninguém, e o banimento é imediato, como sempre foi.
 */
export interface DesligamentoComAcesso extends Desligamento {
  acesso: AcessoEnviado | null
}

/**
 * POST /api/cadastro/prestadores/:id/desligar — marca o prestador como desligado
 * (upsert: 1 linha por prestador; ativo = sem linha em `desligamentos`).
 *
 * O QUE ACONTECE COM O ACESSO (0117): a pessoa NÃO é banida aqui. Ela ganha a
 * pesquisa de desligamento em aberto (`abrirConviteDeSaida`) e entra uma última
 * vez só para respondê-la — o portal não lhe mostra mais nada
 * (`saida_pendente`). O banimento vem no "Ok, obrigado" do fim da pesquisa,
 * pelo mesmo encerramento do link de saída. Sem pesquisa ativa no banco, não há
 * o que responder, e o banimento é imediato, como sempre foi.
 *
 * E O ACESSO VAI POR E-MAIL (0123). Até aqui a pessoa entrava com o login de
 * sempre e ninguém lhe avisava nada: quem quisesse que ela respondesse tinha de
 * ir à aba Pesquisas, gerar o link dela, copiar link, login e senha e mandar à
 * mão, uma pessoa por vez. Agora o mesmo clique que desliga monta o acesso e o
 * manda para a caixa dela — e o resultado volta em `acesso`, inclusive a senha,
 * para o RH poder mandar à mão quando o envio não der (ver `enviarAcessoDaSaida`).
 *
 * CORRIGIR um desligamento (a linha já existia) não mexe no acesso nem manda
 * e-mail: o RH veio só trocar motivo e data.
 */
export async function desligarPrestador(
  user: AuthUser,
  id: string,
  body: CadastroBody,
): Promise<DesligamentoComAcesso> {
  const motivo = textoOuNull(body.motivo)
  const data = textoOuNull(body.data)
  if (motivo == null || !(MOTIVOS_AO_DESLIGAR as readonly string[]).includes(motivo)) {
    throw new CadastroError(400, 'Motivo inválido. Use a_pedido_prestador ou a_pedido_empresa.')
  }
  if (!data || !DATE_RE.test(data)) {
    throw new CadastroError(400, 'Data de saída inválida. Use o formato AAAA-MM-DD.')
  }
  await recusarSeProtegida(id, 'ser desligada')

  const { data: anterior, error: erroAnterior } = await supabaseAdmin
    .from('desligamentos')
    .select('user_id')
    .eq('user_id', id)
    .maybeSingle()
  if (erroAnterior) throw erroAnterior
  const corrigindo = anterior != null

  const { data: desligamento, error } = await supabaseAdmin
    .from('desligamentos')
    .upsert(
      { user_id: id, motivo, data, obs: textoOuNull(body.obs), decidido_por: user.id },
      { onConflict: 'user_id' },
    )
    .select('*')
    .single()
  if (error) throw error
  if (corrigindo) return { ...(desligamento as Desligamento), acesso: null }

  // A LINHA PRIMEIRO, O ACESSO DEPOIS — e não o inverso. A linha é o que a
  // 0052 lê para revogar o papel em todas as policies; se o banimento entrasse
  // antes e a gravação falhasse, sobraria alguém trancado fora sem registro de
  // por quê. Na ordem certa, a falha do banimento deixa a pessoa sem papel (já
  // barrada no banco) e o `banir-desligados.ts` reconcilia depois.
  const aberta = await abrirConviteDeSaida(id, user.id)
  if (aberta == null) {
    await banirConta(id)
    return { ...(desligamento as Desligamento), acesso: null }
  }

  /*
   * O e-mail é o ÚLTIMO passo, e é best-effort: `enviarAcessoDaSaida` nunca
   * lança. O desligamento já está gravado neste ponto, e uma exceção aqui
   * diria ao RH que ele falhou — mandando-o repetir um ato que aconteceu.
   */
  const acesso = await enviarAcessoDaSaida(id, aberta)
  return { ...(desligamento as Desligamento), acesso }
}

/**
 * Bane a conta no Auth: fecha o login novo e impede renovar a sessão.
 *
 * Não substitui a 0052, complementa. O access token já emitido é stateless e
 * vale até expirar; quem o barra na hora é o `current_papel()` devolvendo NULL
 * e o gate do requireAuth. O banimento é o que impede VOLTAR a entrar.
 */
export async function banirConta(id: string): Promise<void> {
  // 876000h ≈ 100 anos: é como o Supabase expressa "sem prazo" (não há
  // `ban_duration: 'forever'`). Reverter usa 'none'.
  const { error } = await supabaseAdmin.auth.admin.updateUserById(id, {
    ban_duration: '876000h',
  })
  if (error) throw new CadastroError(502, `Desligamento gravado, mas não consegui bloquear o acesso: ${error.message}`)
}

/**
 * POST /api/cadastro/prestadores/:id/reverter — reativa (deleta o desligamento).
 *
 * ⚠️ NÃO DESFAZ A SENHA (0123). Desligar sorteia a senha do último acesso e a
 * grava no Auth; a antiga não existe mais em lugar nenhum, nem cifrada, então
 * reverter não tem como devolvê-la. Quem volta ao quadro volta com a senha que
 * foi para o e-mail dela, ainda marcada como provisória — e isso está certo: é
 * o mesmo estado de quem acabou de ser cadastrado, e o portal já pede a troca
 * no primeiro acesso. Vencido o prazo, o RH usa "Gerar nova senha" na ficha.
 *
 * Dito de outro jeito, para quem vier depois: desligar por engano custa uma
 * troca de senha, não o acesso da pessoa.
 */
export async function reverterDesligamento(id: string): Promise<void> {
  await buscarPrestador(id)
  const { error } = await supabaseAdmin.from('desligamentos').delete().eq('user_id', id)
  if (error) throw error

  // A pesquisa que ficou em aberto é cancelada (0117): quem volta ao quadro não
  // está mais de saída, e um convite vivo a trancaria na pesquisa ao entrar.
  await cancelarConviteAberto(id)

  // Recontratar tem que devolver o acesso, senão a pessoa volta ao quadro e não
  // entra — e o motivo (banimento no Auth) não aparece em tela nenhuma.
  const { error: erroBan } = await supabaseAdmin.auth.admin.updateUserById(id, {
    ban_duration: 'none',
  })
  if (erroBan) {
    throw new CadastroError(502, `Desligamento revertido, mas não consegui liberar o acesso: ${erroBan.message}`)
  }
}

export interface MinimoGarantido {
  user_id: string
  valor: number | null
  valido_ate: string | null
  fixo_apos: string | null
  created_at: string
}

/**
 * PUT /api/cadastro/prestadores/:id/minimo-garantido — define o acordo (upsert).
 * Body vazio (sem valor, validade nem fixo) = limpar → deleta a linha.
 */
export async function definirMinimoGarantido(
  id: string,
  body: CadastroBody,
): Promise<MinimoGarantido | null> {
  await buscarPrestador(id)

  const valorBruto = body.valor
  const valor = valorBruto == null || valorBruto === '' ? null : Number(valorBruto)
  const validoAte = textoOuNull(body.valido_ate)
  const fixoApos = textoOuNull(body.fixo_apos)

  if (valor == null && validoAte == null && fixoApos == null) {
    const { error } = await supabaseAdmin.from('minimo_garantido').delete().eq('user_id', id)
    if (error) throw error
    return null
  }

  if (valor != null && (!Number.isFinite(valor) || valor <= 0)) {
    throw new CadastroError(400, 'Valor do mínimo garantido inválido. Informe um número maior que zero.')
  }
  if (validoAte != null && !DATE_RE.test(validoAte)) {
    throw new CadastroError(400, 'Data de validade inválida. Use o formato AAAA-MM-DD.')
  }

  const { data, error } = await supabaseAdmin
    .from('minimo_garantido')
    .upsert({ user_id: id, valor, valido_ate: validoAte, fixo_apos: fixoApos }, { onConflict: 'user_id' })
    .select('*')
    .single()
  if (error) throw error
  return data as MinimoGarantido
}

/* ────────────────────────── Foto do prestador ─────────────────────────────── */

/** Nome de arquivo seguro para a key do Storage (sem acentos/caracteres especiais). */
function sanitizarNomeArquivo(nome: string): string {
  const limpo = nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // remove acentos (marcas combinantes do NFD)
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/_{2,}/g, '_')
    .slice(-80) // preserva o fim (extensão)
  return limpo === '' ? 'foto' : limpo
}

/** Valida a foto enviada: imagem, até 10 MB. */
function validarFoto(file: ArquivoUpload | undefined): ArquivoUpload {
  // As regras moram em `_shared/fotoPerfil`, com Minha conta: são a MESMA foto,
  // no mesmo bucket, e regra frouxa num dos dois caminhos anula a do outro.
  // A cópia que vivia aqui não tinha a checagem de zero byte, e multipart
  // truncado gravava um objeto vazio como foto da pessoa, sem erro nenhum.
  const problema = problemaNaFoto(file)
  if (problema != null) throw new CadastroError(400, problema)
  return file as ArquivoUpload
}

/**
 * POST /api/cadastro/prestadores/:id/foto (RH, multipart) — sobe a foto no
 * bucket privado, grava `foto_path`/`foto_nome` na ficha (upsert se a ficha
 * ainda não existir) e remove a foto ANTIGA do Storage, se havia.
 */
export async function anexarFoto(id: string, file: ArquivoUpload | undefined): Promise<void> {
  const foto = validarFoto(file)
  await buscarPrestador(id)

  const { data: fichaAtual, error: erroFicha } = await supabaseAdmin
    .from('fichas')
    .select('user_id, foto_path')
    .eq('user_id', id)
    .maybeSingle()
  if (erroFicha) throw erroFicha
  const fotoAntiga = (fichaAtual?.foto_path as string | null | undefined) ?? null

  const key = `${id}/${randomUUID()}-${sanitizarNomeArquivo(foto.originalname)}`
  const { error: erroUpload } = await supabaseAdmin.storage
    .from(BUCKET_FOTOS)
    .upload(key, foto.buffer, { contentType: foto.mimetype })
  if (erroUpload) throw erroUpload

  if (fichaAtual) {
    const { error } = await supabaseAdmin
      .from('fichas')
      .update({ foto_path: key, foto_nome: foto.originalname, updated_at: new Date().toISOString() })
      .eq('user_id', id)
    if (error) throw error
  } else {
    const { error } = await supabaseAdmin
      .from('fichas')
      .insert({ user_id: id, foto_path: key, foto_nome: foto.originalname })
    if (error) throw error
  }

  if (fotoAntiga) {
    const { error } = await supabaseAdmin.storage.from(BUCKET_FOTOS).remove([fotoAntiga])
    if (error) throw error
  }
}

/**
 * Sobe a foto de rosto e grava o caminho na ficha. Usada pelo `anexarFoto` (RH,
 * na ficha) e pelo autocadastro (o prestador manda a própria foto no mesmo
 * multipart da criação).
 *
 * É `fichas.foto_path`, no bucket `fotos-prestadores` — a foto que o módulo
 * Criativos consome. Não confundir com `ficha_arquivos` tipo 'foto', que é
 * documentação anexada à ficha (ver o cabeçalho da 0028).
 */
export async function salvarFotoPrestador(userId: string, file: ArquivoUpload): Promise<void> {
  const foto = validarFoto(file)
  const key = `${userId}/${randomUUID()}-${sanitizarNomeArquivo(foto.originalname)}`
  const { error: erroUpload } = await supabaseAdmin.storage
    .from(BUCKET_FOTOS)
    .upload(key, foto.buffer, { contentType: foto.mimetype })
  if (erroUpload) throw erroUpload

  const { error } = await supabaseAdmin
    .from('fichas')
    .update({ foto_path: key, foto_nome: foto.originalname, updated_at: new Date().toISOString() })
    .eq('user_id', userId)
  if (error) throw error
}

/* ─────────────── Anexos do bloco 10 da ficha (migration 0028) ─────────────── */

export const TIPOS_ARQUIVO_FICHA = ['residencia', 'identidade', 'foto'] as const
export type TipoArquivoFicha = (typeof TIPOS_ARQUIVO_FICHA)[number]

/** Tipos que aceitam UM arquivo por pessoa; `foto` aceita vários. */
const TIPOS_SLOT_UNICO: readonly TipoArquivoFicha[] = ['residencia', 'identidade']

export interface ArquivoFicha {
  id: string
  user_id: string
  tipo: TipoArquivoFicha
  path: string
  nome: string
  tamanho: number | null
  created_at: string
}

/** Mimetypes aceitos além de imagem: PDF e Word, como no módulo Documentos. */
const MIMETYPES_DOC = [
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]

function tipoValido(bruto: string | undefined): TipoArquivoFicha {
  if (bruto == null || !(TIPOS_ARQUIVO_FICHA as readonly string[]).includes(bruto)) {
    throw new CadastroError(
      400,
      `Tipo de anexo inválido. Use um de: ${TIPOS_ARQUIVO_FICHA.join(', ')}.`,
    )
  }
  return bruto as TipoArquivoFicha
}

function validarAnexo(file: ArquivoUpload | undefined, tipo: TipoArquivoFicha): ArquivoUpload {
  if (!file) throw new CadastroError(400, 'Envie o arquivo no campo "arquivo".')
  // A foto pessoal é foto: aceitar PDF ali encheria o acervo de documento
  // digitalizado onde se espera um rosto.
  const ok =
    tipo === 'foto'
      ? file.mimetype.startsWith('image/')
      : MIMETYPES_DOC.includes(file.mimetype) || file.mimetype.startsWith('image/')
  if (!ok) {
    throw new CadastroError(
      400,
      tipo === 'foto'
        ? 'Formato inválido para foto. Envie uma imagem.'
        : 'Formato inválido. Envie PDF, Word ou imagem.',
    )
  }
  if (file.size > FOTO_MAX) {
    throw new CadastroError(400, 'Arquivo muito grande. O tamanho máximo é 10 MB.')
  }
  return file
}

/**
 * Primeiro problema de um documento de identificação recebido, ou null.
 *
 * Devolve o problema em vez de lançar, como `problemaNaFoto`: quem chama decide
 * a classe de erro. E recebe `comoDizer` para a mensagem apontar QUAL dos dois
 * arquivos faltou — "envie o arquivo" numa tela com dois campos não ajuda
 * ninguém.
 *
 * A régua é a MESMA de `validarAnexo` para tipo não-foto, e é de propósito: o
 * autocadastro e a ficha do RH gravam na mesma tabela, e duas réguas para o
 * mesmo destino significa que a mais frouxa é a que vale.
 */
export function problemaNoDocumentoDaFicha(
  file: ArquivoUpload | undefined,
  comoDizer: string,
): string | null {
  if (!file) return `Envie ${comoDizer}.`
  const ok = MIMETYPES_DOC.includes(file.mimetype) || file.mimetype.startsWith('image/')
  if (!ok) return `Formato inválido para ${comoDizer}. Envie PDF, Word ou uma foto do documento.`
  // 0 byte é multipart truncado — grava um objeto vazio e ninguém percebe.
  if (file.size === 0) return `O arquivo de ${comoDizer} chegou vazio. Envie de novo.`
  if (file.size > FOTO_MAX) return 'Arquivo muito grande. O tamanho máximo é 10 MB.'
  return null
}

/** GET /api/cadastro/prestadores/:id/arquivos (RH/C-Level) — anexos da ficha. */
export async function listarArquivosFicha(id: string): Promise<ArquivoFicha[]> {
  const { data, error } = await supabaseAdmin
    .from('ficha_arquivos')
    .select('id, user_id, tipo, path, nome, tamanho, created_at')
    .eq('user_id', id)
    .order('created_at', { ascending: true })
  if (error) throw error
  return (data ?? []) as ArquivoFicha[]
}

/**
 * POST /api/cadastro/prestadores/:id/arquivos (RH, multipart) — anexa um
 * arquivo do bloco 10.
 *
 * `residencia` e `identidade` são um por pessoa: reenviar SUBSTITUI, e o
 * arquivo antigo sai do Storage. `foto` acumula — no original o campo é
 * "pode ser mais de uma".
 */
export async function anexarArquivoFicha(
  id: string,
  tipoBruto: string | undefined,
  file: ArquivoUpload | undefined,
  autorId: string,
): Promise<ArquivoFicha> {
  const tipo = tipoValido(tipoBruto)
  const arquivo = validarAnexo(file, tipo)
  await buscarPrestador(id)

  const anterior = TIPOS_SLOT_UNICO.includes(tipo)
    ? (await listarArquivosFicha(id)).find((a) => a.tipo === tipo)
    : undefined

  const key = `${id}/${randomUUID()}-${sanitizarNomeArquivo(arquivo.originalname)}`
  const { error: erroUpload } = await supabaseAdmin.storage
    .from(BUCKET_DOCS_PESSOAIS)
    .upload(key, arquivo.buffer, { contentType: arquivo.mimetype })
  if (erroUpload) throw erroUpload

  // Substituição: apaga a linha antiga ANTES de inserir, porque o índice único
  // parcial (0028) recusaria as duas convivendo.
  if (anterior) {
    const { error } = await supabaseAdmin.from('ficha_arquivos').delete().eq('id', anterior.id)
    if (error) throw error
  }

  const { data, error } = await supabaseAdmin
    .from('ficha_arquivos')
    .insert({
      user_id: id,
      tipo,
      path: key,
      nome: arquivo.originalname,
      tamanho: arquivo.size,
      enviado_por: autorId,
    })
    .select('id, user_id, tipo, path, nome, tamanho, created_at')
    .single()
  if (error) throw error

  // Só depois de a linha nova existir: se o Storage falhar aqui, sobra um
  // arquivo órfão — barato. Na ordem inversa, sobraria uma linha apontando
  // para arquivo que não existe mais, que é o que quebra a tela.
  if (anterior) {
    const { error: erroStorage } = await supabaseAdmin.storage
      .from(BUCKET_DOCS_PESSOAIS)
      .remove([anterior.path])
    if (erroStorage) throw erroStorage
  }

  return data as ArquivoFicha
}

/** GET /api/cadastro/prestadores/:id/arquivos/:arquivoId (RH/C-Level) — signed URL de 300s. */
export async function arquivoFichaSignedUrl(
  id: string,
  arquivoId: string,
): Promise<{ url: string }> {
  const { data, error } = await supabaseAdmin
    .from('ficha_arquivos')
    .select('path')
    .eq('id', arquivoId)
    .eq('user_id', id)   // amarra o anexo ao prestador da rota
    .maybeSingle()
  if (error) throw error
  if (!data) throw new CadastroError(404, 'Anexo não encontrado.')

  const { data: assinada, error: erroUrl } = await supabaseAdmin.storage
    .from(BUCKET_DOCS_PESSOAIS)
    .createSignedUrl(data.path as string, SIGNED_URL_SEGUNDOS)
  if (erroUrl) throw erroUrl
  return { url: assinada.signedUrl }
}

/** DELETE /api/cadastro/prestadores/:id/arquivos/:arquivoId (RH) — tira o anexo. */
export async function removerArquivoFicha(id: string, arquivoId: string): Promise<void> {
  const { data, error } = await supabaseAdmin
    .from('ficha_arquivos')
    .select('id, path')
    .eq('id', arquivoId)
    .eq('user_id', id)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new CadastroError(404, 'Anexo não encontrado.')

  const { error: erroDelete } = await supabaseAdmin
    .from('ficha_arquivos')
    .delete()
    .eq('id', arquivoId)
  if (erroDelete) throw erroDelete

  const { error: erroStorage } = await supabaseAdmin.storage
    .from(BUCKET_DOCS_PESSOAIS)
    .remove([data.path as string])
  if (erroStorage) throw erroStorage
}

/** GET /api/cadastro/prestadores/:id/foto (RH/C-Level) — signed URL da foto (300s). */
export async function fotoSignedUrl(
  id: string,
  medida: NomeDeMedida = 'rostoGrande',
): Promise<{ url: string }> {
  const { data, error } = await supabaseAdmin
    .from('fichas')
    .select('foto_path')
    .eq('user_id', id)
    .maybeSingle()
  if (error) throw error
  const fotoPath = (data?.foto_path as string | null | undefined) ?? null
  if (!fotoPath) {
    throw new CadastroError(404, 'Este prestador não tem foto anexada.')
  }

  const url = await urlDeImagem(supabaseAdmin.storage, {
    bucket: BUCKET_FOTOS,
    path: fotoPath,
    medida,
    segundos: SIGNED_URL_SEGUNDOS,
  })
  return { url }
}

/* ──────────────────── Número de documento (NDA / contrato) ──────────────── */

export const TIPOS_DOCUMENTO = ['nda', 'contrato'] as const
export type TipoDocumento = (typeof TIPOS_DOCUMENTO)[number]

export interface NumeroDeDocumento {
  numero: number
  ano: number
}

/**
 * O número do documento desta pessoa — o já emitido, ou o próximo do ano.
 *
 * Idempotente por (pessoa, tipo): reemitir o mesmo NDA devolve sempre o mesmo
 * número. É o ponto da 0071 — o sistema antigo numerava pela POSIÇÃO na lista
 * de ativos, e um desligamento renumerava todo mundo depois dele, fazendo o
 * papel assinado e a tela discordarem.
 *
 * A alocação acontece dentro da função do banco, com trava por (tipo, ano):
 * dois RH clicando ao mesmo tempo não recebem o mesmo número.
 */
export async function numeroDeDocumento(
  id: string,
  tipo: string,
  autorId: string,
): Promise<NumeroDeDocumento> {
  if (!(TIPOS_DOCUMENTO as readonly string[]).includes(tipo)) {
    throw new CadastroError(400, 'Tipo de documento inválido.')
  }
  await buscarPrestador(id)

  const { data, error } = await supabaseAdmin.rpc('numero_do_documento', {
    pessoa: id,
    tipo_doc: tipo,
    autor: autorId,
  })
  if (error) throw error
  const linha = (data as NumeroDeDocumento[] | null)?.[0]
  if (linha == null) throw new CadastroError(500, 'Não foi possível numerar o documento.')
  return { numero: linha.numero, ano: linha.ano }
}

const BUCKETS_POR_PESSOA = [BUCKET_FOTOS, BUCKET_DOCS_PESSOAIS, 'comprovantes', 'equipamentos-termos'] as const

export interface ItemDaExclusao {
  tabela: string
  coluna: string
  acao: 'apagar' | 'desvincular'
  linhas: number
}

export interface ResumoDaExclusao {
  simulado: boolean
  user_id: string
  nome: string | null
  total: number
  itens: ItemDaExclusao[]
}

function resumoDaExclusao(bruto: unknown): ResumoDaExclusao {
  const dados = (bruto ?? {}) as Record<string, unknown>
  return {
    simulado: dados.simulado === true,
    user_id: typeof dados.user_id === 'string' ? dados.user_id : '',
    nome: typeof dados.nome === 'string' ? dados.nome : null,
    total: typeof dados.total === 'number' ? dados.total : 0,
    itens: Array.isArray(dados.itens) ? (dados.itens as ItemDaExclusao[]) : [],
  }
}

export async function previaDaExclusao(id: string): Promise<ResumoDaExclusao> {
  await recusarSeProtegida(id, 'ser excluída')
  const { data, error } = await supabaseAdmin.rpc('excluir_prestador', {
    p_user_id: id,
    p_simular: true,
  })
  if (error) throw new CadastroError(500, `Não foi possível medir a exclusão: ${error.message}`)
  return resumoDaExclusao(data)
}

export async function excluirPrestador(id: string): Promise<ResumoDaExclusao> {
  await recusarSeProtegida(id, 'ser excluída')

  const { data, error } = await supabaseAdmin.rpc('excluir_prestador', {
    p_user_id: id,
    p_simular: false,
  })
  if (error) throw new CadastroError(500, `Não foi possível excluir os vínculos: ${error.message}`)
  const resumo = resumoDaExclusao(data)

  const { error: erroAuth } = await supabaseAdmin.auth.admin.deleteUser(id)
  if (erroAuth) {
    throw new CadastroError(
      502,
      `Os vínculos foram apagados, mas a conta de acesso não saiu do Auth: ${erroAuth.message}`,
    )
  }

  await apagarArquivosDaPessoa(id)
  return resumo
}

async function apagarArquivosDaPessoa(id: string): Promise<void> {
  for (const bucket of BUCKETS_POR_PESSOA) {
    const { data, error } = await supabaseAdmin.storage.from(bucket).list(id, { limit: 1000 })
    if (error != null || data == null || data.length === 0) continue
    await supabaseAdmin.storage.from(bucket).remove(data.map((arquivo) => `${id}/${arquivo.name}`))
  }
}
