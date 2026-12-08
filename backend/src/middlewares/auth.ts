import type { NextFunction, Request, Response } from 'express'
import { supabaseAdmin } from '../config/supabaseAdmin'
import { isFuncao, isRole, type AuthUser } from '../types'

/**
 * Autenticação por token do Supabase.
 * Lê `Authorization: Bearer <access_token>`, valida o token via
 * `supabase.auth.getUser`, carrega o papel/setor da tabela `profiles`
 * e popula `req.user`. 401 em qualquer falha.
 */
function criarRequireAuth(
  opcoes: { permitirSenhaProvisoria?: boolean; permitirSaidaPendente?: boolean } = {},
) {
  return async function requireAuth(
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> {
  try {
    const header = req.headers.authorization ?? ''
    const [scheme, token] = header.split(' ')

    if (scheme !== 'Bearer' || !token) {
      res.status(401).json({ error: 'Token de acesso ausente. Envie Authorization: Bearer <token>.' })
      return
    }

    const { data, error } = await supabaseAdmin.auth.getUser(token)
    if (error || !data.user) {
      res.status(401).json({ error: 'Sessão inválida ou expirada. Faça login novamente.' })
      return
    }

    // Papel/setor vêm da tabela `profiles` (nunca de input do usuário).
    // O desligamento e a pesquisa de saída em aberto vêm juntos, na mesma ida:
    // são três tabelas diferentes, mas todas chaveadas pelo id, e em paralelo
    // custam uma viagem só.
    const [
      { data: profile, error: profileError },
      { data: desligamento },
      { data: conviteAberto },
    ] = await Promise.all([
      supabaseAdmin
        .from('profiles')
        .select('papel, funcao_especifica, setor, senha_provisoria, senha_provisoria_expira_em')
        .eq('id', data.user.id)
        .maybeSingle(),
      supabaseAdmin.from('desligamentos').select('user_id').eq('user_id', data.user.id).maybeSingle(),
      // No máximo um por pessoa: índice parcial `convites_saida_um_aberto` (0081).
      supabaseAdmin
        .from('convites_saida')
        .select('id')
        .eq('user_id', data.user.id)
        .is('concluido_em', null)
        .is('revogado_em', null)
        .maybeSingle(),
    ])

    /**
     * Quem foi desligado não passa — salvo para responder a pesquisa de saída.
     *
     * O banimento no Auth (feito no encerramento da pesquisa, ou direto por
     * `desligarPrestador` quando não há pesquisa) impede login NOVO, mas o
     * access token já emitido é stateless e vale até expirar — até uma hora de
     * sobrevida. Este gate corta essa janela no backend; no banco, quem corta é
     * o `current_papel()` devolvendo NULL (migration 0052).
     *
     * A EXCEÇÃO (0117): desligado COM convite de saída em aberto ainda não foi
     * banido — ele entra uma última vez para responder a pesquisa. Esse estado
     * é `saidaPendente`, e só as rotas do formulário de saída o aceitam; o
     * resto recusa logo abaixo com `saida_pendente`. É o mesmo predicado da
     * função `saida_pendente()` do banco, que o frontend consulta no login.
     *
     * 403 e não 401, pela mesma razão do gate da senha provisória: 401 seria
     * lido como "sessão expirada" e devolveria a pessoa ao login, onde o
     * banimento a barraria com uma mensagem genérica de credencial inválida.
     */
    const saidaPendente = desligamento != null && conviteAberto != null
    if (desligamento != null && !saidaPendente) {
      res.status(403).json({
        error: 'Seu acesso ao portal foi encerrado. Fale com o RH.',
        codigo: 'acesso_encerrado',
      })
      return
    }

    let papel: unknown = profile?.papel
    if ((profileError || !profile) && !isRole(papel)) {
      // Fallback: app_metadata (definido pelo admin, não editável pelo usuário final).
      papel = data.user.app_metadata?.papel
    }

    if (!isRole(papel)) {
      res.status(403).json({ error: 'Usuário sem papel definido. Fale com o RH.' })
      return
    }

    // Comparação estrita: se a leitura de `profiles` falhou, `profile` é
    // undefined e o gate não entra — mas nesse caminho o papel também não veio
    // e o 403 acima já barrou. Não há fresta.
    const senhaProvisoria = profile?.senha_provisoria === true
    const expiraEm = (profile?.senha_provisoria_expira_em as string | null | undefined) ?? null

    // Credencial provisória vencida não vale nem para criar a senha definitiva:
    // deixar passar transformaria um link antigo de WhatsApp numa porta que
    // nunca fecha. Quem destrava é o RH, com "Gerar nova senha".
    if (senhaProvisoria && expiraEm != null && new Date(expiraEm) <= new Date()) {
      res.status(403).json({
        error: 'Sua senha provisória expirou. Peça uma nova ao RH.',
        codigo: 'credencial_expirada',
      })
      return
    }

    const user: AuthUser = {
      id: data.user.id,
      email: data.user.email ?? null,
      papel,
      /**
       * A função NÃO tem fallback por `app_metadata`, ao contrário do papel.
       *
       * O fallback do papel existe para que um soluço na leitura de `profiles`
       * não tranque a empresa inteira do lado de fora. Uma função que só
       * CONCEDE não tem esse problema: na dúvida, ela não vale, e a pessoa
       * segue com o papel dela. Confiar no `app_metadata` aqui seria conceder a
       * partir de um dado que viaja dentro do token, sem ter voltado do banco.
       */
      funcao: isFuncao(profile?.funcao_especifica) ? profile.funcao_especifica : null,
      setor: (profile?.setor as string | null | undefined) ?? null,
      senhaProvisoria,
      saidaPendente,
    }

    /**
     * O gate da pesquisa de saída (0117) — antes do da senha, de propósito:
     * quem está saindo não cria senha nova, e a variante que libera este estado
     * libera a senha provisória junto, para que ninguém fique preso entre os
     * dois portões.
     */
    if (saidaPendente && opcoes.permitirSaidaPendente !== true) {
      res.status(403).json({
        error: 'Responda a pesquisa de desligamento para concluir a sua saída.',
        codigo: 'saida_pendente',
      })
      return
    }

    /**
     * O gate da senha provisória.
     *
     * A credencial provisória é fraca de propósito — no autocadastro é a data de
     * nascimento, que qualquer colega sabe — e serve só para chegar até a tela
     * de criar a senha. Bloquear apenas na interface deixaria uma requisição
     * montada à mão passar por cima.
     *
     * 403 e não 401: 401 seria lido como "sessão expirada" e devolveria a pessoa
     * ao login, que a deixaria entrar e cair no mesmo lugar. O `codigo` é o
     * gancho para o frontend reagir sem depender do texto.
     */
    if (senhaProvisoria && opcoes.permitirSenhaProvisoria !== true) {
      res.status(403).json({
        error: 'Crie a sua senha de acesso para continuar.',
        codigo: 'senha_provisoria',
      })
      return
    }

    req.user = user
    next()
  } catch (err) {
    next(err)
  }
  }
}

/** Autenticação normal: barra quem ainda está com a senha provisória. */
export const requireAuth = criarRequireAuth()

/**
 * Variante para as DUAS rotas que precisam responder durante o primeiro acesso:
 * a que cria a senha definitiva (a saída do gate) e o `GET /api/me` (prova de
 * sessão — é por ele que o frontend descobre em que estado a pessoa está).
 */
export const requireAuthPrimeiroAcesso = criarRequireAuth({ permitirSenhaProvisoria: true })

/**
 * Variante das rotas do formulário de saída (0117): quem foi desligado e ainda
 * tem a pesquisa em aberto precisa responder por elas — e por mais nenhuma.
 * Libera também a senha provisória: quem está saindo não vai criar senha, e
 * sem isto um desligado que nunca criou a dele ficaria preso entre os portões.
 */
export const requireAuthSaidaPendente = criarRequireAuth({
  permitirSaidaPendente: true,
  permitirSenhaProvisoria: true,
})
