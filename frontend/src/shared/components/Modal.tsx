import { useEffect, useState, type ReactNode } from 'react'

interface ModalProps {
  open: boolean
  title: string
  subtitle?: string
  onClose: () => void
  children: ReactNode
  /**
   * Rola o CARD, e não a página. Sem isto quem rola é a sobreposição escura, e
   * o card cresce com o conteúdo — bom para modal curto, ruim para a ficha do
   * prestador, onde a barra ficava na página e o fim do card saía da tela.
   *
   * Opcional porque rolagem interna CORTA o que for posicionado fora do corpo
   * (um popover, uma lista suspensa feita à mão): ligar em todos os 51 modais
   * de uma vez seria trocar um problema visto por vários não vistos.
   */
  rolagemInterna?: boolean
  /**
   * Botões de ação no TOPO, entre o título e o corpo. Junto com
   * `rolagemInterna`, ficam fora da parte que rola — à vista enquanto se lê o
   * resto.
   */
  acoes?: ReactNode
  /**
   * Desfoca o portal atrás do modal, em vez de só escurecê-lo.
   *
   * OPCIONAL, e não o padrão dos 51 modais: `backdrop-filter` é composição em
   * GPU sobre a árvore inteira da página, e em tela cheia, com tabela grande
   * atrás, custa quadro. Vale onde o modal É a tarefa e o resto é contexto — o
   * link de saída, que entrega credencial e pede atenção —, não num diálogo de
   * confirmação que abre e fecha em dois segundos.
   */
  desfoque?: boolean
}

/**
 * Empilhamento por ordem de ABERTURA, não por ordem no JSX.
 *
 * Todos os modais nascem com o mesmo `z-index` do CSS (200), então quem
 * decidia quem ficava na frente era a posição no arquivo. No Cadastro isso
 * quebrava: o modal da senha é declarado antes do da ficha, e "Gerar nova
 * senha" abria a senha ATRÁS da ficha — só dava para ler a senha depois de
 * fechar a ficha.
 *
 * Mover o JSX resolveria aquele caso e deixaria a armadilha montada para o
 * próximo modal. Aqui cada abertura pega o próximo degrau, e o contador volta
 * ao chão quando o último fecha — sem isso ele subiria a sessão inteira e
 * acabaria passando por cima do login gate (z-index 2000).
 */
const Z_BASE = 200
let abertos = 0
let degrau = Z_BASE

/** Modal padrão: overlay navy translúcido + card branco radius 14, header sticky com X. */
export function Modal({
  open,
  title,
  subtitle,
  onClose,
  children,
  rolagemInterna = false,
  acoes,
  desfoque = false,
}: ModalProps) {
  const [z, setZ] = useState(Z_BASE)

  useEffect(() => {
    if (!open) return
    abertos += 1
    degrau += 1
    setZ(degrau)
    return () => {
      abertos -= 1
      if (abertos === 0) degrau = Z_BASE
    }
  }, [open])

  return (
    <div
      className={`modal ${open ? 'open' : ''} ${rolagemInterna ? 'rolagem-interna' : ''} ${
        desfoque ? 'desfoque' : ''
      }`
        .replace(/\s+/g, ' ')
        .trim()}
      style={{ zIndex: z }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="modal-card">
        <div className="modal-head">
          <div>
            <h3>{title}</h3>
            {subtitle && <p className="modal-sub">{subtitle}</p>}
          </div>
          <button type="button" className="modal-x" aria-label="Fechar" onClick={onClose}>
            ×
          </button>
        </div>
        {acoes != null && <div className="modal-acoes">{acoes}</div>}
        <div className="modal-body">{children}</div>
      </div>
    </div>
  )
}
