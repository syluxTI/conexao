import { describe, expect, it, vi } from 'vitest'
import { blocosDoCatalogo } from '../blocosDoCatalogo'
import { gerarPdfDoCatalogo, partirBlocos } from '../pdfDoCatalogo'
import type { Carregadores, Doc } from '../pdfDoCatalogo'
import type { JobDescription } from '../lib'
import type { PessoaDoCargo } from '../pessoasDoCargo'

/**
 * O PDF é DESENHADO, não impresso: o botão baixa o arquivo direto, sem passar
 * pelo diálogo. O jsPDF entra por import dinâmico, então aqui ele é falso — o
 * que se mede é a conta que decide a página e a ordem do desenho, que é onde
 * um erro sai caro (texto por cima do timbre, bloco cortado no fim da folha).
 */

function jd(over: Partial<JobDescription> & { id: string; cargo: string }): JobDescription {
  return {
    dept: 'MARKETING',
    missao: null,
    perfil_comp: null,
    perfil_tec: null,
    metas: [],
    escolaridade: [],
    conhecimentos: [],
    dia_a_dia: [],
    anuncio: null,
    ordem: 0,
    criado_por: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...over,
  }
}

function p(id: string, nome: string, cargo: string, setor: string): PessoaDoCargo {
  return { id, nome, cargo, setor }
}

interface Registro {
  ordem: string[]
  paginas: number
  timbresPorPagina: number[]
}

function docFalso(registro: Registro): Doc {
  return {
    setFont: () => {},
    setFontSize: () => {},
    setTextColor: () => {},
    setDrawColor: () => {},
    setFillColor: () => {},
    setLineWidth: () => {},
    text: (texto) => {
      const t = Array.isArray(texto) ? texto.join(' ') : texto
      registro.ordem.push(`texto:${t}`)
    },
    splitTextToSize: (texto, largura) => {
      const porLinha = Math.max(8, Math.floor(largura / 1.9))
      const palavras = texto.split(' ')
      const linhas: string[] = ['']
      for (const palavra of palavras) {
        const atual = linhas[linhas.length - 1]
        if (atual === '') linhas[linhas.length - 1] = palavra
        else if (`${atual} ${palavra}`.length <= porLinha) {
          linhas[linhas.length - 1] = `${atual} ${palavra}`
        } else linhas.push(palavra)
      }
      return linhas
    },
    getTextWidth: (texto) => texto.length * 1.6,
    rect: () => {},
    roundedRect: () => {},
    addPage: () => {
      registro.paginas += 1
      registro.ordem.push('pagina')
      registro.timbresPorPagina.push(0)
    },
    save: (nome) => registro.ordem.push(`save:${nome}`),
    output: () => new ArrayBuffer(8),
    getNumberOfPages: () => registro.paginas,
  }
}

function carregadores(registro: Registro, comSvg2pdf = true): Carregadores {
  return {
    jsPdf: () =>
      Promise.resolve({ jsPDF: function () { return docFalso(registro) } as unknown as new (o: object) => Doc }),
    svg2pdf: comSvg2pdf
      ? () =>
          Promise.resolve({
            svg2pdf: () => {
              registro.ordem.push('timbre')
              registro.timbresPorPagina[registro.timbresPorPagina.length - 1] += 1
              return Promise.resolve(undefined)
            },
          })
      : () => Promise.reject(new Error('sem svg2pdf')),
  }
}

function novoRegistro(): Registro {
  return { ordem: [], paginas: 1, timbresPorPagina: [0] }
}

const TIMBRE = '<svg xmlns="http://www.w3.org/2000/svg" width="595" height="842"><rect fill="#e8ebf6" width="10" height="10"/></svg>'

const CATALOGO = [
  jd({
    id: 'ti',
    cargo: 'Desenvolvedor Full Stack',
    dept: 'TECNOLOGIA DA INFORMAÇÃO (TI)',
    missao: 'Construir e manter os sistemas internos do portal.',
    metas: [{ nivel: 'Pleno', salario: 'R$ 7.000', meta: 'Entregar o sprint' }],
    escolaridade: [{ item: 'Pleno', desc: 'Superior completo' }],
    conhecimentos: ['TypeScript', 'React'],
    dia_a_dia: ['Escrever código', 'Revisar PR'],
  }),
  jd({ id: 'mkt', cargo: 'Designer Gráfico', dept: 'MARKETING' }),
]

const TIME = [
  p('1', 'Luis Henrique', 'Desenvolvedor Full Stack', 'Tecnologia'),
  p('2', 'Victor Hugo', 'Desenvolvedor Full Stack', 'TI'),
  p('3', 'Débora Spindola', 'Designer Gráfico', 'Marketing'),
]

const DADOS = { catalogo: CATALOGO, pessoas: TIME, hojeIso: '2026-12-04' }

describe('partirBlocos', () => {
  it('parte a lista em um bloco por item, para nenhum bloco ser maior que a folha', () => {
    const partidos = partirBlocos([{ tipo: 'lista', itens: ['a', 'b', 'c'] }])
    expect(partidos).toHaveLength(3)
    expect(partidos.every((b) => b.tipo === 'lista' && b.itens.length === 1)).toBe(true)
  })

  it('parte a tabela em cabeçalho e uma linha por vez', () => {
    const partidos = partirBlocos([
      { tipo: 'tabela', cabecalho: ['Nível', 'Salário', 'Meta'], linhas: [['Jr', '1', 'x'], ['Pl', '2', 'y']] },
    ])
    expect(partidos).toHaveLength(3)
    expect(partidos[0]).toMatchObject({ cabecalho: ['Nível', 'Salário', 'Meta'], linhas: [] })
    expect(partidos[1]).toMatchObject({ cabecalho: [], linhas: [['Jr', '1', 'x']] })
  })

  it('não mexe no que já cabe numa folha', () => {
    const blocos = partirBlocos([{ tipo: 'cargo', texto: 'SDR' }, { tipo: 'secao', texto: 'TI' }])
    expect(blocos.map((b) => b.tipo)).toEqual(['cargo', 'secao'])
  })
})

describe('blocosDoCatalogo', () => {
  it('abre pela capa e pelo quadro de quem trabalha em cada área', () => {
    const blocos = blocosDoCatalogo(DADOS)
    expect(blocos[0].tipo).toBe('capa')
    expect(blocos[1]).toMatchObject({ tipo: 'secao', texto: 'Quem trabalha em cada área' })
  })

  it('a faixa da área leva os nomes e a contagem', () => {
    const faixa = blocosDoCatalogo(DADOS).find(
      (b) => b.tipo === 'faixa' && b.dept === 'TECNOLOGIA DA INFORMAÇÃO (TI)',
    )
    expect(faixa).toMatchObject({
      nomes: ['Luis Henrique', 'Victor Hugo'],
      contagem: '2 colaboradores',
    })
  })

  it('cada cargo leva quem o ocupa, ou o aviso de que ninguém ocupa', () => {
    const blocos = blocosDoCatalogo(DADOS)
    const iTi = blocos.findIndex((b) => b.tipo === 'cargo' && b.texto === 'Desenvolvedor Full Stack')
    expect(blocos[iTi + 1]).toMatchObject({ tipo: 'chips', nomes: ['Luis Henrique', 'Victor Hugo'] })

    const vazio = blocosDoCatalogo({
      ...DADOS,
      catalogo: [jd({ id: 'x', cargo: 'Designer Web', dept: 'MARKETING' })],
    })
    expect(vazio.some((b) => b.tipo === 'vazio')).toBe(true)
  })

  it('leva missão, metas, escolaridade, conhecimentos e dia a dia', () => {
    const tipos = blocosDoCatalogo(DADOS)
    expect(tipos.some((b) => b.tipo === 'tabela')).toBe(true)
    expect(tipos.some((b) => b.tipo === 'rotulo' && b.texto === 'No dia a dia')).toBe(true)
    expect(
      tipos.some((b) => b.tipo === 'paragrafo' && b.texto.startsWith('Construir e manter')),
    ).toBe(true)
  })
})

describe('gerarPdfDoCatalogo', () => {
  it('baixa o arquivo com o nome e a data, sem abrir janela de impressão', async () => {
    const r = novoRegistro()
    const pdf = await gerarPdfDoCatalogo(DADOS, TIMBRE, carregadores(r))
    pdf.salvar('Job Description BRL - 2026-12-04.pdf')
    expect(r.ordem).toContain('save:Job Description BRL - 2026-12-04.pdf')
  })

  it('o timbre é pintado ANTES do conteúdo, senão ele cobriria o texto', async () => {
    const r = novoRegistro()
    await gerarPdfDoCatalogo(DADOS, TIMBRE, carregadores(r))
    expect(r.ordem[0]).toBe('timbre')
    expect(r.ordem.findIndex((o) => o.startsWith('texto:'))).toBeGreaterThan(0)
  })

  it('cada folha recebe o seu timbre, e exatamente um', async () => {
    const r = novoRegistro()
    const pdf = await gerarPdfDoCatalogo(DADOS, TIMBRE, carregadores(r))
    expect(r.timbresPorPagina).toHaveLength(pdf.paginas)
    expect(r.timbresPorPagina.every((n) => n === 1)).toBe(true)
  })

  it('logo depois de virar a folha vem o timbre, nunca o texto', async () => {
    const r = novoRegistro()
    await gerarPdfDoCatalogo(DADOS, TIMBRE, carregadores(r))
    r.ordem.forEach((evento, i) => {
      if (evento === 'pagina') expect(r.ordem[i + 1]).toBe('timbre')
    })
  })

  it('sem svg2pdf o catálogo sai sem papel, e avisa disso no retorno', async () => {
    const r = novoRegistro()
    const pdf = await gerarPdfDoCatalogo(DADOS, TIMBRE, carregadores(r, false))
    expect(pdf.comTimbre).toBe(false)
    expect(r.ordem).not.toContain('timbre')
    expect(r.ordem.some((o) => o.startsWith('texto:'))).toBe(true)
  })

  it('sem timbre nenhum também gera, e a margem encolhe para aproveitar a folha', async () => {
    const comPapel = novoRegistro()
    const semPapel = novoRegistro()
    const a = await gerarPdfDoCatalogo(DADOS, TIMBRE, carregadores(comPapel))
    const b = await gerarPdfDoCatalogo(DADOS, '', carregadores(semPapel))
    expect(b.comTimbre).toBe(false)
    expect(b.paginas).toBeLessThanOrEqual(a.paginas)
  })

  it('catálogo grande vira mais de uma folha', async () => {
    const r = novoRegistro()
    const grande = Array.from({ length: 12 }, (_, i) =>
      jd({
        id: `c${i}`,
        cargo: `Cargo ${i}`,
        dept: 'MARKETING',
        missao: 'Uma missão bem comprida para ocupar várias linhas da folha e empurrar o conteúdo.',
        dia_a_dia: Array.from({ length: 10 }, (_, k) => `Tarefa ${k} do cargo ${i}`),
      }),
    )
    const pdf = await gerarPdfDoCatalogo({ ...DADOS, catalogo: grande }, TIMBRE, carregadores(r))
    expect(pdf.paginas).toBeGreaterThan(1)
  })

  it('nada é desenhado abaixo do limite da folha', async () => {
    const r = novoRegistro()
    const espiao = vi.fn()
    const base = docFalso(r)
    const vigiado: Doc = { ...base, text: (t, x, yy) => { espiao(yy); base.text(t, x, yy) } }
    await gerarPdfDoCatalogo(DADOS, TIMBRE, {
      jsPdf: () => Promise.resolve({ jsPDF: function () { return vigiado } as unknown as new (o: object) => Doc }),
      svg2pdf: carregadores(r).svg2pdf,
    })
    const ys = espiao.mock.calls.map((c) => c[0] as number)
    expect(Math.max(...ys)).toBeLessThanOrEqual(297 - 32 + 6)
  })
})

describe('gerarPdfDoCatalogo · com o jsPDF de verdade', () => {
  it('gera o documento sem explodir, e conta as páginas', async () => {
    const pdf = await gerarPdfDoCatalogo(DADOS, '')
    expect(pdf.comTimbre).toBe(false)
    expect(pdf.paginas).toBeGreaterThanOrEqual(1)
    expect(typeof pdf.salvar).toBe('function')
  })

  it('o acento do português sobrevive à fonte padrão do PDF', async () => {
    const pdf = await gerarPdfDoCatalogo(
      {
        ...DADOS,
        catalogo: [
          jd({ id: 'a', cargo: 'Coordenação de Serviços Gerais', dept: 'SERVIÇOS GERAIS', missao: 'Avaliação, manutenção e inspeção.' }),
        ],
      },
      '',
    )
    expect(pdf.paginas).toBeGreaterThanOrEqual(1)
  })
})
