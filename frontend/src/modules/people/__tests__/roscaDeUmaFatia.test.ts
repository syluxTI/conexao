import { describe, expect, it } from 'vitest'
import { donutSVG } from '../charts'
import { secaoDesligamentosHtml } from '../lib'
import type { AnaliseDesligamento } from '../lib'

/**
 * A ROSCA DE UMA FATIA SÓ — a pergunta em que todo mundo marcou a mesma opção.
 *
 * O desenho da rosca é um `<path>` com dois arcos: do ângulo inicial ao final
 * pela borda de fora, e de volta pela de dentro. Quando a fatia vale 100%, o
 * ângulo final é o inicial mais 2π — ou seja, O MESMO PONTO. E arco de SVG que
 * começa e termina no mesmo ponto não desenha nada: a especificação manda
 * ignorá-lo, sem erro e sem aviso.
 *
 * O efeito, no relatório: a pergunta em que as entrevistas concordaram sai com
 * o cartão, o título, a legenda e o total no meio — e NENHUM gráfico. Quanto
 * menos entrevistas, mais perguntas assim, que é justamente quando alguém abre
 * o relatório para olhar.
 *
 * O conserto é desenhar um ANEL em vez de uma fatia: aí não há ângulo nenhum
 * para degenerar.
 */

function rosca(valores: number[]): string {
  return donutSVG(valores.map((value, i) => ({ label: `Opção ${i + 1}`, value, color: '#2A4E8C' })))
}

describe('a rosca com uma fatia só', () => {
  it('desenha o anel inteiro, e não um caminho vazio', () => {
    const svg = rosca([7])
    // Anel: círculo traçado, com a espessura da rosca. Sem ele, o SVG sai com
    // o número no meio e mais nada.
    expect(svg).toContain('<circle')
    expect(svg).toContain('fill="none"')
    expect(svg).toContain('stroke="#2A4E8C"')
  })

  it('não deixa escapar um arco que começa e termina no mesmo ponto', () => {
    // É a forma degenerada: `A74 74 0 1 1 78.0 4.0` partindo de `M78.0 4.0`.
    const svg = rosca([7])
    const m = svg.match(/M([\d.]+ [\d.]+) A[\d. ]+1 1 ([\d.]+ [\d.]+)/)
    expect(m == null || m[1] !== m[2]).toBe(true)
  })

  it('continua levando o total ao centro', () => {
    expect(rosca([7])).toContain('>7</text>')
  })

  it('não mexe na rosca de várias fatias', () => {
    const svg = rosca([3, 1])
    expect(svg).toContain('<path')
    expect(svg).not.toContain('<circle')
  })

  it('ignora as opções sem voto antes de decidir que é uma fatia só', () => {
    // Duas opções cadastradas, uma com zero: continua sendo anel.
    const svg = rosca([5, 0])
    expect(svg).toContain('<circle')
  })

  it('mantém o detalhe de pessoas no anel, como na fatia', () => {
    // A rosca de liderança abre o modal de nomes ao clicar; o anel não pode
    // perder o gancho só por ser outro elemento.
    const svg = donutSVG([{ label: 'Líderes', value: 3, pessoas: ['Ana', 'Bia', 'Caio'] }])
    expect(svg).toContain('role="button"')
    expect(svg).toContain('data-pa-grupo="Líderes"')
    expect(svg).toContain('<title>')
  })
})

describe('a entrevista de desligamento no relatório', () => {
  /** Duas entrevistas que concordaram em tudo — o caso real de hoje. */
  const CONCORDES: AnaliseDesligamento = {
    entrevistasPorMes: { '2026-09': 2 },
    respostas: [
      {
        titulo: 'Você recomendaria a empresa?',
        opcoes: ['Sim', 'Não'],
        porMes: { '2026-09': { Sim: 2 } },
      },
      {
        titulo: 'Como avalia a liderança direta?',
        opcoes: ['Ótima', 'Boa', 'Ruim'],
        porMes: { '2026-09': { Boa: 1, Ótima: 1 } },
      },
    ],
    anotacoes: [],
  }

  it('desenha gráfico nas DUAS perguntas, inclusive na unânime', () => {
    // Era aqui que o relatório perdia os gráficos: com poucas entrevistas, a
    // maioria das perguntas tem uma opção só, e todas saíam sem desenho.
    const html = secaoDesligamentosHtml(CONCORDES, '2026-09', 'tudo', true)
    expect(html).toContain('Você recomendaria a empresa?')
    expect(html).toContain('Como avalia a liderança direta?')
    // Um anel (a unânime) e fatias (a dividida).
    expect(html).toContain('<circle')
    expect(html).toContain('<path')
  })
})
