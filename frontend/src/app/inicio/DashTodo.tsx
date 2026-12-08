import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { EsqueletoDeLista } from '../../shared/components'
import { CORES } from './DashStats'
import type { TodoDash } from './lib'

/** Lista "Suas pendências": pendências reais primeiro, depois o autosserviço. */
export function DashTodo({ itens, carregando }: { itens: TodoDash[]; carregando: boolean }) {
  /* O esqueleto vem ANTES do "nada aguardando você": enquanto as fontes não
     chegam, `itens` é `[]` — e "Bom trabalho." para quem tem três aprovações
     esperando é a tela dando parabéns pelo que ainda não leu. */
  if (carregando) {
    return <EsqueletoDeLista quantidade={3} comFoto rotulo="Carregando as suas pendências…" />
  }
  if (itens.length === 0) {
    return <p className="week-vazio">Nada aguardando você por aqui. Bom trabalho.</p>
  }
  return (
    <div className="todo">
      {itens.map((i) => {
        const cor = CORES[i.cor]
        const Icone = i.icone
        return (
          <Link key={i.chave} className="todo-i" to={i.para}>
            <span className="todo-ic" style={{ background: cor.fundo, color: cor.tinta }}>
              <Icone aria-hidden />
            </span>
            <div className="tt">
              <b>{i.titulo}</b>
              <p>{i.subtitulo}</p>
            </div>
            <ChevronRight className="chev" aria-hidden />
          </Link>
        )
      })}
    </div>
  )
}
