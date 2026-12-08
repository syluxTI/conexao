import { useMemo } from 'react'
import type { ReactNode } from 'react'
import { AuthContext } from './context'
import type { AuthContextValue } from './context'
import { useAuth } from './useAuth'
import { useVisaoDaRota } from './useVisaoDaRota'

/**
 * Reprovê o `AuthContext` com a visão RESOLVIDA PELA ROTA.
 *
 * POR QUE REPROVER, e não expor um hook novo: 32 arquivos leem `role` do
 * `useAuth()`, e as páginas fazem `role === 'financeiro'` para decidir o que
 * mostrar. Trocando o valor no contexto, nenhuma delas muda uma linha — e os
 * testes delas, que mockam `useAuth` direto no módulo, seguem valendo.
 *
 * POR QUE AQUI DENTRO: o `AuthProvider` é montado FORA do `RouterProvider`
 * (ver `app/App.tsx`), então ele não consegue ler a URL. Este fica dentro.
 *
 * ⚠️ ENVOLVE SÓ O CONTEÚDO DA PÁGINA, nunca a sidebar nem a topbar.
 * A `Sidebar` filtra os módulos por `role`; se ela lesse o `role` já trocado pelo
 * acesso, encolheria para os dois módulos daquela função — que é exatamente o
 * bug que esta mudança existe para consertar, ressuscitado pelo conserto. O
 * cromo lê a verdade e desenha o acesso por conta própria.
 *
 * `realRole` e `funcao` NÃO são sobrescritos: quem a pessoa é não muda por
 * causa da tela que ela abriu.
 */
export function AcessoProvider({ children }: { children: ReactNode }) {
  const auth = useAuth()
  const { visao, acesso } = useVisaoDaRota()

  // Sem o memo, o objeto seria novo a cada render do layout e faria as 32
  // páginas re-renderizarem junto — inclusive a folha, que é cara de desenhar.
  const value = useMemo<AuthContextValue>(
    () => ({ ...auth, role: visao, acesso }),
    [auth, visao, acesso],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
