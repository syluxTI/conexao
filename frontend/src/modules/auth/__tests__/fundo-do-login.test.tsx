import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, waitFor } from '@testing-library/react'
import gsap from 'gsap'
import { FundoDoLogin } from '../components/FundoDoLogin'

/**
 * O CENÁRIO DA TELA DE LOGIN — o céu que se arrasta com o cursor e o mar.
 *
 * O que se testa aqui não é a beleza, é o que quebra sem ninguém ver: um céu
 * que se re-sorteia a cada render (as estrelas saltariam de lugar a cada tecla
 * digitada na senha), trezentos tweens que continuam vivos depois de a tela
 * sair, e o respeito ao "menos movimento" do sistema — que com o GSAP deixou de
 * ser uma `@media` e passou a ser decisão de JavaScript. A aparência é CSS e se
 * confere com os olhos; estas quatro coisas, não.
 */

/** O cursor, num ponto da tela. jsdom não implementa `PointerEvent`. */
function mover(x: number, y: number) {
  window.dispatchEvent(new MouseEvent('pointermove', { clientX: x, clientY: y }))
}

/**
 * Uma varredura do mouse pelo meio da tela, da esquerda para a direita.
 *
 * O arrasto das estrelas responde à VELOCIDADE do cursor, e velocidade precisa
 * de dois pontos: um `pointermove` solto não arrasta nada, de propósito (ver
 * `arrastoDasEstrelas`). Por isso o teste varre, em vez de teletransportar.
 */
function varrer() {
  for (let x = 120; x <= 900; x += 60) mover(x, 300)
}

/**
 * Espera alguns quadros DE VERDADE.
 *
 * O arrasto ponto a ponto escreve no `gsap.ticker`, que roda em
 * `requestAnimationFrame`: `await Promise.resolve()` passa antes do primeiro
 * quadro e afirmaria que nada se moveu mesmo numa cena que se move.
 */
function quadros(n = 4) {
  return new Promise<void>((pronto) => {
    let i = 0
    const passo = () => (++i >= n ? pronto() : requestAnimationFrame(passo))
    requestAnimationFrame(passo)
  })
}

/** Os deslocamentos que o GSAP escreveu nas estrelas, em px. */
function deslocamentosDasEstrelas(container: HTMLElement): number[] {
  return [...container.querySelectorAll('.lg-estrela')].map(deslocamento)
}

/** O deslocamento horizontal que o GSAP escreveu na camada, em pixels. */
function deslocamento(el: Element): number {
  const m = /translate3?d?\((-?[\d.]+)px/.exec((el as HTMLElement).style.transform)
  return m == null ? 0 : Number(m[1])
}

function pediuMenosMovimento(sim: boolean) {
  vi.stubGlobal('matchMedia', (consulta: string) => ({
    matches: sim,
    media: consulta,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }))
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('o fundo da tela de login', () => {
  it('é cenário: não entra na árvore acessível', () => {
    // Noventa e duas estrelas e quatro ondas anunciadas por leitor de tela
    // seriam noventa e seis elementos entre a pessoa e o campo de senha.
    const { container } = render(<FundoDoLogin />)
    const fundo = container.querySelector('.lg-fundo')
    expect(fundo).not.toBeNull()
    expect(fundo).toHaveAttribute('aria-hidden', 'true')
    expect(container.textContent).toBe('')
  })

  it('desenha as três camadas de céu e as quatro de mar', () => {
    const { container } = render(<FundoDoLogin />)
    expect(container.querySelectorAll('.lg-ceu')).toHaveLength(3)
    expect(container.querySelectorAll('.lg-estrela')).toHaveLength(92)
    expect(container.querySelectorAll('.lg-onda')).toHaveLength(4)
    // Duas cópias por onda: é o que permite o laço dar a volta sem emenda.
    expect(container.querySelectorAll('.lg-onda-trilho')).toHaveLength(4)
    expect(container.querySelectorAll('.lg-onda-corpo')).toHaveLength(8)
  })

  it('faz o mar correr em laço contínuo, e não em vai-e-volta', () => {
    /*
     * O vai-e-volta (`yoyo`) é o compasso da onda; a VIAGEM é outra coisa, e
     * ela não pode voltar: mar que recua é maré, não onda. O laço só não dá
     * salto porque o trilho anda exatamente UMA das duas cópias por volta —
     * no instante em que ele zera, a segunda cópia está onde a primeira
     * estava. Se alguém trocar o `-50` por outro número, ou tirar uma cópia,
     * o salto volta, e é esse acidente que este teste pega.
     */
    const { container } = render(<FundoDoLogin />)
    const trilho = container.querySelector('.lg-onda-1 .lg-onda-trilho')
    const viagem = gsap.getTweensOf(trilho)
    expect(viagem).toHaveLength(1)
    expect(viagem[0].vars.xPercent).toBe(-50)
    expect(viagem[0].vars.yoyo).toBeFalsy()
    expect(viagem[0].repeat()).toBe(-1)
    // Velocidade constante: qualquer curva acelera e freia dentro do ciclo, e
    // aí a emenda aparece como solavanco.
    expect(viagem[0].vars.ease).toBe('none')
  })

  it('passa a onda de perto mais rápido que a de longe', () => {
    // A mesma paralaxe das três camadas do céu, agora no mar: é a diferença
    // de velocidade entre os quatro planos que dá fundo à cena.
    const { container } = render(<FundoDoLogin />)
    const volta = (n: number) =>
      gsap.getTweensOf(container.querySelector(`.lg-onda-${n} .lg-onda-trilho`))[0].duration()
    expect(volta(1)).toBeLessThan(volta(2))
    expect(volta(2)).toBeLessThan(volta(3))
    expect(volta(3)).toBeLessThan(volta(4))
  })

  it('mantém o mesmo céu quando a tela renderiza de novo', () => {
    // O formulário re-renderiza a cada tecla digitada. Céu sorteado no render é
    // céu que salta de lugar enquanto a pessoa escreve a senha.
    const { container, rerender } = render(<FundoDoLogin />)
    const antes = [...container.querySelectorAll('.lg-estrela')].map(
      (e) => (e as HTMLElement).style.left,
    )
    rerender(<FundoDoLogin />)
    const depois = [...container.querySelectorAll('.lg-estrela')].map(
      (e) => (e as HTMLElement).style.left,
    )
    expect(depois).toEqual(antes)
  })

  it('dá a cada onda os quatro compassos e a cada estrela o seu cintilar', () => {
    // Quatro tweens por onda, e não um com quatro propriedades: num tween só a
    // onda inteira iria e voltaria junto, que é o movimento que o mar não tem.
    const { container } = render(<FundoDoLogin />)
    expect(gsap.getTweensOf(container.querySelector('.lg-onda-1'))).toHaveLength(4)
    expect(gsap.getTweensOf(container.querySelector('.lg-onda-4'))).toHaveLength(4)
    expect(gsap.getTweensOf(container.querySelector('.lg-estrela'))).toHaveLength(1)
  })

  it('faz as estrelas cintilarem alternadamente, e não a tela inteira junto', () => {
    /*
     * 92 estrelas no mesmo ponto do ciclo não são um céu: são a tela inteira
     * clareando e escurecendo junto, que o olho lê como um fade. A alternância
     * é cada tween COMEÇAR num ponto diferente do próprio ciclo, e é isso que
     * se mede aqui — pelo brilho de cada estrela no primeiro quadro.
     */
    const { container } = render(<FundoDoLogin />)
    const brilhos = [...container.querySelectorAll('.lg-estrela')].map((e) =>
      Number((e as HTMLElement).style.opacity || '0'),
    )
    // Vizinhas em turnos opostos: uma acendendo enquanto a outra apaga.
    expect(new Set(brilhos.map((o) => o.toFixed(2))).size).toBeGreaterThan(20)
    expect(Math.max(...brilhos) - Math.min(...brilhos)).toBeGreaterThan(0.3)
  })

  it('arrasta o céu para o lado do cursor, e cada camada anda mais que a de trás', async () => {
    const { container } = render(<FundoDoLogin />)
    const camadas = [...container.querySelectorAll('.lg-ceu')]

    // Cursor na ponta direita: o céu vai PARA a direita, porque é arrasto.
    mover(window.innerWidth, window.innerHeight / 2)

    await waitFor(() => {
      expect(deslocamento(camadas[0])).toBeGreaterThan(0)
    })
    const [fundo, meio, frente] = camadas.map(deslocamento)
    // A profundidade é exatamente isto: a camada de trás anda menos.
    expect(meio).toBeGreaterThan(fundo)
    expect(frente).toBeGreaterThan(meio)
  })

  it('arrasta cada ponto por conta própria, e não só o plano inteiro', async () => {
    /*
     * A deriva das camadas move os 92 pontos pela MESMA distância, na mesma
     * direção e no mesmo instante — o olho lê isso como um adesivo sendo
     * puxado. O arrasto ponto a ponto é o que põe vida em cima: quem passou
     * perto do cursor é levado junto, quem estava longe nem soube.
     *
     * Este teste cobre só a LIGAÇÃO com o DOM (o ticker roda, o `quickSetter`
     * escreve, as medidas batem). A conta em si está medida em
     * `arrasto-das-estrelas.test.ts`, onde o quadro é um argumento e não um
     * `requestAnimationFrame`.
     */
    const { container } = render(<FundoDoLogin />)
    varrer()

    // Dezenas de pixels é arrasto; o passeio que toda estrela faz sozinha não
    // passa de uns poucos, então o limiar separa um do outro sem ambiguidade.
    await waitFor(() => {
      expect(Math.max(...deslocamentosDasEstrelas(container).map(Math.abs))).toBeGreaterThan(10)
    })

    const deslocados = deslocamentosDasEstrelas(container)
    // Se todos fossem iguais, isto aqui seria a deriva da camada com outro
    // nome — e a deriva nem escreve no span, escreve no `.lg-ceu`.
    expect(new Set(deslocados).size).toBeGreaterThan(1)
    // E quem estava longe do rastro não foi levado: segue no seu passeio.
    expect(deslocados.some((d) => Math.abs(d) < 1)).toBe(true)
  })

  it('devolve os pontos ao lugar quando o ponteiro deixa a janela', async () => {
    // Ponteiro fora da janela não é ponteiro parado em cima do céu. Sem isto
    // o céu ficaria torto até alguém voltar a mexer o mouse — e numa tela de
    // login é comum sair pela barra de tarefas e não voltar mais.
    const { container } = render(<FundoDoLogin />)
    varrer()
    await waitFor(() => {
      expect(deslocamentosDasEstrelas(container).some((d) => d !== 0)).toBe(true)
    })

    document.dispatchEvent(new MouseEvent('pointerleave'))
    /*
     * O repouso aqui NÃO É ZERO: cada estrela continua no seu passeio lento, e
     * exigir zero seria exigir um céu morto. O que tem de sumir é o arrasto —
     * dezenas de pixels —, deixando só a órbita, que no máximo é 3,6px vezes o
     * peso da estrela.
     *
     * E a volta é uma MOLA, não um corte: leva uns cem quadros, e o padrão de
     * 1s do `waitFor` acusaria falha no meio do movimento.
     */
    await waitFor(
      () => {
        const maior = Math.max(...deslocamentosDasEstrelas(container).map(Math.abs))
        expect(maior).toBeLessThan(5)
      },
      { timeout: 6000 },
    )
  })

  it('acalma a cena para quem pediu menos movimento, em vez de pará-la', async () => {
    /*
     * ESTA É A REGRA QUE A PRIMEIRA VERSÃO ERRAVA, e o erro era caro: ela
     * PARAVA tudo, e no Windows o "Efeitos de animação" é um interruptor só,
     * que muita gente desliga por desempenho sem nunca ter pedido nada. O
     * resultado era uma tela de login morta para metade das máquinas.
     *
     * O regime calmo mantém a respiração e corta o que incomoda: a onda fica
     * com os dois compassos de deslocamento e perde a inclinação e o inchaço,
     * e o céu não é mais arrastado pelo cursor — movimento que responde ao
     * gesto de quem olha é o que mais incomoda quem pediu menos movimento.
     */
    pediuMenosMovimento(true)
    const { container } = render(<FundoDoLogin />)
    expect(gsap.getTweensOf(container.querySelector('.lg-onda-1'))).toHaveLength(2)
    expect(gsap.getTweensOf(container.querySelector('.lg-estrela'))).toHaveLength(1)

    // E o cursor não arrasta mais nada: nem o plano, nem ponto nenhum.
    varrer()
    await quadros()
    expect((container.querySelectorAll('.lg-ceu')[2] as HTMLElement).style.transform).toBe('')
    expect(deslocamentosDasEstrelas(container).every((d) => d === 0)).toBe(true)
  })

  it('mata os tweens e solta o cursor ao sair da tela', async () => {
    // Trezentos tweens vivos depois do login é vazamento que só aparece como
    // lentidão três telas adiante — e é o que o `gsap.context` existe para
    // evitar.
    const { container, unmount } = render(<FundoDoLogin />)
    const onda = container.querySelector('.lg-onda-1')
    const frente = container.querySelectorAll('.lg-ceu')[2] as HTMLElement
    const estrelas = [...container.querySelectorAll('.lg-estrela')] as HTMLElement[]
    expect(gsap.getTweensOf(onda).length).toBeGreaterThan(0)

    unmount()
    expect(gsap.getTweensOf(onda)).toHaveLength(0)

    varrer()
    await quadros()
    expect(frente.style.transform).toBe('')
    // O `quickSetter` do arrasto escreve fora da linha do tempo do GSAP: o
    // `revert()` não sabe dele, e sem a limpeza explícita o `transform` fica.
    expect(estrelas.every((e) => e.style.transform === '')).toBe(true)
  })
})
