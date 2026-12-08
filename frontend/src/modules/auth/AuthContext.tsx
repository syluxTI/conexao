import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { supabase } from '../../shared/services/supabaseClient'
import type { Session } from '@supabase/supabase-js'
import { apiFetch } from '../../shared/services/api'
import { AuthContext } from './context'
import type { AuthContextValue, Profile } from './context'
import { ehEmail, normalizarDocumento } from '../../shared/lib/documento'
import {
  isFuncao,
  isRole,
  opcoesDeVisao,
  type Role,
  type Visao,
} from '../../shared/lib/roles'


/**
 * Carrega o papel do usuário.
 * Fonte primária: tabela `profiles` (protegida por RLS — o usuário só lê a própria linha
 * e não consegue editar o campo `papel`). Fallback: `app_metadata.papel` do JWT.
 */
async function fetchProfile(userId: string, session: Session): Promise<Profile | null> {
  const [{ data, error }, clt, saidaPendente] = await Promise.all([
    supabase
      .from('profiles')
      .select('id, nome, papel, funcao_especifica, setor, senha_provisoria')
      .eq('id', userId)
      .maybeSingle(),
    fetchClt(userId),
    fetchSaidaPendente(),
  ])

  if (!error && data && isRole(data.papel)) {
    return {
      id: data.id,
      nome: data.nome ?? null,
      papel: data.papel,
      funcao_especifica: isFuncao(data.funcao_especifica) ? data.funcao_especifica : null,
      setor: data.setor ?? null,
      senha_provisoria: data.senha_provisoria === true,
      saida_pendente: saidaPendente,
      clt,
    }
  }

  // Fallback: papel gravado em app_metadata (não editável pelo usuário final).
  const metaRole = session.user.app_metadata?.papel ?? session.user.user_metadata?.papel
  if (isRole(metaRole)) {
    // Fail-OPEN aqui, de propósito: se a leitura de `profiles` falhou, um
    // soluço de rede não pode trancar a empresa inteira numa tela de criar
    // senha. Quem barra de verdade é o backend, que continua recusando.
    return {
      id: userId,
      nome: session.user.email ?? null,
      papel: metaRole,
      // A FUNÇÃO não tem fallback, e a assimetria com `papel` é deliberada.
      // O fail-open acima existe para não trancar a empresa fora por um soluço
      // de rede; uma função que só CONCEDE não merece esse risco. Além disso o
      // `app_metadata` viaja dentro do JWT — ler dali seria confiar num dado
      // que não voltou do banco. Na dúvida, a pessoa entra sem o acesso adicional.
      funcao_especifica: null,
      setor: null,
      senha_provisoria: false,
      saida_pendente: saidaPendente,
      clt,
    }
  }
  return null
}

/**
 * A pessoa foi desligada e ainda tem a pesquisa de desligamento para responder?
 *
 * É a função `saida_pendente()` da 0117 — um booleano, e só. Erro (banco ainda
 * sem a migration, soluço de rede) vira `false`: a pessoa navega, e quem barra é
 * o backend, que recusa tudo com `saida_pendente` até a pesquisa ser encerrada.
 * Prender alguém numa tela por um erro de rede seria o oposto do que se quer.
 */
async function fetchSaidaPendente(): Promise<boolean> {
  try {
    const { data } = await supabase.rpc('saida_pendente')
    return data === true
  } catch {
    return false
  }
}

/**
 * O contrato da própria ficha é CLT? Decide só se "Meu ponto" aparece no menu.
 *
 * A policy `fichas_select` (0004) deixa o dono ler a própria linha. Erro, ou
 * ficha que ainda não existe, vira `false` e não derruba o login: o pior caso
 * é o item sumir do menu, e quem barra a batida de verdade é o backend.
 */
async function fetchClt(userId: string): Promise<boolean> {
  try {
    const { data } = await supabase
      .from('fichas')
      .select('tipo_contrato')
      .eq('user_id', userId)
      .maybeSingle()
    return data?.tipo_contrato === 'clt'
  } catch {
    return false
  }
}

/**
 * Chave do sessionStorage onde a visão escolhida fica persistida (por aba).
 *
 * Uma chave só para a prévia do RH e para o acesso da função, de propósito:
 * dois estados paralelos criariam a pergunta "e se os dois estiverem marcados?"
 * e a chance de alguém ler o errado. O nome antigo fica — renomear invalidaria
 * o que já está gravado nas abas abertas sem ganho nenhum.
 */
const VIEW_AS_STORAGE_KEY = 'brl:viewAs'

/**
 * É uma visão que ESTA pessoa pode escolher no seletor agora?
 *
 * Já não recebe `funcao`: a função deixou de ser algo que se escolhe no topo e
 * passou a ser resolvida pela rota (ver `visaoDaRota.ts`). O que sobra aqui é a
 * prévia do RH — e é só ela que `setViewAs` grava.
 */
function visaoPermitida(v: unknown, papel: Role | null): v is Visao {
  return (isRole(v) || isFuncao(v)) && opcoesDeVisao(papel).includes(v as Visao)
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)
  const [viewAsRole, setViewAsRoleState] = useState<Visao | null>(null)

  const realRole = profile?.papel ?? null
  const funcao = profile?.funcao_especifica ?? null

  /**
   * Restaura a visão salva na aba, se a pessoa ainda puder escolhê-la.
   *
   * Depende do PAR (papel, função), e não só do papel: é isto que derruba o
   * acesso no instante em que o RH tira a função de alguém. Sem a função na
   * lista de dependências, a tela continuaria desenhando o Financeiro até o
   * próximo refresh de token — mostrando menus que já não abrem nada, porque o
   * banco reavalia `current_funcao()` a cada consulta.
   */
  useEffect(() => {
    const saved = sessionStorage.getItem(VIEW_AS_STORAGE_KEY)
    if (visaoPermitida(saved, realRole) && saved !== realRole) {
      setViewAsRoleState(saved)
      return
    }
    setViewAsRoleState(null)
    // Só APAGA o que está gravado quando já se sabe de quem é a sessão. Este
    // efeito também roda no primeiro render, com o perfil ainda em branco:
    // limpar ali destruiria a escolha da aba em todo recarregamento de página,
    // antes de haver com o que compará-la.
    if (realRole != null && saved != null) sessionStorage.removeItem(VIEW_AS_STORAGE_KEY)
  }, [realRole, funcao])

  const setViewAs = useCallback(
    (v: Visao | null) => {
      // Segunda checagem, além da que esconde o seletor: sem ela, quem chamasse
      // `setViewAs` de outro caminho daria um acesso que não é dele. Continua
      // sendo só UX — o banco não concede nada por causa disto —, mas uma tela
      // que promete módulos e entrega erro é pior que uma tela que não promete.
      if (v == null || v === realRole || !visaoPermitida(v, realRole)) {
        setViewAsRoleState(null)
        sessionStorage.removeItem(VIEW_AS_STORAGE_KEY)
        return
      }
      setViewAsRoleState(v)
      sessionStorage.setItem(VIEW_AS_STORAGE_KEY, v)
    },
    [realRole, funcao],
  )

  useEffect(() => {
    let active = true

    supabase.auth.getSession().then(async ({ data }) => {
      if (!active) return
      setSession(data.session)
      if (data.session) {
        const p = await fetchProfile(data.session.user.id, data.session)
        if (active) setProfile(p)
      }
      if (active) setLoading(false)
    })

    const { data: sub } = supabase.auth.onAuthStateChange(async (_event, newSession) => {
      if (!active) return
      setSession(newSession)
      if (newSession) {
        const p = await fetchProfile(newSession.user.id, newSession)
        if (active) setProfile(p)
      } else {
        setProfile(null)
      }
    })

    return () => {
      active = false
      sub.subscription.unsubscribe()
    }
  }, [])

  /**
   * Entra com e-mail OU com o documento (CNPJ do PJ, CPF do CLT).
   *
   * E-mail vai direto ao Supabase, como sempre. Documento passa pelo backend:
   * o Auth não sabe o que é CNPJ, então o servidor resolve documento → e-mail
   * lendo a ficha com service_role e devolve a sessão, que instalamos aqui.
   */
  const signIn = useCallback(async (identificador: string, password: string) => {
    const entrada = identificador.trim()

    if (!ehEmail(entrada)) {
      const doc = normalizarDocumento(entrada)
      if (doc == null) {
        return { error: 'Informe o seu e-mail, CNPJ ou CPF.' }
      }
      try {
        const sessao = await apiFetch<{ access_token: string; refresh_token: string }>(
          '/api/public/login',
          { method: 'POST', body: JSON.stringify({ documento: entrada, senha: password }) },
        )
        const { error } = await supabase.auth.setSession(sessao)
        return { error: error ? error.message : null }
      } catch (e) {
        return { error: e instanceof Error ? e.message : 'Não foi possível entrar.' }
      }
    }

    const { error } = await supabase.auth.signInWithPassword({ email: entrada, password })
    if (error) {
      const msg =
        error.message === 'Invalid login credentials'
          ? 'E-mail ou senha incorretos. Verifique e tente novamente.'
          : error.message
      return { error: msg }
    }
    return { error: null }
  }, [])

  const signOut = useCallback(async () => {
    setViewAsRoleState(null)
    sessionStorage.removeItem(VIEW_AS_STORAGE_KEY)
    await supabase.auth.signOut()
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      profile,
      // `role` é a visão EFETIVA (dirige a UI); `realRole`/`funcao` são os
      // verdadeiros. A escolha é cosmética — a segurança (RLS/backend) valida
      // sempre server-side, pelo que está gravado em `profiles`.
      role: viewAsRole ?? realRole,
      realRole,
      funcao,
      // Sempre null aqui: quem sabe da rota é o `AcessoProvider`, lá dentro.
      acesso: null,
      viewAsRole,
      setViewAs,
      loading,
      signIn,
      signOut,
    }),
    [session, profile, realRole, funcao, viewAsRole, setViewAs, loading, signIn, signOut],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// Reexportados para os imports antigos continuarem valendo.
export { AuthContext }
export type { AuthContextValue, Profile }
