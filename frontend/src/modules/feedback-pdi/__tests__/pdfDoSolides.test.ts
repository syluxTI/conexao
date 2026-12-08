import { describe, expect, it } from 'vitest'
import { podeAbrirRelatorioSolides } from '../lib'

/**
 * QUEM ABRE O PDF DO LAUDO DO SÓLIDES.
 *
 * O laudo é dado sensível (perfil comportamental — LGPD art. 11), então cada
 * nome nesta lista é uma decisão, não uma conveniência. A régua aqui tem de ser
 * a MESMA que `arquivoSolidesSignedUrl` revalida no servidor: se ela afrouxar
 * só aqui, o botão aparece e o clique morre num 403; se afrouxar só lá, o
 * acesso existe sem ninguém ver.
 *
 * A mudança que estes testes fixam: o LÍDER passa a abrir o laudo DOS PRÓPRIOS
 * LIDERADOS — e só deles.
 */

const EU = 'u-eu'
const MEU_LIDERADO = 'u-liderado'
const DE_OUTRO_TIME = 'u-outro'

describe('o dono', () => {
  it('abre o próprio laudo, em qualquer papel', () => {
    expect(podeAbrirRelatorioSolides('colaborador', EU, EU, null)).toBe(true)
  })
})

describe('o líder', () => {
  it('abre o laudo de quem ele lidera direto', () => {
    expect(podeAbrirRelatorioSolides('lider', EU, MEU_LIDERADO, EU)).toBe(true)
  })

  it('NÃO abre o de quem não é liderado dele', () => {
    // O laudo de outro time excede a finalidade — é o limite que sobra da
    // decisão anterior, que tirava o líder inteiro.
    expect(podeAbrirRelatorioSolides('lider', EU, DE_OUTRO_TIME, 'u-outro-lider')).toBe(false)
  })

  it('NÃO abre o de quem não tem gestor nenhum', () => {
    expect(podeAbrirRelatorioSolides('lider', EU, DE_OUTRO_TIME, null)).toBe(false)
  })

  it('abre o de quem é da squad que ele lidera, mesmo sem gestor na ficha (0098)', () => {
    expect(podeAbrirRelatorioSolides('lider', EU, MEU_LIDERADO, null, true)).toBe(true)
  })

  it('ser da squad não basta para quem não é líder', () => {
    expect(podeAbrirRelatorioSolides('colaborador', EU, MEU_LIDERADO, null, true)).toBe(false)
  })
})

describe('quem não lidera', () => {
  it('o colaborador não abre o laudo de colega, nem do mesmo time', () => {
    expect(podeAbrirRelatorioSolides('colaborador', EU, DE_OUTRO_TIME, EU)).toBe(false)
  })
})

describe('RH e C-Level', () => {
  it('abrem qualquer laudo — é a régua que já existia', () => {
    expect(podeAbrirRelatorioSolides('rh', EU, DE_OUTRO_TIME, null)).toBe(true)
    expect(podeAbrirRelatorioSolides('cfo', EU, DE_OUTRO_TIME, null)).toBe(true)
  })
})

describe('bordas', () => {
  it('sem dono não há o que abrir', () => {
    // `donoId === ''` é o estado do select antes de escolher alguém.
    expect(podeAbrirRelatorioSolides('rh', EU, '', null)).toBe(false)
    expect(podeAbrirRelatorioSolides('lider', EU, '', EU)).toBe(false)
  })

  it('sem papel definido, ninguém abre nada de ninguém', () => {
    expect(podeAbrirRelatorioSolides(null, EU, DE_OUTRO_TIME, EU)).toBe(false)
  })

  it('o gestor do dono ser eu não basta se eu não for líder', () => {
    // Defesa de profundidade: um `gestor_id` errado no cadastro não deve virar
    // acesso a laudo. Os dois lados têm de bater.
    expect(podeAbrirRelatorioSolides('colaborador', EU, MEU_LIDERADO, EU)).toBe(false)
  })
})
