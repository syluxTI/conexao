import { Link } from 'react-router-dom'
import type { QaDash } from './lib'

/**
 * Barra de ações rápidas.
 *
 * Os rótulos são NAVEGACIONAIS de propósito ("Folgas do time", não "Aprovar
 * folgas"): nenhuma página do portal lê query param, então um botão daqui abre a
 * raiz do módulo, na aba default dela. Prometer a ação seria mentir.
 */
export function DashQa({ acoes }: { acoes: QaDash[] }) {
  if (acoes.length === 0) return null
  return (
    <div className="qa">
      {acoes.map((a) => {
        const Icone = a.icone
        return (
          <Link key={a.chave} className="qa-b" to={a.para}>
            <Icone aria-hidden /> {a.rotulo}
          </Link>
        )
      })}
    </div>
  )
}
