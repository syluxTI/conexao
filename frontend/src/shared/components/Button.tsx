import type { ButtonHTMLAttributes, ReactNode } from 'react'

type Variant = 'pri' | 'sec' | 'ghost' | 'danger'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  children: ReactNode
}

/** Botão padrão do portal (42px, radius 10). Variantes: pri, sec, ghost, danger. */
export function Button({ variant = 'sec', className = '', children, ...rest }: ButtonProps) {
  return (
    <button className={`btn ${variant} ${className}`.trim()} {...rest}>
      {children}
    </button>
  )
}

interface SmallButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {

  tone?: 'approve' | 'reject' | 'neutral'
  children: ReactNode
}

/** Botão pequeno (30px) para ações em linha de tabela. */
export function SmallButton({ tone = 'approve', className = '', children, ...rest }: SmallButtonProps) {
  const toneClass = tone === 'approve' ? 'btn-ap' : tone === 'reject' ? 'btn-re' : 'btn-nt'
  return (
    <button className={`btn-sm ${toneClass} ${className}`.trim()} {...rest}>
      {children}
    </button>
  )
}
