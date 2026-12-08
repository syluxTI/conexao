import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'

/**
 * O QUE O SELETOR DA TOPBAR AINDA GRAVA — e o que ele deixou de gravar.
 *
 * O acesso da função ERA um estado de sessão, escolhido no topo e restaurado na
 * aba. Não é mais: ele passou a ser resolvido pela ROTA (ver
 * `shared/lib/__tests__/acesso-da-rota.test.ts`), vale um módulo e cai sozinho
 * na navegação seguinte. Este arquivo guarda o que sobrou aqui: a prévia do RH,
 * que continua sendo estado de sessão, e as recusas que impedem `setViewAs` de
 * virar uma porta lateral.
 *
 * A concessão em si nunca esteve aqui — ela mora em `profiles.funcao_especifica`
 * e vale sempre, com acesso adicional ou sem. Entrar nele não concede nada; escolhe tela.
 */

const { perfil } = vi.hoisted(() => ({
  perfil: {
    atual: {
      id: 'u1',
      nome: 'Ana',
      papel: 'colaborador',
      funcao_especifica: 'financeiro' as string | null,
      setor: 'Financeiro',
      senha_provisoria: false,
    },
  },
}))

vi.mock('../../../shared/services/supabaseClient', () => {
  const consulta = () => {
    const passo: Record<string, unknown> = {
      select: () => passo,
      eq: () => passo,
      maybeSingle: () => Promise.resolve({ data: perfil.atual, error: null }),
    }
    return passo
  }
  return {
    supabase: {
      from: () => consulta(),
      auth: {
        getSession: () =>
          Promise.resolve({ data: { session: { user: { id: 'u1', app_metadata: {} } } } }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
        signOut: () => Promise.resolve({ error: null }),
      },
    },
  }
})

vi.mock('../../../shared/services/api', () => ({ apiFetch: vi.fn() }))

const { AuthProvider } = await import('../AuthContext')
const { useAuth } = await import('../useAuth')

/** Sonda: expõe o estado do contexto como texto, e um botão para forçar visões. */
function Sonda({ forcar }: { forcar?: string }) {
  const { role, realRole, funcao, loading, setViewAs } = useAuth()
  if (loading) return <p>carregando</p>
  return (
    <div>
      <span data-testid="visao">{role ?? '—'}</span>
      <span data-testid="papel">{realRole ?? '—'}</span>
      <span data-testid="funcao">{funcao ?? '—'}</span>
      <button onClick={() => setViewAs((forcar ?? null) as never)}>forçar</button>
    </div>
  )
}

function montar(forcar?: string) {
  return render(
    <AuthProvider>
      <Sonda forcar={forcar} />
    </AuthProvider>,
  )
}

describe('o acesso da função específica', () => {
  beforeEach(() => {
    sessionStorage.clear()
    perfil.atual = {
      id: 'u1',
      nome: 'Ana',
      papel: 'colaborador',
      funcao_especifica: 'financeiro',
      setor: 'Financeiro',
      senha_provisoria: false,
    }
  })

  it('carrega a função junto com o papel, sem confundir os dois', async () => {
    montar()
    await waitFor(() => expect(screen.getByTestId('papel')).toHaveTextContent('colaborador'))
    expect(screen.getByTestId('funcao')).toHaveTextContent('financeiro')
    // Sem seleção, a visão é o papel — o acesso não se ativa sozinho.
    expect(screen.getByTestId('visao')).toHaveTextContent('colaborador')
  })

  /*
   * A chave não muda de nome de propósito: renomeá-la invalidaria o que está
   * gravado nas abas abertas sem ganho nenhum. Em vez disso ela se auto-cura —
   * uma função gravada por uma aba da versão anterior não é mais uma opção de
   * seletor, então `visaoPermitida` a recusa e o efeito a apaga.
   */
  it('descarta o acesso que sobrou de uma aba da versão anterior', async () => {
    sessionStorage.setItem('brl:viewAs', 'financeiro')
    montar()
    await waitFor(() => {
      expect(screen.getByTestId('papel')).toHaveTextContent('colaborador')
      expect(sessionStorage.getItem('brl:viewAs')).toBeNull()
    })
    expect(screen.getByTestId('visao')).toHaveTextContent('colaborador')
  })

  it('não restaura visão nenhuma de quem perdeu a função', async () => {
    sessionStorage.setItem('brl:viewAs', 'financeiro')
    perfil.atual = { ...perfil.atual, funcao_especifica: null }
    montar()
    /*
     * A chave entra no MESMO `waitFor` do papel, e não numa asserção solta
     * depois dele.
     *
     * Quem apaga a chave é um efeito de `AuthContext` (o de `[realRole,
     * funcao]`); quem o `waitFor` observa é o DOM. O React comita o DOM antes
     * de rodar o efeito passivo, então "papel já diz colaborador" NÃO garante
     * "o efeito já rodou" — e a asserção seguinte vencia a corrida quase
     * sempre, perdendo-a sob carga. Era ~10% de falha na suíte cheia.
     *
     * Esperar pelas duas condições juntas é esperar pelo que o teste realmente
     * afirma: o app está certo, a asserção é que chegava cedo.
     */
    await waitFor(() => {
      expect(screen.getByTestId('papel')).toHaveTextContent('colaborador')
      // A chave some, para não ressuscitar se a função voltar por outro motivo.
      expect(sessionStorage.getItem('brl:viewAs')).toBeNull()
    })
    expect(screen.getByTestId('visao')).toHaveTextContent('colaborador')
  })

  it('setViewAs não aceita função: visão é papel, acesso é rota', async () => {
    perfil.atual = { ...perfil.atual, funcao_especifica: null }
    montar('financeiro')
    await waitFor(() => expect(screen.getByTestId('papel')).toHaveTextContent('colaborador'))
    screen.getByRole('button', { name: 'forçar' }).click()
    await waitFor(() => expect(screen.getByTestId('visao')).toHaveTextContent('colaborador'))
    expect(sessionStorage.getItem('brl:viewAs')).toBeNull()
  })

  it('não deixa a função virar papel: ninguém ganha "rh" por ter função', async () => {
    montar('rh')
    await waitFor(() => expect(screen.getByTestId('papel')).toHaveTextContent('colaborador'))
    screen.getByRole('button', { name: 'forçar' }).click()
    await waitFor(() => expect(screen.getByTestId('visao')).toHaveTextContent('colaborador'))
  })

  it('quem não é RH não tem papel nenhum para pré-visualizar', async () => {
    perfil.atual = { ...perfil.atual, funcao_especifica: null }
    sessionStorage.setItem('brl:viewAs', 'lider')
    montar()
    await waitFor(() => expect(screen.getByTestId('papel')).toHaveTextContent('colaborador'))
    expect(screen.getByTestId('visao')).toHaveTextContent('colaborador')
  })
})
