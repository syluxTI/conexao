import { useEffect, useRef } from 'react'
import type { CSSProperties, RefObject } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useDocumentTitle } from '../../shared/hooks'

/**
 * A TELA DE ENDEREÇO QUE NÃO EXISTE (404) — um cânion de cactos que se mexe com
 * o cursor, e três linhas dizendo o que aconteceu.
 *
 * ANTES ERA UM REDIRECIONAMENTO MUDO: a rota `*` do `AppLayout` mandava para
 * `/`, e quem clicava num link velho caía no Início sem nenhuma pista de que o
 * endereço pedido não existia — a pessoa achava que havia clicado errado e
 * tentava de novo. A tela agora DIZ o que não foi encontrado, mostra o endereço
 * (que é o que ela repete ao pedir ajuda) e oferece as duas saídas.
 *
 * ELA É PÚBLICA, e está no primeiro nível de `ROTAS` de propósito: endereço
 * errado de quem NÃO está logado também cai aqui, em vez de virar um pulo para
 * o login que não explica nada. Não há o que proteger — a tela não consulta
 * nada, nem sabe quem está olhando. Quem não tem sessão e clicar em "Voltar ao
 * início" segue para o login pelo `ProtectedRoute`, como em qualquer outro link
 * do portal.
 *
 * O CENÁRIO É DECORAÇÃO: `aria-hidden`, e o "404" gigante é desenho, não texto
 * — quem usa leitor de tela recebe o mesmo recado pelo parágrafo "Erro 404",
 * que é texto de verdade. A cena fica DEPOIS do bloco de texto no DOM pelo
 * mesmo motivo da chave do tema na `Raiz`: o Tab e o leitor de tela encontram
 * primeiro o que importa.
 */

/* ──────────────────────────────────────────────────────────────────────────
   O PARALLAXE
   ────────────────────────────────────────────────────────────────────────── */

/**
 * O deslocamento de um plano, em `transform`, lido de duas variáveis CSS que a
 * cena inteira compartilha (`--p404-mx` / `--p404-my`, de -0,5 a 0,5).
 *
 * É ASSIM, E NÃO EM ESTADO DO REACT, de propósito: `mousemove` dispara dezenas
 * de vezes por segundo, e um `useState` por quadro remontaria os ~40 cactos da
 * cena a cada evento. Aqui o React renderiza UMA vez; o movimento é o navegador
 * substituindo dois números dentro de `calc()`, que é trabalho de compositor. A
 * conta de cada plano continua declarada no JSX, onde a cena é lida — o que
 * mudou de lugar foi só quem a recalcula.
 *
 * `profundidade` é a distância, em pixels, que o plano percorre de uma borda da
 * tela à outra: negativo anda contra o cursor (o que está LONGE), positivo anda
 * com ele (o que está PERTO). É a diferença entre os planos que cria a
 * profundidade — todos com o mesmo número deslizariam como um adesivo só.
 */
function desloca(profundidade: number, extra?: CSSProperties): CSSProperties {
  const d = `${profundidade}px`
  return {
    transform: `translate(calc(var(--p404-mx, 0) * ${d}), calc(var(--p404-my, 0) * ${d}))`,
    ...extra,
  }
}

/**
 * Escreve a posição do cursor nas duas variáveis da cena, no máximo uma vez por
 * quadro (`requestAnimationFrame`) — o `mousemove` chega mais rápido do que o
 * navegador pinta, e calcular duas vezes o mesmo quadro é trabalho jogado fora.
 *
 * QUEM PEDIU MENOS MOVIMENTO NÃO RECEBE PARALLAXE NENHUM, e nem o listener é
 * instalado: cenário que persegue o cursor é justamente o movimento que mais
 * incomoda quem ligou `prefers-reduced-motion` (é o mesmo corte que o fundo do
 * login faz — ver `FundoDoLogin`). A cena continua inteira, só parada: ela é um
 * desenho, não uma animação, e sem o cursor não falta nada nela.
 *
 * Sem `matchMedia` (jsdom sem polyfill) a cena se mexe: a ausência da API não é
 * a pessoa pedindo menos movimento. Mesma guarda do `useTelaEstreita`.
 */
function useParallaxeDoCursor(cena: RefObject<SVGSVGElement | null>) {
  useEffect(() => {
    const el = cena.current
    if (el == null) return
    const menosMovimento =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (menosMovimento) return

    let quadro = 0
    let alvo: { x: number; y: number } | null = null

    const pintar = () => {
      quadro = 0
      if (alvo == null) return
      el.style.setProperty('--p404-mx', String(alvo.x))
      el.style.setProperty('--p404-my', String(alvo.y))
    }

    const mover = (e: MouseEvent) => {
      // Normalizado para -0,5 (borda esquerda/topo) a 0,5 (direita/base), que é
      // o que faz `profundidade` ser "pixels de uma borda à outra".
      alvo = {
        x: e.clientX / window.innerWidth - 0.5,
        y: e.clientY / window.innerHeight - 0.5,
      }
      if (quadro === 0) quadro = requestAnimationFrame(pintar)
    }

    window.addEventListener('mousemove', mover, { passive: true })
    return () => {
      window.removeEventListener('mousemove', mover)
      if (quadro !== 0) cancelAnimationFrame(quadro)
    }
  }, [cena])
}

/* ──────────────────────────────────────────────────────────────────────────
   A CENA
   ────────────────────────────────────────────────────────────────────────── */

/**
 * UM CACTO. São três contornos sobrepostos — o corpo, o sombreado do lado
 * esquerdo e o risco dos espinhos —, cada um com a sua cor em token (ver o bloco
 * `.p404-*` no `index.css`), porque a cena tem um desenho de dia e um de noite e
 * o tema troca os dois de uma vez.
 *
 * `y` É A LINHA DO CHÃO em que o cacto se planta, e não o canto do desenho: a
 * origem da transformação é a BASE do contorno (`center bottom` sobre o próprio
 * `fill-box`), então mudar a escala muda o tamanho do cacto sem tirá-lo do chão.
 * Com a origem no canto, como num `transform` comum, cada escala pousaria numa
 * altura diferente e cada cacto do plano precisaria de um `y` próprio.
 */
function Cacto({ x, y, escala }: { x: number; y: number; escala: number }) {
  return (
    <g
      className="p404-cacto"
      style={{
        transform: `translate(${x}px, ${y}px) scale(${escala})`,
        transformOrigin: 'center bottom',
        transformBox: 'fill-box',
      }}
    >
      <path className="p404-cacto-corpo" d="m276.5 542.8c0 0-51.3-1.1-86-35.8c-38.6-38.6-38.9-75.8-38.9-75.8v-94.2c0 0-0.3-27.7 28.6-27.7c28.9 0 28.7 27.7 28.7 27.7v69.6c0 0 2 22.9 19.5 44.1c17.4 21.1 49.1 19.4 49.1 19.4v-287.8c0 0 0.2-43.7 42-43.7c37.4 0 44.1 38.6 44.1 38.6v264.2c0 0 29.4-4.3 48.1-22.5c18.7-18.1 19.5-44 19.5-44v-103.5c0 0-2.5-31.2 27.3-31.2c28.2 0 29 27.1 29 27.1v130.1c0 0 1.5 40.8-38.9 79.4c-38.2 36.6-86.1 37.4-86.1 37.4v120.9c-14.2 1.9-28.7 2.9-43.5 2.9c-14.1 0-28-0.9-41.6-2.7z" />
      <path className="p404-cacto-sombra" d="m330 139.3c15.4 3.9-12.7 14.1-18 29.7c-5.3 15.5-8 26-8 26v442.7q-13.7-0.7-27-2.4v-92.3c0 0-53.3-2.3-77-26c-49.3-49.3-48-81-48-81v-101c0 0 1.9-14.1 8-17c6.1-2.9 13-7 13-7c0 0-6.6 9-9 19c-2.4 10-1.6 77.9-1.6 99.7c0 21.8 17.5 47.3 39.1 65.4c31 26 74.5 26.9 74.5 26.9v-344c0 0 6.4-22.2 18.4-30.3c12-8.1 22.8-11.7 35.6-8.4zm33 351.7c0 0 13.5 1.7 54-14c50.9-19.8 71.2-79.5 71.2-79.5c0 0-8.4 51.7-43.2 83.5c-31.9 29.2-82 32-82 32zm97-250c0 0-8.2 5.1-13 19c-4.8 13.9-1.8 88.3-1.8 96.7c0 8.4-1.1 30.9-11.4 44c-12.4 15.7-24.1 19.5-24.1 19.5c0 0 9.3-4.9 14.3-18.2c5-13.3 6-24 6-24v-114c0 0 5.9-16.9 15-20c9.1-3.1 15-3 15-3z" />
      <path className="p404-cacto-risco" d="m490.9 310.7v26.8h13.9c2.5 0 4.5 2 4.5 4.5c0 2.5-2 4.5-4.5 4.5h-13.9v26.7h13.9c2.5 0 4.5 2 4.5 4.5c0 2.5-2 4.5-4.5 4.5h-13.9v5.2q0 11.1-1.8 21.6h13.1c2.5 0 4.5 1.9 4.5 4.4c0 2.5-2 4.5-4.5 4.5h-14.9c-13.4 55.1-62.2 96.4-120.9 98.4v29.5h13.9c2.4 0 4.4 2 4.4 4.5c0 2.5-2 4.5-4.4 4.5h-13.9v26.7h13.9c2.4 0 4.4 2 4.4 4.5c0 2.5-2 4.5-4.4 4.5h-13.9v44q-4.4 0.7-8.9 1.2v-144.4c0-2.5 2-4.5 4.4-4.5c2.5 0 4.5 2 4.5 4.5v16.1c64.1-2.4 115.6-55.2 115.6-119.9v-119c0-13.3-10.8-24-24-24c-13.2 0-23.9 10.7-23.9 24v104.6c0 38.3-30 69.7-67.7 72v7.6c0 2.4-2 4.4-4.5 4.4c-2.4 0-4.4-2-4.4-4.4v-271.4c0-21.1-17.2-38.2-38.2-38.2c-21.1 0-38.2 17.1-38.2 38.2v301.8c0 2.5-2 4.5-4.5 4.5c-2.4 0-4.4-2-4.4-4.5v-8.2c-38.3-1.7-69-33.3-69-72v-64.9c0-13.2-10.7-24-23.9-24c-13.3 0-24 10.8-24 24v79.2c0 65.1 52.1 118.3 116.9 120v-18.4c0-2.4 2-4.4 4.4-4.4c2.5 0 4.5 2 4.5 4.4v117q-4.5-0.5-8.9-1.2v-20.3h-13.9c-2.5 0-4.5-2-4.5-4.5c0-2.4 2-4.4 4.5-4.4h13.9v-26.8h-13.9c-2.5 0-4.5-2-4.5-4.5c0-2.5 2-4.5 4.5-4.5h13.9v-23.5c-58.6-1.4-107.6-42-121.7-96.5h-18c-2.5 0-4.5-2-4.5-4.4c0-2.5 2-4.5 4.5-4.5h16c-1.4-7.6-2.1-15.5-2.1-23.5v-3.3h-13.9c-2.5 0-4.5-2-4.5-4.5c0-2.4 2-4.4 4.5-4.4h13.9v-26.8h-13.9c-2.5 0-4.5-2-4.5-4.5c0-2.4 2-4.4 4.5-4.4h13.9v-26.8h-13.9c-2.5 0-4.5-2-4.5-4.5c0-2.4 2-4.4 4.5-4.4h14.2c2.2-16.1 15.9-28.5 32.6-28.5c18.1 0 32.8 14.8 32.8 32.9v2.5h13.9c2.5 0 4.5 2 4.5 4.5c0 2.4-2 4.4-4.5 4.4h-13.9v26.8h13.9c2.5 0 4.5 2 4.5 4.5c0 2.4-2 4.4-4.5 4.4h-13.9v17.8c0 33.7 26.7 61.3 60.1 63v-30.2h-13.9c-2.5 0-4.5-2-4.5-4.4c0-2.5 2-4.5 4.5-4.5h13.9v-26.8h-13.9c-2.5 0-4.5-2-4.5-4.4c0-2.5 2-4.5 4.5-4.5h13.9v-26.8h-13.9c-2.5 0-4.5-2-4.5-4.4c0-2.5 2-4.5 4.5-4.5h13.9v-26.8h-13.9c-2.5 0-4.5-2-4.5-4.5c0-2.4 2-4.4 4.5-4.4h13.9v-26.8h-13.9c-2.5 0-4.5-2-4.5-4.5c0-2.4 2-4.4 4.5-4.4h13.9v-26.8h-13.9c-2.5 0-4.5-2-4.5-4.5c0-2.4 2-4.4 4.5-4.4h13.9v-26.8h-13.9c-2.5 0-4.5-2-4.5-4.5c0-2.5 2-4.4 4.5-4.4h13.9v-26.8h-13.9c-2.5 0-4.5-2-4.5-4.5c0-2.5 2-4.5 4.5-4.5h14.1c2.2-23.9 22.4-42.6 46.9-42.6c26 0 47.1 21.1 47.1 47.1v13.4h13.9c2.4 0 4.4 2 4.4 4.5c0 2.4-2 4.4-4.4 4.4h-13.9v26.8h13.9c2.4 0 4.4 2 4.4 4.5c0 2.4-2 4.4-4.4 4.4h-13.9v26.8h13.9c2.4 0 4.4 2 4.4 4.5c0 2.4-2 4.4-4.4 4.4h-13.9v26.8h13.9c2.4 0 4.4 2 4.4 4.5c0 2.5-2 4.5-4.4 4.5h-13.9v26.7h13.9c2.4 0 4.4 2 4.4 4.5c0 2.5-2 4.5-4.4 4.5h-13.9v26.7h13.9c2.4 0 4.4 2 4.4 4.5c0 2.5-2 4.5-4.4 4.5h-13.9v26.8h13.9c2.4 0 4.4 2 4.4 4.4c0 2.5-2 4.5-4.4 4.5h-13.9v18.2c32.8-2.3 58.7-29.7 58.7-63v-8.8h-13.9c-2.4 0-4.4-2-4.4-4.4c0-2.5 2-4.5 4.4-4.5h13.9v-26.8h-13.9c-2.4 0-4.4-2-4.4-4.5c0-2.4 2-4.4 4.4-4.4h13.9v-26.8h-13.9c-2.4 0-4.4-2-4.4-4.5c0-2.4 2-4.4 4.4-4.4h13.9v-15.5c0-18.2 14.8-32.9 32.9-32.9c17.4 0 31.6 13.5 32.8 30.5h14c2.5 0 4.5 2 4.5 4.5c0 2.4-2 4.4-4.5 4.4h-13.9v26.8h13.9c2.5 0 4.5 2 4.5 4.5c0 2.5-2 4.5-4.5 4.5c0-0.1-13.9-0.1-13.9-0.1z" />
    </g>
  )
}

/**
 * Um bosque de cactos à mesma distância: um plano.
 *
 * `base` é a linha do chão do plano — quanto mais perto, mais embaixo —, e cada
 * cacto só diz a sua posição horizontal e o seu tamanho. O desvio opcional é o
 * desnível do terreno: sem ele os sete cactos de um plano ficam alinhados com o
 * esquadro, que é o que denuncia o desenho.
 */
function Bosque({
  profundidade,
  base,
  opacidade,
  filtro,
  cactos,
}: {
  profundidade: number
  base: number
  opacidade?: number
  filtro?: string
  cactos: readonly (readonly [x: number, escala: number, desvio?: number])[]
}) {
  return (
    <g style={desloca(profundidade, { opacity: opacidade, filter: filtro })}>
      {cactos.map(([x, escala, desvio = 0]) => (
        <Cacto key={`${x}-${escala}`} x={x} y={base + desvio} escala={escala} />
      ))}
    </g>
  )
}

/**
 * O CÂNION. Dois planos de terreno, a névoa, o número e seis bosques de cacto —
 * do horizonte até o que passa rente à câmera, desfocado.
 *
 * A ORDEM DO JSX É A ORDEM DE PINTURA (SVG não tem `z-index`): as mesas ao
 * fundo, o céu por cima delas — é ele que recorta o horizonte serrilhado —, os
 * três bosques distantes, a névoa, o 404, o chão, e os três bosques da frente
 * por cima de tudo. Trocar duas linhas de lugar aqui troca o que está na frente
 * de quê.
 *
 * AS PROFUNDIDADES NÃO SÃO ARBITRÁRIAS, e duas regras as amarram:
 *
 *   1. Quem está PLANTADO no terreno anda com o terreno. Os três bosques do
 *      horizonte ficam na vizinhança do -80 das mesas (-100, -90, -84) e o
 *      bosque do chão repete exatamente o +80 dele. Fosse cada um ao seu gosto,
 *      o cacto descolaria do chão em que está — e cacto flutuando é o tipo de
 *      erro que ninguém sabe nomear, mas todo mundo vê.
 *   2. Quem está perto anda MAIS. Os dois últimos bosques (+150, +300) são os
 *      que viajam de verdade, e são justamente os desfocados: desfoque e
 *      velocidade são a mesma informação ("isto está a um palmo"), e dá-las
 *      juntas é o que faz a cena ter metros.
 */
function Canion() {
  const cena = useRef<SVGSVGElement>(null)
  useParallaxeDoCursor(cena)
  return (
    <svg
      ref={cena}
      className="p404-cena"
      viewBox="0 0 2000 720"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
      focusable="false"
    >
      {/* As mesas do horizonte: pintadas ANTES do céu, que as recorta. */}
      <path
        className="p404-mesas"
        style={desloca(-80)}
        strokeWidth={5}
        d="m1831 198l-8 565l-95 3v-576.3zm-441-42v633.1h-257v-622.1zm-340 36v597.3h-201.7v-596.3zm-246 20v531.7h-53v-534.7zm-136-20v575.1h-153.4v-576.3zm-348 3v574.7h-159v-566.8z"
      />
      <path
        className="p404-ceu"
        style={desloca(-80)}
        d="m-203.5 227v-467.6h2433.1v553.6l-399.6-71l-102 29l-335-76l-258 80l-85-30l-202 32l-45-35l-50 19l-84-35l-154 61l-194-58l-160 58z"
      />

      <Bosque
        profundidade={-100}
        base={-227}
        opacidade={0.25}
        cactos={[
          [0, 0.1],
          [300, 0.1],
          [520, 0.08, -3],
          [800, 0.1],
          [1000, 0.08, -3],
          [1150, 0.1],
          [1400, 0.1],
          [1700, 0.09, -2],
        ]}
      />
      <Bosque
        profundidade={-90}
        base={-213}
        opacidade={0.45}
        cactos={[
          [80, 0.15],
          [380, 0.15],
          [600, 0.1, -4],
          [700, 0.15],
          [1100, 0.1, -4],
          [1250, 0.15],
          [1500, 0.15],
          [1800, 0.12, -2],
        ]}
      />
      <Bosque
        profundidade={-84}
        base={-198}
        opacidade={0.7}
        cactos={[
          [-110, 0.2],
          [180, 0.25],
          [500, 0.15, -5],
          [800, 0.2],
          [1300, 0.15, -5],
          [1450, 0.2],
          [1750, 0.22],
        ]}
      />

      {/* A névoa no fundo do vale: uma faixa só, desfocada a 80px. */}
      <path
        className="p404-nevoa"
        style={desloca(-80, { filter: 'blur(80px)' })}
        d="m-300,400 H2400 V700 H0 z"
      />

      {/*
        O 404 GIGANTE, atrás do chão: só a parte de cima do número aparece, como
        se ele estivesse encravado no vale. Daí a profundidade quase nula (-20)
        — número do tamanho da tela andando com o cursor viraria o assunto da
        cena, e ele é o pano de fundo do recado, não o recado.
      */}
      <text className="p404-numero" style={desloca(-20)} x="1000" y="550" textAnchor="middle">
        404
      </text>

      <path
        className="p404-chao"
        style={desloca(80)}
        d="m2195 396v531.1h-2437.2v-538.1l359.2 60l96-22l63 44l169-40l83 39l348-47l147 28l125-32l75 47l75-21l221 28l263-75l109 31z"
      />
      <Bosque
        profundidade={80}
        base={-71}
        cactos={[
          [0, 0.4],
          [1000, 0.45],
          [1450, 0.4],
        ]}
      />
      <Bosque
        profundidade={150}
        base={54}
        filtro="blur(5px) brightness(0.7)"
        cactos={[
          [100, 0.5],
          [700, 0.55],
          [1350, 0.5],
        ]}
      />
      <Bosque
        profundidade={300}
        base={219}
        filtro="blur(10px) brightness(0.5)"
        cactos={[
          [0, 0.6],
          [400, 0.65],
          [1400, 0.6],
        ]}
      />
    </svg>
  )
}

/* ──────────────────────────────────────────────────────────────────────────
   A PÁGINA
   ────────────────────────────────────────────────────────────────────────── */

export default function NaoEncontradaPage() {
  useDocumentTitle('Página não encontrada')
  const { pathname } = useLocation()
  const navegar = useNavigate()

  return (
    <main className="p404">
      <div className="p404-texto">
        <p className="p404-codigo">Erro 404</p>
        <h1>Página não encontrada</h1>
        <p>
          O endereço <code className="p404-endereco">{pathname}</code> não existe no portal.
        </p>
        <div className="p404-acoes">
          <Link className="btn pri" to="/">
            Voltar ao início
          </Link>
          {/*
            A VOLTA É UM BOTÃO, e não um <Link>: não há endereço para apontar —
            o destino é a entrada anterior do histórico, que só o navegador
            conhece. É a saída de quem chegou aqui por um clique e só quer
            desfazê-lo.
          */}
          <button className="btn ghost" type="button" onClick={() => navegar(-1)}>
            Voltar à página anterior
          </button>
        </div>
      </div>
      <Canion />
    </main>
  )
}
