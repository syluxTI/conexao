import { useEffect, useState } from 'react'

export const DURACAO_DO_FECHAMENTO = 2000

interface Props {
  mensagem: string
  animar: boolean
}

export function EncerramentoDoTeste({ mensagem, animar }: Props) {
  const [fechado, setFechado] = useState(!animar)

  useEffect(() => {
    if (!animar) return
    const id = window.setTimeout(() => setFechado(true), DURACAO_DO_FECHAMENTO)
    return () => window.clearTimeout(id)
  }, [animar])

  return (
    <div
      className={`tp-encerramento ${animar ? 'tp-animado' : 'tp-imediato'} ${fechado ? 'tp-fechado' : ''}`.trim()}
      role="status"
      aria-live="polite"
    >
      {animar && <div className="tp-iris" aria-hidden />}
      <div className="tp-fundo" aria-hidden>
        <div className="tp-fumaca">
          <span className="tp-fumaca-a" />
          <span className="tp-fumaca-b" />
          <span className="tp-fumaca-c" />
        </div>
      </div>
      <p className="tp-mensagem">{mensagem}</p>
    </div>
  )
}
