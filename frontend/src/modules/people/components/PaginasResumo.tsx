import { useCallback, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { RawSvg } from '../charts'
import type { CartaoResumo } from '../lib'

/**
 * AS PÁGINAS DO "RESUMO DAS RESPOSTAS" — as perguntas da entrevista de
 * desligamento, CINCO por página e LADO A LADO.
 *
 * Empilhadas, as 27 davam uma página de rolagem que ninguém percorria até o
 * fim: a pergunta 19 existia e não era lida. Um cartão à vista (o carrossel que
 * havia aqui) resolvia a rolagem e criava outro problema: comparar a pergunta 3
 * com a 4 custava uma virada e a memória de quem olhava. Cinco por página é o
 * meio: as vizinhas se leem juntas, e a seção continua com fim à vista.
 *
 * E em GRADE, não em coluna: cartões de largura inteira traziam de volta a
 * rolagem que a paginação veio cortar. Quantas colunas caberão é decisão do CSS
 * (`.pa-pag-lista`, com `auto-fit`), não daqui — três no portal, duas no
 * tablet, uma no celular.
 *
 * A ANIMAÇÃO DE ENTRADA também é do CSS, e ela depende de uma decisão que é
 * daqui: a `key` de cada cartão é a `ordem` da pergunta. Como nenhuma ordem se
 * repete entre páginas, virar a página monta nós NOVOS, e é só em elemento novo
 * que uma animação CSS reinicia. Trocar essa `key` pelo índice na página
 * reaproveitaria os mesmos seis nós e a página seguinte entraria estática.
 *
 * Os cartões chegam como HTML pronto — o MESMO markup que vai ao PDF (ver
 * `cartoesDoResumo`). Aqui não se calcula nada do ranking: só se recorta a
 * página e se desenha a navegação embaixo.
 *
 * SÓ A PÁGINA ATUAL VAI AO DOM. O carrossel mantinha os 27 cartões montados
 * porque o fade precisa dos dois na tela ao mesmo tempo; sem animação de
 * travessia, montar o que ninguém vê só dava trabalho ao leitor de tela, que
 * tinha de ser mantido fora deles com `aria-hidden`.
 */

/**
 * Quantos cartões cada página mostra.
 *
 * SEIS porque a grade dá três colunas na largura do portal (ver
 * `.pa-pag-lista`): seis fecha duas fileiras cheias. Com cinco, a segunda
 * fileira abria com um buraco do tamanho de um cartão.
 */
export const POR_PAGINA = 6

/** Quantos números de página a navegação mostra de uma vez. */
const PAGINAS_VISIVEIS = 7

/** Em quantas páginas cabem `total` cartões. Lista vazia não tem página. */
export function totalDePaginas(total: number, porPagina = POR_PAGINA): number {
  return Math.ceil(total / porPagina)
}

/**
 * O PRIMEIRO NÚMERO DA JANELA.
 *
 * A navegação não desenha todas as páginas: desenha sete, centradas na atual.
 * Nas pontas a janela encosta e para de deslizar, senão sobrariam números
 * apontando para página que não existe.
 *
 * Com os 5 por página de hoje são seis páginas e a janela nem aperta — ela
 * existe para o dia em que a entrevista crescer, ou em que alguém baixar o
 * `porPagina`: é a conta que silenciosamente volta a desenhar tudo.
 */
export function inicioDaJanela(
  atual: number,
  total: number,
  visiveis = PAGINAS_VISIVEIS,
): number {
  if (total <= visiveis) return 0
  const meio = Math.floor(visiveis / 2)
  return Math.min(Math.max(atual - meio, 0), total - visiveis)
}

/**
 * A opção clicada, lida do markup: `data-pa-ordem` e `data-pa-opcao` saem de
 * `alvoDaOpcao` no `lib`. `null` fora de uma opção clicável.
 */
function opcaoDoAlvo(alvo: EventTarget | null): { ordem: number; opcao: string } | null {
  const no = (alvo as Element | null)?.closest?.('[data-pa-opcao]')
  if (no == null) return null
  const ordem = Number(no.getAttribute('data-pa-ordem'))
  const opcao = no.getAttribute('data-pa-opcao')
  return Number.isInteger(ordem) && opcao != null ? { ordem, opcao } : null
}

export default function PaginasResumo({
  cartoes,
  porPagina = POR_PAGINA,
  aoEscolherOpcao,
}: {
  cartoes: CartaoResumo[]
  /** Cartões por página. Existe para a tela poder oferecer a escolha um dia. */
  porPagina?: number
  /**
   * Clique (ou Enter/Espaço) numa opção do ranking. Chega por DELEGAÇÃO: o
   * cartão é HTML pronto, sem componente por opção onde pendurar um handler —
   * o mesmo motivo do `aoClicar` das fatias em `PeoplePage`.
   */
  aoEscolherOpcao?: (ordem: number, opcao: string) => void
}) {
  const total = cartoes.length
  const paginas = totalDePaginas(total, porPagina)
  const [pagina, setPagina] = useState(0)
  const lista = useRef<HTMLDivElement>(null)

  // Clamp: a lista encolhe quando o seletor de pergunta filtra, e a página
  // guardada não pode continuar apontando para um recorte que já não existe.
  const atual = Math.min(pagina, Math.max(paginas - 1, 0))

  const irPara = useCallback(
    (i: number) => {
      const destino = Math.min(Math.max(i, 0), Math.max(paginas - 1, 0))
      setPagina(destino)
      /* Volta ao ALTO da grade. Duas fileiras de cartão passam da janela: sem
         isto, quem clica "próxima" no pé da página cai no meio da seguinte, já
         passado das primeiras perguntas dela. O `?.` é por causa do jsdom, que
         não implementa `scrollIntoView`. */
      lista.current?.scrollIntoView?.({ block: 'start', behavior: 'smooth' })
    },
    [paginas],
  )

  function aoClicar(e: MouseEvent<HTMLDivElement>) {
    const escolha = opcaoDoAlvo(e.target)
    if (escolha != null) aoEscolherOpcao?.(escolha.ordem, escolha.opcao)
  }

  function aoTeclar(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Enter' || e.key === ' ') {
      // A opção é `role="button"` num <div>: sem comportamento nativo de tecla.
      const escolha = opcaoDoAlvo(e.target)
      if (escolha == null) return
      e.preventDefault()
      aoEscolherOpcao?.(escolha.ordem, escolha.opcao)
      return
    }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    irPara(atual + (e.key === 'ArrowRight' ? 1 : -1))
  }

  if (total === 0) return null

  const primeiro = atual * porPagina
  const daPagina = cartoes.slice(primeiro, primeiro + porPagina)
  const ini = inicioDaJanela(atual, paginas)
  const janela = Array.from(
    { length: Math.min(PAGINAS_VISIVEIS, paginas) },
    (_, i) => ini + i,
  )

  // A faixa à vista, em números de PERGUNTA: é o que o RH procura quando volta
  // ao relatório ("estava na 12"), e não o número da página.
  const de = cartoes[primeiro].ordem
  const ate = cartoes[primeiro + daPagina.length - 1].ordem
  const faixa = de === ate ? `${de} de ${total}` : `${de}–${ate} de ${total}`

  return (
    <div className="pa-pag">
      {/* O `tabIndex` põe a lista no caminho do Tab: é nela que as setas do
          teclado viram a página, e uma paginação que só anda com o mouse
          deixaria de fora quem navega por teclado. */}
      <div
        className="pa-pag-lista"
        role="group"
        aria-label="Cartões das perguntas"
        tabIndex={0}
        onClick={aoClicar}
        onKeyDown={aoTeclar}
        ref={lista}
      >
        {daPagina.map((c) => (
          <div className="pa-pag-item" key={c.ordem}>
            <RawSvg markup={c.html} />
          </div>
        ))}
      </div>

      {paginas > 1 && (
        <div className="pa-pag-rodape">
          <div className="pa-pag-ctrl">
            <button
              type="button"
              className="pa-pag-nav"
              aria-label="Página anterior"
              disabled={atual === 0}
              onClick={() => irPara(atual - 1)}
            >
              <ChevronLeft size={18} aria-hidden="true" />
            </button>

            <div className="pa-pag-nums" aria-label="Páginas do resumo">
              {janela.map((i) => (
                <button
                  key={i}
                  type="button"
                  className="pa-pag-mk"
                  data-atual={i === atual}
                  aria-label={`Página ${i + 1}`}
                  aria-current={i === atual ? 'true' : undefined}
                  onClick={() => irPara(i)}
                >
                  {i + 1}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="pa-pag-nav"
              aria-label="Próxima página"
              disabled={atual === paginas - 1}
              onClick={() => irPara(atual + 1)}
            >
              <ChevronRight size={18} aria-hidden="true" />
            </button>
          </div>

          {/* O contador fica em `role="status"`: o número aceso diz a página a
              quem vê, e isto diz QUAIS PERGUNTAS estão à vista a quem não vê —
              daí o "Perguntas" só para o leitor de tela, que anuncia a linha
              inteira e sem ele leria um "1–5 de 27" solto. */}
          <div className="pa-pag-cnt" role="status" aria-live="polite">
            <span className="pa-pag-sr">Perguntas </span>
            <span className="pa-pag-cnt-v">{faixa}</span>
          </div>
        </div>
      )}
    </div>
  )
}
