import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

function lerIndexCss(): string {
  for (const caminho of ['src/index.css', 'frontend/src/index.css']) {
    if (existsSync(caminho)) return readFileSync(caminho, 'utf8')
  }
  throw new Error('index.css não encontrado')
}

function regra(css: string, seletor: string): string {
  const inicio = css.indexOf(`\n${seletor} {`)
  if (inicio === -1) return ''
  return css.slice(inicio, css.indexOf('}', inicio))
}

describe('o balão de ações tem folha de estilo', () => {
  const css = lerIndexCss()

  it('o menu flutua sobre a página, em vez de nascer solto no fim do body', () => {
    const bloco = regra(css, '.balao-acoes')
    expect(bloco).not.toBe('')
    expect(bloco).toMatch(/position:\s*fixed/)
    expect(bloco).toMatch(/z-index:\s*\d+/)
  })

  it('as superfícies são tokens, para o escuro não sair com fundo branco', () => {
    const bloco = regra(css, '.balao-acoes')
    expect(bloco).toMatch(/background:\s*var\(--flutuante\)/)
    expect(bloco).toMatch(/color:\s*var\(--ink\)/)
  })

  it('cada opção do menu é um botão estilizado, e não um botão cru do navegador', () => {
    const bloco = regra(css, '.balao-acoes-opcao')
    expect(bloco).not.toBe('')
    expect(bloco).toMatch(/cursor:\s*pointer/)
  })

  it('o balão de fala segue as mesmas regras', () => {
    const bloco = regra(css, '.balao-fala')
    expect(bloco).toMatch(/position:\s*fixed/)
    expect(bloco).toMatch(/background:\s*var\(--flutuante\)/)
  })
})
