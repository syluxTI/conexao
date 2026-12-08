import { Check } from 'lucide-react'
import type { ReactNode } from 'react'

/**
 * Toast de confirmação (fundo navy, centralizado embaixo, ícone verde).
 * Controlado por prop `show`; o chamador decide quando esconder.
 */
export function Toast({ show, children }: { show: boolean; children: ReactNode }) {
  return (
    <div className={`toast ${show ? 'show' : ''}`} role="status" aria-live="polite">
      <span className="ic">
        <Check />
      </span>
      <span>{children}</span>
    </div>
  )
}
