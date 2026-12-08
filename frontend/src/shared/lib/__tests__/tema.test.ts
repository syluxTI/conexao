import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { CHAVE_TEMA, aplicarTema, leuTema, salvarTema, temaAtual, trocarTema } from '../tema'

/**
 * O TEMA: o store, a persistência e — a parte que importa de verdade — o
 * CONTRASTE da paleta escura.
 *
 * O teste de contraste lê o próprio `index.css` e mede cada token de texto
 * contra cada superfície. É o único jeito de a promessa "legível no escuro"
 * sobreviver ao próximo ajuste de cor: ninguém vai reconferir vinte pares de
 * cor à mão, e um `--biz` escurecido meio tom passa despercebido numa revisão.
 */

describe('store do tema', () => {
  beforeEach(() => {
    localStorage.clear()
    document.documentElement.removeAttribute('data-tema')
  })

  afterEach(() => {
    trocarTema('claro')
    localStorage.clear()
  })

  it('abre no claro quando ninguém escolheu nada', () => {
    // O portal é o que já estava no ar: tema escuro é opt-in, não surpresa.
    expect(leuTema()).toBe('claro')
  })

  it('lê a escolha gravada', () => {
    localStorage.setItem(CHAVE_TEMA, 'escuro')
    expect(leuTema()).toBe('escuro')
  })

  it('ignora lixo gravado na chave em vez de pintar uma terceira coisa', () => {
    localStorage.setItem(CHAVE_TEMA, 'neon')
    expect(leuTema()).toBe('claro')
  })

  it('pinta o documento no atributo que o CSS lê', () => {
    aplicarTema('escuro')
    expect(document.documentElement.dataset.tema).toBe('escuro')
    // `color-scheme` é o que acerta o que não é nosso: barra de rolagem,
    // calendário do input de data, lista nativa do select.
    expect(document.documentElement.style.colorScheme).toBe('dark')
    aplicarTema('claro')
    expect(document.documentElement.dataset.tema).toBe('claro')
    expect(document.documentElement.style.colorScheme).toBe('light')
  })

  it('troca, grava e avisa quem estiver ouvindo', () => {
    trocarTema('escuro')
    expect(temaAtual()).toBe('escuro')
    expect(localStorage.getItem(CHAVE_TEMA)).toBe('escuro')
    expect(document.documentElement.dataset.tema).toBe('escuro')
  })

  it('não quebra quando o armazenamento está bloqueado', () => {
    // Modo privado com cookies bloqueados: `setItem` lança. A preferência vale
    // a sessão e não volta no F5 — travar a tela por causa de uma cor, não.
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = () => {
      throw new Error('bloqueado')
    }
    try {
      expect(() => salvarTema('escuro')).not.toThrow()
    } finally {
      Storage.prototype.setItem = original
    }
  })
})

/* ──────────────────────── O contraste da paleta ─────────────────────────── */

/** Lê os tokens de um bloco do `index.css` pelo seletor dele. */
function tokensDoBloco(css: string, seletor: string): Record<string, string> {
  const i = css.indexOf(seletor)
  if (i < 0) throw new Error(`bloco não encontrado: ${seletor}`)
  const corpo = css.slice(css.indexOf('{', i) + 1, css.indexOf('}', i))
  const tokens: Record<string, string> = {}
  for (const linha of corpo.split('\n')) {
    const m = /^\s*(--[a-z0-9-]+)\s*:\s*([^;]+);/.exec(linha)
    if (m) tokens[m[1]] = m[2].trim()
  }
  return tokens
}

/** Luminância relativa (WCAG 2.1) de um `#rrggbb`. */
function luminancia(hex: string): number {
  const n = hex.replace('#', '')
  const canais = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255)
  const [r, g, b] = canais.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** A razão de contraste entre duas cores opacas. */
function contraste(a: string, b: string): number {
  const [claro, escuro] = [luminancia(a), luminancia(b)].sort((x, y) => y - x)
  return (claro + 0.05) / (escuro + 0.05)
}

/*
 * O CSS é lido do disco, e não importado: `import '../../../index.css'` no
 * Vitest passa pelo Tailwind e volta como módulo, não como texto. O caminho sai
 * do diretório de execução — a suíte roda de dentro de `frontend/` (ver o
 * aviso no CLAUDE.md), e a segunda opção cobre quem a chamar da raiz.
 */
const CSS = (() => {
  for (const caminho of ['src/index.css', 'frontend/src/index.css']) {
    try {
      return readFileSync(resolve(process.cwd(), caminho), 'utf8')
    } catch {
      /* tenta o próximo */
    }
  }
  throw new Error('index.css não encontrado a partir de ' + process.cwd())
})()

describe('contraste da paleta escura', () => {
  const escuro = tokensDoBloco(CSS, ":root[data-tema='escuro']")

  /** As quatro superfícies em que o texto pousa. */
  const SUPERFICIES = ['--canvas', '--card', '--campo', '--flutuante']

  /**
   * Os tokens de TEXTO e o piso de contraste de cada um.
   *
   * 4.5 é o AA da WCAG para texto normal, e é o que se exige do texto corrido
   * (`--ink`, `--biz`) e das etiquetas de estado, que carregam a informação —
   * "pendente", "reprovado", o valor que não fecha. 3.0 é o AA de componente
   * gráfico, e basta para `--muted` e `--placeholder`, que são rótulo auxiliar
   * e texto de ausência.
   */
  const TINTAS: [string, number][] = [
    ['--ink', 4.5],
    ['--biz', 4.5],
    ['--rich', 4.5],
    ['--blue', 4.5],
    ['--ok-ink', 4.5],
    ['--aviso-ink', 4.5],
    ['--erro-ink', 4.5],
    ['--info-ink', 4.5],
    ['--rosa-ink', 4.5],
    ['--teal-ink', 4.5],
    ['--roxo-ink', 4.5],
    ['--bad', 4.5],
    ['--muted', 3],
    ['--placeholder', 3],
  ]

  it.each(TINTAS)('%s é legível em todas as superfícies', (tinta, piso) => {
    const cor = escuro[tinta]
    expect(cor, `${tinta} não está declarado no tema escuro`).toBeDefined()
    for (const fundo of SUPERFICIES) {
      const razao = contraste(cor, escuro[fundo])
      expect(
        razao,
        `${tinta} (${cor}) sobre ${fundo} (${escuro[fundo]}): ${razao.toFixed(2)}:1`,
      ).toBeGreaterThanOrEqual(piso)
    }
  })

  it('o branco continua legível sobre os preenchimentos sólidos da marca', () => {
    // O botão primário e a aba ativa são azul sólido com texto branco nos dois
    // temas. É por isso que `--fundo-acento` NÃO clareia junto com `--blue`.
    for (const fundo of ['--fundo-acento', '--fundo-navy']) {
      const razao = contraste('#ffffff', escuro[fundo])
      expect(razao, `branco sobre ${fundo}: ${razao.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('as superfícies se distinguem umas das outras', () => {
    // Campo, cartão e menu flutuante em três níveis: no escuro, um campo com a
    // mesma cor do cartão desaparece dentro dele.
    const niveis = SUPERFICIES.map((s) => luminancia(escuro[s]))
    expect(new Set(niveis).size).toBe(SUPERFICIES.length)
    // E a página é o fundo de tudo: nada é mais escuro que ela.
    expect(Math.min(...niveis)).toBe(luminancia(escuro['--canvas']))
  })

  it('declara no escuro todo token de cor que o claro declara', () => {
    // Token esquecido aqui não é erro de sintaxe: é uma cor do tema claro
    // vazando para dentro da tela escura, e só se descobre olhando.
    const claro = tokensDoBloco(CSS, ':root {')
    const semCor = /^--(sb|sb-trilho|sb-size|radius|sans)$/
    const faltando = Object.keys(claro).filter(
      (t) => !semCor.test(t) && escuro[t] === undefined,
    )
    expect(faltando).toEqual([])
  })
})
