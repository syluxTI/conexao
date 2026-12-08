import { useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { AcessoProvider } from '../../modules/auth/AcessoProvider'
import { Sidebar } from './Sidebar'
import { Topbar } from './Topbar'
import { useTelaEstreita } from '../lib/useTelaEstreita'
import { Neve } from '../components/Neve'

/**
 * Chave do `localStorage` com a lateral encolhida ou não.
 *
 * `localStorage`, e não `sessionStorage` como a prévia de papel: aquela é um
 * estado temporário de conferência, que deve morrer com a aba; esta é uma
 * PREFERÊNCIA de quem trabalha no portal o dia inteiro. Voltar expandido a
 * cada F5 é a forma mais rápida de a pessoa desistir do botão.
 */
const CHAVE_LATERAL = 'brl:lateralEncolhida'

/** Lê a preferência. Modo privado e `localStorage` bloqueado não são erro. */
function leuEncolhida(): boolean {
  try {
    return localStorage.getItem(CHAVE_LATERAL) === '1'
  } catch {
    return false
  }
}

/**
 * Shell autenticado do portal: grid `sidebar 264px + main` com topbar sticky.
 *
 * No celular (abaixo de 900px, pelo CSS) a coluna da esquerda sai do fluxo e
 * vira GAVETA, aberta pelo ☰ da topbar. O estado mora aqui porque é o pai dos
 * dois lados — o botão está na topbar e a gaveta é a sidebar.
 *
 * NO DESKTOP ELA TAMBÉM ENCOLHE, a 72px de trilho só com os ícones, pelo botão
 * no pé da própria lateral. Este estado mora aqui pelo mesmo motivo da gaveta,
 * e por um a mais: a largura da COLUNA do grid é que anima, e o grid é deste
 * componente. A classe vai no `.app`, não na `.sidebar`.
 *
 * E ela nunca vale no celular, nem com a preferência gravada: lá a lateral é
 * gaveta, e gaveta encolhida é uma gaveta de ícones sem nome sobre a página.
 */
export function AppLayout() {
  const [menuAberto, setMenuAberto] = useState(false)
  const [encolhida, setEncolhida] = useState(leuEncolhida)
  const { pathname } = useLocation()
  // No desktop a lateral está sempre visível: `aberta` só é uma pergunta com
  // sentido no celular, e é o que impede um `aria-hidden` numa navegação que
  // qualquer um enxerga.
  const celular = useTelaEstreita()
  const gavetaAberta = !celular || menuAberto

  // Fecha ao NAVEGAR. Sem isto a pessoa toca no módulo, a página troca atrás e
  // ela continua olhando o menu, achando que o toque não pegou.
  useEffect(() => {
    setMenuAberto(false)
  }, [pathname])

  useEffect(() => {
    try {
      localStorage.setItem(CHAVE_LATERAL, encolhida ? '1' : '0')
    } catch {
      // Modo privado ou armazenamento bloqueado: a preferência vale a sessão e
      // não volta no F5. É degradação aceitável — travar a tela por causa de
      // uma preferência de menu não é.
    }
  }, [encolhida])

  useEffect(() => {
    if (!menuAberto) return
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuAberto(false)
    }
    window.addEventListener('keydown', aoTeclar)
    // Trava a rolagem do fundo: sem isso o dedo arrasta a página por trás da
    // gaveta, que é o efeito mais desorientador que uma gaveta pode ter.
    document.body.classList.add('sem-rolagem')
    return () => {
      window.removeEventListener('keydown', aoTeclar)
      document.body.classList.remove('sem-rolagem')
    }
  }, [menuAberto])

  // Só no desktop: ver o cabeçalho. A gaveta do celular abre inteira ou nada.
  const trilho = !celular && encolhida

  return (
    <div className={`app${menuAberto ? ' menu-aberto' : ''}${trilho ? ' lateral-encolhida' : ''}`}>
      {/*
        O botão de encolher SÓ EXISTE NO DESKTOP, e sem handler ele não
        renderiza. Não é só estética: ele é `position: fixed`, e no celular a
        `.sidebar` ganha `transform` para virar gaveta — transform faz do
        elemento o bloco contêiner dos filhos fixos, então o botão passaria a
        viajar junto com a gaveta e a ser recortado com ela.
      */}
      <Sidebar
        aberta={gavetaAberta}
        encolhida={trilho}
        aoAlternarEncolher={celular ? undefined : () => setEncolhida((e) => !e)}
      />
      {/* O véu só existe aberto: fechado, um elemento em cima da tela inteira
          engoliria os cliques da página mesmo invisível. */}
      {celular && menuAberto && (
        <div className="sb-veu" onClick={() => setMenuAberto(false)} aria-hidden="true" />
      )}
      <Neve className="neve-do-portal" densidade={0.55} />
      <div className="main">
        <Topbar menuAberto={menuAberto} aoAlternarMenu={() => setMenuAberto((a) => !a)} />
        {/* O AcessoProvider envolve SÓ o conteúdo da página. Envolvendo a
            sidebar, ela encolheria para os módulos do acesso — o bug que
            esta mudança conserta, ressuscitado pelo conserto. */}
        <div className="scroll">
          <AcessoProvider>
            <Outlet />
          </AcessoProvider>
        </div>
      </div>
    </div>
  )
}
