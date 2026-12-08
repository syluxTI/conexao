import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { Esqueleto, GrupoDeEsqueleto } from '../shared/components'
import { useAuth } from '../modules/auth/useAuth'

/**
 * Exige sessão autenticada. Sem sessão → redireciona para /login
 * preservando a rota de origem para voltar após o login.
 *
 * E, com sessão, dois portões, nesta ordem:
 *
 *   1. Quem foi DESLIGADO e tem a pesquisa de desligamento em aberto só abre
 *      /pesquisa-de-desligamento (0117). Vem antes da senha, porque quem está
 *      saindo não tem por que criar uma senha nova — e porque a rota que cria a
 *      senha também é recusada pelo backend para quem está nesse estado.
 *   2. Se a senha ainda é a provisória, a única tela que abre é
 *      /primeiro-acesso.
 *
 * O backend recusa qualquer outra rota de qualquer jeito — isto aqui evita a
 * pessoa navegar por telas que só mostrariam erro.
 */
export function ProtectedRoute() {
  const { session, loading, profile } = useAuth()
  const location = useLocation()

  if (loading) {
    /*
     * O ESQUELETO DO PORTAL, e não um "Carregando…" no meio da tela.
     *
     * Esta é a primeira coisa que aparece ao abrir o portal com sessão salva —
     * e durava o tempo de o Supabase devolver a sessão e o perfil. Centralizar
     * uma palavra fazia a tela inteira pular quando o portal se montava em
     * volta dela; aqui a lateral e a barra de cima já nascem no lugar onde vão
     * ficar.
     *
     * Em `style` inline, e não em classe: é a única tela que precisa disto, e
     * ela existe antes de qualquer layout do portal.
     */
    return (
      <GrupoDeEsqueleto rotulo="Carregando o portal…">
        <div style={{ minHeight: '100vh', display: 'flex', gap: 18, padding: 18 }}>
          <Esqueleto altura="100%" largura={246} radius={14} />
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <Esqueleto altura={52} radius={12} />
            <Esqueleto altura={180} radius={12} />
            <Esqueleto altura={280} radius={12} />
          </div>
        </div>
      </GrupoDeEsqueleto>
    )
  }

  if (!session) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />
  }

  /*
   * PORTÃO 1 — quem está de saída (0117/0118).
   *
   * ⚠️ `return` CEDO, e não um `if` a mais antes do portão da senha: quem está
   * de saída não passa pelo portão da senha provisória de jeito nenhum.
   *
   * A geração do link REABRE a conta já desligada com senha provisória (0118),
   * então `saida_pendente` e `senha_provisoria` são verdadeiros JUNTOS no caso
   * principal desta tela. Enquanto os dois portões eram dois `if` no mesmo
   * nível, eles se empurravam: a pesquisa mandava para /primeiro-acesso, que
   * mandava de volta para a pesquisa, em loop infinito de redirect — e nenhuma
   * das duas telas abria. Era o que travava o worker do vitest no CI.
   */
  const saidaPendente = profile?.saida_pendente === true
  if (saidaPendente) {
    return location.pathname === '/pesquisa-de-desligamento' ? (
      <Outlet />
    ) : (
      <Navigate to="/pesquisa-de-desligamento" replace />
    )
  }
  // Quem não está de saída não tem o que fazer nessa tela.
  if (location.pathname === '/pesquisa-de-desligamento') {
    return <Navigate to="/" replace />
  }

  const provisoria = profile?.senha_provisoria === true
  if (provisoria && location.pathname !== '/primeiro-acesso') {
    return <Navigate to="/primeiro-acesso" replace />
  }
  // Quem já criou a senha não tem o que fazer nessa tela.
  if (!provisoria && location.pathname === '/primeiro-acesso') {
    return <Navigate to="/" replace />
  }

  return <Outlet />
}
