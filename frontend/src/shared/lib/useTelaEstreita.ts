import { useEffect, useState } from 'react'

/** Onde o portal deixa de caber lado a lado e a lateral vira gaveta. */
export const LARGURA_GAVETA = 900

/**
 * A partir daqui as sete visões do "Ver como" caminham lado a lado na topbar;
 * abaixo, viram lista suspensa.
 *
 * O número é uma SOMA, não um gosto. As pílulas pedem ~416px (os sete rótulos
 * a 11,5px, mais 20px de respiro em cada e 4px de intervalo) e o rótulo "Ver
 * como" outros ~58px. A direita da barra ainda carrega o chip da conta (~230px)
 * e o "Sair" (~85px); a migalha precisa de ~150px para dizer onde a pessoa
 * está; e somam 56px o padding e os intervalos. Dá ~1114px de conteúdo, e a
 * lateral fixa de 264px não conta como espaço: 1114 + 264 = 1378, arredondado
 * para 1400 para a migalha não nascer truncada.
 */
export const LARGURA_VER_COMO_LADO_A_LADO = 1400

/**
 * `true` quando a janela está abaixo de `largura` — o mesmo ponto de corte da
 * media query do CSS.
 *
 * Existe porque a gaveta não é só aparência: fechada, ela precisa sumir para o
 * leitor de tela (`aria-hidden`), e isso é atributo no DOM, não estilo. Sem
 * saber a largura aqui, o desktop — onde a lateral está sempre visível —
 * carregaria um `aria-hidden="true"` numa navegação que qualquer um enxerga.
 *
 * Sem `matchMedia` (jsdom sem polyfill, renderização no servidor) devolve
 * `false`: o padrão é o desktop, que é o layout que já existia.
 */
export function useTelaEstreita(largura: number = LARGURA_GAVETA): boolean {
  const consulta = `(max-width: ${largura}px)`
  const [estreita, setEstreita] = useState(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
    return window.matchMedia(consulta).matches
  })

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia(consulta)
    const aoMudar = (e: MediaQueryListEvent) => setEstreita(e.matches)
    setEstreita(mq.matches)
    mq.addEventListener('change', aoMudar)
    return () => mq.removeEventListener('change', aoMudar)
  }, [consulta])

  return estreita
}
