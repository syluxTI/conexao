import { Link, useNavigate } from 'react-router-dom'
import { Eye, LogOut, Menu, X } from 'lucide-react'
import { FUNCAO_LABEL, VISAO_LABEL } from '../lib/roles'
import { useAuth } from '../../modules/auth/useAuth'
import { useVisaoDaRota } from '../../modules/auth/useVisaoDaRota'
import { ViewAsSwitcher } from './ViewAsSwitcher'
import { PiscaPisca } from './PiscaPisca'

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  const first = parts[0][0] ?? ''
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : ''
  return (first + last).toUpperCase()
}

interface TopbarProps {
  menuAberto: boolean
  aoAlternarMenu: () => void
}

/**
 * Topbar branca 60px sticky: ☰ à esquerda, e TUDO O MAIS num bloco só à direita.
 *
 * A barra é a única parte da tela de altura fixa e sem limite de largura: é
 * sempre aqui que o estouro lateral começa. A regra que evita isso é uma, e
 * vale em qualquer largura: o que está à direita mora num bloco único
 * (`.tb-dir`) que NÃO encolhe — seletor de visão, pílula de acesso, chip da
 * conta e "Sair". Enquanto estiverem todos nele, o "Sair" não tem como ser
 * empurrado para fora da tela.
 *
 * NÃO HÁ MIGALHA. Onde a pessoa está é a lateral que diz, pelo item marcado, e
 * a própria página diz no título — a barra repetia a terceira vez. O que a
 * barra carrega é só o que não cabe em outro lugar: quem a pessoa é, sob qual
 * visão a tela foi aberta, e a saída.
 *
 * O celular enxuga por CSS, nunca por JS: o nome e a classificação saem (estão
 * em Minha conta) e o "Sair" fica só com o ícone. O que NUNCA sai é o que
 * informa sob qual visão a tela foi aberta.
 */
export function Topbar({ menuAberto, aoAlternarMenu }: TopbarProps) {
  // Sem `role` nem `setViewAs`: a pílula "Visualizando como" saiu da barra, e
  // eram os dois únicos a usá-los. `viewAsRole` fica — a `classificacao` abaixo
  // precisa saber se há prévia em curso.
  const { profile, session, realRole, funcao, viewAsRole, signOut } = useAuth()
  // A topbar fica FORA do AcessoProvider — pergunta a rota por conta própria.
  const { modulo: moduloAtual, acesso } = useVisaoDaRota()
  const navigate = useNavigate()

  const displayName = profile?.nome ?? session?.user.email ?? 'Usuário'

  /**
   * "Colaborador · CFO" — o papel e, quando existe, a função que a pessoa
   * exerce. Ver o comentário no chip, abaixo, para o porquê dos dois.
   */
  const classificacao = (() => {
    if (realRole == null) return 'Sem papel definido'
    const papel = VISAO_LABEL[realRole]
    // A função só entra fora da prévia, e nunca duplica o papel.
    if (viewAsRole != null || funcao == null) return papel
    return `${papel} · ${FUNCAO_LABEL[funcao]}`
  })()

  async function handleLogout() {
    await signOut()
    navigate('/login', { replace: true })
  }

  return (
    <header className="topbar">
      <PiscaPisca />
      <button
        type="button"
        className="tb-menu"
        aria-label={menuAberto ? 'Fechar menu' : 'Abrir menu'}
        aria-expanded={menuAberto}
        aria-controls="nav-lateral"
        onClick={aoAlternarMenu}
      >
        {menuAberto ? <X /> : <Menu />}
      </button>

      <div className="tb-dir">
        {/* ACESSO — vale ESTA tela. "Você está como", porque o acesso é real e
            permanente: a concessão está em `funcao_especifica` e o banco a lê
            sempre. Sair dele é um LINK para o mesmo módulo sem a query, e não
            um `setViewAs(null)` — não há modo nenhum para desligar.

            NA BARRA APERTADA SAI A FRASE, NUNCA O NOME DO ACESSO. O CSS
            esconde só o `.vp-frase`: "Você está como" é cortesia, e "CFO" é a
            informação. Esconder o `<span>` inteiro — o que o CSS fazia —
            deixava um olho amarelo sem dizer de que acesso se tratava, e no
            telefone não há `title` que se leia. */}
        {acesso != null && moduloAtual != null && (
          <div
            className="view-as-pill"
            role="status"
            title={`Você está como ${FUNCAO_LABEL[acesso]}`}
          >
            <Eye aria-hidden="true" />
            <span className="vp-frase">Você está como</span>
            <b>{FUNCAO_LABEL[acesso]}</b>
            <Link to={moduloAtual.path}>Sair do acesso</Link>
          </div>
        )}

        <ViewAsSwitcher />

        {/* Fio de 1px: separa quem a pessoa É (à direita) do que ela está
            VENDO (à esquerda). Sem ele os dois blocos viram uma fileira só. */}
        <span className="tb-fio" aria-hidden="true" />

        {/* O chip do usuário é a porta da "Minha conta" — não há item de
            sidebar para ela, porque não é um módulo do portal. */}
        <Link className="user" to="/minha-conta" title="Minha conta">
          <div className="avatar">{initialsOf(displayName)}</div>
          <div className="un">
            <b>{displayName}</b>
            {/* `realRole`, e não `role`: o chip diz QUEM A PESSOA É. A topbar
                fica fora do AcessoProvider, então `role` já seria o papel —
                usar `realRole` explicitamente mata a dúvida para quem lê
                depois.

                A FUNÇÃO ENTRA JUNTO, e era o que faltava: o CFO, o Financeiro
                e o CRO são `colaborador` de PAPEL (função específica é acesso
                adicional, nunca substituta — o `check` do banco não aceita
                'aprovador_financeiro' na coluna `papel`), então o chip dizia
                "Colaborador" para quem é CFO. Tecnicamente certo e
                praticamente inútil.

                Em PRÉVIA a função sai: quem conta a prévia é o seletor ao
                lado, e um RH com função leria aqui um acesso que não está
                exercendo. */}
            <span>{classificacao}</span>
          </div>
        </Link>

        {/* `aria-label` fixo: abaixo de 560px o CSS esconde a palavra "Sair" e
            sobra o ícone — sem ele, um botão sem nome. */}
        <button className="tb-btn" aria-label="Sair" title="Sair" onClick={handleLogout}>
          <LogOut aria-hidden="true" />
          <span className="tb-btn-txt">Sair</span>
        </button>
      </div>
    </header>
  )
}
