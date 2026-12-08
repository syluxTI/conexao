import { Link } from 'react-router-dom'
import type { CardDash, CorDash } from './lib'

/**
 * Paleta dos chips de ícone, portada do protótipo (`DC`, template.html:4045) —
 * hoje pelos TOKENS DE ESTADO, que são esses mesmos pares com nome.
 *
 * O segundo valor de cada `var()` é a cor original do protótipo: ela continua
 * valendo onde os tokens não existirem. Amarelo e laranja caem os dois no par
 * de "aviso" porque é o que eles sempre foram — a diferença entre os dois no
 * claro era de um tom, e no escuro ela desapareceria de qualquer forma.
 */
const CORES: Record<CorDash, { fundo: string; tinta: string }> = {
  blue: { fundo: 'var(--info-bg, #E6EEF9)', tinta: 'var(--info-ink, #2A4E8C)' },
  orange: { fundo: 'var(--aviso-bg, #FDEBD6)', tinta: 'var(--aviso-ink, #9a5510)' },
  green: { fundo: 'var(--ok-bg, #E8F2DC)', tinta: 'var(--ok-ink, #4d7a1e)' },
  yellow: { fundo: 'var(--aviso-bg, #FFF3C4)', tinta: 'var(--aviso-ink, #7a6412)' },
  red: { fundo: 'var(--erro-bg, #FCE9E7)', tinta: 'var(--erro-ink, #C0392B)' },
}

/**
 * Grade de KPIs. Cada card é um `<Link>` de verdade (no protótipo era um `div`
 * com `data-goto` e listener de clique), então funciona com teclado, com o meio
 * do mouse e com "abrir em nova aba".
 */
export function DashStats({ cards, carregando }: { cards: CardDash[]; carregando: boolean }) {
  if (carregando) {
    // Seis: a quantidade máxima de cards (painel do RH). Menos do que isso
    // faria a página crescer quando os números chegassem.
    return (
      <div className="dash-stats">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="dash-skel" />
        ))}
      </div>
    )
  }
  if (cards.length === 0) return null

  return (
    <div className="dash-stats">
      {cards.map((c) => {
        const cor = CORES[c.cor]
        const Icone = c.icone
        return (
          // `div` e não `span`, como no original: o CSS tem `.stat span {display:block}`
          // para o rótulo, e com (0,1,1) ele vence o `.stat-ic` (0,1,0) — o chip
          // perdia o `display:grid` e o ícone encostava no canto superior.
          <Link key={c.chave} className="stat" to={c.para}>
            <div className="stat-ic" style={{ background: cor.fundo, color: cor.tinta }}>
              <Icone aria-hidden />
            </div>
            <div>
              <b>{c.valor}</b>
              <span>{c.rotulo}</span>
            </div>
          </Link>
        )
      })}
    </div>
  )
}

export { CORES }
