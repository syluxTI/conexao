import { describe, expect, it } from 'vitest'
import { TESTE_IDS, TESTS, calcularForced, calcularIe, calcularMbti, totalDeQuestoes } from '../lib'
import type { MbtiLetra, TesteId } from '../lib'

describe('baterias de perguntas dos testes comportamentais', () => {
  it('cada teste tem o número de questões da fonte de referência', () => {
    const esperado: Record<TesteId, number> = { perfil: 25, disc: 40, mbti: 45, ie: 60 }
    TESTE_IDS.forEach((id) => {
      expect(totalDeQuestoes(id), id).toBe(esperado[id])
    })
  })

  it('no perfil e no DISC, cada questão tem exatamente uma opção para cada dimensão', () => {
    ;(['perfil', 'disc'] as const).forEach((id) => {
      const t = TESTS[id]
      t.q.forEach(({ enunciado, opcoes }, i) => {
        expect(enunciado.trim(), `${id} q${i + 1}`).not.toBe('')
        expect(opcoes.map(([, dim]) => dim).sort(), `${id} q${i + 1}`).toEqual([...t.dims].sort())
        opcoes.forEach(([texto]) => expect(texto.trim(), `${id} q${i + 1}`).not.toBe(''))
      })
    })
  })

  it('a pontuação do perfil e do DISC segue a dimensão da opção, não a posição dela na tela', () => {
    ;(['perfil', 'disc'] as const).forEach((id) => {
      const t = TESTS[id]
      t.dims.forEach((dim) => {
        const respostas = t.q.map(({ opcoes }) => opcoes.findIndex(([, d]) => d === dim))
        const res = calcularForced(id, respostas)
        expect(res.top, `${id} ${dim}`).toBe(dim)
        expect(res.vals[dim], `${id} ${dim}`).toBe(100)
      })
    })
  })

  it('no IBC, o focado e determinado é Tubarão e o idealista e visionário é Águia', () => {
    const [primeira] = TESTS.perfil.q
    expect(primeira.opcoes).toContainEqual(['Focado, determinado e persistente', 'Executor'])
    expect(primeira.opcoes).toContainEqual(['Idealista, criativo e visionário', 'Analista'])
  })

  it('toda questão do MBTI opõe as duas letras de uma mesma dicotomia', () => {
    const t = TESTS.mbti
    t.q.forEach(({ enunciado, opcoes }, i) => {
      expect(enunciado.trim(), `q${i + 1}`).not.toBe('')
      expect(opcoes, `q${i + 1}`).toHaveLength(2)
      const [x, y] = opcoes.map(([, letra]) => letra)
      const dicotomia = t.pairs.find(([a, b]) => (x === a && y === b) || (x === b && y === a))
      expect(dicotomia, `q${i + 1}: ${x}/${y}`).toBeDefined()
    })
  })

  it('as quatro dicotomias do MBTI têm questões', () => {
    const t = TESTS.mbti
    const letras = new Set(t.q.flatMap(({ opcoes }) => opcoes.map(([, letra]) => letra)))
    t.pairs.flat().forEach((letra) => expect(letras.has(letra), letra).toBe(true))
  })

  it('escolhendo sempre o mesmo polo, o MBTI dá 100% a ele e monta o tipo', () => {
    const polos: MbtiLetra[] = ['E', 'S', 'T', 'J']
    const respostas = TESTS.mbti.q.map(({ opcoes }) => opcoes.findIndex(([, letra]) => polos.includes(letra)))
    const res = calcularMbti(respostas)
    expect(res.type).toBe('ESTJ')
    polos.forEach((letra) => expect(res.scores[letra], letra).toBe(100))
  })

  it('a IE mede as 15 facetas com quatro afirmações cada', () => {
    const t = TESTS.ie
    expect(t.dims).toHaveLength(15)
    const contagem: Record<string, number> = {}
    t.q.forEach(([, dim]) => {
      expect(t.dims, dim).toContain(dim)
      contagem[dim] = (contagem[dim] ?? 0) + 1
    })
    t.dims.forEach((d) => expect(contagem[d], d).toBe(4))
    t.dims.forEach((d) => expect(t.shorts[d], d).toBeTruthy())
  })

  it('nenhuma afirmação da IE se repete', () => {
    const frases = TESTS.ie.q.map(([texto]) => texto)
    expect(new Set(frases).size).toBe(frases.length)
  })

  it('afirmação invertida da IE conta ao contrário: discordar dela soma na faceta', () => {
    const respostas = TESTS.ie.q.map(([, , invertida]) => (invertida ? 1 : 5))
    const res = calcularIe(respostas)
    TESTS.ie.dims.forEach((d) => expect(res.vals[d], d).toBe(100))
    expect(res.overall).toBe(100)
  })

  it('concordar com todas as afirmações da IE não leva ao teto', () => {
    const res = calcularIe(Array<number>(TESTS.ie.q.length).fill(5))
    expect(res.overall).toBeLessThan(100)
  })
})
