import { NavLink } from 'react-router-dom'
import { ChevronsLeft, Fingerprint, Home } from 'lucide-react'
import { ChaveDeTema } from '../components/ChaveDeTema'
import { MODULES, MODULE_GROUPS, modulosDaFuncao, moduloVisivel } from '../lib/modules'
import type { ModuleDef } from '../lib/modules'
import { FUNCAO_LABEL } from '../lib/roles'
import type { Funcao } from '../lib/roles'
import { useAuth } from '../../modules/auth/useAuth'
import { useVisaoDaRota, PARAM_ACESSO } from '../../modules/auth/useVisaoDaRota'
import logoIcon from '../../assets/logo_icon.png'
import gorro from '../../assets/gorro.webp'

/**
 * Sidebar navy (gradiente 180deg) com brand, grupos de navegação e
 * marca-d'água de asterisco. Itens filtrados pelo papel do usuário.
 *
 * No celular ela é a GAVETA: `aberta` vem do AppLayout e, fechada, ela sai do
 * alcance do leitor de tela — senão são 20 links invisíveis sendo anunciados
 * por cima da página. No desktop a media query a devolve ao fluxo e o
 * `aria-hidden` é limpo junto, porque lá ela está sempre visível.
 *
 * ELA FICA FORA DO `AcessoProvider`, de propósito: o `role` que ela lê é o da
 * PESSOA, não o da tela aberta. Lesse o da tela, o menu encolheria para os dois
 * módulos do acesso toda vez que alguém abrisse o Cadastro pelo Financeiro —
 * que é o incômodo que esta seção existe para acabar.
 *
 * `encolhida` é o MODO TRILHO: 72px, só os ícones. Quem guarda o estado é o
 * `AppLayout`, porque é a largura da COLUNA do grid que anima. Aqui ele serve
 * a duas coisas, e as duas são de leitura: o rótulo do botão e o `title` de
 * cada link — ícone sozinho não se explica, e no trilho é só o que se vê.
 */
export function Sidebar({
  aberta = true,
  encolhida = false,
  aoAlternarEncolher,
}: {
  aberta?: boolean
  encolhida?: boolean
  aoAlternarEncolher?: () => void
}) {
  const { role, funcao, profile } = useAuth()
  const { modulo: moduloAtual, acesso } = useVisaoDaRota()

  /**
   * O `active` do NavLink compara SÓ o pathname, e listar o mesmo módulo nos
   * dois lugares torna isso um defeito garantido: o CFO vê o Financeiro no
   * papel e na seção, e em `/financeiro?acesso=aprovador_financeiro` os dois
   * itens acenderiam a barrinha, um deles mentindo. Passar uma função para `className` substitui o default,
   * então o "atual" passa a comparar módulo E acesso.
   */
  const marcar = (m: ModuleDef, alvo: Funcao | null) =>
    m.id === moduloAtual?.id && acesso === alvo

  /*
   * O RÓTULO FICA NO DOM SEMPRE, e não é descuido: no trilho quem o apaga é o
   * CSS, com `max-width` e `opacity`. `display: none` no texto tiraria o nome
   * acessível dos vinte links de uma vez — e um menu de vinte botões sem nome
   * é pior do que um menu largo.
   *
   * O `title` entra SÓ no trilho: expandida, o rótulo está escrito do lado, e
   * tooltip repetindo o que se lê é ruído.
   */
  const rotulo = (m: ModuleDef, alvo: Funcao | null) =>
    alvo == null ? m.label : `${m.label} (${FUNCAO_LABEL[alvo]})`

  const item = (m: ModuleDef, alvo: Funcao | null) => {
    const Icon = m.icon
    const atual = marcar(m, alvo)
    return (
      <NavLink
        key={alvo == null ? m.id : `${alvo}:${m.id}`}
        to={alvo == null ? m.path : `${m.path}?${PARAM_ACESSO}=${alvo}`}
        className={() => (atual ? 'active' : '')}
        aria-current={atual ? 'page' : undefined}
        title={encolhida ? rotulo(m, alvo) : undefined}
      >
        <Icon />
        <span>{rotulo(m, alvo)}</span>
      </NavLink>
    )
  }

  /**
   * QUEM VÊ A SEÇÃO, E COM QUÊ:
   *
   *   FINANCEIRO — o CADASTRO e o CONTROLE DE EQUIPAMENTOS. A folha se abre
   *                pelo item "Financeiro" do papel, que já soma as abas da
   *                função.
   *   CFO        — os módulos da função dele que ainda aparecem no menu:
   *                Financeiro e Folgas. Destaques saiu da barra em 11/10/2026
   *                e as abas dele moram dentro de Folgas — o link do CFO para
   *                elas é o de Folgas, e um segundo item para o mesmo lugar
   *                seria o incômodo que `marcar()` logo acima existe para
   *                evitar.
   *
   * O CRO e o RH não a veem. O CRO chega à tela dele pelo item Financeiro do
   * papel e pelo aviso do Início, que leva `?acesso=`; o RH já tem o Cadastro
   * no menu do papel. `funcao` é a função REAL da pessoa, não a da prévia.
   */
  const daSecao = (
    funcao === 'financeiro'
      ? modulosDaFuncao(funcao).filter((m) => m.id === 'cadastro' || m.id === 'equipamentos')
      : funcao === 'aprovador_financeiro'
        ? modulosDaFuncao(funcao)
        : []
  ).filter((m) => !m.ocultoNaSidebar)
  const adicionais = funcao == null ? [] : daSecao.map((m) => ({ modulo: m, funcao }))

  return (
    <aside id="nav-lateral" className={`sidebar${aberta ? ' aberta' : ''}`} aria-hidden={!aberta}>
      <img
        className="aster-wm"
        src={gorro}
        alt=""
        width={560}
        height={551}
        loading="lazy"
        decoding="async"
      />
      <div className="brand">
        <img src={logoIcon} alt="BRL Educação" />
        <div className="bt">
          <b>Conexão RH</b>
          <span>BRL Educação</span>
        </div>
      </div>

      <nav className="nav">
        <NavLink to="/" end title={encolhida ? 'Início' : undefined}>
          <Home />
          <span>Início</span>
        </NavLink>

        {/* "Meu ponto" vem do CONTRATO da ficha, e não do papel — por isso não
            está em MODULES nem passa por `moduloVisivel`. Segue a pessoa, e não
            a visão: a prévia do RH não o tira de quem é CLT. */}
        {profile?.clt === true && (
          <NavLink to="/meu-ponto" title={encolhida ? 'Meu ponto' : undefined}>
            <Fingerprint />
            <span>Meu ponto</span>
          </NavLink>
        )}

        {MODULE_GROUPS.map((group) => {
          const items = MODULES.filter(
            (m) => m.group === group && !m.ocultoNaSidebar && moduloVisivel(m, role),
          )
          if (items.length === 0) return null
          return (
            <div key={group} style={{ display: 'contents' }}>
              <div className="grp">{group}</div>
              {items.map((m) => item(m, null))}
            </div>
          )
        })}

        {/* APARÊNCIA — a seção abaixo dos módulos (o último grupo é o
            Financeiro), com a chave do tema. Não é navegação, e por isso tem
            `role="group"` próprio: sem ele, o leitor de tela contaria uma
            chave de preferência entre os vinte links do menu. */}
        <div className="grp">Aparência</div>
        <div role="group" aria-label="Aparência">
          <ChaveDeTema />
        </div>

        {/*
          ACESSO ADICIONAL — o que a pessoa alcança pelo ACESSO, e não pelo papel.
          Seção própria porque a distinção é real: são as mesmas telas vistas com
          outra permissão. O nome da função vem em cada linha, e não só no título
          do grupo, porque o mesmo módulo pode aparecer duas vezes na tela — e
          dois links com o nome acessível "Financeiro" seriam indistinguíveis
          para quem navega por leitor de tela.
        */}
        {adicionais.length > 0 && (
          <div style={{ display: 'contents' }}>
            <div className="grp">Acesso adicional</div>
            {adicionais.map(({ modulo: m, funcao: f }) => item(m, f))}
          </div>
        )}
      </nav>

      {/* A FITINHA: uma aba inteiramente PARA FORA da lateral, encostada na
          borda, na altura da marca — e não na topbar, onde já existe o ☰ da
          gaveta e onde ela seria um quarto controle disputando a mesma barra.

          É `position: fixed`, e isso não é capricho: a `.sidebar` tem
          `overflow: hidden` — a marca-d'água de asterisco depende disso para
          ser recortada — e qualquer filho `absolute` para fora seria cortado
          na borda. Recorte de overflow NÃO alcança descendente fixo, cujo
          bloco contêiner é a viewport.

          Só a seta: numa fita de 18px não cabe texto, e o nome vive no
          `aria-label`, que não depende de CSS.

          `aria-pressed`, e não `aria-expanded`: não é botão que revela um
          painel, é chave de duas posições para a largura do menu. E o rótulo
          diz O QUE VAI ACONTECER, não o estado em que está. */}
      {aoAlternarEncolher != null && (
        <div className="sb-encolher">
          <button
            type="button"
            aria-pressed={encolhida}
            aria-label={encolhida ? 'Expandir a lateral' : 'Encolher a lateral'}
            title={encolhida ? 'Expandir a lateral' : 'Encolher a lateral'}
            onClick={aoAlternarEncolher}
          >
            <ChevronsLeft aria-hidden="true" />
          </button>
        </div>
      )}

      <div className="sb-foot">
        Portal interno <b>Conexão RH</b> · v0.1
      </div>
    </aside>
  )
}
