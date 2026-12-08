import { eventosDoDia, textoSobre, type EventoAgenda } from '../agenda'
import { MESES_LONGOS, TIPO_COR, TIPO_LABEL, formatarData, primeiroNome } from '../lib'
import type { Aniversario, Ausencia } from '../lib'

/** Cor do chip de aniversário (igual à do original). */
const COR_ANIVERSARIO = '#E85D9E'

const DIAS_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

interface MonthCalendarProps {
  /** Ano exibido (ex.: 2026). */
  year: number
  /** Mês exibido, 0–11. */
  month: number
  /** Ausências aprovadas que tocam o mês exibido. */
  ausencias: Ausencia[]
  /** Nome do dono de cada ausência (user_id → nome). */
  nomes: Record<string, string | null>
  /**
   * Aniversariantes que o usuário pode ver (dia e mês, nunca o ano).
   *
   * Vem com os OCULTOS dentro quando quem olha é o RH (ver `Aniversario.oculto`)
   * — quem os tira da grade é este componente, logo abaixo. A lista chega
   * inteira porque o pop-up do dia precisa deles para oferecer o "voltar ao
   * mapa", e manter duas listas em paralelo seria o caminho curto para elas
   * discordarem.
   */
  aniversarios: Aniversario[]
  /** Eventos da agenda que caem no mês exibido (`agenda_eventos`). */
  eventos: EventoAgenda[]
  onPrev: () => void
  onNext: () => void
  /** Abre o pop-up do dia clicado ('AAAA-MM-DD'). */
  onAbrirDia: (iso: string) => void
}

/** 'AAAA-MM-DD' do dia informado (comparação lexicográfica segura, sem fuso). */
function isoDia(year: number, month: number, day: number): string {
  const mm = String(month + 1).padStart(2, '0')
  const dd = String(day).padStart(2, '0')
  return `${year}-${mm}-${dd}`
}

/**
 * Calendário mensal do mapa do time (grid Dom–Sáb, navegação ‹ ›).
 * Cada ausência aprovada vira um chip colorido por tipo nos dias que cobre.
 */
export function MonthCalendar({
  year,
  month,
  ausencias,
  nomes,
  aniversarios,
  eventos,
  onPrev,
  onNext,
  onAbrirDia,
}: MonthCalendarProps) {
  const primeiroDiaSemana = new Date(year, month, 1).getDay()
  const diasNoMes = new Date(year, month + 1, 0).getDate()
  const totalCelulas = Math.ceil((primeiroDiaSemana + diasNoMes) / 7) * 7

  // `month` é 0–11 (Date); o aniversário guarda o mês em 1–12.
  const mesAgenda = month + 1

  const celulas = Array.from({ length: totalCelulas }, (_, i) => {
    const dia = i - primeiroDiaSemana + 1
    if (dia < 1 || dia > diasNoMes) {
      return {
        key: `v-${i}`,
        dia: null,
        iso: '',
        chips: [] as Ausencia[],
        bdays: [] as Aniversario[],
        agenda: [] as EventoAgenda[],
        wknd: false,
      }
    }
    const data = isoDia(year, month, dia)
    return {
      key: `d-${dia}`,
      dia,
      iso: data,
      chips: ausencias.filter((a) => a.data_inicio <= data && data <= a.data_fim),
      // `!b.oculto`: o aniversário que o RH tirou do mapa (0126) sai da GRADE,
      // não da lista — ele continua no pop-up do dia, apagado, com o botão de
      // devolvê-lo. É o único lugar de onde se desfaz a ocultação.
      bdays: aniversarios.filter((b) => b.mes === mesAgenda && b.dia === dia && !b.oculto),
      agenda: eventosDoDia(eventos, data),
      wknd: i % 7 === 0 || i % 7 === 6,
    }
  })

  return (
    <div>
      <div className="cal-nav">
        <button type="button" className="cal-navbtn" aria-label="Mês anterior" onClick={onPrev}>
          ‹
        </button>
        <span className="cal-label">
          {MESES_LONGOS[month]} de {year}
        </span>
        <button type="button" className="cal-navbtn" aria-label="Próximo mês" onClick={onNext}>
          ›
        </button>
      </div>

      <div className="cal">
        <div className="cal-head">
          {DIAS_SEMANA.map((d) => (
            <div key={d}>{d}</div>
          ))}
        </div>
        <div className="cal-grid">
          {celulas.map((c) =>
            c.dia == null ? (
              <div key={c.key} className="cal-cell empty" />
            ) : (
              /*
               * A célula é um <button>: o dia inteiro é clicável e o teclado
               * alcança. Um <div onClick> deixaria o calendário inteiro fora do
               * alcance de quem navega por Tab.
               */
              <button
                key={c.key}
                type="button"
                className={`cal-cell clicavel ${c.wknd ? 'wknd' : ''}`.trim()}
                aria-label={`${c.dia} — ver e editar os eventos do dia`}
                onClick={() => onAbrirDia(c.iso)}
              >
              <span className="dn">{c.dia}</span>
              {c.chips.map((a) => (
                // `.abs-chip` (claro, texto escuro) e não `.ev-chip` (sólido,
                // texto branco): no calendário, sólido é evento da empresa e
                // claro é gente. Sem essa distinção, o dia 14 de agosto mostra
                // "Ana" e "Salus" com o mesmo peso visual, e só a cor —
                // indistinguível para quem não decorou a legenda — separaria a
                // ausência de uma pessoa de um evento de submarca.
                <span
                  key={a.id}
                  className={`abs-chip ${a.tipo}`}
                  title={`${nomes[a.user_id] ?? '—'} · ${TIPO_LABEL[a.tipo]} · ${formatarData(a.data_inicio)} a ${formatarData(a.data_fim)}`}
                >
                  {primeiroNome(nomes[a.user_id])}
                </span>
              ))}
              {c.bdays.map((b) => (
                <span
                  key={b.user_id}
                  className="abs-chip aniversario"
                  title={`Aniversário de ${b.nome}`}
                >
                  🎂 {primeiroNome(b.nome)}
                </span>
              ))}
              {/* A cor e o emoji vêm do evento — quem os escolheu foi o RH,
                  no pop-up deste mesmo dia. */}
              {c.agenda.map((e) => (
                <span
                  key={e.id}
                  className="ev-chip"
                  style={{ background: e.cor, color: textoSobre(e.cor) }}
                  title={e.titulo}
                >
                  {e.emoji} {e.titulo}
                </span>
              ))}
              </button>
            ),
          )}
        </div>
      </div>

      <div className="cal-legend">
        <span>
          <i style={{ background: TIPO_COR.recesso }} /> Recesso
        </span>
        <span>
          <i style={{ background: TIPO_COR.folga }} /> Folga / day-off
        </span>
        <span>
          <i style={{ background: TIPO_COR.liberacao }} /> Liberação / saída
        </span>
        <span>
          <i style={{ background: TIPO_COR.falta }} /> {TIPO_LABEL.falta}
        </span>
        <span>
          <i style={{ background: COR_ANIVERSARIO }} /> Aniversário
        </span>
        <span className="ev-leg-hint">clique num dia para ver e editar os eventos</span>
      </div>
    </div>
  )
}
