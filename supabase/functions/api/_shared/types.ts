import type { Context } from 'hono'

/** Papéis de acesso do portal (fonte da verdade: tabela `profiles` no Supabase). */
export const ROLES = ['colaborador', 'lider', 'rh', 'cfo'] as const

export type Role = (typeof ROLES)[number]

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value)
}

/**
 * Funções ESPECÍFICAS — acesso adicional ao papel, nunca substituto.
 *
 * Vocabulário disjunto do de `ROLES`, e é a disjunção que faz a barreira: nenhum
 * valor daqui é aceito em `papel` e nenhum papel é aceito aqui, no `check` do
 * banco e no `isFuncao` abaixo. Sem isso, um `funcao_especifica = 'rh'` gravado
 * por engano abriria todas as rotas de RH de uma vez.
 *
 * `aprovador_financeiro` é o CFO — a pessoa que assina a aprovação das
 * solicitações. Não se chama 'cfo' justamente por causa da disjunção acima:
 * 'cfo' já é um PAPEL, o do C-Level, e o C-Level inteiro não decide pagamento.
 *
 * `financeiro` tem os mesmos acessos do CFO (0101) e ainda opera folha e
 * pagamento — toda guarda que lista `aprovador_financeiro` lista `financeiro`
 * junto (ver `financeiro-com-acesso-do-cfo.test.ts`).
 */
export const FUNCOES = ['financeiro', 'aprovador_financeiro', 'aprovador_cro'] as const

export type Funcao = (typeof FUNCOES)[number]

export function isFuncao(value: unknown): value is Funcao {
  return typeof value === 'string' && (FUNCOES as readonly string[]).includes(value)
}

/** Usuário autenticado anexado ao contexto (`c.set('user', ...)`) pelo requireAuth. */
export interface AuthUser {
  id: string
  email: string | null
  papel: Role
  /** Função específica do usuário, ou null. Lida de `profiles` a cada request. */
  funcao: Funcao | null
  setor: string | null
  /**
   * A senha atual ainda é a provisória (aniversário no autocadastro, ou a que o
   * RH gerou). Enquanto for `true`, o portal fica bloqueado: só a rota de criar
   * a própria senha responde. Ver `bloquearSenhaProvisoria`.
   */
  senhaProvisoria: boolean
  /**
   * A pessoa foi DESLIGADA e tem a pesquisa de desligamento em aberto (0117).
   * Enquanto for `true`, só as rotas do formulário de saída respondem — tudo o
   * mais recusa com `saida_pendente`. Ver `requireAuthSaidaPendente`.
   */
  saidaPendente: boolean
}

/**
 * Variáveis do contexto Hono — substitui o declaration merging de `req.user`
 * do Express. Todo router de módulo deve ser `new Hono<AppEnv>()` para que
 * `c.get('user')` seja tipado.
 */
export type Variables = { user: AuthUser }

export type AppEnv = { Variables: Variables }

/** Contexto tipado dos controllers (equivale ao par req/res do Express). */
export type AppContext = Context<AppEnv>
