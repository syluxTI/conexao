import type { ReactNode } from 'react'
import logoIcon from '../../assets/logo_icon.png'

interface PageHeadProps {
  title: string
  subtitle?: string
  right?: ReactNode
}

/** Cabeçalho de página: asterisco da marca + h1 800/26px + subtítulo. */
export function PageHead({ title, subtitle, right }: PageHeadProps) {
  return (
    <div className="page-head">
      <img className="ph-aster" src={logoIcon} alt="" />
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="sub">{subtitle}</p>}
      </div>
      {right && <div className="ph-right">{right}</div>}
    </div>
  )
}
