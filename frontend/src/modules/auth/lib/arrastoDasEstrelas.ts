/**
 * O CAMPO DE ARRASTO DAS ESTRELAS — a física, sem DOM nenhum.
 *
 * O céu do login já deslizava inteiro com o cursor (ver `FundoDoLogin`), e
 * isso dá PROFUNDIDADE: três camadas que andam distâncias diferentes. O que
 * isso não dá é VIDA, porque um plano que desliza move os 92 pontos pela mesma
 * distância, na mesma direção, no mesmo instante — o olho lê a imagem como um
 * adesivo sendo puxado, e não como pontos soltos no ar.
 *
 * Aqui cada ponto tem a sua própria conta, e ela soma duas coisas:
 *
 * 1. A DERIVA, que não depende de ninguém: cada ponto vagueia devagar numa
 *    figura de Lissajous, com dois períodos que não fecham entre si — então a
 *    volta nunca se repete e o céu nunca para, mesmo com o mouse parado.
 * 2. O ARRASTO, que é o cursor: o ponto é puxado pelo gesto que passa perto,
 *    contorna o cursor e volta sozinho para a sua deriva, numa mola.
 *
 * Três decisões fazem o arrasto parecer orgânico em vez de mecânico:
 *
 * - O PUXÃO VEM DA VELOCIDADE DO CURSOR, não da posição. Cursor parado no meio
 *   do céu não empurra nada; cursor que varre a tela deixa um rastro de pontos
 *   indo atrás. É o que a palavra "arrastar" descreve, e é também o que o olho
 *   espera de poeira no ar.
 * - A ATRAÇÃO E O REDEMOINHO curvam a trajetória. Só com o puxão, todo ponto
 *   anda na direção exata do cursor e o conjunto vira um pente. O termo
 *   perpendicular (`REDEMOINHO`) faz o ponto contornar o cursor, e é o que
 *   transforma o pente em corrente de água.
 * - CADA PONTO TEM O SEU PESO (sorteado no componente) e cada camada a sua
 *   rigidez. Pontos com molas iguais chegam juntos e voltam juntos, o que é
 *   exatamente o compasso que a cena não pode ter.
 *
 * Por que isto é um módulo separado: física em `requestAnimationFrame` não se
 * testa sem relógio e sem quadro. Aqui ela é uma função pura de (pontos,
 * cursor, passo, tempo) — o teste avança quantos quadros quiser, de graça, e
 * afirma sobre números em vez de sobre `style.transform`. O componente fica só
 * com a ligação com o DOM.
 *
 * Tudo é medido em PIXELS DA JANELA e em QUADROS DE 60 Hz: `passo` é a razão
 * entre o quadro real e o de 60 Hz (o `deltaRatio()` do GSAP), então a cena
 * corre à mesma velocidade em tela de 60, 120 ou 144 Hz.
 */

/** Até onde o cursor é sentido, em px. Além disso o ponto nem é consultado. */
const RAIO = 380
/** Quanto da velocidade do cursor vira deslocamento do ponto. */
const ARRASTO = 1.6
/** O quanto o ponto é chamado PARA o cursor — fecha o grupo em volta dele. */
const ATRACAO = 0.16
/** A parcela perpendicular: é ela que curva o rastro em vez de deixá-lo reto. */
const REDEMOINHO = 0.07
/** Teto do deslocamento, em px. Sem ele, um gesto rápido joga o ponto na borda. */
const TETO = 85
/** Atrito da mola por quadro de 60 Hz: quanto menor, mais seco o retorno. */
const ATRITO = 0.88
/**
 * Memória da velocidade do cursor entre quadros — o rastro que sobra depois de
 * o mouse parar. Em 0,8 o gesto morre junto com o movimento e a cena fica
 * seca; acima de 0,96 o céu continua escorrendo um segundo depois, que lê como
 * travamento.
 */
const INERCIA_DO_CURSOR = 0.93
/**
 * Quanto tempo a deriva leva para entrar, em segundos.
 *
 * As fases são sorteadas, então no primeiro quadro cada ponto já estaria a
 * vários pixels do lugar onde o CSS o desenhou: o céu inteiro daria um pulo no
 * instante em que o JavaScript assume. Entrando em rampa, ele acorda.
 */
const ENTRADA = 1.6

/** Um ponto do céu: onde descansa, para onde vagueia e quanto o cursor o leva. */
export interface PontoArrastado {
  /** Onde o ponto descansa, em px da janela. Só muda ao redimensionar. */
  baseX: number
  baseY: number
  /** O deslocamento final (deriva + arrasto). É isto que vira `transform`. */
  x: number
  y: number
  /** A parcela do cursor, sozinha: é ela que a mola devolve a zero. */
  arrastoX: number
  arrastoY: number
  /** Velocidade do ponto no arrasto, em px por quadro de 60 Hz. */
  vx: number
  vy: number
  /** O quanto este ponto responde ao cursor: camada × sorteio da estrela. */
  puxao: number
  /** Rigidez da mola. Camada da frente puxa mais rápido e volta mais rápido. */
  rigidez: number
  /** Raio da deriva, em px: o tamanho do passeio que o ponto faz sozinho. */
  orbita: number
  /** Velocidade angular de cada eixo da deriva, em radianos por segundo. */
  giroX: number
  giroY: number
  /** Onde cada eixo começa. Sem isto, os 92 pontos vagueariam em formação. */
  faseX: number
  faseY: number
}

/** O cursor como a cena o enxerga: onde está, para onde ia e se ainda está aqui. */
export interface Cursor {
  x: number
  y: number
  /** Velocidade suavizada, em px por quadro de 60 Hz. */
  vx: number
  vy: number
  /** `false` quando o ponteiro saiu da janela: aí os pontos voltam sozinhos. */
  dentro: boolean
}

/** Um cursor que ainda não apareceu: fora da cena e sem velocidade. */
export function cursorParado(): Cursor {
  return { x: 0, y: 0, vx: 0, vy: 0, dentro: false }
}

/**
 * Registra o cursor num ponto novo da janela.
 *
 * A velocidade é SUAVIZADA, e não o salto bruto entre dois eventos: o
 * `pointermove` chega em rajadas irregulares (e em mouse de alta taxa, várias
 * por quadro), e usar o salto cru faz o rastro tremer. A média móvel abaixo é
 * o que dá ao gesto um peso contínuo.
 *
 * O PRIMEIRO movimento não gera velocidade: antes dele o cursor está em (0,0)
 * por convenção, e tratar esse salto como gesto arremessaria metade do céu no
 * instante em que a pessoa encosta no mouse.
 */
export function moverCursor(cursor: Cursor, x: number, y: number): void {
  if (cursor.dentro) {
    cursor.vx = cursor.vx * 0.55 + (x - cursor.x) * 0.45
    cursor.vy = cursor.vy * 0.55 + (y - cursor.y) * 0.45
  }
  cursor.x = x
  cursor.y = y
  cursor.dentro = true
}

/** Queda suave da influência: 1 em cima do cursor, 0 no raio, sem quina. */
function influencia(distancia: number): number {
  if (distancia >= RAIO) return 0
  const t = 1 - distancia / RAIO
  return t * t * (3 - 2 * t)
}

/**
 * Avança a cena um quadro. Muda `pontos` e `cursor` no lugar — são dezenas de
 * objetos por quadro, e alocar cópias a 60 Hz é lixo para o coletor.
 *
 * `passo` é a razão do quadro (1 a 60 Hz) e `tempo` são os segundos desde que
 * a cena abriu — a deriva precisa de relógio, e não de contagem de quadros,
 * para correr igual em qualquer tela.
 */
export function avancarCampo(
  pontos: PontoArrastado[],
  cursor: Cursor,
  passo: number,
  tempo: number,
): void {
  // O gesto se apaga sozinho: parou de mexer o mouse, o rastro morre em cerca
  // de meio segundo e sobra só a atração, que é estática.
  const sobra = Math.pow(INERCIA_DO_CURSOR, passo)
  cursor.vx *= sobra
  cursor.vy *= sobra

  const freio = Math.pow(ATRITO, passo)
  const entrada = Math.min(1, tempo / ENTRADA)

  for (const p of pontos) {
    let alvoX = 0
    let alvoY = 0

    if (cursor.dentro) {
      // A distância é medida de ONDE O PONTO ESTÁ, e não de onde ele descansa:
      // ponto já arrastado para perto do cursor continua sentindo o gesto, que
      // é o que faz o grupo se formar em vez de cada ponto tocar uma vez só.
      const dx = cursor.x - (p.baseX + p.x)
      const dy = cursor.y - (p.baseY + p.y)
      const inf = influencia(Math.hypot(dx, dy))
      if (inf > 0) {
        const forca = inf * p.puxao
        alvoX = (cursor.vx * ARRASTO + dx * ATRACAO - dy * REDEMOINHO) * forca
        alvoY = (cursor.vy * ARRASTO + dy * ATRACAO + dx * REDEMOINHO) * forca
        const m = Math.hypot(alvoX, alvoY)
        if (m > TETO) {
          alvoX = (alvoX / m) * TETO
          alvoY = (alvoY / m) * TETO
        }
      }
    }

    // A mola: o ponto não vai ao alvo, ele é PUXADO na direção dele. É a
    // diferença entre o ponto grudar no cursor e o ponto ir atrás dele.
    p.vx = (p.vx + (alvoX - p.arrastoX) * p.rigidez * passo) * freio
    p.vy = (p.vy + (alvoY - p.arrastoY) * p.rigidez * passo) * freio
    p.arrastoX += p.vx * passo
    p.arrastoY += p.vy * passo

    // A deriva: dois senos de períodos que não fecham entre si. Com um só, o
    // ponto iria e voltaria pela mesma reta, que é relógio, não passeio. O eixo
    // vertical anda menos — céu que sobe e desce tanto quanto anda de lado lê
    // como chuva.
    const vagar = p.orbita * entrada
    p.x = p.arrastoX + Math.sin(tempo * p.giroX + p.faseX) * vagar
    p.y = p.arrastoY + Math.sin(tempo * p.giroY + p.faseY) * vagar * 0.7
  }
}
