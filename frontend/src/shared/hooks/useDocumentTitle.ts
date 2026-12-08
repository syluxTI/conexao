import { useEffect } from 'react'

/** Define o título da aba do navegador enquanto o componente está montado. */
export function useDocumentTitle(title: string) {
  useEffect(() => {
    const previous = document.title
    document.title = `${title} · Conexão RH`
    return () => {
      document.title = previous
    }
  }, [title])
}
