import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const CSS = (() => {
  for (const caminho of ['src/index.css', 'frontend/src/index.css']) {
    try {
      return readFileSync(resolve(process.cwd(), caminho), 'utf8')
    } catch {
      continue
    }
  }
  throw new Error('index.css não encontrado a partir de ' + process.cwd())
})()

function blocoDeMedia(condicao: string): string {
  const inicio = CSS.indexOf(`@media ${condicao}`)
  if (inicio < 0) return ''
  let nivel = 0
  for (let i = CSS.indexOf('{', inicio); i < CSS.length; i++) {
    if (CSS[i] === '{') nivel++
    if (CSS[i] === '}') nivel--
    if (nivel === 0) return CSS.slice(inicio, i + 1)
  }
  return ''
}

function regra(seletor: string, dentroDe = CSS): string {
  const inicio = dentroDe.indexOf(seletor)
  if (inicio < 0) return ''
  const abre = dentroDe.indexOf('{', inicio)
  const fecha = dentroDe.indexOf('}', abre)
  return dentroDe.slice(abre + 1, fecha)
}

describe('o formulário de saída aberto pelo celular', () => {
  it('o campo tem 16px no toque, o mínimo para o Safari do iPhone não dar zoom ao focar', () => {
    const toque = blocoDeMedia('(hover: none) and (pointer: coarse)')
    expect(regra('.sf-input', toque)).toMatch(/font-size:\s*16px/)
  })

  it('a data vazia não encolhe no iPhone, que some com o campo de data sem valor', () => {
    const toque = blocoDeMedia('(hover: none) and (pointer: coarse)')
    expect(toque).toContain('.sf-input[type=date]')
    expect(toque).toMatch(/-webkit-appearance:\s*none/)
    expect(regra('.sf-input[type=date] {', toque)).toMatch(/min-height/)
    expect(toque).toContain('.sf-input[type=date]::-webkit-date-and-time-value')
  })
})
