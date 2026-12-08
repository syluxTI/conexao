import type { ReactNode } from 'react'
import { Lock } from 'lucide-react'

type PillVariant = 'draft' | 'rev' | 'info' | 'ok' | 'bad'

/** Pílula de estado com ponto colorido (`.pill`). */
export function Pill({ variant, children }: { variant: PillVariant; children: ReactNode }) {
  return (
    <span className={`pill ${variant}`}>
      <span className="dot" />
      {children}
    </span>
  )
}

/** Selo laranja de dado restrito (`.restricted`), ex.: "Acesso restrito ao RH". */
export function RestrictedBadge({ children = 'Acesso restrito ao RH' }: { children?: ReactNode }) {
  return (
    <span className="restricted">
      <Lock />
      {children}
    </span>
  )
}
