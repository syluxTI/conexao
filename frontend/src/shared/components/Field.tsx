import type { ReactNode } from 'react'

interface FieldProps {
  label: string
  htmlFor?: string
  required?: boolean
  hint?: string
  /** Classe extra no `.f` — `'full'` faz o campo ocupar a linha inteira do `.grid`. */
  className?: string
  children: ReactNode
}

/**
 * Wrapper de campo de formulário (`.f`): label 12px/600 + input.
 * Os elementos nativos input/select/textarea já recebem o estilo global
 * (borda #C7CEEA, radius 9, focus ring azul) via index.css.
 */
export function Field({ label, htmlFor, required, hint, className = '', children }: FieldProps) {
  return (
    <div className={`f ${className}`.trim()}>
      <label htmlFor={htmlFor}>
        {label}
        {required && <span className="req">*</span>}
        {hint && <span className="hint">{hint}</span>}
      </label>
      {children}
    </div>
  )
}
