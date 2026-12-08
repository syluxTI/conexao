import { createContext } from 'react'
import type { Session } from '@supabase/supabase-js'
import type { Funcao, Role, Visao } from '../../shared/lib/roles'

/**
 * O CONTRATO do contexto de autenticação, separado do provider.
 *
 * Vive em arquivo próprio porque `AuthContext.tsx` importa o `supabaseClient`,
 * e esse módulo ESTOURA no import quando faltam as variáveis de ambiente. Quem
 * precisa só do objeto de contexto — o `useAuth` e o `AcessoProvider` — não tem
 * por que arrastar o cliente junto.
 *
 * Não é gosto por arquivos pequenos: era isto que derrubava o teste da gaveta
 * no CI, onde não há `.env.local`, enquanto passava na máquina de quem tem. O
 * próprio teste já avisava do risco num comentário, e o `AcessoProvider` o
 * reintroduziu por uma porta que ninguém estava olhando.
 */

export interface Profile {
  id: string
  nome: string | null
  papel: Role
  /**
   * Acesso ADICIONAL ao papel (hoje só `financeiro`), ou null. Concedida pelo
   * RH na ficha; quem tem uma escolhe entre o papel e a função no seletor da
   * topbar. A concessão no banco é permanente e não depende do que está
   * selecionado — o seletor decide o que a tela mostra, não o que o servidor dá.
   */
  funcao_especifica: Funcao | null
  setor: string | null
  /**
   * A senha atual ainda é a provisória. Enquanto for `true`, o
   * `ProtectedRoute` só deixa abrir a tela de criar senha — e o backend recusa
   * qualquer outra rota, então a interface não é a única barreira.
   */
  senha_provisoria: boolean
  /**
   * A pessoa foi desligada e tem a pesquisa de desligamento em aberto (0117).
   * Enquanto for `true`, o `ProtectedRoute` só deixa abrir a pesquisa — e o
   * backend recusa qualquer outra rota com o código `saida_pendente`, então a
   * interface tampouco é a única barreira. Vale ANTES da senha provisória:
   * quem está saindo não tem por que criar uma senha nova.
   */
  saida_pendente: boolean
  /**
   * A ficha diz contrato CLT (`fichas.tipo_contrato`). Só decide se "Meu ponto"
   * aparece no menu — quem recusa a batida de quem não é CLT é o backend.
   */
  clt: boolean
}

export interface AuthContextValue {
  /** Sessão atual do Supabase (null = deslogado). */
  session: Session | null
  /** Perfil carregado da tabela `profiles` (papel/setor). */
  profile: Profile | null
  /**
   * VISÃO EFETIVA — dirige a UI (menu, rotas, seções). Normalmente igual a
   * `realRole`, mas pode ser um papel de prévia (RH) ou a função específica da
   * pessoa. Nos dois casos é COSMÉTICO: a segurança real (RLS/backend) usa
   * sempre o papel e a função verdadeiros do usuário logado.
   *
   * Vale insistir no ponto, porque é contraintuitivo: o financeiro não "ganha"
   * acesso ao entrar nele. Ele já tem, o tempo todo, porque a concessão está
   * em `funcao_especifica` e o banco a lê a cada consulta. O seletor só escolhe
   * qual das duas telas desenhar.
   */
  role: Visao | null
  /** Papel VERDADEIRO do usuário (profile.papel). A segurança é server-side sobre este. */
  realRole: Role | null
  /** Função específica VERDADEIRA do usuário, ou null. Também é server-side. */
  funcao: Funcao | null
  /**
   * O ACESSO sob o qual ESTA TELA foi aberta, ou null.
   *
   * Diferente de `viewAsRole`: aquele é a prévia do RH e vale a sessão inteira;
   * este vale um módulo e cai sozinho na próxima navegação. Quem o preenche é o
   * `AcessoProvider`, que roda DENTRO do router — aqui em cima ele é sempre
   * null, porque o `AuthProvider` é montado fora do `RouterProvider` e não tem
   * como ler a URL.
   *
   * Existe para a migalha e a pílula dizerem sob qual acesso a pessoa está, sem
   * precisarem deduzir isso inspecionando o `role`.
   */
  acesso: Funcao | null
  /** Visão escolhida no seletor (null = a pessoa está no próprio papel). */
  viewAsRole: Visao | null
  /** Escolhe a visão. Só aceita o que está em `opcoesDeVisao`; null ou o próprio papel limpa. */
  setViewAs: (v: Visao | null) => void
  /** true enquanto a sessão/perfil iniciais ainda estão sendo resolvidos. */
  loading: boolean
  signIn: (email: string, password: string) => Promise<{ error: string | null }>
  signOut: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined)
