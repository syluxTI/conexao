import { rhIrrestrito } from '../../_shared/rhIrrestrito.ts'
import { supabaseAdmin } from '../../_shared/supabaseAdmin.ts'
import type { AuthUser } from '../../_shared/types.ts'
import { CadastroError, banirConta, gerarSenha, recusarSeProtegida } from '../cadastro/cadastro.service.ts'
import { gerarToken, hashToken } from '../cadastro/convites.service.ts'
import {
  PesquisasError,
  buscarPerguntas,
  buscarPesquisa,
  montarItensDaResposta,
} from './pesquisas.service.ts'
import { URL_DO_PORTAL, enviarEmail } from '../../_shared/email.ts'
import {
  assuntoDoAcessoDaSaida,
  linkDaSaida,
  montarEmailDoAcessoDaSaida,
} from './saidaEmail.ts'

/**
 * O LINK DE SAÍDA — o formulário de desligamento que a própria pessoa responde.
 *
 * O RH escolhe alguém ATIVO numa lista, o portal devolve um endereço nominal de
 * uso único, e é por ele que a pessoa entra (com o login dela), responde o
 * questionário e se despede. No último clique — "Ok, obrigado" — a conta é
 * desligada: linha em `desligamentos`, senha trocada e banimento no Auth.
 *
 * ⚠️ ISTO NÃO É UM CONVITE DE PESQUISA. É o gatilho de um desligamento com um
 * questionário na frente. Todo cuidado deste arquivo vem daí:
 *
 *   • O TOKEN NÃO BASTA. Quem responde precisa estar LOGADO como a pessoa do
 *     convite (`user_id`). Um link encaminhado não desliga terceiros, e também
 *     não deixa o colega curioso ler as perguntas em nome de outro.
 *   • RESPONDER E ENCERRAR SÃO DOIS ATOS. O questionário grava respostas e não
 *     tira acesso de ninguém; quem revoga é o encerramento. Quem fechou o
 *     navegador na tela de agradecimento fica com as respostas gravadas e a
 *     conta de pé — e o RH encerra pela ficha, como já fazia.
 *   • CONTA PROTEGIDA NÃO ENTRA. A conta de administração do portal (0074) é
 *     recusada na geração E de novo no encerramento: entre um e outro passam
 *     dias, e a proteção pode ter sido posta nesse meio-tempo.
 *
 * A SEGUNDA PORTA (0117): o desligamento pela FICHA também abre um convite,
 * sem link. `desligarPrestador` grava a linha em `desligamentos`, chama
 * `abrirConviteDeSaida` e NÃO bane; a pessoa entra com o login de sempre, o
 * portal a leva para a pesquisa — e para mais nada (`saida_pendente`) — e o
 * encerramento é o mesmo do link: senha trocada e banimento. As rotas dessa
 * porta são as `/api/saida-form/minha...`: o convite é achado pelo `user_id`
 * da sessão, e não por token, porque o token dessa porta nunca é mostrado a
 * ninguém.
 *
 * A TERCEIRA PORTA (0118): o link para quem JÁ FOI DESLIGADO. Até aqui a
 * geração recusava essa pessoa com 409 — e com razão, porque o link não abriria
 * nada: a conta dela está banida no Auth e com a senha trocada. Agora a geração
 * REABRE a conta (`reabrirAcessoParaResponder`) e devolve ao RH, uma vez só, a
 * senha do último acesso junto do endereço.
 *
 * Esse último login não abre o portal — abre o formulário. Quem o tranca ali é
 * a própria 0117: desligamento + convite aberto = `saida_pendente`, e nesse
 * estado o backend recusa toda rota que não seja a do formulário. E ele morre de
 * três formas, nesta ordem de probabilidade: a pessoa conclui (o encerramento
 * bane de novo), o RH cancela o link (`revogarConviteSaida` bane de novo) ou o
 * prazo da senha provisória vence sozinho, sem ninguém fazer nada.
 */

/**
 * A senha que a conta desligada passa a ter.
 *
 * ⚠️ É uma CONSTANTE CONHECIDA, pedida assim pela área. Ela não é o que tranca
 * a porta — quem tranca é o banimento no Auth (`banirConta`) e a linha em
 * `desligamentos`, que zera o papel em todas as policies (0052). A senha aqui é
 * só para o RH saber em que estado a conta ficou. Se um dia o banimento for
 * removido à mão, esta senha vira a fechadura — e ela abre para qualquer um que
 * conheça a convenção. Trocar por `gerarSenha()` (14 caracteres do CSPRNG, já
 * usado em `redefinirSenha`) elimina esse risco sem mudar mais nada.
 */
const SENHA_DE_DESLIGAMENTO = 'desligadodaempresa'

/**
 * Inexistente, revogado, já concluído: TODOS devolvem esta mesma resposta.
 * Mensagens diferentes contariam a quem tem um token qualquer se ele já existiu
 * — e, num link que desliga gente, isso é contar quem está de saída.
 */
function linkNaoServe(): PesquisasError {
  return new PesquisasError(
    404,
    'Este link não é válido, já foi usado ou foi cancelado. Fale com o RH.',
  )
}

/**
 * Traduz o erro do módulo Cadastro para o desta rota.
 *
 * `recusarSeProtegida` lança `CadastroError`, e o controller daqui só reconhece
 * `PesquisasError`: no Express o erro cairia no handler central e viraria um
 * "Erro interno do servidor" 500, engolindo o 403 e a frase que explica que
 * aquela é a conta de administração do portal. `instanceof` e não `.status`
 * porque erros do supabase-js também têm `.status` — ver `isHttpError`.
 */
async function traduzindoErroDeCadastro<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (e) {
    if (e instanceof CadastroError) throw new PesquisasError(e.status, e.message)
    throw e
  }
}

function texto(valor: unknown): string {
  return typeof valor === 'string' ? valor.trim() : ''
}

/** Hoje em AAAA-MM-DD — a data de saída gravada em `desligamentos`. */
function hojeIso(): string {
  return new Date().toISOString().slice(0, 10)
}

export interface ConviteSaida {
  id: string
  pesquisa_id: string
  user_id: string
  nome: string
  cpf: string | null
  cnpj: string | null
  email: string | null
  cargo: string | null
  setor: string | null
  papel: string | null
  created_at: string
  respondido_em: string | null
  concluido_em: string | null
  revogado_em: string | null
  /** A geração reabriu esta conta já desligada para responder? (0118) */
  acesso_reaberto_em: string | null
}

const COLUNAS_CONVITE =
  'id, pesquisa_id, user_id, nome, cpf, cnpj, email, cargo, setor, papel, created_at, respondido_em, concluido_em, revogado_em, acesso_reaberto_em'

/**
 * A "Entrevista de Desligamento" da 0113 — o id é fixo na migration. É ela que
 * o desligamento pela ficha abre para a pessoa (0117). Se o RH a ENCERRAR, o
 * desligamento pela ficha volta a banir na hora, como antes: não há pesquisa
 * para responder, então não há por que deixar a pessoa entrar.
 */
export const PESQUISA_DE_DESLIGAMENTO_ID = '5e1d0000-0000-4000-a000-000000000113'

/** O convite em aberto desta pessoa, ou null. No máximo um: índice da 0081. */
export async function conviteAbertoDoUsuario(userId: string): Promise<ConviteSaida | null> {
  const { data, error } = await supabaseAdmin
    .from('convites_saida')
    .select(COLUNAS_CONVITE)
    .eq('user_id', userId)
    .is('concluido_em', null)
    .is('revogado_em', null)
    .maybeSingle()
  if (error) throw error
  return (data as ConviteSaida | null) ?? null
}

/**
 * Copia a identidade da pessoa e grava o convite. É o miolo comum da geração
 * pelo RH (com link) e da abertura pelo desligamento (sem link).
 *
 * A identidade é COPIADA para a linha do convite (nome, CPF, CNPJ, e-mail,
 * cargo, setor, papel). Não é redundância: é o rastro que sobrevive à edição da
 * ficha e à exclusão da conta. Ver o cabeçalho da migration 0081.
 *
 * O token cru é devolvido UMA única vez, aqui. A tabela guarda só o sha256.
 * Lança o erro cru do banco — quem chama decide o que o 23505 significa.
 */
async function inserirConvite(
  userId: string,
  pesquisaId: string,
  autorId: string,
): Promise<{ convite: ConviteSaida; token: string }> {
  const { data: perfil, error: erroPerfil } = await supabaseAdmin
    .from('profiles')
    .select('nome, papel, setor, cargo')
    .eq('id', userId)
    .maybeSingle()
  if (erroPerfil) throw erroPerfil
  if (!perfil) throw new PesquisasError(404, 'Colaborador não encontrado.')
  const p = perfil as { nome: string | null; papel: string | null; setor: string | null; cargo: string | null }

  const { data: ficha, error: erroFicha } = await supabaseAdmin
    .from('fichas')
    .select('cpf, cnpj')
    .eq('user_id', userId)
    .maybeSingle()
  if (erroFicha) throw erroFicha
  const f = (ficha ?? {}) as { cpf?: string | null; cnpj?: string | null }

  // O e-mail de acesso mora no Auth, não em `profiles` — e é ele que identifica
  // a conta institucional na trilha.
  const { data: conta } = await supabaseAdmin.auth.admin.getUserById(userId)

  const token = gerarToken()
  const { data, error } = await supabaseAdmin
    .from('convites_saida')
    .insert({
      token_hash: await hashToken(token),
      pesquisa_id: pesquisaId,
      user_id: userId,
      nome: p.nome ?? 'Sem nome',
      cpf: f.cpf ?? null,
      cnpj: f.cnpj ?? null,
      email: conta?.user?.email ?? null,
      cargo: p.cargo ?? null,
      setor: p.setor ?? null,
      papel: p.papel ?? null,
      criado_por: autorId,
    })
    .select(COLUNAS_CONVITE)
    .single()
  if (error) throw error
  return { convite: data as ConviteSaida, token }
}

function ehDuplicidade(error: unknown): boolean {
  // 23505 = violação do índice parcial `convites_saida_um_aberto`: já existe
  // um link vivo para esta pessoa.
  return (error as { code?: string } | null)?.code === '23505'
}

/* ─────────────────── A porta de quem já saiu (0118) ────────────────── */

/**
 * Quantos dias vale o último acesso.
 *
 * O prazo não é cosmético: é a terceira saída do estado "conta desligada com
 * login vivo". A pessoa pode nunca responder e o RH pode nunca cancelar o link
 * — e nesse caso é ele que fecha a porta, sozinho. Sete dias é o mesmo prazo
 * que `redefinirSenha` dá à senha que o RH repassa pelo WhatsApp.
 */
const DIAS_DO_ULTIMO_ACESSO = 7

/**
 * REABRE a conta já desligada para ela responder a entrevista (0118).
 *
 * Três gravações, e cada uma responde por uma coisa:
 *
 *   1. AUTH: banimento removido e senha nova. Numa chamada só, porque são o
 *      mesmo ato — devolver o login. Em duas, uma falha no meio deixaria a
 *      conta desbanida com a senha antiga de desligado, que é uma constante
 *      conhecida (ver `SENHA_DE_DESLIGAMENTO`): a pior combinação possível.
 *   2. `profiles`: a senha nasce PROVISÓRIA e com prazo. É o que faz este
 *      bilhete morrer sozinho — o gate `credencial_expirada` do `requireAuth`
 *      roda ANTES do gate da saída pendente, então, vencido o prazo, nem o
 *      formulário abre. A marca não desvia a pessoa para a tela de criar senha:
 *      o portão da saída pendente vem primeiro, no backend e no `ProtectedRoute`.
 *   3. `convites_saida`: o carimbo de que esta conta foi reaberta. É por ele que
 *      o cancelamento do link sabe que tem uma porta para fechar.
 *
 * TAMBÉM RODA NO DESLIGAMENTO PELA FICHA (0123), e ali a conta não está banida
 * — o `ban_duration: 'none'` é inócuo e a senha nova é o ponto. É o mesmo ato
 * visto de outro instante: dar à pessoa um acesso conhecido, para que ele caiba
 * num e-mail. Quem chama de lá NÃO cancela o convite se isto falhar, porque o
 * desligamento já está gravado — ver `enviarAcessoDaSaida`.
 *
 * Devolve a senha — que existe só aqui, como o token, e vai uma vez só à tela
 * do RH. Lança em qualquer falha: quem chama cancela o convite recém-criado,
 * porque link que não abre é pior que link nenhum (ocupa o índice de "um aberto
 * por pessoa" e impede o RH de tentar de novo).
 */
export async function reabrirAcessoParaResponder(userId: string, conviteId: string): Promise<string> {
  const senha = gerarSenha()

  const { error: erroAuth } = await supabaseAdmin.auth.admin.updateUserById(userId, {
    ban_duration: 'none',
    password: senha,
  })
  if (erroAuth) {
    throw new PesquisasError(
      502,
      `Não consegui liberar o último acesso desta pessoa: ${erroAuth.message}`,
    )
  }

  const { error: erroPerfil } = await supabaseAdmin
    .from('profiles')
    .update({
      senha_provisoria: true,
      senha_provisoria_expira_em: new Date(
        Date.now() + DIAS_DO_ULTIMO_ACESSO * 86_400_000,
      ).toISOString(),
    })
    .eq('id', userId)
  if (erroPerfil) throw erroPerfil

  const { error: erroConvite } = await supabaseAdmin
    .from('convites_saida')
    .update({ acesso_reaberto_em: new Date().toISOString() })
    .eq('id', conviteId)
  if (erroConvite) throw erroConvite

  return senha
}

/**
 * FECHA a porta: senha de desligado, marca de provisória apagada e banimento.
 *
 * Os dois fins do caminho passam por aqui — o encerramento da pesquisa
 * (`encerrarConvite`) e o cancelamento do link de quem foi reaberto
 * (`revogarConviteSaida`). Uma implementação só, porque "fechar" tem de
 * significar a mesma coisa nos dois: na véspera desta função o cancelamento não
 * fechava nada, e desistir no meio do caminho deixava uma conta desligada com
 * login vivo e senha que o RH havia mandado pelo WhatsApp.
 *
 * DEVOLVE as falhas em texto em vez de lançar. Do outro lado do encerramento
 * está a pessoa sendo desligada, que não pode fazer nada a respeito de um erro
 * do Auth; o lugar do erro é `falha_revogacao`, onde o RH vê e age.
 */
async function fecharAcessoDoDesligado(userId: string): Promise<string[]> {
  const falhas: string[] = []

  // A credencial guardada para a tela (0125) morre junto com a porta: a senha
  // que está ali deixa de valer nas próximas linhas, e guardá-la depois disso é
  // só risco sem uso.
  await apagarAcessoGuardado(userId)

  const { error: erroSenha } = await supabaseAdmin.auth.admin.updateUserById(userId, {
    password: SENHA_DE_DESLIGAMENTO,
  })
  if (erroSenha) falhas.push(`troca de senha: ${erroSenha.message}`)

  /*
   * A marca de provisória sai junto. Ela existia só para dar prazo ao último
   * acesso (0118); deixá-la ligada faria a conta desligada aparecer no Cadastro
   * como quem ainda não criou a senha — e para quem nunca foi reaberto o update
   * é inócuo, porque o valor já é esse.
   */
  const { error: erroPerfil } = await supabaseAdmin
    .from('profiles')
    .update({ senha_provisoria: false, senha_provisoria_expira_em: null })
    .eq('id', userId)
  if (erroPerfil) falhas.push(`senha provisória: ${erroPerfil.message}`)

  try {
    await banirConta(userId)
  } catch (e) {
    falhas.push(`banimento: ${e instanceof Error ? e.message : 'erro desconhecido'}`)
  }

  return falhas
}

/* ────────────────────────────── O RH gera ──────────────────────────────── */

/**
 * POST /api/pesquisas/:id/convites-saida (RH) — gera o link de uma pessoa.
 *
 * O token cru é devolvido UMA única vez, aqui, para o RH enviar. A tabela
 * guarda só o sha256 (ver `inserirConvite`).
 *
 * E, para quem JÁ ESTÁ DESLIGADO, sai junto a `senha_temporaria` (0118): a
 * conta dela está banida, então o link sozinho não abriria nada. Também uma vez
 * só — ninguém recupera essa senha depois, nem o RH.
 */
export async function gerarConviteSaida(
  autorId: string,
  pesquisaId: string,
  body: Record<string, unknown>,
): Promise<{ convite: ConviteSaida; token: string; senha_temporaria: string | null }> {
  const pesquisa = await buscarPesquisa(pesquisaId)
  if (pesquisa.status !== 'ativa') {
    throw new PesquisasError(
      400,
      'Este formulário está encerrado. Reabra-o antes de gerar um link de saída.',
    )
  }

  const userId = texto(body.user_id)
  if (userId === '') throw new PesquisasError(400, 'Escolha o colaborador que vai receber o link.')

  // 404 se o id não for de alguém do portal, 403 se for a conta protegida.
  await traduzindoErroDeCadastro(() =>
    recusarSeProtegida(userId, 'receber um link de desligamento'),
  )

  /*
   * JÁ DESLIGADA? O link continua valendo — e é o caso principal desta tela
   * desde a 0118: a entrevista de desligamento é respondida por quem saiu.
   *
   * A diferença está no ACESSO, não no convite. Quem ainda está no quadro entra
   * com o login de sempre e nada é tocado no Auth; quem já saiu tem a conta
   * banida e a senha trocada, e para ela a geração REABRE a porta. Daí este
   * `jaDesligado` ser lido ANTES de inserir: depois do insert a pessoa tem
   * convite aberto de qualquer jeito, e a leitura não distinguiria mais os dois
   * casos.
   */
  const { data: jaSaiu, error: erroSaiu } = await supabaseAdmin
    .from('desligamentos')
    .select('user_id')
    .eq('user_id', userId)
    .maybeSingle()
  if (erroSaiu) throw erroSaiu
  const jaDesligado = jaSaiu != null

  let criado: { convite: ConviteSaida; token: string }
  try {
    criado = await inserirConvite(userId, pesquisaId, autorId)
  } catch (error) {
    // Já existe um link vivo para esta pessoa: erro de operação, não do sistema.
    if (ehDuplicidade(error)) {
      throw new PesquisasError(
        409,
        'Já existe um link de saída em aberto para esta pessoa. Cancele o anterior antes de gerar outro.',
      )
    }
    throw error
  }

  // Quem segue no quadro entra com o login dela: nada a reabrir, nada a enviar
  // junto do endereço.
  if (!jaDesligado) {
    await guardarAcessoDoConvite(criado.convite.id, userId, {
      token: criado.token,
      senha: null,
      login: criado.convite.email,
    })
    return { ...criado, senha_temporaria: null }
  }

  try {
    const senha = await reabrirAcessoParaResponder(userId, criado.convite.id)
    // Guardado aqui também (0125): esta rota continua existindo, e um acesso
    // gerado por ela que não aparecesse na tela seria um acesso invisível.
    await guardarAcessoDoConvite(criado.convite.id, userId, {
      token: criado.token,
      senha,
      login: criado.convite.email,
    })
    return { ...criado, senha_temporaria: senha }
  } catch (e) {
    /*
     * Reabrir falhou: o convite recém-criado é CANCELADO, e não deixado de pé.
     * Ele seria um link que não abre — e, pior, ocuparia o índice de "um aberto
     * por pessoa", fazendo a próxima tentativa do RH morrer num 409 que fala de
     * um link que ninguém nunca usou.
     */
    await supabaseAdmin
      .from('convites_saida')
      .update({ revogado_em: new Date().toISOString() })
      .eq('id', criado.convite.id)
    throw e
  }
}

/**
 * O desligamento pela ficha abre a pesquisa para a pessoa (0117).
 *
 * Chamado por `desligarPrestador` DEPOIS de gravar a linha em `desligamentos`.
 * Devolve o convite em aberto — o recém-criado ou o que o RH já tinha gerado
 * como link, que serve igual — ou NULL quando não há pesquisa para responder:
 * a entrevista da 0113 foi encerrada pelo RH, ou não existe neste banco. Nesse
 * caso quem chama bane na hora, como sempre fez.
 *
 * Não recusa a conta protegida nem revalida nada: `desligarPrestador` já o fez,
 * e este é o passo seguinte do mesmo ato.
 *
 * O TOKEN CRU VOLTA JUNTO (0123), e já não é descartado. Até aqui esta porta
 * não precisava dele — a pessoa chegava pelo login de sempre — e descartá-lo
 * era o certo. Agora o desligamento MANDA o endereço por e-mail, e o token só
 * existe neste instante: a tabela guarda o sha256, e nem o RH o recupera
 * depois.
 *
 * `token: null` quando o convite JÁ EXISTIA — o RH gerou o link pela aba
 * Pesquisas antes de desligar. Não é falha: é o caso em que o link já está na
 * mão de quem o mandaria, e trocá-lo invalidaria o que já foi enviado.
 */
export async function abrirConviteDeSaida(
  userId: string,
  autorId: string,
): Promise<SaidaAberta | null> {
  const { data: pesquisa, error: erroPesquisa } = await supabaseAdmin
    .from('pesquisas')
    .select('id, status')
    .eq('id', PESQUISA_DE_DESLIGAMENTO_ID)
    .maybeSingle()
  if (erroPesquisa) throw erroPesquisa
  if (!pesquisa || (pesquisa as { status: string }).status !== 'ativa') return null

  const existente = await conviteAbertoDoUsuario(userId)
  if (existente != null) return { convite: existente, token: null }

  try {
    const { convite, token } = await inserirConvite(userId, PESQUISA_DE_DESLIGAMENTO_ID, autorId)
    return { convite, token }
  } catch (error) {
    // Corrida com um link gerado pelo RH no mesmo instante: o que existe serve.
    if (ehDuplicidade(error)) {
      const concorrente = await conviteAbertoDoUsuario(userId)
      return concorrente == null ? null : { convite: concorrente, token: null }
    }
    throw error
  }
}

/* ────────────── O acesso da saída, pronto e enviado (0123) ─────────────── */

/**
 * O que a abertura do convite devolve a quem desliga.
 *
 * O convite sempre; o token só quando ele nasceu agora — ver o cabeçalho de
 * `abrirConviteDeSaida`.
 */
export interface SaidaAberta {
  convite: ConviteSaida
  token: string | null
}

/** O resultado do envio, do jeito que a tela do RH precisa vê-lo. */
export interface AcessoEnviado {
  /**
   * `sent` foi; `failed` tentou e não foi; `skipped` não tentou — e isto NÃO é
   * erro: pode ser que o portal não tenha e-mail configurado, que a pessoa não
   * tenha e-mail nenhum na ficha, ou que o link já existisse.
   */
  status: 'sent' | 'skipped' | 'failed'
  /** Para qual caixa foi, ou iria. */
  destino: string | null
  /** O motivo de não ter ido: `sem_email`, `no_resend_key`, erro do Resend… */
  error: string | null
  /**
   * O ACESSO EM CLARO — link, login e senha, os mesmos que foram no e-mail.
   *
   * Voltam para a tela porque a senha existe UMA vez só: se o e-mail não saiu,
   * ela já está gravada no Auth e ninguém mais no mundo a conhece. Sem estes
   * três campos, uma falha de envio deixaria a pessoa com uma senha que nem ela
   * nem o RH têm, e o único conserto seria redefinir de novo pela ficha. Com
   * eles, o RH copia e manda à mão, como fazia antes da 0123.
   */
  link: string | null
  login: string | null
  senha: string | null
}

/* ────────── O acesso guardado para a tela do RH (0125) ────────────────── */

/**
 * GUARDA o acesso em claro, para o RH poder reexibi-lo na aba Pesquisas.
 *
 * ⚠️ ISTO GRAVA UMA CREDENCIAL LEGÍVEL. Era o único jeito de atender ao pedido
 * de "só mostrar os dados na tela": o token cru nunca foi gravado (a 0081 guarda
 * o sha256) e a senha vai cifrada para o Auth, então os dois simplesmente não
 * existiam para ser lidos de novo. O cabeçalho da 0125 registra a decisão e o
 * custo; aqui ficam as duas consequências que o código tem de honrar:
 *
 *   • VAI NA TABELA IRMÃ, nunca em `convites_saida`. A policy daquela libera
 *     leitura para 'rh' E 'cfo', e RLS é por linha, não por coluna — gravar ali
 *     entregaria a senha ao CFO junto com o resto da linha.
 *   • A LINHA MORRE COM O ACESSO. Ver `apagarAcessoGuardado`, chamada de todo
 *     caminho que fecha a porta.
 *
 * ENGOLE O ERRO. Quem chama está no meio de um desligamento já gravado, e isto
 * é conveniência de tela: se a gravação falhar (banco sem a 0125, por exemplo),
 * o acesso continua valendo e o e-mail continua indo — o RH só não poderá
 * reexibi-lo depois.
 */
async function guardarAcessoDoConvite(
  conviteId: string,
  userId: string,
  acesso: { token: string; senha: string | null; login: string | null },
): Promise<void> {
  await supabaseAdmin.from('convites_saida_acesso').upsert(
    {
      convite_id: conviteId,
      user_id: userId,
      token: acesso.token,
      senha: acesso.senha,
      login: acesso.login,
    },
    { onConflict: 'convite_id' },
  )
}

/**
 * APAGA o que foi guardado desta pessoa.
 *
 * Por `user_id`, e não por convite: quem chama — o encerramento, o cancelamento
 * do link e a reversão do desligamento — conhece a pessoa, não o id do convite,
 * e o que precisa desaparecer é TODO acesso dela, não um. Chave guardada depois
 * de a porta trocar não serve para nada e não deveria estar no banco.
 *
 * Engole o erro pelo mesmo motivo de `guardarAcessoDoConvite`: a porta já foi
 * fechada no Auth quando isto roda, e a linha órfã é um dado inútil, não um
 * acesso vivo.
 */
async function apagarAcessoGuardado(userId: string): Promise<void> {
  await supabaseAdmin.from('convites_saida_acesso').delete().eq('user_id', userId)
}

/** O mesmo formato de `convites.service` — e-mail que não é e-mail não vale. */
const EMAIL_DE_CONTATO_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Para qual caixa o acesso vai — e esta ordem é a decisão mais importante do
 * recurso inteiro.
 *
 * `fichas.email_pessoal` PRIMEIRO, e só depois o e-mail da conta no Auth. O do
 * Auth é, quase sempre, o corporativo — a mesma caixa que o TI desativa no dia
 * do desligamento, às vezes antes de o RH clicar em Desligar. Mandar para lá é
 * o jeito mais provável de este recurso falhar em silêncio: o Resend aceita,
 * devolve 200, e a mensagem cai numa caixa que ninguém abre mais.
 *
 * `null` quando não há e-mail nenhum que preste. Quem chama NÃO sorteia senha
 * nesse caso — ver `enviarAcessoDaSaida`.
 */
async function emailDeContato(userId: string, emailDaConta: string | null): Promise<string | null> {
  const { data } = await supabaseAdmin
    .from('fichas')
    .select('email_pessoal')
    .eq('user_id', userId)
    .maybeSingle()

  const pessoal = ((data as { email_pessoal?: string | null } | null)?.email_pessoal ?? '').trim()
  if (EMAIL_DE_CONTATO_RE.test(pessoal)) return pessoal

  const conta = (emailDaConta ?? '').trim()
  return EMAIL_DE_CONTATO_RE.test(conta) ? conta : null
}

/**
 * Deixa na linha do convite o registro de que o e-mail saiu — ou por que não.
 *
 * ENGOLE O ERRO DE PROPÓSITO. É trilha, como o resto desta tabela (ver o topo
 * da 0081), e trilha não pode derrubar o ato que ela descreve: quando isto roda,
 * o desligamento está gravado e o e-mail já foi entregue ao Resend. O caso real
 * que ela precisa sobreviver é o banco sem a 0123 aplicada — as três colunas não
 * existem, o update devolve 42703, e nada disso muda o que aconteceu com a
 * pessoa. Mesma defesa que o Cadastro faz com `protegido`.
 */
async function registrarEnvio(
  conviteId: string,
  destino: string | null,
  envio: { status: string; error: string | null },
): Promise<void> {
  await supabaseAdmin
    .from('convites_saida')
    .update({
      email_enviado_em: envio.status === 'sent' ? new Date().toISOString() : null,
      email_destino: destino,
      email_falha: envio.status === 'sent' ? null : (envio.error ?? envio.status),
    })
    .eq('id', conviteId)
}

/**
 * O ACESSO DA SAÍDA, PRONTO E MANDADO PARA A PESSOA (0123).
 *
 * O PEDIDO: desligar alguém no Cadastro passa a fazer, de uma vez, o que o RH
 * fazia à mão na aba Pesquisas — gerar o link, liberar a senha do último acesso
 * e enviar link, login e senha para a pessoa. Fazer isso um a um, pela pesquisa
 * da empresa, é o processo que isto corta.
 *
 * ⚠️ A ORDEM DOS TRÊS PASSOS NÃO É ARBITRÁRIA: primeiro o DESTINO, depois a
 * SENHA, depois o ENVIO.
 *
 * A senha vem depois do destino porque sorteá-la é IRREVERSÍVEL — ela entra no
 * Auth na hora e a antiga deixa de valer. Descobrir só então que não havia
 * e-mail para onde mandar deixaria a pessoa trancada fora com uma senha que
 * ninguém conhece, no exato momento em que ela precisa entrar para responder.
 * Nesta ordem, "sem e-mail na ficha" é um `skipped` que não toca em nada, e o
 * desligamento segue sendo o da 0117: a pessoa entra com o login de sempre.
 *
 * NUNCA LANÇA. Do outro lado deste envio há um desligamento JÁ GRAVADO. Toda
 * falha volta como `status`, e quem chama (`desligarPrestador`) devolve isso à
 * tela — porque o RH precisa saber que tem de mandar à mão, e precisa saber
 * AGORA, enquanto a senha ainda está na resposta.
 */
export async function enviarAcessoDaSaida(
  userId: string,
  aberta: SaidaAberta,
): Promise<AcessoEnviado> {
  const parado = (error: string, destino: string | null = null): AcessoEnviado => ({
    status: 'skipped',
    destino,
    error,
    link: null,
    login: null,
    senha: null,
  })

  // O link já estava gerado pela aba Pesquisas: o RH tem o endereço na mão, e um
  // token novo invalidaria justamente o que ele pode já ter enviado.
  if (aberta.token == null) return parado('link_ja_gerado')

  const destino = await emailDeContato(userId, aberta.convite.email)
  if (destino == null) return parado('sem_email')

  /*
   * EM QUAL CAMPO ELA ENTRA. O login do portal aceita e-mail, CPF ou CNPJ, e o
   * e-mail da conta é o que funciona sempre — a ficha pode nem ter documento.
   * Os dois documentos ficam como reserva porque a linha do convite já os
   * carrega (0081), e um e-mail com senha e sem login é uma porta sem maçaneta.
   */
  const login = aberta.convite.email ?? aberta.convite.cpf ?? aberta.convite.cnpj
  if (login == null) return parado('sem_login', destino)

  let senha: string
  try {
    senha = await reabrirAcessoParaResponder(userId, aberta.convite.id)
  } catch (e) {
    /*
     * Não deu para liberar o acesso. O desligamento continua valendo e a 0117
     * continua de pé: a pessoa entra com a senha dela e cai no formulário. Não
     * há nada a mandar por e-mail, então, nem nada a mostrar na tela.
     */
    const erro = e instanceof Error ? e.message : 'erro desconhecido'
    return { status: 'failed', destino, error: erro, link: null, login: null, senha: null }
  }

  /*
   * GUARDA ANTES DE MANDAR (0125). O e-mail pode falhar; o acesso, não — ele já
   * está no Auth. Gravar depois do envio deixaria o caso ruim sem a única cópia
   * que a tela do RH tem para mostrar, que é justamente quando ele mais precisa
   * dela.
   */
  await guardarAcessoDoConvite(aberta.convite.id, userId, { token: aberta.token, senha, login })

  const link = linkDaSaida(URL_DO_PORTAL, aberta.token, aberta.convite.nome)
  const envio = await enviarEmail(
    destino,
    assuntoDoAcessoDaSaida(aberta.convite.nome),
    montarEmailDoAcessoDaSaida({
      nome: aberta.convite.nome,
      link,
      login,
      senha,
      prazoDias: DIAS_DO_ULTIMO_ACESSO,
    }),
  )
  await registrarEnvio(aberta.convite.id, destino, envio)

  return { status: envio.status, destino, error: envio.error, link, login, senha }
}

/**
 * O que a reversão do desligamento faz com a pesquisa em aberto (0117): cancela.
 * Quem volta ao quadro não está mais de saída, e um convite vivo a trancaria na
 * pesquisa no próximo login. Sem convite aberto, não faz nada.
 */
export async function cancelarConviteAberto(userId: string): Promise<void> {
  // Quem volta ao quadro não tem acesso de saída nenhum para o RH reexibir
  // (0125) — e a senha guardada ali é a que a pessoa vai trocar no login.
  await apagarAcessoGuardado(userId)

  const { error } = await supabaseAdmin
    .from('convites_saida')
    .update({ revogado_em: new Date().toISOString() })
    .eq('user_id', userId)
    .is('concluido_em', null)
    .is('revogado_em', null)
  if (error) throw error
}

/**
 * DELETE /api/pesquisas/convites-saida/:id (RH) — cancela um link não usado.
 *
 * Marca `revogado_em` em vez de apagar: quem recebeu um link de desligamento e
 * não o usou é informação de RH, não lixo. E o predicado protege o irreversível
 * — link já concluído não volta atrás, porque a pessoa já foi desligada.
 *
 * ⚠️ CANCELAR TAMBÉM FECHA A PORTA que a geração abriu (0118). Sem isso,
 * desistir de um link gerado para quem já estava desligado deixaria o pior
 * estado possível: conta desligada, login vivo e a senha nas mãos de quem
 * recebeu a mensagem. Fecha SÓ quem foi reaberto aqui — `acesso_reaberto_em`.
 * Quem foi desligado pela ficha (0117) nunca foi banido de propósito, e banir
 * essa pessoa num cancelamento de link seria um efeito que ninguém pediu.
 */
export async function revogarConviteSaida(id: string): Promise<void> {
  const { data, error } = await supabaseAdmin
    .from('convites_saida')
    .update({ revogado_em: new Date().toISOString() })
    .eq('id', id)
    .is('concluido_em', null)
    .is('revogado_em', null)
    .select('id, user_id, acesso_reaberto_em')
    .maybeSingle()
  if (error) throw error
  if (!data) {
    throw new PesquisasError(409, 'Este link já foi concluído ou já estava cancelado.')
  }

  const cancelado = data as { user_id: string; acesso_reaberto_em: string | null }
  if (cancelado.acesso_reaberto_em == null) return

  const falhas = await fecharAcessoDoDesligado(cancelado.user_id)
  if (falhas.length === 0) return

  // O link JÁ está cancelado — não abre mais. O que falhou foi fechar a conta,
  // e isso vai para a trilha e para a tela: é o RH que precisa agir no Auth.
  await supabaseAdmin
    .from('convites_saida')
    .update({ falha_revogacao: falhas.join(' · ') })
    .eq('id', id)
  throw new PesquisasError(
    502,
    `Link cancelado, mas o acesso desta pessoa não voltou a ser bloqueado: ${falhas.join(' · ')}`,
  )
}

/* ─────────────────────────── A pessoa responde ─────────────────────────── */

/**
 * O convite de quem entrou pelo login, já desligado (0117).
 *
 * Exige as duas coisas — linha em `desligamentos` E convite aberto — porque é
 * isso que `saidaPendente` significa. Quem só tem o link (ainda no quadro)
 * responde pelo token, como sempre; esta porta não lhe mostra nada.
 */
async function conviteDaMinhaSaida(user: AuthUser): Promise<ConviteSaida> {
  const semPendencia = () =>
    new PesquisasError(404, 'Você não tem pesquisa de desligamento pendente.')
  if (!user.saidaPendente) throw semPendencia()
  const convite = await conviteAbertoDoUsuario(user.id)
  if (convite == null) throw semPendencia()
  return convite
}

/** A linha do convite, sem revelar nada a quem não é dono do link. */
async function conviteVivo(token: string): Promise<ConviteSaida> {
  if (token === '') throw linkNaoServe()
  const { data, error } = await supabaseAdmin
    .from('convites_saida')
    .select(COLUNAS_CONVITE)
    .eq('token_hash', await hashToken(token))
    .maybeSingle()
  if (error) throw error
  const convite = data as ConviteSaida | null
  if (!convite || convite.concluido_em != null || convite.revogado_em != null) {
    throw linkNaoServe()
  }
  return convite
}

/**
 * GET /api/public/saida/:token — o que a tela de login pode saber ANTES do login.
 *
 * O MÍNIMO: o primeiro nome, para a pessoa reconhecer que o link é dela, e o
 * nome do formulário. Nada de sobrenome, CPF, cargo ou setor — se o link for
 * encaminhado, o estrago informacional é um primeiro nome, como na 0030.
 */
export async function saidaPublica(
  token: string,
): Promise<{ primeiro_nome: string; formulario: string; acesso_reaberto: boolean }> {
  const convite = await conviteVivo(token)
  const pesquisa = await buscarPesquisa(convite.pesquisa_id)
  return {
    primeiro_nome: convite.nome.trim().split(/\s+/)[0] ?? convite.nome,
    formulario: pesquisa.nome,
    /*
     * QUAL SENHA PEDIR — e só isso (0118).
     *
     * Quem teve o acesso reaberto entra com a senha que o RH mandou junto do
     * link, não com a antiga, que foi trocada no desligamento. Sem este
     * booleano a pessoa tenta a de sempre e recebe "documento ou senha
     * incorretos" — a mensagem única da rota de login, que não explica nada de
     * propósito — e liga para o RH achando que o link quebrou.
     *
     * Não conta nada que o resto desta resposta já não conte: o nome do
     * formulário ("Entrevista de Desligamento") diz de que link se trata.
     */
    acesso_reaberto: convite.acesso_reaberto_em != null,
  }
}

/** Confere que quem está logado é o dono do link. */
function exigirDono(convite: ConviteSaida, user: AuthUser): void {
  if (convite.user_id !== user.id) {
    if (!rhIrrestrito(user)) {
      throw new PesquisasError(
        403,
        'Este link é de outra pessoa. Saia da sua conta e entre com o login de quem recebeu o link.',
      )
    }
  }
}

export interface FormularioDaSaida {
  formulario: {
    id: string
    nome: string
    descricao: string | null
    mensagem_inicial: string | null
    mensagem_final: string | null
  }
  perguntas: Awaited<ReturnType<typeof buscarPerguntas>>
  respondido: boolean
}

/**
 * GET /api/saida-form/:token (autenticado) — o questionário, para o dono do link.
 *
 * As perguntas só saem daqui depois do login: antes disso, o token sozinho não
 * abre nem o enunciado. Numa entrevista de desligamento, as perguntas contam
 * quem está saindo tanto quanto as respostas.
 */
export async function formularioDaSaida(user: AuthUser, token: string): Promise<FormularioDaSaida> {
  const convite = await conviteVivo(token)
  exigirDono(convite, user)
  return montarFormulario(convite)
}

/**
 * GET /api/saida-form/minha (desligado com pesquisa pendente) — o questionário
 * de quem entrou pelo login (0117). Leva o primeiro nome junto: nesta porta não
 * há rota pública antes, e a tela precisa saber a quem está falando.
 */
export async function minhaSaida(
  user: AuthUser,
): Promise<FormularioDaSaida & { primeiro_nome: string }> {
  const convite = await conviteDaMinhaSaida(user)
  return {
    primeiro_nome: convite.nome.trim().split(/\s+/)[0] ?? convite.nome,
    ...(await montarFormulario(convite)),
  }
}

async function montarFormulario(convite: ConviteSaida): Promise<FormularioDaSaida> {
  const pesquisa = await buscarPesquisa(convite.pesquisa_id)
  return {
    /*
     * AS DUAS MENSAGENS SAEM DAQUI, e não da rota pública (0103): elas são
     * conteúdo do formulário, como os enunciados, e seguem a mesma régua — nada
     * antes do login. Uma abertura que diga "esta é a sua entrevista de
     * desligamento" na tela de login contaria, a quem recebeu o link
     * encaminhado, o que o primeiro nome sozinho não conta.
     */
    formulario: {
      id: pesquisa.id,
      nome: pesquisa.nome,
      descricao: pesquisa.descricao,
      mensagem_inicial: pesquisa.mensagem_inicial,
      mensagem_final: pesquisa.mensagem_final,
    },
    perguntas: await buscarPerguntas(convite.pesquisa_id),
    respondido: convite.respondido_em != null,
  }
}

/**
 * POST /api/saida-form/:token/responder (autenticado) — grava as respostas.
 *
 * NÃO REVOGA NADA. Quem revoga é `encerrarSaida`, no clique seguinte. A ordem
 * importa: gravar as respostas depois de tirar o acesso significaria escrever
 * em nome de uma conta que o RLS já não reconhece.
 *
 * Sem as checagens de público-alvo e de pesquisa expirada que `responderPesquisa`
 * faz: aqui a autorização É o convite. O RH escolheu esta pessoa nominalmente, e
 * um prazo vencido no formulário de clima não pode travar um desligamento.
 */
export async function responderSaida(
  user: AuthUser,
  token: string,
  body: Record<string, unknown>,
): Promise<{ ok: true }> {
  const convite = await conviteVivo(token)
  exigirDono(convite, user)
  return responderConvite(convite, user, body)
}

/** POST /api/saida-form/minha/responder — o mesmo, para quem entrou pelo login (0117). */
export async function responderMinhaSaida(
  user: AuthUser,
  body: Record<string, unknown>,
): Promise<{ ok: true }> {
  return responderConvite(await conviteDaMinhaSaida(user), user, body)
}

async function responderConvite(
  convite: ConviteSaida,
  user: AuthUser,
  body: Record<string, unknown>,
): Promise<{ ok: true }> {
  if (convite.respondido_em != null) {
    throw new PesquisasError(409, 'Você já respondeu este formulário. Falta apenas encerrar.')
  }

  const perguntas = await buscarPerguntas(convite.pesquisa_id)
  /*
   * NENHUMA PERGUNTA EM BRANCO, marcada como obrigatória ou não.
   *
   * Aqui a marca "obrigatória" do editor não manda: a entrevista de
   * desligamento é respondida UMA vez na vida da pessoa, e no clique seguinte
   * o acesso dela cai de vez. Pergunta pulada aqui não tem segunda chance de
   * ser respondida — nem por ela, nem pelo RH — e some da apuração sem erro
   * e sem log.
   *
   * A tela já não deixa avançar sem resposta; esta é a checagem que vale,
   * porque o corpo pode vir de qualquer lugar. A única dispensada é a pergunta
   * de escolha sem opções cadastradas, que não tem como ser respondida — ver
   * `semOpcoesCadastradas`, em pesquisas.service.
   *
   * A pesquisa de clima (`responderPesquisa`) NÃO passa esta opção: lá pular
   * pergunta não custa o acesso de ninguém, e quem decide é o RH, pergunta por
   * pergunta, no editor.
   */
  const itens = montarItensDaResposta(perguntas, body.itens, { todasObrigatorias: true })

  const { data: dataResposta, error: erroResposta } = await supabaseAdmin
    .from('pesquisa_respostas')
    .insert({ pesquisa_id: convite.pesquisa_id, user_id: user.id })
    .select('id')
    .single()

  if (erroResposta) {
    /*
     * 23505 = `unique (pesquisa_id, user_id)` da 0011: esta pessoa já havia
     * respondido este formulário antes de receber o link.
     *
     * Recusar aqui a deixaria PRESA — sem poder responder e sem poder encerrar,
     * num formulário que existe justamente para ela se despedir. O que já está
     * gravado é a resposta dela; o convite segue para a tela de agradecimento.
     */
    if ((erroResposta as { code?: string }).code === '23505') {
      await supabaseAdmin
        .from('convites_saida')
        .update({ respondido_em: new Date().toISOString() })
        .eq('id', convite.id)
        .is('respondido_em', null)
      return { ok: true }
    }
    throw erroResposta
  }

  const resposta = dataResposta as { id: string }
  const { error: erroItens } = await supabaseAdmin
    .from('pesquisa_resposta_itens')
    .insert(itens.map((i) => ({ ...i, resposta_id: resposta.id })))
  if (erroItens) throw erroItens

  const { error: erroMarca } = await supabaseAdmin
    .from('convites_saida')
    .update({ respondido_em: new Date().toISOString() })
    .eq('id', convite.id)
  if (erroMarca) throw erroMarca

  return { ok: true }
}

/* ──────────────────────────── O desligamento ───────────────────────────── */

/**
 * POST /api/saida-form/:token/encerrar (autenticado) — o clique em "Ok, obrigado".
 *
 * É AQUI que a pessoa perde o acesso, e nesta ordem:
 *
 *   1. CLAIM ATÔMICO do convite (`concluido_em`). Vem primeiro porque é ele que
 *      impede dois encerramentos simultâneos de desligarem a mesma pessoa duas
 *      vezes — `select` + `if` + `update` não impediria.
 *   2. LINHA EM `desligamentos`. É o que revoga o papel em todas as policies
 *      (0052) e o que faz a pessoa aparecer como inativa no portal inteiro —
 *      "ativo = perfil sem linha em `desligamentos`". O efeito é imediato.
 *   3. SENHA e 4. BANIMENTO no Auth: fecham a porta do login novo.
 *
 * A ordem é a mesma de `desligarPrestador` e pelo mesmo motivo: a linha antes do
 * banimento, para que uma falha no Auth deixe alguém sem papel (já barrado no
 * banco) e não alguém trancado fora sem registro de por quê.
 *
 * NENHUMA falha do passo 2 ao 4 derruba a resposta desta rota. Quem está do
 * outro lado é a pessoa sendo desligada, que não pode fazer nada a respeito: o
 * erro vai para `falha_revogacao` na trilha, onde o RH consegue ver e agir.
 *
 * O MOTIVO gravado é 'pendente' (0060) e a data é HOJE. Quem aperta o botão aqui
 * é quem está saindo, e ela não declara por que a empresa a desligou — o RH
 * corrige motivo e data na ficha, que é exatamente para isso que 'pendente'
 * existe.
 */
export async function encerrarSaida(
  user: AuthUser,
  token: string,
): Promise<{ ok: true; falha: string | null }> {
  const convite = await conviteVivo(token)
  exigirDono(convite, user)
  return encerrarConvite(convite)
}

/** POST /api/saida-form/minha/encerrar — o mesmo fim, para quem entrou pelo login (0117). */
export async function encerrarMinhaSaida(
  user: AuthUser,
): Promise<{ ok: true; falha: string | null }> {
  return encerrarConvite(await conviteDaMinhaSaida(user))
}

async function encerrarConvite(convite: ConviteSaida): Promise<{ ok: true; falha: string | null }> {
  // Dias podem ter passado entre gerar e encerrar; a proteção pode ter chegado
  // nesse meio-tempo. Recusar aqui deixa o link vivo, e é o certo: a conta
  // protegida não pode ser desligada nem por ela mesma.
  await traduzindoErroDeCadastro(() => recusarSeProtegida(convite.user_id, 'ser desligada'))

  /* ---- 1. Claim atômico: queima o link ---- */
  const agora = new Date().toISOString()
  const { data: queimado, error: erroClaim } = await supabaseAdmin
    .from('convites_saida')
    .update({ concluido_em: agora })
    .eq('id', convite.id)
    .is('concluido_em', null)
    .is('revogado_em', null)
    .select('id')
    .maybeSingle()
  if (erroClaim) throw erroClaim
  if (!queimado) throw linkNaoServe()

  const falhas: string[] = []

  /* ---- 2. A linha de desligamento (é ela que apaga o acesso no banco) ---- */
  // `ignoreDuplicates`: quem chegou aqui pela ficha (0117) JÁ tem a linha, com
  // o motivo e a data que o RH escolheu — e esta rota não pode sobrescrevê-los
  // com 'pendente' e hoje. Quem veio pelo link ainda não tem, e a linha nasce.
  const { error: erroDesligamento } = await supabaseAdmin.from('desligamentos').upsert(
    {
      user_id: convite.user_id,
      motivo: 'pendente',
      data: hojeIso(),
      obs: 'Desligamento concluído pelo formulário de saída respondido pela própria pessoa.',
      decidido_por: null,
    },
    { onConflict: 'user_id', ignoreDuplicates: true },
  )
  if (erroDesligamento) falhas.push(`linha de desligamento: ${erroDesligamento.message}`)

  /* ---- 3. e 4. A senha e o banimento — a porta que se fecha ---- */
  // Quem foi reaberto pela geração (0118) volta por aqui ao estado de antes; e
  // para quem veio do caminho antigo é exatamente o que esta rota já fazia.
  falhas.push(...(await fecharAcessoDoDesligado(convite.user_id)))

  const falha = falhas.length > 0 ? falhas.join(' · ') : null
  const { error: erroTrilha } = await supabaseAdmin
    .from('convites_saida')
    .update({ desligado_em: agora, falha_revogacao: falha })
    .eq('id', convite.id)
  if (erroTrilha) throw erroTrilha

  return { ok: true, falha }
}

/* ─────────────── A entrevista respondida, e as anotações do RH ─────────────── */

/**
 * As opções do bloco "USO INTERNO DO RH" do questionário de desligamento — as
 * mesmas dos checks da 0113, na ordem do PDF. Ficam aqui para a mensagem de
 * erro listar o que vale, e para o People Analytics desenhar as pizzas na
 * mesma ordem.
 */
export const OPCOES_ANOTACAO = {
  motivo_classificado: [
    'Remuneração',
    'Liderança',
    'Carreira',
    'Clima / Ambiente',
    'Motivo pessoal',
    'Proposta externa',
    'Comportamental',
    'Flexibilidade',
    'Outro',
  ],
  evitavel: ['Sim', 'Não', 'Parcialmente'],
  recontratacao: ['Sim', 'Não', 'Com ressalvas'],
  risco_conhecimento: ['Alto', 'Médio', 'Baixo'],
  risco_trabalhista: ['Alto', 'Médio', 'Baixo'],
  encaminhar_para: ['Diretoria', 'Gestor da área', 'Somente arquivo RH'],
} as const

type CampoDeOpcao = keyof typeof OPCOES_ANOTACAO

export interface AnotacoesDesligamento {
  convite_id: string
  motivo_classificado: string | null
  motivo_outro: string | null
  evitavel: string | null
  recontratacao: string | null
  risco_conhecimento: string | null
  risco_trabalhista: string | null
  pontos_atencao: string | null
  acoes_sugeridas: string | null
  encaminhar_para: string | null
  atualizado_por: string | null
  updated_at: string
}

export interface EntrevistaDeDesligamento {
  convite: ConviteSaida
  /** O cabeçalho "IDENTIFICAÇÃO" do PDF — tirado do convite e do Cadastro. */
  identificacao: {
    nome: string
    cargo: string | null
    setor: string | null
    gestor: string | null
    admissao: string | null
    desligamento: string | null
    entrevista: string | null
  }
  /** As respostas na ordem do questionário. */
  respostas: { pergunta: string; resposta: string | null; comentario: string | null }[]
  anotacoes: AnotacoesDesligamento | null
}

async function buscarConvite(conviteId: string): Promise<ConviteSaida> {
  const { data, error } = await supabaseAdmin
    .from('convites_saida')
    .select(COLUNAS_CONVITE)
    .eq('id', conviteId)
    .maybeSingle()
  if (error) throw error
  if (!data) throw new PesquisasError(404, 'Link de saída não encontrado.')
  return data as unknown as ConviteSaida
}

/** A resposta de um item, como se lê: a opção, as opções, o número ou o texto. */
function respostaLegivel(item: {
  valor_num: number | null
  valor_texto: string | null
  valor_opcao: string | null
  valor_opcoes: string[] | null
}): string | null {
  if (Array.isArray(item.valor_opcoes) && item.valor_opcoes.length > 0) {
    return item.valor_opcoes.join('; ')
  }
  if (item.valor_opcao != null) return item.valor_opcao
  if (item.valor_num != null) return String(item.valor_num)
  return item.valor_texto
}

/**
 * GET /api/pesquisas/convites-saida/:conviteId/entrevista (RH, C-Level) — a
 * entrevista de uma pessoa: identificação, respostas e as anotações do RH.
 */
export async function entrevistaDoConvite(conviteId: string): Promise<EntrevistaDeDesligamento> {
  const convite = await buscarConvite(conviteId)

  const [perfil, desligamento, resposta, anotacoes, perguntas] = await Promise.all([
    supabaseAdmin
      .from('profiles')
      .select('gestor_id, data_contrato')
      .eq('id', convite.user_id)
      .maybeSingle(),
    supabaseAdmin.from('desligamentos').select('data').eq('user_id', convite.user_id).maybeSingle(),
    supabaseAdmin
      .from('pesquisa_respostas')
      .select('id')
      .eq('pesquisa_id', convite.pesquisa_id)
      .eq('user_id', convite.user_id)
      .maybeSingle(),
    supabaseAdmin
      .from('desligamento_anotacoes')
      .select('*')
      .eq('convite_id', convite.id)
      .maybeSingle(),
    buscarPerguntas(convite.pesquisa_id),
  ])
  for (const r of [perfil, desligamento, resposta, anotacoes]) if (r.error) throw r.error

  const gestorId = (perfil.data?.gestor_id as string | null | undefined) ?? null
  let gestor: string | null = null
  if (gestorId != null) {
    const { data, error } = await supabaseAdmin
      .from('profiles')
      .select('nome')
      .eq('id', gestorId)
      .maybeSingle()
    if (error) throw error
    gestor = (data?.nome as string | null | undefined) ?? null
  }

  let respostas: EntrevistaDeDesligamento['respostas'] = []
  const respostaId = (resposta.data?.id as string | undefined) ?? null
  if (respostaId != null) {
    const { data, error } = await supabaseAdmin
      .from('pesquisa_resposta_itens')
      .select('pergunta_id, valor_num, valor_texto, valor_opcao, valor_opcoes, comentario')
      .eq('resposta_id', respostaId)
    if (error) throw error
    const porPergunta = new Map(
      ((data ?? []) as {
        pergunta_id: string
        valor_num: number | null
        valor_texto: string | null
        valor_opcao: string | null
        valor_opcoes: string[] | null
        comentario: string | null
      }[]).map((i) => [i.pergunta_id, i]),
    )
    respostas = perguntas.map((p) => {
      const item = porPergunta.get(p.id)
      return {
        pergunta: p.texto,
        resposta: item != null ? respostaLegivel(item) : null,
        comentario: item?.comentario ?? null,
      }
    })
  }

  return {
    convite,
    identificacao: {
      nome: convite.nome,
      cargo: convite.cargo,
      setor: convite.setor,
      gestor,
      admissao: (perfil.data?.data_contrato as string | null | undefined) ?? null,
      // O dia em que a pessoa saiu: o registro do desligamento, ou o
      // encerramento pelo link, que é quando ele é feito.
      desligamento:
        (desligamento.data?.data as string | null | undefined) ??
        convite.concluido_em?.slice(0, 10) ??
        null,
      entrevista: convite.respondido_em?.slice(0, 10) ?? null,
    },
    respostas,
    anotacoes: (anotacoes.data as AnotacoesDesligamento | null) ?? null,
  }
}

function opcaoOuNull(valor: unknown, campo: CampoDeOpcao): string | null {
  const v = texto(valor)
  if (v === '') return null
  const validas = OPCOES_ANOTACAO[campo] as readonly string[]
  if (!validas.includes(v)) {
    throw new PesquisasError(400, `Valor inválido em ${campo}. Use um de: ${validas.join(', ')}.`)
  }
  return v
}

function textoLivre(valor: unknown, rotulo: string, max: number): string | null {
  const v = texto(valor)
  if (v === '') return null
  if (v.length > max) throw new PesquisasError(400, `${rotulo} passa de ${max} caracteres.`)
  return v
}

/**
 * PUT /api/pesquisas/convites-saida/:conviteId/anotacoes (RH) — grava o bloco
 * "USO INTERNO DO RH". Só depois da resposta: antes dela não há entrevista
 * para anotar. Campo vazio grava null — é como o RH apaga uma anotação.
 */
export async function salvarAnotacoes(
  userId: string,
  conviteId: string,
  body: Record<string, unknown>,
): Promise<AnotacoesDesligamento> {
  const convite = await buscarConvite(conviteId)
  if (convite.respondido_em == null) {
    throw new PesquisasError(409, 'A entrevista ainda não foi respondida: não há o que anotar.')
  }
  const motivo = opcaoOuNull(body.motivo_classificado, 'motivo_classificado')

  const { data, error } = await supabaseAdmin
    .from('desligamento_anotacoes')
    .upsert(
      {
        convite_id: convite.id,
        motivo_classificado: motivo,
        // O "Outro: ____" só vale quando o motivo é Outro.
        motivo_outro: motivo === 'Outro' ? textoLivre(body.motivo_outro, 'O outro motivo', 200) : null,
        evitavel: opcaoOuNull(body.evitavel, 'evitavel'),
        recontratacao: opcaoOuNull(body.recontratacao, 'recontratacao'),
        risco_conhecimento: opcaoOuNull(body.risco_conhecimento, 'risco_conhecimento'),
        risco_trabalhista: opcaoOuNull(body.risco_trabalhista, 'risco_trabalhista'),
        pontos_atencao: textoLivre(body.pontos_atencao, 'Os pontos de atenção', 4000),
        acoes_sugeridas: textoLivre(body.acoes_sugeridas, 'As ações sugeridas', 4000),
        encaminhar_para: opcaoOuNull(body.encaminhar_para, 'encaminhar_para'),
        atualizado_por: userId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'convite_id' },
    )
    .select('*')
    .single()
  if (error) throw error
  return data as AnotacoesDesligamento
}
