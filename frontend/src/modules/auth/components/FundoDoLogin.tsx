import { useEffect, useMemo, useRef } from 'react'
import gsap from 'gsap'
import {
  avancarCampo,
  cursorParado,
  moverCursor,
  type PontoArrastado,
} from '../lib/arrastoDasEstrelas'
import { NeveDoLogin } from './NeveDoLogin'

/**
 * O FUNDO DA TELA DE LOGIN: um céu de estrelas que se arrasta com o cursor e,
 * no pé da tela, o mar em camadas de azul.
 *
 * QUEM ANIMA É O GSAP, e o que ele dá aqui que `@keyframes` não dava é uma
 * palavra só: `repeatRefresh`. Com ela, cada ciclo SORTEIA DE NOVO o destino —
 * a onda nunca vai duas vezes para o mesmo lugar, e a estrela nunca repete o
 * mesmo brilho. Animação de CSS é um laço fechado: por mais longa que seja, ela
 * repete o mesmo desenho, e olho treinado pega o compasso em meio minuto. Aqui
 * não há compasso para pegar.
 *
 * As quatro peças, e por que cada uma é feita assim:
 *
 * - O MAR: quatro camadas, e cada uma com QUATRO tweens independentes (deriva
 *   horizontal, sobe-e-desce, inclinação e inchaço). Cada tween tem a própria
 *   duração sorteada e começa num ponto diferente do próprio ciclo
 *   (`.progress(...)`), então as quatro camadas nunca se alinham.
 *
 * - O CINTILAR: um tween por estrela, cada um começando num ponto diferente do
 *   próprio ciclo — a qualquer instante metade do céu está acendendo e a outra
 *   metade apagando. É a alternância que separa céu de pisca-pisca de Natal; a
 *   tela inteira clareando e escurecendo junto seria um fade, não um céu.
 *
 * - A DERIVA DAS CAMADAS: `gsap.quickTo`, que é o jeito do GSAP de seguir um
 *   valor que muda a toda hora. Ele não cria um tween novo a cada
 *   `pointermove`: reusa o mesmo e só troca o destino, com `power3.out` fazendo
 *   a desaceleração. Mexe em TRÊS elementos (as camadas) e é o que dá
 *   PROFUNDIDADE — cada plano anda uma distância diferente.
 *
 * - O PASSEIO E O ARRASTO, ponto a ponto: cada estrela vagueia sozinha, devagar
 *   e em figura que não se fecha, e é puxada pelo cursor que passa perto —
 *   contorna-o e volta na mola. A conta está em `lib/arrastoDasEstrelas`. É o
 *   que dá VIDA, e a diferença não é sutil: a deriva das camadas sozinha move
 *   os 92 pontos pela mesma distância, na mesma direção e no mesmo instante, o
 *   que o olho lê como um adesivo sendo puxado. Aqui cada ponto tem o seu peso,
 *   a sua mola, o seu passeio e o seu atraso. Roda num `gsap.ticker`, que é o
 *   mesmo relógio dos tweens — um `requestAnimationFrame` próprio brigaria com
 *   ele por quadro.
 *
 * Tudo roda dentro de um `gsap.context`, e é ele que faz a limpeza: um
 * `ctx.revert()` no fim do efeito mata os 300 tweens de uma vez e devolve os
 * elementos ao estado original. Tween vivo depois da tela sair é vazamento que
 * só aparece como lentidão três telas adiante.
 *
 * Tudo é `aria-hidden` e `pointer-events: none`: é cenário. Quem pediu "menos
 * movimento" no sistema recebe o REGIME CALMO — mais lento, mais curto e sem
 * nada que responda ao cursor —, e não uma tela morta: ver o `calmo`, no
 * efeito.
 */

/**
 * As três camadas do céu, da mais DISTANTE para a mais próxima.
 *
 * `fator` é o quanto a camada anda, em pixels, do centro até a borda da tela:
 * é a diferença entre elas que cria a profundidade — estrela longe quase não
 * se move, estrela perto acompanha o cursor. Sem essa diferença o céu inteiro
 * desliza como um adesivo.
 *
 * `puxao`, `rigidez` e `orbita` são a mesma ideia aplicada ao ponto: a camada
 * do fundo mal sente o cursor passar, reage devagar e vagueia pouco; a da
 * frente é levada junto, volta rápido e passeia o dobro. Inverter essa ordem
 * achata o céu na hora.
 *
 * `luz` é o brilho máximo da camada no pico do cintilar, e `piso` o mínimo: a
 * estrela esmaece, nunca apaga de vez. Apagar é piscar; esmaecer é cintilar —
 * e a distância entre os dois é o quanto o cintilar se VÊ.
 */
const CAMADAS = [
  {
    qtd: 48, min: 1, max: 1.7,
    fator: 7, puxao: 0.5, rigidez: 0.05, orbita: 1.4,
    piso: 0.06, luz: 0.6,
  },
  {
    qtd: 30, min: 1.6, max: 2.5,
    fator: 18, puxao: 0.85, rigidez: 0.075, orbita: 2.4,
    piso: 0.08, luz: 0.85,
  },
  {
    qtd: 14, min: 2.6, max: 3.6,
    fator: 34, puxao: 1.25, rigidez: 0.1, orbita: 3.6,
    piso: 0.1, luz: 1,
  },
] as const

/** Uma estrela: posição em % e tamanho em px. O brilho é com o GSAP. */
interface Estrela {
  x: number
  y: number
  tam: number
  /**
   * O quanto esta estrela em particular se deixa arrastar (≈0,7 a 1,3).
   * Duas vizinhas com o mesmo peso partem juntas e voltam juntas, e é esse
   * sincronismo que denuncia a conta por trás do movimento.
   */
  peso: number
  /** Onde ela está no próprio cintilar quando a tela abre (0 a 1). */
  brilho: number
  /** O passeio que ela faz sozinha: dois períodos e dois pontos de partida. */
  giroX: number
  giroY: number
  faseX: number
  faseY: number
}

/**
 * Sorteio DETERMINÍSTICO (mulberry32), e não `Math.random()`.
 *
 * Vale para a POSIÇÃO das estrelas, e só para ela: o céu precisa ser o mesmo a
 * cada render do React — senão as estrelas saltam de lugar a cada tecla
 * digitada no formulário — e um teste não tem como afirmar nada sobre um céu
 * que muda a cada execução. Já o BRILHO e o movimento do mar são sorteados pelo
 * GSAP a cada ciclo, de propósito: ali o que não se quer é justamente
 * repetição.
 */
function sorteio(semente: number): () => number {
  let s = semente
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Monta as três camadas de estrelas. */
function montarCeu(): Estrela[][] {
  const r = sorteio(20261013)
  return CAMADAS.map((c) =>
    Array.from({ length: c.qtd }, (_, j) => ({
      x: r() * 100,
      /*
       * O céu ocupa os 74% DE CIMA. Mais abaixo que isso a estrela nasce dentro
       * do mar, onde ela não some — fica piscando por trás de uma onda
       * translúcida, que é o jeito mais rápido de desmanchar a ilusão das duas.
       */
      y: r() * 74,
      tam: c.min + r() * (c.max - c.min),
      peso: 0.7 + r() * 0.6,
      /*
       * CINTILAR ALTERNADO, e esta é a linha que o faz.
       *
       * A vizinha de índice par começa a primeira metade do ciclo e a de
       * índice ímpar, a segunda: enquanto uma acende, a outra apaga. O meio
       * ciclo sorteado por cima tira a marcha do pisca-pisca — sem ele seriam
       * dois grupos trocando de turno em uníssono, que é tão mecânico quanto
       * os 92 piscando juntos.
       */
      brilho: (j % 2) * 0.5 + r() * 0.5,
      // Períodos primos entre si, na casa de 20 a 60 segundos a volta: a
      // figura que os dois eixos desenham nunca se fecha.
      giroX: 0.1 + r() * 0.2,
      giroY: 0.09 + r() * 0.19,
      faseX: r() * Math.PI * 2,
      faseY: r() * Math.PI * 2,
    })),
  )
}

export function FundoDoLogin() {
  const raiz = useRef<HTMLDivElement>(null)
  const camadas = useRef<(HTMLDivElement | null)[]>([])
  // O céu é sorteado UMA vez e sobrevive a todo render do formulário.
  const estrelas = useMemo(montarCeu, [])

  useEffect(() => {
    const el = raiz.current
    if (el == null) return

    // Sem `matchMedia` (jsdom sem polyfill) a cena se move: a ausência da API
    // não é a pessoa pedindo menos movimento. Mesma guarda do `useTelaEstreita`.
    const menosMovimento =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches

    /*
     * MENOS MOVIMENTO NÃO É MOVIMENTO NENHUM, e esta linha é a correção de um
     * erro real: a primeira versão desta tela PARAVA a cena inteira quando a
     * preferência estava ligada, e no Windows ela está ligada muito mais vezes
     * do que se imagina. O "Efeitos de animação" do Windows 11 (Acessibilidade
     * › Efeitos visuais) é um interruptor só, que meia máquina desliga por
     * desempenho — e o Chrome o traduz em `prefers-reduced-motion: reduce`.
     * Resultado: gente que nunca pediu nada recebia uma tela morta.
     *
     * Então o regime `calmo` reduz, em vez de desligar: amplitude pela metade,
     * compasso quase três vezes mais lento, sem a inclinação nem o inchaço das
     * ondas, e SEM NADA QUE RESPONDA AO CURSOR — nem a deriva das camadas nem o
     * arrasto ponto a ponto. Movimento que responde ao gesto de quem olha é
     * justamente o que mais incomoda quem pediu menos movimento. O que sobra é
     * uma respiração lenta, que ninguém sente como animação e todo mundo vê
     * como vida.
     */
    const calmo = menosMovimento
    /** Amplitude e lentidão do regime. No cheio, os números são os de projeto. */
    const amp = calmo ? 0.62 : 1
    const lento = calmo ? 2 : 1

    /** Tudo o que o efeito precisa desligar na saída, montado lá dentro. */
    let desligar: (() => void) | null = null

    const ctx = gsap.context(() => {

      /* ---------------------------------------------------------------- MAR
       * Cada onda tem uma VIAGEM e quatro COMPASSOS.
       *
       * A viagem é o laço: o trilho anda sempre para o mesmo lado, em
       * velocidade constante, e ao completar uma cópia volta ao zero — como o
       * desenho se repete, o instante da volta não se vê (o porquê das duas
       * cópias está no `index.css`, em "O LAÇO DO MAR"). É ela que faz o mar
       * CORRER em vez de balançar no lugar.
       *
       * Os compassos são o que tira a mecânica da viagem: quatro tweens
       * independentes, cada um no seu tempo. Fossem quatro propriedades num
       * tween só, a onda inteira iria e voltaria junto, que é exatamente o
       * movimento que não existe no mar.
       *
       * `.progress(...)` no fim é o que impede as quatro camadas de nascerem
       * alinhadas: cada tween começa num ponto diferente do próprio ciclo, e a
       * cena já abre com o mar no meio de um movimento.
       */
      gsap.utils.toArray<HTMLElement>('.lg-onda').forEach((onda, i) => {
        /*
         * A VIAGEM, em segundos por cópia. Da mais funda para a da frente, e
         * a ordem importa: a onda de perto passa mais rápido que a de longe,
         * que é a mesma paralaxe das três camadas do céu. Invertido, o mar
         * fica plano.
         *
         * `ease: 'none'` porque qualquer outra curva acelera e freia DENTRO do
         * ciclo, e aí a emenda do laço aparece como um solavanco.
         */
        const trilho = onda.querySelector('.lg-onda-trilho')
        if (trilho != null) {
          gsap.to(trilho, {
            xPercent: -50,
            duration: [30, 24, 18, 13][i] * lento,
            ease: 'none',
            repeat: -1,
          })
        }

        /**
         * Um compasso = um tween. `dur` é FUNÇÃO, e não número: com
         * `repeatRefresh`, o GSAP a chama de novo a cada ciclo, então muda
         * junto com o destino — uma onda que fosse sempre à mesma velocidade,
         * ainda que para lugares diferentes, continuaria batendo ponto.
         *
         * `fase` desloca o início dentro do próprio ciclo: sem ela as quatro
         * camadas nasceriam alinhadas e a cena abriria com o mar reto.
         */
        const compasso = (alvo: gsap.TweenVars, min: number, max: number, fase: number) =>
          gsap
            .to(onda, {
              ...alvo,
              duration: () => gsap.utils.random(min, max),
              ease: 'sine.inOut',
              repeat: -1,
              yoyo: true,
              // O destino é sorteado DE NOVO a cada ciclo. É esta linha que
              // tira o laço da animação.
              repeatRefresh: true,
            })
            .progress((i * 0.23 + fase) % 1)

        // O bamboleio é em % da MOLDURA, que tem o dobro da largura da onda:
        // 1,75% aqui é o mesmo tanto de pixel que 3,5% valia antes do trilho.
        compasso({ xPercent: `random(${-1.75 * amp}, ${1.75 * amp})` }, 5 * lento, 9 * lento, 0)
        compasso({ y: `random(${-22 * amp}, ${22 * amp})` }, 4 * lento, 7 * lento, 0.37)
        // A inclinação e o inchaço são o que dá peso de água à onda — e são
        // também o que mais se nota. Ficam fora do regime calmo.
        if (!calmo) {
          compasso({ rotation: 'random(-2, 2)' }, 7, 11, 0.61)
          compasso({ scaleY: 'random(0.94, 1.08)' }, 5, 8, 0.84)
        }
      })

      /* ------------------------------------------------------------- CÉU
       * Um tween por estrela, e cada um COMEÇADO NUM PONTO DIFERENTE DO
       * PRÓPRIO CICLO (`.progress(e.brilho)`). É esse deslocamento de fase que
       * faz o céu cintilar alternadamente: a qualquer instante metade das
       * estrelas está acendendo e a outra metade apagando. Com todas partindo
       * de zero, as 92 respiram juntas — e 92 pontos respirando juntos é um
       * fade da tela inteira, não um céu.
       *
       * O `repeatRefresh` faz cada ciclo ir a um brilho diferente, e o
       * `duration` em função sorteia também a duração: duas vizinhas que
       * comecem defasadas mas com o mesmo compasso voltam a se alinhar em meio
       * minuto.
       *
       * Só `opacity`: é a única propriedade que o compositor interpola sem
       * repintar, e são 92 pontos na tela ao mesmo tempo.
       */
      estrelas.forEach((camada, i) => {
        const c = CAMADAS[i]
        // No regime calmo o PISO sobe: a estrela passa a respirar entre o meio
        // brilho e o cheio, em vez de acender e apagar.
        const piso = calmo ? c.piso + (c.luz - c.piso) * 0.55 : c.piso
        const spans = gsap.utils.toArray<HTMLElement>(`.lg-ceu-${i + 1} .lg-estrela`)
        spans.forEach((span, j) => {
          gsap
            .to(span, {
              opacity: `random(${piso}, ${c.luz})`,
              duration: () => gsap.utils.random(1.3 * lento, 3.4 * lento),
              ease: 'sine.inOut',
              repeat: -1,
              yoyo: true,
              repeatRefresh: true,
            })
            .progress(camada[j].brilho)
        })
      })

      if (calmo) return

      /* ------------------------------------------------- A DERIVA DAS CAMADAS
       * `quickTo` é o jeito do GSAP de perseguir um valor que muda a toda
       * hora: ele guarda um tween só por propriedade e troca o destino, em vez
       * de criar um tween novo a cada `pointermove` — que, num mousemove, é
       * criar dezenas por segundo. São três elementos, e é daqui que vem a
       * profundidade do céu.
       */
      const segue = camadas.current.map((camada, i) =>
        camada == null
          ? null
          : {
              x: gsap.quickTo(camada, 'x', { duration: 1.1, ease: 'power3.out' }),
              y: gsap.quickTo(camada, 'y', { duration: 1.1, ease: 'power3.out' }),
              fator: CAMADAS[i].fator,
            },
      )

      /* --------------------------------------------- O ARRASTO PONTO A PONTO
       * A conta está em `lib/arrastoDasEstrelas`; o que fica aqui é a ligação
       * com o DOM, e ela tem três cuidados que valem a leitura:
       *
       * 1. A POSIÇÃO DE REPOUSO DE CADA PONTO É MEDIDA UMA VEZ, em pixels, e
       *    refeita só no `resize`. Ler `getBoundingClientRect()` dos 92 spans
       *    por quadro é pedir ao navegador para recalcular o layout 92 vezes a
       *    cada 16ms — o jeito clássico de transformar animação de compositor
       *    em animação de thread principal.
       * 2. QUEM ESCREVE É `quickSetter`, e não um tween por ponto. Ele é um
       *    setter direto, sem nada em volta: 92 pontos × 2 eixos é a conta mais
       *    barata possível de escrever no DOM a 60 Hz. De quebra, cada estrela
       *    continua com UM tween só (o do brilho) — tween novo por quadro
       *    entupiria a linha do tempo do GSAP.
       * 3. O LAÇO DORME. Chegou tudo ao equilíbrio, o ticker sai; o próximo
       *    `pointermove` o traz de volta. Tela de login fica aberta por minutos
       *    na máquina da recepção, e queimar um quadro para escrever 184 zeros
       *    é bateria gasta à toa.
       */
      const spans = gsap.utils.toArray<HTMLElement>('.lg-estrela')
      // A ordem do `querySelectorAll` é a ordem do DOM, que é a ordem em que o
      // JSX monta as camadas: por isso o `flatMap` casa índice a índice.
      const plano = estrelas.flatMap((camada, i) => camada.map((e) => ({ ...e, camada: i })))

      const escreve = spans.map((s) => ({
        x: gsap.quickSetter(s, 'x', 'px'),
        y: gsap.quickSetter(s, 'y', 'px'),
      }))

      const pontos: PontoArrastado[] = plano.map((e) => ({
        baseX: 0,
        baseY: 0,
        x: 0,
        y: 0,
        arrastoX: 0,
        arrastoY: 0,
        vx: 0,
        vy: 0,
        puxao: CAMADAS[e.camada].puxao * e.peso,
        rigidez: CAMADAS[e.camada].rigidez,
        orbita: CAMADAS[e.camada].orbita * e.peso,
        giroX: e.giroX,
        giroY: e.giroY,
        faseX: e.faseX,
        faseY: e.faseY,
      }))

      /**
       * Recoloca cada ponto no seu lugar de descanso, em pixels da JANELA —
       * que é a régua em que o `clientX` do cursor já vem.
       *
       * A medida sai da CAMADA, e não da moldura: é sobre a camada que o
       * `left: x%` de cada span foi escrito, e ela é maior que a moldura nos
       * quatro lados (o `inset: -48px` do CSS). Medir a camada em vez de
       * repetir aqui o 48 é o que impede este arquivo de sair de sincronia com
       * a folha de estilo — e um erro desses não aparece como bug, aparece como
       * um arrasto que acontece sempre um pouco ao lado do cursor.
       */
      const remedir = () => {
        // TRÊS leituras de layout, e não 92: `getBoundingClientRect()` força o
        // navegador a recalcular o layout, e as estrelas de uma camada
        // compartilham o mesmo retângulo. Sem layout (jsdom) ele vem zerado, e
        // a janela é a melhor aproximação que existe — sem ela as 92 nasceriam
        // empilhadas no canto superior esquerdo.
        const medidas = camadas.current.map((camada) => {
          const r = (camada ?? el).getBoundingClientRect()
          return {
            esq: r.left,
            topo: r.top,
            larg: r.width || window.innerWidth,
            alt: r.height || window.innerHeight,
          }
        })
        plano.forEach((e, i) => {
          const m = medidas[e.camada]
          pontos[i].baseX = m.esq + (e.x / 100) * m.larg
          pontos[i].baseY = m.topo + (e.y / 100) * m.alt
        })
      }
      remedir()

      const cursor = cursorParado()
      const inicio = gsap.ticker.time

      /*
       * O LAÇO NÃO DORME, e isso é de propósito: a deriva precisa de todo
       * quadro. O custo real é menor do que parece — as ~300 animações do mar
       * e do cintilar já mantêm o ticker do GSAP rodando a todo instante, e o
       * que se acrescenta aqui são 92 senos e 184 escritas de `transform`, bem
       * abaixo de um décimo de milissegundo por quadro.
       */
      const quadro = () => {
        // `deltaRatio()` é 1 a 60 Hz e 0,5 a 120 Hz. O teto de 3 evita que a
        // volta de uma aba em segundo plano (delta de segundos) arremesse o céu
        // inteiro num quadro só.
        avancarCampo(
          pontos,
          cursor,
          Math.min(gsap.ticker.deltaRatio(), 3),
          gsap.ticker.time - inicio,
        )
        for (let i = 0; i < pontos.length; i++) {
          escreve[i].x(pontos[i].x)
          escreve[i].y(pontos[i].y)
        }
      }
      gsap.ticker.add(quadro)

      const aoMover = (e: PointerEvent) => {
        // -1 a 1 nos dois eixos, com o zero no centro da tela. O céu vai PARA O
        // MESMO LADO do cursor: é arrasto, e não paralaxe invertida de jogo.
        const nx = (e.clientX / window.innerWidth) * 2 - 1
        const ny = (e.clientY / window.innerHeight) * 2 - 1
        for (const s of segue) {
          if (s == null) continue
          s.x(nx * s.fator)
          s.y(ny * s.fator)
        }
        // Em pixels da janela, a mesma régua das posições de repouso.
        moverCursor(cursor, e.clientX, e.clientY)
      }

      /** Ponteiro fora da janela: o campo solta os pontos e eles voltam. */
      const aoSair = () => {
        cursor.dentro = false
        cursor.vx = 0
        cursor.vy = 0
      }

      window.addEventListener('pointermove', aoMover, { passive: true })
      // O `pointerleave` do documento é a saída da janela; o `blur` cobre o
      // alt-tab, em que não chega evento de ponteiro nenhum.
      document.addEventListener('pointerleave', aoSair)
      window.addEventListener('blur', aoSair)
      window.addEventListener('resize', remedir)

      desligar = () => {
        window.removeEventListener('pointermove', aoMover)
        document.removeEventListener('pointerleave', aoSair)
        window.removeEventListener('blur', aoSair)
        window.removeEventListener('resize', remedir)
        gsap.ticker.remove(quadro)
        // O `quickSetter` escreve FORA da linha do tempo do GSAP: não é tween,
        // então o `revert()` não sabe dele e o `transform` ficaria na folha.
        gsap.set(spans, { clearProps: 'transform' })
      }
    }, el)

    return () => {
      desligar?.()
      // Mata os ~300 tweens de uma vez e devolve os elementos ao estado em que
      // o CSS os deixou.
      ctx.revert()
    }
  }, [estrelas])

  return (
    <div className="lg-fundo" aria-hidden="true" ref={raiz}>
      {estrelas.map((camada, i) => (
        <div
          key={i}
          className={`lg-ceu lg-ceu-${i + 1}`}
          ref={(node) => {
            camadas.current[i] = node
          }}
        >
          {camada.map((e, j) => (
            <span
              key={j}
              className="lg-estrela"
              style={{
                left: `${e.x.toFixed(3)}%`,
                top: `${e.y.toFixed(3)}%`,
                width: e.tam,
                height: e.tam,
              }}
            />
          ))}
        </div>
      ))}

      {/*
        Da mais funda para a da frente. Cada uma é um trilho com DUAS cópias do
        mesmo desenho: é o que deixa a viagem dar a volta sem emenda visível
        (ver "O LAÇO DO MAR", no `index.css`).
      */}
      {[4, 3, 2, 1].map((n) => (
        <div key={n} className={`lg-onda lg-onda-${n}`}>
          <div className="lg-onda-trilho">
            <span className="lg-onda-corpo" />
            <span className="lg-onda-corpo" />
          </div>
        </div>
      ))}
      <NeveDoLogin />
    </div>
  )
}
