import type { ReactNode } from 'react'
import { ShieldAlert } from 'lucide-react'
import { moduloVisivel, type ModuleDef } from '../shared/lib/modules'
import { useAuth } from '../modules/auth/useAuth'

interface RoleRouteProps {
  /**
   * O módulo cujo acesso está sendo guardado. É o módulo inteiro, e não só
   * `roles`, porque quem decide é `moduloVisivel` — que também olha `funcoes`.
   * Passar só uma das duas listas deixaria a rota e a sidebar discordando.
   */
  modulo: ModuleDef
  children: ReactNode
}

/**
 * Gate por visão. Deve ser usado DENTRO de ProtectedRoute (sessão já garantida).
 * Visão insuficiente → tela de acesso negado (o backend também valida; isto é só UX).
 *
 * NÃO RESOLVA ACESSO AQUI DENTRO. Quem escolhe a visão é o `AcessoProvider`,
 * que já tentou o pedido explícito, o papel e a função antes de chegar aqui —
 * este é só o portão final. Uma segunda régua neste arquivo discordaria da
 * primeira, e seria a que não vale.
 */
export function RoleRoute({ modulo, children }: RoleRouteProps) {
  const { role } = useAuth()

  if (!moduloVisivel(modulo, role)) {
    return (
      <div className="wrap">
        <div className="block" style={{ maxWidth: 560, marginTop: 40 }}>
          <div className="bb" style={{ textAlign: 'center', padding: '40px 30px' }}>
            <ShieldAlert
              size={40}
              style={{ color: 'var(--orange)', margin: '0 auto 14px', display: 'block' }}
            />
            <h2 style={{ fontSize: 18, fontWeight: 800, marginBottom: 6 }}>Acesso restrito</h2>
            {/* Não culpa "o seu papel atual": quem chega aqui já foi recusado
                pelo papel E pela função, e a frase antiga aparecia justamente
                para quem tinha permissão pelo papel e estava com o acesso ativo — dizendo
                a ela o contrário do que era verdade. */}
            <p style={{ color: 'var(--biz)', fontSize: 13.5 }}>
              Você não tem permissão para acessar esta área. Se você acredita que deveria ter
              acesso, fale com o RH.
            </p>
          </div>
        </div>
      </div>
    )
  }

  return <>{children}</>
}
