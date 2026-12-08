import { describe, expect, it } from 'vitest'
import { montarRelatorioJd, nomeDoArquivoDoJd, timbreParaPapelBranco } from '../relatorioJd'
import type { JobDescription } from '../lib'
import type { PessoaDoCargo } from '../pessoasDoCargo'

/**
 * O catálogo em HTML para imprimir ou salvar em PDF. Devolve string em vez de
 * abrir a janela, como os outros relatórios do portal: a montagem é testável e
 * a tela só cuida do `window.open` e do `print()`. Nenhuma dependência nova
 * entra no bundle por causa disto.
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

const CATALOGO = [
  jd({
    id: 'ti',
    cargo: 'Desenvolvedor Full Stack',
    dept: 'TECNOLOGIA DA INFORMAÇÃO (TI)',
    missao: 'Construir e manter os sistemas internos.',
    metas: [{ nivel: 'Pleno', salario: 'R$ 7.000', meta: 'Entregar o sprint' }],
    escolaridade: [{ item: 'Pleno', desc: 'Superior completo' }],
    conhecimentos: ['TypeScript', 'React'],
    dia_a_dia: ['Escrever código', 'Revisar PR'],
  }),
  jd({ id: 'mkt', cargo: 'Designer Gráfico', dept: 'MARKETING' }),
  jd({ id: 'mkt-web', cargo: 'Designer Web', dept: 'MARKETING' }),
]

const TIME = [
  p('1', 'Luis Henrique', 'Desenvolvedor Full Stack', 'Tecnologia'),
  p('2', 'Victor Hugo', 'Desenvolvedor Full Stack', 'TI'),
  p('3', 'Débora Spindola', 'Designer Gráfico', 'Marketing'),
  p('4', 'Stephany Sa', 'Social Media / Storymaker', 'Marketing'),
]

function html(pessoas: readonly PessoaDoCargo[] = TIME, timbre = '') {
  return montarRelatorioJd({ catalogo: CATALOGO, pessoas, hojeIso: '2026-12-04', timbre })
}

const TIMBRE_FALSO =
  '<svg xmlns="http://www.w3.org/2000/svg"><path fill="#e8ebf6" d="M0 0h1v1z"/>' +
  '<path fill="#b4bcd4" d="M0 0h1v1z"/><path fill="#ffcc28" d="M0 0h2v2z"/></svg>'

describe('montarRelatorioJd', () => {
  it('sai um documento fechado, com título e folha de estilo própria', () => {
    const doc = html()
    expect(doc.startsWith('<!doctype html>')).toBe(true)
    expect(doc.trimEnd().endsWith('</html>')).toBe(true)
    expect(doc).toContain('Job Description · BRL Educação')
    expect(doc).toContain('@page')
  })

  it('leva TODOS os cargos do catálogo, e não só o selecionado', () => {
    const doc = html()
    expect(doc).toContain('Desenvolvedor Full Stack')
    expect(doc).toContain('Designer Gráfico')
    expect(doc).toContain('Designer Web')
  })

  it('leva a descrição inteira de cada cargo: missão, metas, requisitos e dia a dia', () => {
    const doc = html()
    expect(doc).toContain('Construir e manter os sistemas internos.')
    expect(doc).toContain('R$ 7.000')
    expect(doc).toContain('Superior completo')
    expect(doc).toContain('TypeScript')
    expect(doc).toContain('Revisar PR')
  })

  it('a faixa da área mostra quem trabalha nela — o exemplo do pedido', () => {
    const doc = html()
    const faixa = doc.slice(doc.indexOf('Quem trabalha em cada área'))
    expect(faixa).toContain('Luis Henrique')
    expect(faixa).toContain('Victor Hugo')
  })

  it('a faixa conta as pessoas da área, incluindo cargo fora do catálogo', () => {
    const doc = html()
    expect(doc).toContain('2 colaboradores')
    expect(doc).toContain('Stephany Sa')
  })

  it('cada cargo diz quem o ocupa hoje', () => {
    const doc = html()
    const bloco = doc.slice(doc.indexOf('<h3>Designer Gráfico</h3>'))
    expect(bloco.slice(0, 400)).toContain('Débora Spindola')
  })

  it('cargo sem ninguém diz isso, em vez de ficar em branco', () => {
    expect(html()).toContain('Nenhum colaborador neste cargo hoje.')
  })

  it('área sem ninguém ativo também fala', () => {
    expect(html([])).toContain('Nenhum colaborador ativo nesta área')
  })

  it('escapa o que veio do banco — nome não vira marcação', () => {
    const doc = html([p('9', '<script>x</script>', 'Designer Gráfico', 'Marketing')])
    expect(doc).not.toContain('<script>x</script>')
    expect(doc).toContain('&lt;script&gt;')
  })

  it('singular quando a área tem uma pessoa só', () => {
    const doc = html([p('1', 'Luis Henrique', 'Desenvolvedor Full Stack', 'Tecnologia')])
    expect(doc).toContain('1 colaborador<')
  })
})

describe('nomeDoArquivoDoJd', () => {
  it('leva a data no nome, para dois downloads não se confundirem', () => {
    expect(nomeDoArquivoDoJd('2026-12-04')).toBe('Job Description BRL - 2026-12-04.pdf')
  })
})

describe('o papel timbrado da BRL no catálogo', () => {
  it('devolve a tinta escura do papel onde o timbre do tema escuro clareou', () => {
    const claro = timbreParaPapelBranco(TIMBRE_FALSO)
    expect(claro).not.toContain('#e8ebf6')
    expect(claro).not.toContain('#b4bcd4')
    expect(claro.match(/#222629/g)).toHaveLength(2)
  })

  it('não mexe no amarelo da marca, que já carrega o próprio fundo', () => {
    expect(timbreParaPapelBranco(TIMBRE_FALSO)).toContain('#ffcc28')
  })

  it('o timbre entra como fundo da raiz, ladrilhado de folha em folha', () => {
    const doc = html(TIME, TIMBRE_FALSO)
    expect(doc).toContain('background-repeat:repeat-y')
    expect(doc).toContain('background-size:100% 297mm')
    expect(doc).toContain('@page { size: A4; margin: 0; }')
  })

  it('reserva o espaço das faixas com thead e tfoot, que repetem em toda folha', () => {
    const doc = html(TIME, TIMBRE_FALSO)
    expect(doc).toContain('<table class="folha">')
    expect(doc).toContain('height: 31mm')
    expect(doc).toContain('height: 28mm')
  })

  it('sem timbre o catálogo ainda sai, com a margem de sempre', () => {
    const doc = html(TIME, '')
    expect(doc).toContain('<table class="folha sem-timbre">')
    expect(doc).not.toContain('background-repeat:repeat-y')
    expect(doc).toContain('Designer Gráfico')
  })

  it('o conteúdo fica DENTRO da folha, e não solto no body', () => {
    const doc = html(TIME, TIMBRE_FALSO)
    const corpo = doc.slice(doc.indexOf('<body>'))
    expect(corpo.indexOf('<table class="folha">')).toBeLessThan(corpo.indexOf('Job Description'))
  })
})
