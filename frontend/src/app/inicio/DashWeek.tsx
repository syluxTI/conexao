import { CalendarDays } from 'lucide-react'
import { Link } from 'react-router-dom'
import { EsqueletoDeLista } from '../../shared/components'
import type { ItemSemana } from './lib'

/**
 * Ausências da semana (do time) ou próximas ausências (do colaborador).
 *
 * O desvio para o colaborador é deliberado: o RLS de `ausencias` só devolve as
 * próprias linhas, então uma janela de sete dias deixaria o bloco vazio para
 * sempre. A janela de 60 dias usa o mesmo markup e diz a verdade.
 */
export function DashWeek({
  itens,
  vazio,
  carregando,
}: {
  itens: ItemSemana[]
  vazio: string
  /** As fontes ainda não chegaram — e `[]` aqui significaria "ninguém de folga". */
  carregando: boolean
}) {
  return (
    <>
      <div className="week">
        {carregando ? (
          <EsqueletoDeLista quantidade={3} rotulo="Carregando a semana…" />
        ) : itens.length === 0 ? (
          <p className="week-vazio">{vazio}</p>
        ) : (
          itens.map((i) => (
            <div key={i.chave} className="week-i">
              <b>{i.nome}</b>
              {i.descricao !== '' && <span>{i.descricao}</span>}
              <span className="wd">{i.quando}</span>
            </div>
          ))
        )}
      </div>
      <p className="priv-note" style={{ marginTop: 16 }}>
        <CalendarDays size={14} aria-hidden />
        <span>
          Veja o mês inteiro no{' '}
          <Link to="/folgas" style={{ color: 'var(--ink)', fontWeight: 700 }}>
            Mapa do time
          </Link>
          .
        </span>
      </p>
    </>
  )
}
