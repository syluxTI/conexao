import { describe, expect, it } from 'vitest'
import { podeAbrirRelatorioSolides, podeImportarRelatorioSolides } from '../lib'

/**
 * Quem mexe no Relatório Comportamental pelo bloco "Diagnóstico Sólides".
 *
 * Duas perguntas diferentes, e é por isso que são duas funções: SUBIR o laudo é
 * ato de RH (a rota é `requireRole('rh')`), enquanto ABRIR o PDF é do dono, de
 * quem administra e do LÍDER DIRETO do dono.
 *
 * O líder continua NÃO subindo laudo — só abrir mudou. E abre o do liderado
 * direto, não o do setor: o recorte fino está em
 * `__tests__/pdfDoSolides.test.ts`, que cobre a régua inteira.
 *
 * O PAPEL QUE ENTRA AQUI É O VERDADEIRO, nunca o da prévia "Ver como": o botão
 * não pode prometer o que o backend recusa.
 */

const EU = 'eu'
const OUTRO = 'outro'

describe('podeImportarRelatorioSolides', () => {
  it('o RH sobe o relatório', () => {
    expect(podeImportarRelatorioSolides('rh')).toBe(true)
  })

  it('o C-Level não sobe — a rota de importação é só do RH', () => {
    expect(podeImportarRelatorioSolides('cfo')).toBe(false)
  })

  it('líder e colaborador não sobem', () => {
    expect(podeImportarRelatorioSolides('lider')).toBe(false)
    expect(podeImportarRelatorioSolides('colaborador')).toBe(false)
  })

  it('sem papel carregado, não', () => {
    expect(podeImportarRelatorioSolides(null)).toBe(false)
  })
})

describe('podeAbrirRelatorioSolides', () => {
  it('a pessoa abre o próprio laudo', () => {
    expect(podeAbrirRelatorioSolides('colaborador', EU, EU, null)).toBe(true)
  })

  it('RH e C-Level abrem o de qualquer um', () => {
    expect(podeAbrirRelatorioSolides('rh', EU, OUTRO, null)).toBe(true)
    expect(podeAbrirRelatorioSolides('cfo', EU, OUTRO, null)).toBe(true)
  })

  it('o líder abre o do liderado DIRETO', () => {
    // Mudou: antes ele ficava de fora até do liderado. Ver o cabeçalho de
    // `podeAbrirRelatorioSolides` para a troca de decisão e o que dela sobrou.
    expect(podeAbrirRelatorioSolides('lider', EU, OUTRO, EU)).toBe(true)
  })

  it('o líder NÃO abre o de quem não lidera', () => {
    expect(podeAbrirRelatorioSolides('lider', EU, OUTRO, 'outro-lider')).toBe(false)
  })

  it('mas o líder abre o dele mesmo', () => {
    expect(podeAbrirRelatorioSolides('lider', EU, EU, null)).toBe(true)
  })

  it('colaborador não abre o dos outros', () => {
    expect(podeAbrirRelatorioSolides('colaborador', EU, OUTRO, null)).toBe(false)
  })

  it('sem dono na tela, não há o que abrir', () => {
    expect(podeAbrirRelatorioSolides('rh', EU, '', null)).toBe(false)
  })
})
