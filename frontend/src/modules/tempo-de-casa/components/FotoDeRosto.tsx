import { useEffect, useState } from 'react'
import { TAMANHO_DO_ROSTO } from '../foto'

interface FotoDeRostoProps {
  url: string | null
  iniciais: string
  tamanho?: number
  className?: string
}

export function FotoDeRosto({
  url,
  iniciais,
  tamanho = TAMANHO_DO_ROSTO,
  className = 'tdc-rosto',
}: FotoDeRostoProps) {
  const [falhou, setFalhou] = useState(false)

  useEffect(() => {
    setFalhou(false)
  }, [url])

  return (
    <span className={className} aria-hidden="true">
      {url != null && url !== '' && !falhou ? (
        <img
          src={url}
          alt=""
          width={tamanho}
          height={tamanho}
          loading="lazy"
          decoding="async"
          onError={() => setFalhou(true)}
        />
      ) : (
        iniciais
      )}
    </span>
  )
}
