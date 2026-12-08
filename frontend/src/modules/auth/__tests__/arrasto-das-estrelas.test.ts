import { describe, expect, it } from 'vitest'
import {
  avancarCampo,
  cursorParado,
  moverCursor,
  type Cursor,
  type PontoArrastado,
} from '../lib/arrastoDasEstrelas'

/**
 * A FÍSICA DO CÉU DA TELA DE LOGIN, medida em números.
 *
 * Esta é a parte que não se confere com os olhos: "ficou fluido" é opinião,
 * mas "o ponto foi para o lado em que o cursor passou", "o ponto do fundo anda
 * menos que o da frente" e "o arrasto volta a zero quando o cursor some" ou
 * valem ou não valem. Se ficou bonito segue sendo trabalho de olho; que o
 * movimento é o que se projetou, é daqui.
 *
 * Testar aqui, e não no componente, é o motivo de a conta morar num módulo
 * separado: no componente ela só existe dentro de um `requestAnimationFrame` e
 * só se pode perguntar a ela por `style.transform`, com o relógio real no
 * meio. Aqui o quadro e o relógio são argumentos de função.
 *
 * DUAS COISAS SE SOMAM NO DESLOCAMENTO, e os testes as separam: `arrastoX/Y` é
 * o que o cursor fez (e a mola devolve a zero), e `x/y` é o que vai para a
 * tela — o arrasto mais o passeio que o ponto faz sozinho.
 *
 * O QUE SE MEDE NO ARRASTO É O PICO DO GESTO, e não onde o ponto parou: a mola
 * devolve tudo, é esse o desenho, então medir no fim da varredura é medir o
 * repouso e concluir que nada aconteceu.
 */

/** Um ponto no meio da moldura, com a resposta cheia da camada da frente. */
function ponto(extra: Partial<PontoArrastado> = {}): PontoArrastado {
  return {
    baseX: 500,
    baseY: 300,
    x: 0,
    y: 0,
    arrastoX: 0,
    arrastoY: 0,
    vx: 0,
    vy: 0,
    puxao: 1,
    rigidez: 0.1,
    // Sem passeio, por padrão: cada teste liga o que vai medir.
    orbita: 0,
    giroX: 0.2,
    giroY: 0.17,
    faseX: 0,
    faseY: 1,
    ...extra,
  }
}

/**
 * O cursor varrendo a tela da esquerda para a direita, `px` por quadro, na
 * altura `y` — um gesto de mouse comum, e não um teletransporte.
 *
 * Devolve, para cada ponto, o maior arrasto que ele chegou a ter.
 */
function varrer(
  pontos: PontoArrastado[],
  cursor: Cursor,
  { de = 200, ate = 800, y = 340, px = 18 } = {},
): { x: number; y: number }[] {
  const pico = pontos.map(() => ({ x: 0, y: 0 }))
  let t = 0
  for (let cx = de; cx <= ate; cx += px) {
    moverCursor(cursor, cx, y)
    avancarCampo(pontos, cursor, 1, (t += 1 / 60))
    pontos.forEach((p, i) => {
      if (Math.abs(p.arrastoX) > Math.abs(pico[i].x)) pico[i].x = p.arrastoX
      if (Math.abs(p.arrastoY) > Math.abs(pico[i].y)) pico[i].y = p.arrastoY
    })
  }
  return pico
}

/** Roda `n` quadros de 60 Hz a partir do segundo `t0`. */
function quadros(pontos: PontoArrastado[], cursor: Cursor, n: number, t0 = 0): void {
  for (let i = 0; i < n; i++) avancarCampo(pontos, cursor, 1, t0 + i / 60)
}

describe('o arrasto das estrelas', () => {
  it('leva o ponto para o lado em que o cursor passou', () => {
    // "Arrastar" é isto: o ponto vai ATRÁS DO GESTO. Cursor varrendo para a
    // direita leva o ponto para a direita, e não para onde o cursor parou.
    const p = ponto()
    const [pico] = varrer([p], cursorParado())
    expect(pico.x).toBeGreaterThan(8)
  })

  it('não mexe no ponto que está longe do cursor', () => {
    // Fora do raio de influência não há conta nenhuma: o céu do outro canto
    // da tela não pode tremer porque alguém mexeu o mouse aqui.
    const p = ponto({ baseX: 1600 })
    const [pico] = varrer([p], cursorParado())
    expect(pico.x).toBe(0)
    expect(pico.y).toBe(0)
    expect(p.arrastoX).toBe(0)
  })

  it('arrasta mais o ponto da frente que o do fundo', () => {
    // É a mesma profundidade da deriva das camadas, agora ponto a ponto: sem
    // essa diferença o céu volta a ser um adesivo sendo puxado.
    const frente = ponto({ puxao: 1.25, rigidez: 0.1 })
    const fundo = ponto({ puxao: 0.5, rigidez: 0.05 })
    const [pf, pfu] = varrer([frente, fundo], cursorParado())
    expect(Math.abs(pf.x)).toBeGreaterThan(Math.abs(pfu.x))
  })

  it('não leva dois pontos vizinhos ao mesmo lugar: cada estrela tem o seu peso', () => {
    // Pontos que partem juntos e voltam juntos são o compasso que denuncia a
    // conta por trás do movimento. O peso por estrela existe só para quebrá-lo.
    const leve = ponto({ puxao: 0.7 })
    const pesado = ponto({ puxao: 1.3 })
    varrer([leve, pesado], cursorParado())
    expect(leve.arrastoX).not.toBeCloseTo(pesado.arrastoX, 2)
  })

  it('curva a trajetória em vez de empurrar o ponto em linha reta', () => {
    // O cursor anda só na horizontal. Se o ponto respondesse apenas ao puxão,
    // andaria só na horizontal também, e os 92 pontos virariam um pente. A
    // parcela perpendicular é o que faz o rastro contornar o cursor.
    const p = ponto()
    const [pico] = varrer([p], cursorParado())
    expect(Math.abs(pico.y)).toBeGreaterThan(0.5)
  })

  it('desfaz o arrasto quando o cursor sai da janela', () => {
    // Ponteiro fora da janela não é ponteiro parado em cima do céu: os pontos
    // soltam e voltam para o seu passeio.
    const p = ponto()
    const cursor = cursorParado()
    varrer([p], cursor, { ate: 500 })
    expect(p.arrastoX).not.toBe(0)

    cursor.dentro = false
    quadros([p], cursor, 600)
    expect(p.arrastoX).toBeCloseTo(0, 2)
    expect(p.arrastoY).toBeCloseTo(0, 2)
  })

  it('para de arrastar quando o cursor fica parado', () => {
    // O gesto se apaga sozinho. Sem isso, um mouse esquecido no meio da tela
    // manteria as estrelas de lado para sempre.
    const cursor = cursorParado()
    varrer([ponto()], cursor, { ate: 500 })
    quadros([ponto()], cursor, 60)
    expect(Math.abs(cursor.vx)).toBeLessThan(0.3)
  })

  it('não arremessa o céu no primeiro movimento do mouse', () => {
    // O cursor nasce em (0,0) por convenção. Tratar o salto até o primeiro
    // `pointermove` como gesto mandaria metade do céu para o canto da tela no
    // instante em que a pessoa encosta no mouse.
    const cursor = cursorParado()
    moverCursor(cursor, 700, 400)
    expect(cursor.vx).toBe(0)
    expect(cursor.vy).toBe(0)
    expect(cursor.dentro).toBe(true)

    // Do segundo em diante, sim: aí existe um gesto para medir.
    moverCursor(cursor, 730, 400)
    expect(cursor.vx).toBeGreaterThan(0)
  })
})

describe('o passeio das estrelas', () => {
  it('não deixa o ponto parado, mesmo sem cursor nenhum', () => {
    // Céu que só se mexe quando alguém mexe o mouse é cenário de vitrine: a
    // tela de login fica aberta parada na frente de quem está digitando.
    const p = ponto({ orbita: 3.6 })
    quadros([p], cursorParado(), 240, 3)
    expect(Math.abs(p.x) + Math.abs(p.y)).toBeGreaterThan(0.5)
  })

  it('mantém o passeio dentro da órbita da camada', () => {
    // Sem teto, o passeio competiria com a posição sorteada e o céu
    // desenhado no CSS deixaria de ser o céu que se vê.
    const p = ponto({ orbita: 3.6 })
    let maior = 0
    for (let i = 0; i < 4000; i++) {
      avancarCampo([p], cursorParado(), 1, 3 + i / 60)
      maior = Math.max(maior, Math.abs(p.x), Math.abs(p.y))
    }
    expect(maior).toBeLessThanOrEqual(3.6)
  })

  it('não desenha duas vezes a mesma volta', () => {
    /*
     * A prova de que a figura NÃO FECHA: depois de uma volta inteira do eixo
     * horizontal, o vertical está noutro ponto do ciclo dele — então o ponto
     * passa pelo mesmo x numa altura diferente, e a trajetória nunca se
     * sobrepõe. Com os dois eixos no mesmo período, isto aqui seria uma reta
     * percorrida de ida e volta: um metrônomo.
     */
    const p = ponto({ orbita: 3.6 })
    const cursor = cursorParado()
    const umaVoltaDeX = (2 * Math.PI) / p.giroX

    // Bem depois da rampa de entrada, para comparar duas alturas plenas.
    avancarCampo([p], cursor, 1, 60)
    const antes = p.y
    avancarCampo([p], cursor, 1, 60 + umaVoltaDeX)
    expect(Math.abs(p.y - antes)).toBeGreaterThan(0.3)
  })

  it('entra em rampa, para o céu não pular no primeiro quadro', () => {
    // As fases são sorteadas: sem a rampa, cada estrela nasceria a vários
    // pixels de onde o CSS a desenhou e o céu daria um salto na abertura.
    const p = ponto({ orbita: 3.6, faseX: Math.PI / 2 })
    avancarCampo([p], cursorParado(), 1, 0)
    expect(Math.abs(p.x)).toBeLessThan(0.1)

    avancarCampo([p], cursorParado(), 1, 2)
    expect(Math.abs(p.x)).toBeGreaterThan(1)
  })

  it('soma o passeio ao arrasto, em vez de um anular o outro', () => {
    // O deslocamento que vai para a tela é a soma dos dois. Se o arrasto
    // sobrescrevesse o passeio, a estrela congelaria ao ser tocada pelo
    // cursor — justamente quando ela deveria estar mais viva.
    const p = ponto({ orbita: 3.6 })
    varrer([p], cursorParado(), { ate: 500 })
    expect(p.x).not.toBeCloseTo(p.arrastoX, 3)
  })
})
