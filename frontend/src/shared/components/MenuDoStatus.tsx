import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'

/** Uma ação do menu: a chave que volta em `aoEscolher` e o que se lê. */
export interface OpcaoDoMenuDeStatus {
  chave: string
  label: string
}

interface MenuDoStatusProps {
  /** O chip desenhado — a pílula ou o `.tp` da tabela. */
  chip: ReactNode
  /** O texto do chip, para o nome acessível e o item "atual" do menu. */
  rotulo: string
  /** De quem é a linha — entra no rótulo acessível do gatilho e do menu. */
  nome: string
  /** O que ESTA pessoa pode fazer com ESTA linha. Vazio = chip de leitura. */
  opcoes: readonly OpcaoDoMenuDeStatus[]
  disabled?: boolean
  aoEscolher: (chave: string) => void
  /**
   * EXCLUIR, abaixo de um traço — só quem o pede recebe o item. Com ele o menu
   * abre MESMO sem opção de etapa. O clique não exclui: pede a confirmação,
   * que é da tabela.
   */
  aoExcluir?: () => void
}

/**
 * O CHIP DE STATUS QUE VIRA MENU — o arranjo genérico (04/11/2026).
 *
 * Nasceu dentro do `StatusDoAdiantamento`, que é o mesmo chip falando o
 * vocabulário da máquina de etapas (Aprovar/Reprovar). A tabela de compras
 * fala outro ("Compramos"/"Recusamos", e status que não são os do
 * adiantamento), e precisava do MESMO gesto: clicar no status e receber as
 * ações de quem está olhando, e só elas. O que é comum veio para cá; o que é
 * de cada vocabulário ficou em quem chama.
 *
 * ⚠️ SEM OPÇÃO, SEM BOTÃO. `opcoes` vazia (e sem `aoExcluir`) devolve o chip
 *    solto — sem `<button>`, sem `aria-haspopup` e sem cursor de clique. Célula
 *    clicável que abre menu vazio promete uma decisão que o servidor recusa
 *    com 403.
 *
 * O MENU VAI PARA O `document.body`, por portal: as tabelas rolam por dentro do
 * card (`Table rolar`), e um menu posicionado na célula seria cortado
 * justamente nas últimas linhas — que é onde ele mais abre. Em troca, rolar ou
 * redimensionar FECHA o menu, porque a posição foi medida num instante só.
 *
 * NÃO FICA MONTADO FECHADO. Um `role="menu"` permanente apareceria ao leitor de
 * tela como um menu aberto em cada linha da fila.
 *
 * O CSS é o da antiga `SituacaoDaRescisao` (`.sit-gatilho`, `.sit-menu`,
 * `.sit-opcao`), sem uma linha nova.
 */
export function MenuDoStatus({
  chip,
  rotulo,
  nome,
  opcoes,
  disabled = false,
  aoEscolher,
  aoExcluir,
}: MenuDoStatusProps) {
  const [aberto, setAberto] = useState(false)
  const [posicao, setPosicao] = useState<{ top: number; left: number } | null>(null)
  const gatilho = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)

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
    // Rolou, fechou: a posição foi medida na abertura, e o menu ficaria parado
    // no ar enquanto a linha dele passa por baixo — apontando para outra pessoa.
    function aoRolar() {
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

  // ⚠️ A GUARDA VEM DEPOIS DOS HOOKS, e não antes: sair do componente acima do
  //    `useEffect` mudaria a quantidade de hooks entre renders — a linha que
  //    perde a opção ao mudar de etapa derrubaria o React.
  if (opcoes.length === 0 && aoExcluir == null) return <>{chip}</>

  function abrir() {
    const r = gatilho.current?.getBoundingClientRect()
    if (r != null) setPosicao({ top: r.bottom + 6, left: r.left })
    setAberto(true)
  }

  function escolher(chave: string) {
    setAberto(false)
    aoEscolher(chave)
  }

  return (
    <>
      <button
        ref={gatilho}
        type="button"
        className="sit-gatilho"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={aberto}
        /* O nome acessível diz ONDE a linha está e que dá para mudar: o chip
           sozinho leria só "Aguardando CFO", sem dizer que é clicável. */
        aria-label={`Status de ${nome}: ${rotulo}. Alterar`}
        onClick={() => (aberto ? setAberto(false) : abrir())}
      >
        {chip}
        <ChevronDown size={13} aria-hidden="true" />
      </button>

      {aberto &&
        posicao != null &&
        createPortal(
          <div
            ref={menu}
            className="sit-menu"
            role="menu"
            aria-label={`Status de ${nome}`}
            style={{ top: posicao.top, left: posicao.left }}
          >
            {/*
              O STATUS QUE JÁ VALE ABRE O MENU, e está aqui só para isso: um
              menu que mostrasse apenas os destinos esconderia onde a linha
              está. Clicar nele fecha e não grava nada.
            */}
            <button
              type="button"
              role="menuitem"
              className="sit-opcao atual"
              onClick={() => setAberto(false)}
            >
              <Check size={13} aria-hidden="true" />
              {rotulo}
            </button>
            {opcoes.map((o) => (
              <button
                key={o.chave}
                type="button"
                role="menuitem"
                className="sit-opcao"
                onClick={() => escolher(o.chave)}
              >
                {o.label}
              </button>
            ))}
            {aoExcluir != null && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className="sit-opcao st-opcao-risco"
                  onClick={() => {
                    setAberto(false)
                    aoExcluir()
                  }}
                >
                  <Trash2 size={13} aria-hidden="true" /> Excluir
                </button>
              </>
            )}
          </div>,
          document.body,
        )}
    </>
  )
}
