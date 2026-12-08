import { Field } from '../../../shared/components'
import { rotuloMes } from '../lib'

/**
 * As setas andam um mês por vez; o campo pula direto para qualquer mês — chegar
 * a março do ano passado pelas setas eram doze cliques. É o mesmo `type="month"`
 * que o Financeiro usa em "Competência".
 */
export function SeletorDeMes({
  ano,
  mes,
  aoMudar,
}: {
  ano: number
  /** 0–11 */
  mes: number
  aoMudar: (ano: number, mes: number) => void
}) {
  function navegar(delta: number) {
    const d = new Date(ano, mes + delta, 1)
    aoMudar(d.getFullYear(), d.getMonth())
  }

  return (
    <>
      <div className="cal-nav" style={{ marginBottom: 6, justifyContent: 'flex-start' }}>
        <button type="button" className="cal-navbtn" aria-label="Mês anterior" onClick={() => navegar(-1)}>
          ‹
        </button>
        <span className="cal-label">{rotuloMes(ano, mes)}</span>
        <button type="button" className="cal-navbtn" aria-label="Próximo mês" onClick={() => navegar(1)}>
          ›
        </button>
      </div>
      <Field label="Ir para o mês" hint="· ou use as setas">
        <input
          type="month"
          value={`${ano}-${String(mes + 1).padStart(2, '0')}`}
          onChange={(e) => {
            if (!e.target.value) return
            const [a, m] = e.target.value.split('-').map(Number)
            aoMudar(a, m - 1)
          }}
        />
      </Field>
    </>
  )
}
