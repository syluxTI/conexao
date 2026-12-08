import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent as EventoDeTecla } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Search } from 'lucide-react'
import { canon } from '../lib/ordenacaoDeTabela'

/** Uma linha da lista: o valor que vai ao `onChange` e o nome que se lê. */
export interface OpcaoSelect {
  valor: string
  label: string
  etiqueta?: string | null
}

interface SelectProps {
  /** Vai no `<select>` nativo — é o alvo do `<label htmlFor>` do `Field`. */
  id?: string
  value: string
  onChange: (valor: string) => void
  opcoes: readonly OpcaoSelect[]
  /**
   * A primeira linha, de valor vazio ("Selecione…", "Todos os meses"). Sem
   * ela a lista não tem como voltar ao estado "nada escolhido".
   */
  placeholder?: string
  /**
   * Põe um campo de pesquisa no topo da lista, para quem tem o cadastro
   * inteiro dentro de um `<select>`. O nativo não filtra: ele continua levando
   * todas as opções, porque é dele que o teclado e o leitor de tela vivem.
   */
  buscavel?: boolean
  /** O texto dentro do campo de pesquisa — e o nome dele nos testes. */
  placeholderDaBusca?: string
  /** O aviso de lista vazia depois de filtrar. */
  vazioDaBusca?: string
  disabled?: boolean
  /** Classe extra no wrapper (ex.: `busca-mes`, que o histórico dimensiona). */
  className?: string
  /** Para o campo sem `<label>` próprio — o filtro de mês do histórico. */
  'aria-label'?: string
}

/*
 * A LISTA SUSPENSA DO PORTAL — branca, arredondada, com sombra.
 *
 * O dropdown de um `<select>` nativo é desenhado pelo SISTEMA OPERACIONAL, não
 * pelo CSS: `border-radius`, `box-shadow` e cor de fundo não chegam nele. Dava
 * um formulário inteiro no estilo do portal e, ao clicar, uma caixa cinza do
 * Windows. É só por isso que este componente existe.
 *
 * O `<select>` NATIVO CONTINUA NO DOM, e isso é o desenho, não sobra:
 *
 *   - ele é quem tem o `id`, então o `<label htmlFor>` do `Field` segue
 *     apontando para um controle de formulário de verdade;
 *   - leitor de tela e teclado recebem o controle nativo, com a semântica que
 *     nenhuma lista feita à mão reproduz de graça (digitar para buscar, Home,
 *     End, Alt+Seta). Ele fica sobre o gatilho em `opacity: 0`, então o popup
 *     nativo do teclado abre no lugar certo;
 *   - `pointer-events: none` nele faz o CLIQUE do mouse atravessar e cair no
 *     gatilho — é o mouse, e só ele, que vê a lista bonita.
 *
 * A dupla visível (gatilho + menu) é PRESENTACIONAL: `aria-hidden`, fora da
 * ordem de tabulação. Sem isso, cada campo seria anunciado duas vezes.
 *
 * `fixed` + portal, e não `absolute`, pelo mesmo motivo do menu de situação da
 * rescisão: o card do formulário e o da tabela rolam por dentro, e `overflow`
 * recorta tudo o que sai da caixa.
 */
/** Respiro entre o campo e a lista. */
const FOLGA = 6
/** Respiro entre a lista e a borda da janela. */
const BORDA = 12
/** O teto de bom gosto, o mesmo do `max-height` de `.dd-menu` no CSS. */
const TETO = 264
/** Abaixo disto a lista não serve para nada, mesmo em janela apertada. */
const PISO = 120

/**
 * ONDE A LISTA CABE: para baixo do campo, ou para cima dele.
 *
 * Ela é `fixed`, então o que não couber na janela fica INALCANÇÁVEL — não há
 * rolagem de página que chegue lá. Com o campo perto do rodapé (o filtro de mês
 * do histórico, o motivo no fim de um formulário longo), abrir para baixo
 * sempre deixava a lista pela metade.
 *
 * Então: a altura máxima é o espaço livre de verdade, limitado pelo teto; e se
 * para cima couber mais, ela abre para cima — ancorada pelo `bottom`, porque a
 * altura só se conhece depois de renderizar.
 */
function ondeCabe(r: DOMRect) {
  const abaixo = window.innerHeight - r.bottom - FOLGA - BORDA
  const acima = r.top - FOLGA - BORDA
  const paraCima = abaixo < Math.min(TETO, acima)
  return {
    left: r.left,
    width: r.width,
    maxHeight: Math.max(PISO, Math.min(TETO, paraCima ? acima : abaixo)),
    ...(paraCima
      ? { bottom: window.innerHeight - r.top + FOLGA }
      : { top: r.bottom + FOLGA }),
  }
}

export function Select({
  id,
  value,
  onChange,
  opcoes,
  placeholder,
  buscavel = false,
  placeholderDaBusca = 'Pesquisar…',
  vazioDaBusca = 'Nada encontrado.',
  disabled = false,
  className = '',
  'aria-label': ariaLabel,
}: SelectProps) {
  const [aberto, setAberto] = useState(false)
  const [busca, setBusca] = useState('')
  const campoDeBusca = useRef<HTMLInputElement>(null)
  const [medida, setMedida] = useState<ReturnType<typeof ondeCabe> | null>(null)
  // Dentro de um modal, a lista é DELE e precisa ficar por cima — ver `.dd-menu-em-modal`.
  const [emModal, setEmModal] = useState(false)
  const gatilho = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)

  const escolhida = opcoes.find((o) => o.valor === value)
  const rotulo = escolhida?.label ?? placeholder ?? ''

  const procurando = buscavel && busca.trim() !== ''
  const visiveis = procurando
    ? opcoes.filter((o) => canon(`${o.label} ${o.etiqueta ?? ''}`).includes(canon(busca)))
    : opcoes

  function abrir() {
    const r = gatilho.current?.getBoundingClientRect()
    if (r != null) setMedida(ondeCabe(r))
    setEmModal(gatilho.current?.closest('.modal') != null)
    setBusca('')
    setAberto(true)
  }

  function escolher(valor: string) {
    setAberto(false)
    setBusca('')
    onChange(valor)
  }

  function naTeclaDaBusca(e: EventoDeTecla<HTMLInputElement>) {
    if (e.key === 'Enter') {
      e.preventDefault()
      if (visiveis.length > 0) escolher(visiveis[0].valor)
      return
    }
    if (e.key === 'Tab') setAberto(false)
  }

  useEffect(() => {
    if (aberto && buscavel) campoDeBusca.current?.focus()
  }, [aberto, buscavel])

  useEffect(() => {
    if (!aberto) return
    function noDocumento(e: MouseEvent) {
      const alvo = e.target as Node
      if (gatilho.current?.contains(alvo) === true) return
      if (menu.current?.contains(alvo) === true) return
      setAberto(false)
    }
    function naTecla(e: KeyboardEvent) {
      if (e.key === 'Escape') setAberto(false)
    }
    /*
     * ROLOU A PÁGINA, FECHOU — mas rolar DENTRO da lista não.
     *
     * A posição foi medida na abertura; rolar a página deixaria o menu parado
     * no ar, longe do campo a que ele pertence. Recalcular a cada quadro
     * custaria um listener de scroll em toda a árvore — fechar responde à mesma
     * pergunta, e é o que o menu da rescisão já faz.
     *
     * O `true` do listener é CAPTURA, e captura recebe o `scroll` de qualquer
     * descendente — o da própria lista inclusive. Com o `<select>` de
     * colaborador, que leva o cadastro inteiro, a lista abria com barra de
     * rolagem e fechava no primeiro giro da rodinha: parecia que ela não
     * rolava. Daí o filtro pelo alvo; sem ele, `max-height` e `overflow-y` no
     * CSS não servem para nada.
     */
    function aoRolar(e: Event) {
      if (menu.current?.contains(e.target as Node) === true) return
      setAberto(false)
    }
    document.addEventListener('mousedown', noDocumento)
    document.addEventListener('keydown', naTecla)
    window.addEventListener('scroll', aoRolar, true)
    window.addEventListener('resize', aoRolar)
    return () => {
      document.removeEventListener('mousedown', noDocumento)
      document.removeEventListener('keydown', naTecla)
      window.removeEventListener('scroll', aoRolar, true)
      window.removeEventListener('resize', aoRolar)
    }
  }, [aberto])

  return (
    <div className={`dd ${className}`.trim()}>
      <button
        ref={gatilho}
        type="button"
        className={`dd-gatilho${aberto ? ' aberto' : ''}`}
        disabled={disabled}
        aria-hidden="true"
        tabIndex={-1}
        onClick={() => (aberto ? setAberto(false) : abrir())}
      >
        <span className={escolhida == null ? 'dd-vazio' : undefined}>{rotulo}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>

      <select
        id={id}
        className="dd-nativo"
        value={value}
        disabled={disabled}
        aria-label={ariaLabel}
        onChange={(e) => onChange(e.target.value)}
      >
        {placeholder != null && <option value="">{placeholder}</option>}
        {opcoes.map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.etiqueta != null && o.etiqueta !== '' ? `${o.label} · ${o.etiqueta}` : o.label}
          </option>
        ))}
      </select>

      {aberto &&
        medida != null &&
        createPortal(
          <div
            ref={menu}
            className={emModal ? 'dd-menu dd-menu-em-modal' : 'dd-menu'}
            aria-hidden="true"
            style={{
              top: 'top' in medida ? medida.top : undefined,
              bottom: 'bottom' in medida ? medida.bottom : undefined,
              left: medida.left,
              minWidth: medida.width,
              maxHeight: medida.maxHeight,
            }}
          >
            {buscavel && (
              <div className="dd-busca">
                <Search size={14} aria-hidden="true" />
                <input
                  ref={campoDeBusca}
                  type="text"
                  value={busca}
                  placeholder={placeholderDaBusca}
                  onChange={(e) => setBusca(e.target.value)}
                  onKeyDown={naTeclaDaBusca}
                />
              </div>
            )}
            {placeholder != null && !procurando && (
              <button
                type="button"
                className={`dd-opcao${value === '' ? ' atual' : ''}`}
                onClick={() => escolher('')}
              >
                <Check className="dd-check" size={14} aria-hidden="true" />
                <span className="dd-vazio">{placeholder}</span>
              </button>
            )}
            {procurando && visiveis.length === 0 && <p className="dd-sem-nada">{vazioDaBusca}</p>}
            {visiveis.map((o) => (
              <button
                key={o.valor}
                type="button"
                className={`dd-opcao${o.valor === value ? ' atual' : ''}`}
                onClick={() => escolher(o.valor)}
              >
                <Check className="dd-check" size={14} aria-hidden="true" />
                <span className="dd-rotulo">{o.label}</span>
                {o.etiqueta != null && o.etiqueta !== '' && (
                  <span className="dd-pilula">{o.etiqueta}</span>
                )}
              </button>
            ))}
          </div>,
          document.body,
        )}
    </div>
  )
}
